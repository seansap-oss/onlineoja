alter table public.pilot_sessions add column cancelled_at timestamptz;

create table onlineoja_private.matched_pilot_classes (
  session_id uuid primary key references public.pilot_sessions(id),
  request_id uuid not null references public.learning_requests(id),
  cancelled_at timestamptz
);
create unique index matched_pilot_one_active_idx on onlineoja_private.matched_pilot_classes(request_id)
  where cancelled_at is null;

create table onlineoja_private.pilot_cancellations (
  session_id uuid primary key references public.pilot_sessions(id),
  cancelled_by uuid not null references auth.users(id),
  cancelled_at timestamptz not null,
  reason text not null check (length(reason) between 3 and 400)
);

create function onlineoja_private.can_view_pilot_class(class_id uuid)
  returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pilot_sessions s where s.id = class_id and (
      exists (select 1 from public.teacher_profile_reviewers where user_id = auth.uid())
      or exists (select 1 from public.pilot_bookings b where b.session_id = s.id and b.guardian_id = auth.uid())
      or exists (select 1 from onlineoja_private.pilot_room_assignments a where a.session_id = s.id and a.teacher_id = auth.uid())
      or (s.cancelled_at is null and not exists (select 1 from onlineoja_private.matched_pilot_classes m where m.session_id = s.id))
      or (s.cancelled_at is null and exists (
        select 1 from onlineoja_private.matched_pilot_classes m
        join public.learning_requests r on r.id = m.request_id
        where m.session_id = s.id and r.guardian_id = auth.uid()
      ))
    )
  );
$$;
revoke all on function onlineoja_private.can_view_pilot_class(uuid) from public;
grant usage on schema onlineoja_private to anon;
grant execute on function onlineoja_private.can_view_pilot_class(uuid) to anon, authenticated;
drop policy "Free pilot schedule is public" on public.pilot_sessions;
create policy "Pilot schedules show only to their audience" on public.pilot_sessions
  for select to anon, authenticated using (onlineoja_private.can_view_pilot_class(id));

create function onlineoja_private.require_pilot_staff() returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare staff uuid := auth.uid();
begin
  if staff is null or not exists (select 1 from public.teacher_profile_reviewers where user_id = staff) then
    raise exception 'Staff access is required.' using errcode = '42501';
  end if;
  return staff;
end;
$$;
revoke all on function onlineoja_private.require_pilot_staff() from public;

create function onlineoja_private.list_pilot_matches() returns table (
  request_id uuid, subject text, teacher_slug text, teacher_name text, lesson_format text, amount_rupees integer
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform onlineoja_private.require_pilot_staff();
  return query select r.id, r.subject, o.teacher_slug, o.teacher_name, r.lesson_format, o.amount_rupees
    from public.learning_requests r join public.learning_offers o on o.request_id = r.id and o.status = 'accepted'
    where r.status = 'matched' and not exists (
      select 1 from onlineoja_private.matched_pilot_classes m where m.request_id = r.id and m.cancelled_at is null
    )
    order by r.resolved_at desc limit 40;
end;
$$;

create function onlineoja_private.schedule_matched_pilot_class(
  need_id uuid, class_start timestamptz, provider_room_id text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  matched_teacher text;
  class_id uuid;
begin
  perform onlineoja_private.require_pilot_staff();
  perform 1 from public.learning_requests where id = need_id and status = 'matched' for update;
  if not found or exists (select 1 from onlineoja_private.matched_pilot_classes where request_id = need_id and cancelled_at is null) then
    raise exception 'The match has already been scheduled or is unavailable.' using errcode = '22023';
  end if;
  select teacher_slug into strict matched_teacher from public.learning_offers where request_id = need_id and status = 'accepted';
  class_id := onlineoja_private.schedule_pilot_class(matched_teacher, class_start, 1, provider_room_id);
  insert into onlineoja_private.matched_pilot_classes(session_id, request_id) values (class_id, need_id);
  return class_id;
end;
$$;

create function onlineoja_private.reserve_available_pilot_seat(class_id uuid, learner uuid, attendee uuid)
  returns uuid language plpgsql security definer set search_path = '' as $$
declare target public.pilot_sessions%rowtype;
begin
  select * into target from public.pilot_sessions where id = class_id for update;
  if not found or target.cancelled_at is not null then
    raise exception 'This class is unavailable.' using errcode = '22023';
  end if;
  if exists (
    select 1 from onlineoja_private.matched_pilot_classes m join public.learning_requests r on r.id = m.request_id
    where m.session_id = class_id and r.guardian_id is distinct from auth.uid()
  ) then
    raise exception 'This class is reserved for the matched family.' using errcode = '42501';
  end if;
  return onlineoja_private.reserve_pilot_seat(class_id, learner, attendee);
end;
$$;
revoke execute on function onlineoja_private.reserve_pilot_seat(uuid, uuid, uuid) from authenticated;

create function onlineoja_private.list_staff_pilot_classes() returns table (
  id uuid, title text, starts_at timestamptz, capacity integer, reserved bigint, cancelled_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform onlineoja_private.require_pilot_staff();
  return query select s.id, s.title, s.starts_at, s.capacity,
    (select count(*) from public.pilot_bookings b where b.session_id = s.id), s.cancelled_at
    from public.pilot_sessions s where s.starts_at >= now() - interval '7 days'
    order by s.starts_at asc limit 60;
end;
$$;

create function onlineoja_private.cancel_pilot_class(class_id uuid, cancellation_reason text)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  staff uuid := onlineoja_private.require_pilot_staff();
  target public.pilot_sessions%rowtype;
begin
  if length(trim(coalesce(cancellation_reason, ''))) not between 3 and 400 then
    raise exception 'Enter a short internal cancellation reason.' using errcode = '22023';
  end if;
  select * into target from public.pilot_sessions where id = class_id for update;
  if not found then raise exception 'Class not found.' using errcode = '22023'; end if;
  if target.cancelled_at is not null then return; end if;
  if target.starts_at - interval '15 minutes' <= now() then
    raise exception 'Use classroom support once the room has opened.' using errcode = '22023';
  end if;
  update public.pilot_sessions set cancelled_at = now() where id = class_id;
  update onlineoja_private.matched_pilot_classes set cancelled_at = now() where session_id = class_id;
  insert into onlineoja_private.pilot_cancellations values (class_id, staff, now(), trim(cancellation_reason));
  delete from public.classroom_memberships where session_id = class_id;
end;
$$;

create function public.list_pilot_matches() returns table (
  request_id uuid, subject text, teacher_slug text, teacher_name text, lesson_format text, amount_rupees integer
) language sql stable security invoker set search_path = '' as $$ select * from onlineoja_private.list_pilot_matches(); $$;
create function public.schedule_matched_pilot_class(need_id uuid, class_start timestamptz, provider_room_id text)
  returns uuid language sql security invoker set search_path = '' as $$
  select onlineoja_private.schedule_matched_pilot_class(need_id, class_start, provider_room_id);
$$;
create or replace function public.reserve_pilot_seat(class_id uuid, learner uuid, attendee uuid)
  returns uuid language sql security invoker set search_path = '' as $$
  select onlineoja_private.reserve_available_pilot_seat(class_id, learner, attendee);
$$;
create function public.list_staff_pilot_classes() returns table (
  id uuid, title text, starts_at timestamptz, capacity integer, reserved bigint, cancelled_at timestamptz
) language sql stable security invoker set search_path = '' as $$ select * from onlineoja_private.list_staff_pilot_classes(); $$;
create function public.cancel_pilot_class(class_id uuid, cancellation_reason text)
  returns void language sql security invoker set search_path = '' as $$
  select onlineoja_private.cancel_pilot_class(class_id, cancellation_reason);
$$;
create function onlineoja_private.matched_class_for_guardian(need_id uuid) returns uuid
  language sql stable security definer set search_path = '' as $$
  select m.session_id from onlineoja_private.matched_pilot_classes m
    join public.learning_requests r on r.id = m.request_id
    where m.request_id = need_id and m.cancelled_at is null and r.guardian_id = auth.uid();
$$;
create function public.matched_class_for_guardian(need_id uuid) returns uuid
  language sql stable security invoker set search_path = '' as $$
  select onlineoja_private.matched_class_for_guardian(need_id);
$$;
revoke all on function onlineoja_private.list_pilot_matches(),
  onlineoja_private.schedule_matched_pilot_class(uuid, timestamptz, text),
  onlineoja_private.reserve_available_pilot_seat(uuid, uuid, uuid),
  onlineoja_private.list_staff_pilot_classes(), onlineoja_private.cancel_pilot_class(uuid, text),
  public.list_pilot_matches(), public.schedule_matched_pilot_class(uuid, timestamptz, text),
  public.list_staff_pilot_classes(), public.cancel_pilot_class(uuid, text),
  onlineoja_private.matched_class_for_guardian(uuid), public.matched_class_for_guardian(uuid) from public, anon;
grant execute on function onlineoja_private.list_pilot_matches(),
  onlineoja_private.schedule_matched_pilot_class(uuid, timestamptz, text),
  onlineoja_private.reserve_available_pilot_seat(uuid, uuid, uuid),
  onlineoja_private.list_staff_pilot_classes(), onlineoja_private.cancel_pilot_class(uuid, text),
  public.list_pilot_matches(), public.schedule_matched_pilot_class(uuid, timestamptz, text),
  public.list_staff_pilot_classes(), public.cancel_pilot_class(uuid, text),
  onlineoja_private.matched_class_for_guardian(uuid), public.matched_class_for_guardian(uuid) to authenticated;
