create table onlineoja_private.teacher_room_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id),
  starts_at timestamptz not null,
  capacity smallint not null check(capacity between 1 and 10),
  created_at timestamptz not null default now(),
  session_id uuid unique references public.pilot_sessions(id),
  unique(teacher_id,starts_at)
);
alter table onlineoja_private.teacher_room_requests enable row level security;
revoke all on onlineoja_private.teacher_room_requests from public,anon,authenticated;

create function onlineoja_private.prepare_teacher_room(actor uuid,class_start timestamptz,seat_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  profile_key text := 't-' || md5(actor::text);
  pending onlineoja_private.teacher_room_requests%rowtype;
begin
  if not exists(select 1 from public.teacher_public_profiles where slug=profile_key)
    or not exists(select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null)
    or not exists(select 1 from public.teacher_profile_submissions where user_id=actor and status='approved') then
    return jsonb_build_object('status','forbidden');
  end if;
  if class_start is null or seat_limit is null or seat_limit not between 1 and 10 then
    return jsonb_build_object('status','invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  select * into pending from onlineoja_private.teacher_room_requests
    where teacher_id=actor and starts_at=class_start;
  if found and pending.session_id is not null then
    if pending.capacity=seat_limit and exists (
      select 1 from public.pilot_sessions s where s.id=pending.session_id and s.cancelled_at is null
    ) then return jsonb_build_object('status','scheduled','class_id',pending.session_id); end if;
    return jsonb_build_object('status','overlap');
  end if;
  if class_start < now()+interval '30 minutes' or class_start > now()+interval '90 days' then
    return jsonb_build_object('status','invalid');
  end if;
  if exists (select 1 from public.pilot_sessions s where s.teacher_slug=profile_key and s.cancelled_at is null
    and s.starts_at < class_start+interval '1 hour' and s.ends_at > class_start) then
    return jsonb_build_object('status','overlap');
  end if;
  if exists (select 1 from onlineoja_private.teacher_room_requests r where r.teacher_id=actor
    and r.session_id is null and r.created_at > now()-interval '10 minutes'
    and r.starts_at<>class_start and r.starts_at < class_start+interval '1 hour' and r.starts_at+interval '1 hour' > class_start) then
    return jsonb_build_object('status','overlap');
  end if;
  if pending.id is not null and pending.capacity<>seat_limit then
    return jsonb_build_object('status','different_capacity','capacity',pending.capacity);
  end if;
  if pending.id is null then
    insert into onlineoja_private.teacher_room_requests(teacher_id,starts_at,capacity) values(actor,class_start,seat_limit)
      returning * into pending;
  else
    update onlineoja_private.teacher_room_requests set created_at=now() where id=pending.id;
  end if;
  return jsonb_build_object('status','prepare','request_id',pending.id,'capacity',pending.capacity);
end;
$$;

create function onlineoja_private.finish_teacher_room(actor uuid,request_id uuid,verified_room text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  profile_key text := 't-' || md5(actor::text);
  pending onlineoja_private.teacher_room_requests%rowtype;
  subject text;
  class_id uuid;
  class_end timestamptz;
begin
  if actor is null or verified_room is null or verified_room !~ '^[a-f0-9]{24}$' then
    raise exception 'Verified 100ms room required.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  select * into pending from onlineoja_private.teacher_room_requests where id=request_id and teacher_id=actor for update;
  if not found then raise exception 'Scheduling request unavailable.' using errcode='42501'; end if;
  if pending.session_id is not null then
    if exists (select 1 from onlineoja_private.pilot_room_assignments a where a.session_id=pending.session_id and a.room_id=verified_room)
      then return pending.session_id; end if;
    raise exception 'Provider room differs from the published class.' using errcode='23505';
  end if;
  select p.profile->>'subject' into subject from public.teacher_public_profiles p where p.slug=profile_key
    and exists(select 1 from public.teacher_profile_submissions where user_id=actor and status='approved')
    and exists(select 1 from auth.users where id=actor and email_confirmed_at is not null);
  if not found or pending.created_at < now()-interval '10 minutes' or pending.starts_at < now()+interval '20 minutes' then
    raise exception 'This scheduling request has expired.' using errcode='22023';
  end if;
  class_end := pending.starts_at+interval '1 hour';
  if exists (select 1 from public.pilot_sessions s where s.teacher_slug=profile_key and s.cancelled_at is null
    and s.starts_at < class_end and s.ends_at > pending.starts_at) then
    raise exception 'The teacher already has a class during that time.' using errcode='23505';
  end if;
  insert into public.pilot_sessions(teacher_slug,title,starts_at,ends_at,capacity)
    values(profile_key,subject,pending.starts_at,class_end,pending.capacity) returning id into class_id;
  insert into onlineoja_private.pilot_room_assignments(session_id,teacher_id,room_id) values(class_id,actor,verified_room);
  insert into public.classroom_memberships(session_id,user_id,room_id,room_role,opens_at,closes_at)
    values(class_id,actor,verified_room,'teacher',pending.starts_at-interval '15 minutes',class_end+interval '10 minutes');
  update onlineoja_private.teacher_room_requests set session_id=class_id where id=pending.id;
  return class_id;
end;
$$;

create function public.prepare_teacher_room(actor uuid,class_start timestamptz,seat_limit integer) returns jsonb
language sql set search_path = '' as $$ select onlineoja_private.prepare_teacher_room(actor,class_start,seat_limit); $$;
create function public.finish_teacher_room(actor uuid,request_id uuid,verified_room text) returns uuid
language sql set search_path = '' as $$ select onlineoja_private.finish_teacher_room(actor,request_id,verified_room); $$;
revoke all on function public.prepare_teacher_room(uuid,timestamptz,integer),onlineoja_private.prepare_teacher_room(uuid,timestamptz,integer),
  public.finish_teacher_room(uuid,uuid,text),onlineoja_private.finish_teacher_room(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.prepare_teacher_room(uuid,timestamptz,integer),onlineoja_private.prepare_teacher_room(uuid,timestamptz,integer),
  public.finish_teacher_room(uuid,uuid,text),onlineoja_private.finish_teacher_room(uuid,uuid,text) to service_role;
