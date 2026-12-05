create table public.pilot_sessions (
  id uuid primary key default gen_random_uuid(),
  teacher_slug text not null references public.teacher_public_profiles(slug),
  title text not null check (length(title) between 1 and 120),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  capacity integer not null check (capacity between 1 and 10)
);
create index pilot_sessions_teacher_start_idx on public.pilot_sessions(teacher_slug, starts_at);
create index pilot_sessions_start_idx on public.pilot_sessions(starts_at);

create table onlineoja_private.pilot_room_assignments (
  session_id uuid primary key references public.pilot_sessions(id),
  teacher_id uuid not null references auth.users(id),
  room_id text not null unique check (room_id ~ '^[a-zA-Z0-9_-]{6,100}$')
);

create table onlineoja_private.pilot_learner_links (
  request_id uuid primary key,
  staff_id uuid not null references auth.users(id),
  guardian_id uuid not null references auth.users(id),
  learner_id uuid not null references public.learners(id),
  linked_at timestamptz not null default now()
);

create table public.pilot_bookings (
  session_id uuid not null references public.pilot_sessions(id),
  learner_id uuid not null references public.learners(id),
  guardian_id uuid not null references auth.users(id),
  attendee_id uuid not null references auth.users(id),
  booked_at timestamptz not null default now(),
  primary key (session_id, learner_id),
  unique (session_id, attendee_id)
);
create index pilot_bookings_guardian_idx on public.pilot_bookings(guardian_id, session_id);

alter table public.pilot_sessions enable row level security;
alter table public.pilot_bookings enable row level security;
revoke all on public.pilot_sessions, public.pilot_bookings from public, anon, authenticated;
grant select on public.pilot_sessions to anon, authenticated;
grant select on public.pilot_bookings to authenticated;
create policy "Free pilot schedule is public" on public.pilot_sessions
  for select to anon, authenticated using (true);
create policy "Guardian can see their own reservations" on public.pilot_bookings
  for select to authenticated using (guardian_id = (select auth.uid()));

create function onlineoja_private.link_pilot_learner(
  request_key uuid, guardian_email text, learner_name text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  staff_member uuid := auth.uid();
  guardian_account uuid;
  learner_record uuid;
  existing onlineoja_private.pilot_learner_links%rowtype;
begin
  if staff_member is null or not exists (
    select 1 from public.teacher_profile_reviewers where user_id = staff_member
  ) then
    raise exception 'Only assigned staff can link pilot learners.' using errcode = '42501';
  end if;
  if request_key is null or length(trim(coalesce(learner_name, ''))) not between 1 and 120
    or length(trim(coalesce(guardian_email, ''))) not between 3 and 254 then
    raise exception 'Enter the invited guardian email and a learner display name.' using errcode = '22023';
  end if;
  select id into guardian_account from auth.users where lower(email) = lower(trim(guardian_email))
    and email_confirmed_at is not null;
  if not found then
    raise exception 'The guardian must accept their invitation first.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(request_key::text, 1));
  select * into existing from onlineoja_private.pilot_learner_links where request_id = request_key;
  if found then
    if existing.staff_id <> staff_member or existing.guardian_id <> guardian_account
      or not exists (select 1 from public.learners where id = existing.learner_id and display_name = trim(learner_name)) then
      raise exception 'This linking request was already used with different details.' using errcode = '23505';
    end if;
    return existing.learner_id;
  end if;
  insert into public.learners (display_name) values (trim(learner_name)) returning id into learner_record;
  insert into public.learner_access (learner_id, user_id, role) values (learner_record, guardian_account, 'guardian');
  insert into onlineoja_private.pilot_learner_links (request_id, staff_id, guardian_id, learner_id)
    values (request_key, staff_member, guardian_account, learner_record);
  return learner_record;
end;
$$;
revoke all on function onlineoja_private.link_pilot_learner(uuid, text, text) from public;
grant execute on function onlineoja_private.link_pilot_learner(uuid, text, text) to authenticated;

create function onlineoja_private.schedule_pilot_class(
  profile_slug text, class_start timestamptz, seat_limit integer, provider_room_id text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  staff_id uuid := auth.uid();
  approved_teacher uuid;
  class_title text;
  class_end timestamptz := class_start + interval '1 hour';
  class_id uuid;
begin
  if staff_id is null or not exists (
    select 1 from public.teacher_profile_reviewers where user_id = staff_id
  ) then
    raise exception 'Only assigned staff can schedule pilot classes.' using errcode = '42501';
  end if;
  if class_start is null or class_start < now() + interval '10 minutes'
    or class_start > now() + interval '90 days'
    or seat_limit is null or seat_limit not between 1 and 10
    or provider_room_id is null or provider_room_id !~ '^[a-zA-Z0-9_-]{6,100}$' then
    raise exception 'Provide a future start time, room ID, and 1 to 10 seats.' using errcode = '22023';
  end if;
  select s.user_id, p.profile->>'subject' into approved_teacher, class_title
    from public.teacher_public_profiles p
    join public.teacher_profile_submissions s
      on p.slug = 't-' || md5(s.user_id::text) and s.status = 'approved'
    where p.slug = profile_slug
    order by s.reviewed_at desc limit 1;
  if not found then
    raise exception 'Choose an approved teacher.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(approved_teacher::text, 0));
  if exists (
    select 1 from public.pilot_sessions
    where teacher_slug = profile_slug and starts_at < class_end and ends_at > class_start
  ) then
    raise exception 'The teacher already has a class during that time.' using errcode = '22023';
  end if;
  insert into public.pilot_sessions (teacher_slug, title, starts_at, ends_at, capacity)
    values (profile_slug, class_title, class_start, class_end, seat_limit) returning id into class_id;
  insert into onlineoja_private.pilot_room_assignments (session_id, teacher_id, room_id)
    values (class_id, approved_teacher, provider_room_id);
  insert into public.classroom_memberships (session_id, user_id, room_id, room_role, opens_at, closes_at)
    values (class_id, approved_teacher, provider_room_id, 'teacher',
      class_start - interval '15 minutes', class_end + interval '10 minutes');
  return class_id;
end;
$$;
revoke all on function onlineoja_private.schedule_pilot_class(text, timestamptz, integer, text) from public;
grant execute on function onlineoja_private.schedule_pilot_class(text, timestamptz, integer, text) to authenticated;

create function onlineoja_private.reserve_pilot_seat(
  class_id uuid, learner uuid, attendee uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  guardian uuid := auth.uid();
  target public.pilot_sessions%rowtype;
  room onlineoja_private.pilot_room_assignments%rowtype;
  previous public.pilot_bookings%rowtype;
begin
  if guardian is null or not exists (
    select 1 from public.learner_access
    where learner_id = learner and user_id = guardian and role = 'guardian'
  ) then
    raise exception 'Only a linked guardian can reserve for this learner.' using errcode = '42501';
  end if;
  if attendee is null or (attendee <> guardian and not exists (
    select 1 from public.learner_access
    where learner_id = learner and user_id = attendee and role = 'student'
  )) then
    raise exception 'Choose the guardian account or a linked student account.' using errcode = '42501';
  end if;
  select * into target from public.pilot_sessions where id = class_id for update;
  if not found then
    raise exception 'This class is unavailable.' using errcode = '22023';
  end if;
  select * into previous from public.pilot_bookings where session_id = class_id and learner_id = learner;
  if found then
    if previous.guardian_id = guardian and previous.attendee_id = attendee then
      return class_id;
    end if;
    raise exception 'This learner already has a reservation for this class.' using errcode = '23505';
  end if;
  if target.starts_at <= now() then
    raise exception 'Reservations have closed for this class.' using errcode = '22023';
  end if;
  select * into strict room from onlineoja_private.pilot_room_assignments where session_id = class_id;
  if attendee = room.teacher_id or exists (
    select 1 from public.pilot_bookings where session_id = class_id and attendee_id = attendee
  ) then
    raise exception 'This account already has access to this class.' using errcode = '23505';
  end if;
  if (select count(*) from public.pilot_bookings where session_id = class_id) >= target.capacity then
    raise exception 'This class is full.' using errcode = '22023';
  end if;
  insert into public.pilot_bookings (session_id, learner_id, guardian_id, attendee_id)
    values (class_id, learner, guardian, attendee);
  insert into public.classroom_memberships (session_id, user_id, room_id, room_role, opens_at, closes_at)
    values (class_id, attendee, room.room_id, 'listener',
      target.starts_at - interval '15 minutes', target.ends_at + interval '10 minutes');
  insert into public.learner_access (learner_id, user_id, role) values (learner, room.teacher_id, 'teacher')
    on conflict do nothing;
  return class_id;
end;
$$;
revoke all on function onlineoja_private.reserve_pilot_seat(uuid, uuid, uuid) from public;
grant execute on function onlineoja_private.reserve_pilot_seat(uuid, uuid, uuid) to authenticated;

create function public.schedule_pilot_class(profile_slug text, class_start timestamptz, seat_limit integer, provider_room_id text)
  returns uuid language sql security invoker set search_path = '' as $$
  select onlineoja_private.schedule_pilot_class(profile_slug, class_start, seat_limit, provider_room_id);
$$;
create function public.reserve_pilot_seat(class_id uuid, learner uuid, attendee uuid)
  returns uuid language sql security invoker set search_path = '' as $$
  select onlineoja_private.reserve_pilot_seat(class_id, learner, attendee);
$$;
create function public.link_pilot_learner(request_key uuid, guardian_email text, learner_name text)
  returns uuid language sql security invoker set search_path = '' as $$
  select onlineoja_private.link_pilot_learner(request_key, guardian_email, learner_name);
$$;
revoke all on function public.schedule_pilot_class(text, timestamptz, integer, text),
  public.reserve_pilot_seat(uuid, uuid, uuid), public.link_pilot_learner(uuid, text, text) from public, anon;
grant execute on function public.schedule_pilot_class(text, timestamptz, integer, text),
  public.reserve_pilot_seat(uuid, uuid, uuid), public.link_pilot_learner(uuid, text, text) to authenticated;
