create table onlineoja_private.classroom_invitations (
  session_id uuid not null references public.pilot_sessions(id),
  guardian_email text not null check (length(guardian_email) between 3 and 254),
  learner_name text not null check (length(learner_name) between 1 and 60),
  invited_at timestamptz not null default clock_timestamp(),
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  primary key (session_id, guardian_email)
);

create table onlineoja_private.classroom_live_state (
  session_id uuid primary key references public.pilot_sessions(id),
  started_at timestamptz not null default clock_timestamp(),
  pdf_path text,
  pdf_page integer not null default 1 check (pdf_page between 1 and 1000)
);
revoke all on onlineoja_private.classroom_invitations,onlineoja_private.classroom_live_state from public,anon,authenticated;

create function onlineoja_private.invite_classroom_learner(class_id uuid, email text, first_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  normalized text := lower(btrim(email));
  target public.pilot_sessions%rowtype;
  previous onlineoja_private.classroom_invitations%rowtype;
begin
  select * into target from public.pilot_sessions where id=class_id for update;
  if not found or target.cancelled_at is not null or target.starts_at <= now()
    or not exists (select 1 from onlineoja_private.pilot_room_assignments where session_id=class_id and teacher_id=auth.uid())
    or exists (select 1 from onlineoja_private.matched_pilot_classes where session_id=class_id) then
    raise exception 'This class cannot accept teacher invitations.' using errcode='42501';
  end if;
  if normalized is null or length(normalized) > 254 or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or coalesce(length(btrim(first_name)),0) not between 1 and 60 then
    raise exception 'Enter the guardian email and learner first name.' using errcode='22023';
  end if;
  select * into previous from onlineoja_private.classroom_invitations where session_id=class_id and guardian_email=normalized;
  if previous.accepted_at is not null then return false; end if;
  if previous.invited_at is null
    and (select count(*) from onlineoja_private.classroom_invitations where session_id=class_id) >= 20 then
    raise exception 'This class has reached its invitation limit.' using errcode='22023';
  end if;
  insert into onlineoja_private.classroom_invitations(session_id,guardian_email,learner_name)
    values (class_id,normalized,btrim(first_name))
    on conflict (session_id,guardian_email) do update set learner_name=excluded.learner_name
    where classroom_invitations.accepted_at is null;
  if previous.invited_at > clock_timestamp() - interval '10 minutes' then return false; end if;
  update onlineoja_private.classroom_invitations set invited_at=clock_timestamp()
    where session_id=class_id and guardian_email=normalized;
  return true;
end;
$$;

create function onlineoja_private.classroom_guardian_invite(class_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select i.learner_name from onlineoja_private.classroom_invitations i
  join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null and lower(btrim(u.email))=i.guardian_email
  join public.pilot_sessions s on s.id=i.session_id
  where i.session_id=class_id and i.accepted_at is null and s.cancelled_at is null and s.starts_at > now();
$$;

create function onlineoja_private.accept_classroom_invite(class_id uuid, existing_learner uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  invite onlineoja_private.classroom_invitations%rowtype;
  target public.pilot_sessions%rowtype;
  learner uuid := existing_learner;
begin
  select * into target from public.pilot_sessions where id=class_id for update;
  if not found or target.cancelled_at is not null then
    raise exception 'This class is unavailable.' using errcode='42501';
  end if;
  select i.* into invite from onlineoja_private.classroom_invitations i
  join auth.users u on u.id=actor and u.email_confirmed_at is not null and lower(btrim(u.email))=i.guardian_email
  where i.session_id=class_id for update of i;
  if not found or (invite.accepted_by is not null and invite.accepted_by <> actor) then
    raise exception 'Sign in with the invited guardian email.' using errcode='42501';
  end if;
  if invite.accepted_at is not null then return class_id; end if;
  if target.starts_at <= now() then raise exception 'Class registration has closed.' using errcode='22023'; end if;
  if learner is null then
    insert into public.learners(display_name) values (invite.learner_name) returning id into learner;
    insert into public.learner_access(learner_id,user_id,role) values (learner,actor,'guardian');
  end if;
  perform onlineoja_private.reserve_pilot_seat(class_id,learner,actor);
  update onlineoja_private.classroom_invitations
    set accepted_at=clock_timestamp(),accepted_by=actor
    where session_id=class_id and guardian_email=invite.guardian_email;
  return class_id;
end;
$$;

create function onlineoja_private.start_classroom_lesson(class_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.pilot_sessions s
  join public.classroom_memberships m on m.session_id=s.id and m.user_id=auth.uid()
  where s.id=class_id and s.cancelled_at is null and m.room_role='teacher'
    and now() >= m.opens_at and now() < s.ends_at for update of s;
  if not found then raise exception 'Only the assigned teacher can start this class.' using errcode='42501'; end if;
  insert into onlineoja_private.classroom_live_state(session_id) values (class_id) on conflict do nothing;
end;
$$;

create function onlineoja_private.classroom_lobby() returns table (
  session_id uuid,title text,starts_at timestamptz,opens_at timestamptz,closes_at timestamptz,room_role text,
  started_at timestamptz,pdf_path text,pdf_page integer
) language sql stable security definer set search_path = '' as $$
  select m.session_id,s.title,s.starts_at,m.opens_at,m.closes_at,m.room_role,l.started_at,l.pdf_path,l.pdf_page
  from public.classroom_memberships m join public.pilot_sessions s on s.id=m.session_id
  left join onlineoja_private.classroom_live_state l on l.session_id=s.id
  where m.user_id=auth.uid() and s.cancelled_at is null and m.closes_at > now()
  order by s.starts_at limit 50;
$$;

create function onlineoja_private.share_classroom_page(class_id uuid, object_path text, page_number integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.classroom_memberships m where m.session_id=class_id and m.user_id=auth.uid()
    and m.room_role='teacher' and now() between m.opens_at and m.closes_at
  ) then raise exception 'Only the assigned teacher can share a page.' using errcode='42501'; end if;
  if coalesce(page_number,0) not between 1 and 1000
    or object_path is null or object_path !~ ('^' || class_id::text || '/[a-f0-9-]{36}\.pdf$')
    or not exists (select 1 from storage.objects where bucket_id='classroom-pdf' and name=object_path) then
    raise exception 'Choose a page from a classroom PDF.' using errcode='22023';
  end if;
  update onlineoja_private.classroom_live_state set pdf_path=object_path,pdf_page=page_number where session_id=class_id;
  if not found then raise exception 'Start class before sharing a PDF.' using errcode='22023'; end if;
end;
$$;

create function public.invite_classroom_learner(class_id uuid,email text,first_name text) returns boolean
language sql set search_path = '' as $$ select onlineoja_private.invite_classroom_learner(class_id,email,first_name); $$;
create function public.classroom_guardian_invite(class_id uuid) returns text
language sql stable set search_path = '' as $$ select onlineoja_private.classroom_guardian_invite(class_id); $$;
create function public.accept_classroom_invite(class_id uuid,existing_learner uuid default null) returns uuid
language sql set search_path = '' as $$ select onlineoja_private.accept_classroom_invite(class_id,existing_learner); $$;
create function public.start_classroom_lesson(class_id uuid) returns void
language sql set search_path = '' as $$ select onlineoja_private.start_classroom_lesson(class_id); $$;
create function public.classroom_lobby() returns table (
  session_id uuid,title text,starts_at timestamptz,opens_at timestamptz,closes_at timestamptz,room_role text,
  started_at timestamptz,pdf_path text,pdf_page integer
) language sql stable set search_path = '' as $$ select * from onlineoja_private.classroom_lobby(); $$;
create function public.share_classroom_page(class_id uuid,object_path text,page_number integer) returns void
language sql set search_path = '' as $$ select onlineoja_private.share_classroom_page(class_id,object_path,page_number); $$;

revoke all on function
  onlineoja_private.invite_classroom_learner(uuid,text,text),public.invite_classroom_learner(uuid,text,text),
  onlineoja_private.classroom_guardian_invite(uuid),public.classroom_guardian_invite(uuid),
  onlineoja_private.accept_classroom_invite(uuid,uuid),public.accept_classroom_invite(uuid,uuid),
  onlineoja_private.start_classroom_lesson(uuid),public.start_classroom_lesson(uuid),
  onlineoja_private.classroom_lobby(),public.classroom_lobby(),
  onlineoja_private.share_classroom_page(uuid,text,integer),public.share_classroom_page(uuid,text,integer)
from public,anon;
grant execute on function
  onlineoja_private.invite_classroom_learner(uuid,text,text),public.invite_classroom_learner(uuid,text,text),
  onlineoja_private.classroom_guardian_invite(uuid),public.classroom_guardian_invite(uuid),
  onlineoja_private.accept_classroom_invite(uuid,uuid),public.accept_classroom_invite(uuid,uuid),
  onlineoja_private.start_classroom_lesson(uuid),public.start_classroom_lesson(uuid),
  onlineoja_private.classroom_lobby(),public.classroom_lobby(),
  onlineoja_private.share_classroom_page(uuid,text,integer),public.share_classroom_page(uuid,text,integer)
to authenticated;

create table onlineoja_private.classroom_push_devices (
  endpoint text primary key check (length(endpoint) between 1 and 2048),
  account_id uuid not null references auth.users(id) on delete cascade,
  keys jsonb not null,
  updated_at timestamptz not null default now()
);
create index classroom_push_devices_account_idx on onlineoja_private.classroom_push_devices(account_id,updated_at desc);

create table onlineoja_private.classroom_push_deliveries (
  session_id uuid not null references public.pilot_sessions(id),
  endpoint text not null references onlineoja_private.classroom_push_devices(endpoint) on delete cascade,
  primary key(session_id,endpoint)
);
revoke all on onlineoja_private.classroom_push_devices,onlineoja_private.classroom_push_deliveries from public,anon,authenticated;

create function onlineoja_private.set_classroom_push_device(actor uuid, device_endpoint text, device_keys jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 5));
  if device_keys is null then
    delete from onlineoja_private.classroom_push_devices where account_id=actor and endpoint=device_endpoint;
    return;
  end if;
  insert into onlineoja_private.classroom_push_devices(endpoint,account_id,keys)
    values (device_endpoint,actor,device_keys)
    on conflict (endpoint) do update set keys=excluded.keys,updated_at=clock_timestamp()
      where classroom_push_devices.account_id=actor;
  if not found then raise exception 'Set up a fresh notification subscription.' using errcode='42501'; end if;
  delete from onlineoja_private.classroom_push_devices
    where endpoint in (
      select endpoint from onlineoja_private.classroom_push_devices where account_id=actor
      order by updated_at desc,endpoint offset 3
    );
end;
$$;

create function onlineoja_private.claim_classroom_push(class_id uuid, actor uuid)
returns table(endpoint text,keys jsonb) language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.pilot_sessions s join onlineoja_private.classroom_live_state l on l.session_id=s.id
    join public.classroom_memberships m on m.session_id=s.id and m.room_role='teacher'
    where s.id=class_id and s.cancelled_at is null and m.user_id=actor and m.closes_at > now()
      and l.started_at >= now() - interval '2 minutes'
  ) then return; end if;
  return query with claimed as (
    insert into onlineoja_private.classroom_push_deliveries(session_id,endpoint)
    select class_id,d.endpoint from onlineoja_private.classroom_push_devices d
    join public.classroom_memberships m on m.user_id=d.account_id
      and m.session_id=class_id and m.room_role<>'teacher' and m.closes_at > now()
    on conflict do nothing returning classroom_push_deliveries.endpoint
  )
  select d.endpoint,d.keys from onlineoja_private.classroom_push_devices d join claimed c on c.endpoint=d.endpoint;
end;
$$;

create function public.set_classroom_push_device(actor uuid, device_endpoint text, device_keys jsonb)
returns void language sql set search_path = '' as $$
  select onlineoja_private.set_classroom_push_device(actor,device_endpoint,device_keys);
$$;
create function public.claim_classroom_push(class_id uuid,actor uuid)
returns table(endpoint text,keys jsonb) language sql set search_path = '' as $$
  select * from onlineoja_private.claim_classroom_push(class_id,actor);
$$;
revoke all on function public.set_classroom_push_device(uuid,text,jsonb),
  onlineoja_private.set_classroom_push_device(uuid,text,jsonb),public.claim_classroom_push(uuid,uuid),
  onlineoja_private.claim_classroom_push(uuid,uuid) from public,anon,authenticated;
grant execute on function public.set_classroom_push_device(uuid,text,jsonb),
  onlineoja_private.set_classroom_push_device(uuid,text,jsonb),public.claim_classroom_push(uuid,uuid),
  onlineoja_private.claim_classroom_push(uuid,uuid) to service_role;
