create table public.learning_requests (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  subject text not null check (length(trim(subject)) between 2 and 100),
  lesson_format text not null check (lesson_format in ('group', 'individual')),
  level text not null check (level in ('Classes 1–5', 'Classes 6–8', 'Classes 9–12', 'Beginner', 'Other')),
  language text not null check (language in ('Manipuri','English','Hindi','Any')),
  preferred_time text not null check (preferred_time in ('Weekday mornings','Weekday afternoons','Weekday evenings','Weekends','Flexible')),
  notes text not null default '' check (length(notes) <= 500),
  budget_rupees integer not null check (budget_rupees between 0 and 99999),
  status text not null default 'open' check (status in ('open', 'matched', 'closed')),
  resolved_at timestamptz,
  check (subject || ' ' || notes !~* '(@|https?://|www\.|[0-9]{7,})')
);
create index learning_requests_guardian_idx on public.learning_requests(guardian_id, created_at desc);
create index learning_requests_open_idx on public.learning_requests(created_at desc) where status = 'open';

create table public.learning_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.learning_requests(id),
  teacher_id uuid not null references auth.users(id),
  teacher_slug text not null references public.teacher_public_profiles(slug),
  teacher_name text not null,
  request_subject text not null,
  created_at timestamptz not null default now(),
  amount_rupees integer not null check (amount_rupees between 0 and 99999),
  proposal text not null check (length(trim(proposal)) between 5 and 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'not_selected')),
  unique (request_id, teacher_id),
  check (proposal !~* '(@|https?://|www\.|[0-9]{7,})')
);
create unique index learning_offers_one_accepted_idx on public.learning_offers(request_id) where status = 'accepted';
create index learning_offers_teacher_idx on public.learning_offers(teacher_id, created_at desc);

alter table public.learning_requests enable row level security;
alter table public.learning_offers enable row level security;
revoke all on public.learning_requests, public.learning_offers from public, anon, authenticated;
grant select (id, created_at, subject, lesson_format, level, language, preferred_time, notes, budget_rupees, status, resolved_at)
  on public.learning_requests to authenticated;
grant insert (id, subject, lesson_format, level, language, preferred_time, notes, budget_rupees)
  on public.learning_requests to authenticated;
grant select (id, request_id, teacher_slug, teacher_name, request_subject, created_at, amount_rupees, proposal, status)
  on public.learning_offers to authenticated;
create policy "Guardians read their own learning requests" on public.learning_requests
  for select to authenticated using (guardian_id = (select auth.uid()));
create policy "Linked guardians post learning requests" on public.learning_requests
  for insert to authenticated with check (
    guardian_id = (select auth.uid()) and status = 'open'
    and exists (select 1 from public.learner_access where role = 'guardian')
  );
create policy "Participants read their learning offers" on public.learning_offers
  for select to authenticated using (
    teacher_id = (select auth.uid()) or request_id in (select id from public.learning_requests)
  );

create function onlineoja_private.list_learning_needs() returns table (
  id uuid, created_at timestamptz, subject text, lesson_format text,
  level text, language text, preferred_time text, notes text, budget_rupees integer
) language sql stable security definer set search_path = '' as $$
  select r.id, r.created_at, r.subject, r.lesson_format, r.level, r.language, r.preferred_time, r.notes, r.budget_rupees
    from public.learning_requests r
    where r.status = 'open' and r.guardian_id <> auth.uid()
      and exists (select 1 from public.teacher_public_profiles p where p.slug = 't-' || md5(auth.uid()::text))
      and not exists (select 1 from public.learning_offers o where o.request_id = r.id and o.teacher_id = auth.uid())
    order by r.created_at desc limit 40;
$$;

create function onlineoja_private.submit_learning_offer(need_id uuid, amount integer, offer_text text)
  returns uuid language plpgsql security definer set search_path = '' as $$
declare
  teacher uuid := auth.uid();
  published_teacher public.teacher_public_profiles%rowtype;
  need public.learning_requests%rowtype;
  offer_id uuid;
begin
  select * into published_teacher from public.teacher_public_profiles where slug = 't-' || md5(teacher::text);
  if not found then
    raise exception 'An approved teacher profile is required.' using errcode = '42501';
  end if;
  select * into need from public.learning_requests where id = need_id for update;
  if not found or need.guardian_id = teacher then
    raise exception 'This request is unavailable.' using errcode = '42501';
  end if;
  if need.status <> 'open' then
    raise exception 'This request no longer accepts offers.' using errcode = '22023';
  end if;
  if (need.lesson_format = 'group' and nullif(published_teacher.profile->>'rate','') is null)
    or (need.lesson_format = 'individual' and nullif(published_teacher.profile->>'individual','') is null) then
    raise exception 'This lesson format is not on the approved profile.' using errcode = '22023';
  end if;
  insert into public.learning_offers (request_id, teacher_id, teacher_slug, teacher_name, request_subject, amount_rupees, proposal)
    values (need.id, teacher, published_teacher.slug, published_teacher.profile->>'name', need.subject, amount, trim(offer_text))
    returning id into offer_id;
  return offer_id;
end;
$$;

create function onlineoja_private.resolve_learning_request(need_id uuid, picked_offer uuid)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  need public.learning_requests%rowtype;
begin
  select * into need from public.learning_requests where id = need_id for update;
  if not found or auth.uid() is null or need.guardian_id <> auth.uid() then
    raise exception 'Only the requesting guardian can resolve this request.' using errcode = '42501';
  end if;
  if need.status <> 'open' then
    if (picked_offer is null and need.status = 'closed') or
      exists (select 1 from public.learning_offers where id = picked_offer and request_id = need.id and status = 'accepted') then
      return;
    end if;
    raise exception 'This request was already resolved.' using errcode = '22023';
  end if;
  if picked_offer is not null and not exists (
    select 1 from public.learning_offers o join public.teacher_public_profiles p on p.slug = o.teacher_slug
    where o.id = picked_offer and o.request_id = need.id and o.status = 'pending'
  ) then
    raise exception 'That offer is unavailable for this request.' using errcode = '22023';
  end if;
  update public.learning_offers set status = case when id = picked_offer then 'accepted' else 'not_selected' end
    where request_id = need.id;
  update public.learning_requests set status = case when picked_offer is null then 'closed' else 'matched' end,
    resolved_at = now() where id = need.id;
end;
$$;

create function public.list_learning_needs() returns table (
  id uuid, created_at timestamptz, subject text, lesson_format text,
  level text, language text, preferred_time text, notes text, budget_rupees integer
) language sql stable security invoker set search_path = '' as $$
  select * from onlineoja_private.list_learning_needs();
$$;
create function public.submit_learning_offer(need_id uuid, amount integer, offer_text text)
  returns uuid language sql security invoker set search_path = '' as $$
  select onlineoja_private.submit_learning_offer(need_id, amount, offer_text);
$$;
create function public.resolve_learning_request(need_id uuid, picked_offer uuid)
  returns void language sql security invoker set search_path = '' as $$
  select onlineoja_private.resolve_learning_request(need_id, picked_offer);
$$;
create function onlineoja_private.my_learning_offers() returns table (
  id uuid, request_subject text, amount_rupees integer, proposal text, status text
) language sql stable security definer set search_path = '' as $$
  select o.id, o.request_subject, o.amount_rupees, o.proposal, o.status
  from public.learning_offers o where o.teacher_id = auth.uid() order by o.created_at desc limit 40;
$$;
create function public.my_learning_offers() returns table (
  id uuid, request_subject text, amount_rupees integer, proposal text, status text
) language sql stable security invoker set search_path = '' as $$
  select * from onlineoja_private.my_learning_offers();
$$;
revoke all on function onlineoja_private.list_learning_needs(), onlineoja_private.submit_learning_offer(uuid, integer, text),
  onlineoja_private.resolve_learning_request(uuid, uuid), onlineoja_private.my_learning_offers(),
  public.my_learning_offers(), public.list_learning_needs(),
  public.submit_learning_offer(uuid, integer, text), public.resolve_learning_request(uuid, uuid) from public, anon;
grant execute on function onlineoja_private.list_learning_needs(), onlineoja_private.submit_learning_offer(uuid, integer, text),
  onlineoja_private.resolve_learning_request(uuid, uuid), onlineoja_private.my_learning_offers(),
  public.my_learning_offers(), public.list_learning_needs(),
  public.submit_learning_offer(uuid, integer, text), public.resolve_learning_request(uuid, uuid) to authenticated;
