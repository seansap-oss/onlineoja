create table public.test_checkout_orders (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.learning_offers(id),
  learner_id uuid not null references public.learners(id),
  guardian_id uuid not null references auth.users(id),
  amount_paise integer not null check (amount_paise between 100 and 9999900),
  status text not null default 'draft' check (status in ('draft', 'creating', 'ready', 'captured')),
  provider_order_id text unique check (provider_order_id ~ '^order_[a-zA-Z0-9]{6,60}$'),
  provider_payment_id text unique check (provider_payment_id ~ '^pay_[a-zA-Z0-9]{6,60}$'),
  created_at timestamptz not null default now(),
  captured_at timestamptz,
  unique (offer_id, learner_id),
  check ((status in ('ready','captured')) = (provider_order_id is not null)),
  check ((status = 'captured') = (provider_payment_id is not null and captured_at is not null))
);
create index test_checkout_guardian_idx on public.test_checkout_orders(guardian_id, created_at desc);

create table onlineoja_private.test_capture_events (
  event_id text primary key,
  order_id uuid not null references public.test_checkout_orders(id),
  provider_payment_id text not null,
  recorded_at timestamptz not null default now()
);

alter table public.test_checkout_orders enable row level security;
revoke all on public.test_checkout_orders from public, anon, authenticated;
grant select (id, offer_id, learner_id, amount_paise, status, provider_order_id, provider_payment_id, created_at, captured_at)
  on public.test_checkout_orders to authenticated;
create policy "Guardians and assigned staff read test orders" on public.test_checkout_orders
  for select to authenticated using (
    guardian_id = (select auth.uid()) or exists (
      select 1 from public.teacher_profile_reviewers reviewer where reviewer.user_id = (select auth.uid())
    )
  );

create function onlineoja_private.test_checkout_summary(order_row public.test_checkout_orders)
  returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', order_row.id, 'amount_paise', order_row.amount_paise,
    'status', order_row.status, 'provider_order_id', order_row.provider_order_id
  );
$$;
revoke all on function onlineoja_private.test_checkout_summary(public.test_checkout_orders) from public;

create function onlineoja_private.prepare_test_checkout(offer uuid, learner uuid)
  returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  guardian uuid := auth.uid();
  amount integer;
  item public.test_checkout_orders%rowtype;
begin
  if guardian is null or not exists (
    select 1 from public.learner_access where learner_id = learner and user_id = guardian and role = 'guardian'
  ) then
    raise exception 'Only a linked guardian can prepare the test checkout.' using errcode = '42501';
  end if;
  select o.amount_rupees * 100 into amount from public.learning_offers o
    join public.learning_requests r on r.id = o.request_id
    where o.id = offer and o.status = 'accepted' and r.status = 'matched' and r.guardian_id = guardian;
  if not found or amount < 100 then
    raise exception 'A matching accepted paid offer is required.' using errcode = '22023';
  end if;
  insert into public.test_checkout_orders (offer_id, learner_id, guardian_id, amount_paise)
    values (offer, learner, guardian, amount) on conflict (offer_id, learner_id) do nothing;
  select * into item from public.test_checkout_orders where offer_id = offer and learner_id = learner and guardian_id = guardian;
  if not found then raise exception 'The existing test order is unavailable.' using errcode = '42501'; end if;
  return onlineoja_private.test_checkout_summary(item);
end;
$$;

create function onlineoja_private.claim_test_order_creation(order_key uuid)
  returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.test_checkout_orders set status = 'creating' where id = order_key and status = 'draft';
  return found;
end;
$$;

create function onlineoja_private.attach_test_provider_order(order_key uuid, provider_order text)
  returns jsonb language plpgsql security definer set search_path = '' as $$
declare item public.test_checkout_orders%rowtype;
begin
  update public.test_checkout_orders set provider_order_id = provider_order, status = 'ready'
    where id = order_key and status = 'creating' returning * into item;
  if not found then raise exception 'This order cannot accept a provider reference.' using errcode = '22023'; end if;
  return onlineoja_private.test_checkout_summary(item);
end;
$$;

create function onlineoja_private.record_test_payment_capture(
  event_key text, provider_order text, provider_payment text, captured_paise integer
) returns void language plpgsql security definer set search_path = '' as $$
declare
  item public.test_checkout_orders%rowtype;
  previous onlineoja_private.test_capture_events%rowtype;
begin
  if event_key is null or event_key !~ '^[a-zA-Z0-9_-]{6,120}$'
    or provider_payment is null or provider_payment !~ '^pay_[a-zA-Z0-9]{6,60}$' then
    raise exception 'The capture is missing its provider references.' using errcode = '22023';
  end if;
  select * into item from public.test_checkout_orders where provider_order_id = provider_order for update;
  if not found or item.amount_paise is distinct from captured_paise or item.status not in ('ready','captured') then
    raise exception 'The capture does not match a ready test order.' using errcode = '22023';
  end if;
  if item.status = 'captured' and item.provider_payment_id is distinct from provider_payment then
    raise exception 'The order was already captured with another payment.' using errcode = '23505';
  end if;
  insert into onlineoja_private.test_capture_events (event_id, order_id, provider_payment_id)
    values (event_key, item.id, provider_payment) on conflict (event_id) do nothing;
  if not found then
    select * into strict previous from onlineoja_private.test_capture_events where event_id = event_key;
    if previous.order_id <> item.id or previous.provider_payment_id <> provider_payment then
      raise exception 'The event ID was already used for a different capture.' using errcode = '23505';
    end if;
  end if;
  update public.test_checkout_orders set status = 'captured', provider_payment_id = provider_payment, captured_at = now()
    where id = item.id and status = 'ready';
end;
$$;

create function public.prepare_test_checkout(offer uuid, learner uuid)
  returns jsonb language sql security invoker set search_path = '' as $$
  select onlineoja_private.prepare_test_checkout(offer, learner);
$$;
create function public.claim_test_order_creation(order_key uuid)
  returns boolean language sql security invoker set search_path = '' as $$
  select onlineoja_private.claim_test_order_creation(order_key);
$$;
create function public.attach_test_provider_order(order_key uuid, provider_order text)
  returns jsonb language sql security invoker set search_path = '' as $$
  select onlineoja_private.attach_test_provider_order(order_key, provider_order);
$$;
create function public.record_test_payment_capture(event_key text, provider_order text, provider_payment text, captured_paise integer)
  returns void language sql security invoker set search_path = '' as $$
  select onlineoja_private.record_test_payment_capture(event_key, provider_order, provider_payment, captured_paise);
$$;
revoke all on function onlineoja_private.prepare_test_checkout(uuid, uuid), public.prepare_test_checkout(uuid, uuid) from public, anon;
grant execute on function onlineoja_private.prepare_test_checkout(uuid, uuid), public.prepare_test_checkout(uuid, uuid) to authenticated;
revoke all on function onlineoja_private.claim_test_order_creation(uuid), onlineoja_private.attach_test_provider_order(uuid, text),
  onlineoja_private.record_test_payment_capture(text, text, text, integer), public.claim_test_order_creation(uuid),
  public.attach_test_provider_order(uuid, text), public.record_test_payment_capture(text, text, text, integer) from public, anon, authenticated;
grant usage on schema onlineoja_private to service_role;
grant execute on function onlineoja_private.claim_test_order_creation(uuid), onlineoja_private.attach_test_provider_order(uuid, text),
  onlineoja_private.record_test_payment_capture(text, text, text, integer), public.claim_test_order_creation(uuid),
  public.attach_test_provider_order(uuid, text), public.record_test_payment_capture(text, text, text, integer) to service_role;
