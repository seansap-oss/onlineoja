create table onlineoja_private.replay_consents (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.pilot_sessions(id),
  user_id uuid not null references auth.users(id),
  accepted boolean not null,
  decided_at timestamptz not null default clock_timestamp()
);
create index replay_consents_class_user_idx on onlineoja_private.replay_consents(session_id, user_id, decided_at desc, id desc);

create table onlineoja_private.published_replays (
  session_id uuid primary key references public.pilot_sessions(id),
  provider_asset_id text not null unique check (provider_asset_id ~ '^[a-f0-9]{24}$'),
  provider_recording_id text not null unique check (provider_recording_id ~ '^[a-f0-9]{24}$'),
  recording_started_at timestamptz not null,
  recording_stopped_at timestamptz not null check (recording_stopped_at > recording_started_at),
  published_by uuid not null references auth.users(id),
  published_at timestamptz not null default now(),
  expires_at timestamptz not null,
  withdrawn_at timestamptz,
  withdrawn_by uuid references auth.users(id)
);

create function onlineoja_private.replay_consent_complete(class_id uuid, recording_start timestamptz)
  returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pilot_bookings where session_id=class_id)
    and exists (select 1 from onlineoja_private.pilot_room_assignments where session_id=class_id)
    and not exists (
      select 1 from (
        select a.teacher_id as user_id from onlineoja_private.pilot_room_assignments a where a.session_id=class_id
        union
        select b.guardian_id from public.pilot_bookings b where b.session_id=class_id
      ) required
      where (
        select c.accepted from onlineoja_private.replay_consents c
        where c.session_id=class_id and c.user_id=required.user_id and c.decided_at <= recording_start
        order by c.decided_at desc,c.id desc limit 1
      ) is distinct from true or exists (
        select 1 from onlineoja_private.replay_consents c
        where c.session_id=class_id and c.user_id=required.user_id and c.decided_at > recording_start and not c.accepted
      )
    );
$$;
revoke all on function onlineoja_private.replay_consent_complete(uuid,timestamptz) from public;

create function onlineoja_private.set_replay_consent(class_id uuid, decision boolean)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target public.pilot_sessions%rowtype;
  previous boolean;
begin
  select * into target from public.pilot_sessions where id=class_id for update;
  if not found or target.cancelled_at is not null or actor is null or decision is null or not (
    exists (select 1 from onlineoja_private.pilot_room_assignments where session_id=class_id and teacher_id=actor)
    or exists (
      select 1 from public.pilot_bookings b join public.learner_access a on a.learner_id=b.learner_id
      where b.session_id=class_id and b.guardian_id=actor and a.user_id=actor and a.role='guardian'
    )
  ) then raise exception 'This consent decision is unavailable for your account.' using errcode = '42501'; end if;
  select accepted into previous from onlineoja_private.replay_consents
    where session_id=class_id and user_id=actor order by decided_at desc,id desc limit 1;
  if previous is not distinct from decision then return; end if;
  if decision and target.starts_at <= clock_timestamp() then
    raise exception 'Recording permission must be given before the class begins.' using errcode = '22023';
  end if;
  insert into onlineoja_private.replay_consents(session_id,user_id,accepted) values (class_id,actor,decision);
  if not decision then
    update onlineoja_private.published_replays set withdrawn_at=now(),withdrawn_by=actor
      where session_id=class_id and withdrawn_at is null;
  end if;
end;
$$;

create function onlineoja_private.list_replay_lessons() returns table (
  id uuid, title text, starts_at timestamptz, ends_at timestamptz, can_decide boolean,
  consent boolean, replay_available boolean, expires_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select s.id,s.title,s.starts_at,s.ends_at,(
    a.teacher_id=auth.uid() or exists (
      select 1 from public.pilot_bookings b join public.learner_access x on x.learner_id=b.learner_id
      where b.session_id=s.id and b.guardian_id=auth.uid() and x.user_id=auth.uid() and x.role='guardian'
    )
  ),(select c.accepted from onlineoja_private.replay_consents c where c.session_id=s.id and c.user_id=auth.uid()
       order by c.decided_at desc,c.id desc limit 1),
  coalesce(r.withdrawn_at is null and r.expires_at > now()
    and onlineoja_private.replay_consent_complete(s.id,r.recording_started_at),false),r.expires_at
  from public.pilot_sessions s join onlineoja_private.pilot_room_assignments a on a.session_id=s.id
  left join onlineoja_private.published_replays r on r.session_id=s.id
  where s.cancelled_at is null and (
    a.teacher_id=auth.uid() or exists (
      select 1 from public.pilot_bookings b join public.learner_access x on x.learner_id=b.learner_id
      where b.session_id=s.id and x.user_id=auth.uid()
       and ((b.guardian_id=auth.uid() and x.role='guardian') or (b.attendee_id=auth.uid() and x.role='student'))
    )
  ) order by s.starts_at desc limit 40;
$$;

create function onlineoja_private.list_replay_candidates() returns table (
  id uuid, title text, starts_at timestamptz, consent_ready boolean, replay_status text
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform onlineoja_private.require_pilot_staff();
  return query select s.id,s.title,s.starts_at,onlineoja_private.replay_consent_complete(s.id,s.starts_at),
    case when r.withdrawn_at is not null then 'withdrawn'
      when r.expires_at <= now() then 'expired' when r.session_id is not null then 'published' else 'unpublished' end
    from public.pilot_sessions s left join onlineoja_private.published_replays r on r.session_id=s.id
    where s.cancelled_at is null and s.ends_at <= now() and s.ends_at >= now() - interval '15 days'
    order by s.starts_at desc limit 40;
end;
$$;

create function onlineoja_private.replay_import_target(class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform onlineoja_private.require_pilot_staff();
  select jsonb_build_object('room_id',a.room_id,'teacher_id',a.teacher_id,'starts_at',s.starts_at,'ends_at',s.ends_at,
    'allowed_users',array(
      select a.teacher_id union select b.attendee_id from public.pilot_bookings b where b.session_id=s.id
    ))
    into result from public.pilot_sessions s join onlineoja_private.pilot_room_assignments a on a.session_id=s.id
    where s.id=class_id and s.cancelled_at is null and s.ends_at <= now()
      and onlineoja_private.replay_consent_complete(s.id,s.starts_at);
  return result;
end;
$$;

create function onlineoja_private.publish_verified_replay(
  class_id uuid, asset_id text, recording_id text, recording_start timestamptz, recording_stop timestamptz, staff_id uuid
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  target public.pilot_sessions%rowtype;
  prior onlineoja_private.published_replays%rowtype;
  expires timestamptz := recording_stop + interval '7 days';
begin
  select * into target from public.pilot_sessions where id=class_id for update;
  if not found or target.cancelled_at is not null or target.ends_at > now()
    or not exists (select 1 from public.teacher_profile_reviewers where user_id=staff_id)
    or recording_start is null or recording_stop is null or recording_start < target.starts_at
    or recording_start >= target.ends_at or recording_stop > target.ends_at + interval '10 minutes'
    or recording_stop <= recording_start or recording_stop > now() or expires <= now()
    or not onlineoja_private.replay_consent_complete(class_id,recording_start) then
    raise exception 'Completed and consented recording required.' using errcode = '42501';
  end if;
  select * into prior from onlineoja_private.published_replays where session_id=class_id;
  if found then
    if prior.provider_asset_id = asset_id and prior.provider_recording_id = recording_id and prior.withdrawn_at is null then
      return prior.expires_at;
    end if;
    raise exception 'This class already has a replay record.' using errcode = '23505';
  end if;
  insert into onlineoja_private.published_replays (
    session_id,provider_asset_id,provider_recording_id,recording_started_at,recording_stopped_at,published_by,expires_at
  ) values (class_id,asset_id,recording_id,recording_start,recording_stop,staff_id,expires);
  return expires;
end;
$$;

create function onlineoja_private.withdraw_pilot_replay(class_id uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare staff_id uuid := onlineoja_private.require_pilot_staff();
begin
  perform 1 from public.pilot_sessions where id=class_id for update;
  update onlineoja_private.published_replays set withdrawn_at=now(),withdrawn_by=staff_id
    where session_id=class_id and withdrawn_at is null;
end;
$$;

create function onlineoja_private.replay_playback(class_id uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('asset_id',r.provider_asset_id,'expires_at',r.expires_at,
    'watermark',upper(left(md5(auth.uid()::text || ':' || r.session_id::text || ':replay'),12)))
    from onlineoja_private.published_replays r join public.pilot_sessions s on s.id=r.session_id
    join onlineoja_private.pilot_room_assignments a on a.session_id=s.id
    where r.session_id=class_id and s.cancelled_at is null and r.withdrawn_at is null and r.expires_at > now()
      and onlineoja_private.replay_consent_complete(s.id,r.recording_started_at) and (
        a.teacher_id=auth.uid() or exists (
          select 1 from public.pilot_bookings b join public.learner_access x on x.learner_id=b.learner_id
          where b.session_id=s.id and x.user_id=auth.uid()
            and ((b.guardian_id=auth.uid() and x.role='guardian') or (b.attendee_id=auth.uid() and x.role='student'))
        )
      );
$$;

create function public.set_replay_consent(class_id uuid,decision boolean) returns void
  language sql security invoker set search_path = '' as $$ select onlineoja_private.set_replay_consent(class_id,decision); $$;
create function public.list_replay_lessons() returns table (
  id uuid,title text,starts_at timestamptz,ends_at timestamptz,can_decide boolean,consent boolean,replay_available boolean,expires_at timestamptz
) language sql stable security invoker set search_path = '' as $$ select * from onlineoja_private.list_replay_lessons(); $$;
create function public.list_replay_candidates() returns table (
  id uuid,title text,starts_at timestamptz,consent_ready boolean,replay_status text
) language sql stable security invoker set search_path = '' as $$ select * from onlineoja_private.list_replay_candidates(); $$;
create function public.replay_import_target(class_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$ select onlineoja_private.replay_import_target(class_id); $$;
create function public.publish_verified_replay(
  class_id uuid,asset_id text,recording_id text,recording_start timestamptz,recording_stop timestamptz,staff_id uuid
) returns timestamptz language sql security invoker set search_path = '' as $$
  select onlineoja_private.publish_verified_replay(class_id,asset_id,recording_id,recording_start,recording_stop,staff_id);
$$;
create function public.withdraw_pilot_replay(class_id uuid) returns void
  language sql security invoker set search_path = '' as $$ select onlineoja_private.withdraw_pilot_replay(class_id); $$;
create function public.replay_playback(class_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$ select onlineoja_private.replay_playback(class_id); $$;

revoke all on function onlineoja_private.publish_verified_replay(uuid,text,text,timestamptz,timestamptz,uuid),
  public.publish_verified_replay(uuid,text,text,timestamptz,timestamptz,uuid) from public,anon,authenticated;
grant execute on function onlineoja_private.publish_verified_replay(uuid,text,text,timestamptz,timestamptz,uuid),
  public.publish_verified_replay(uuid,text,text,timestamptz,timestamptz,uuid) to service_role;
revoke all on function onlineoja_private.set_replay_consent(uuid,boolean),public.set_replay_consent(uuid,boolean),
  onlineoja_private.list_replay_lessons(),public.list_replay_lessons(),
  onlineoja_private.list_replay_candidates(),public.list_replay_candidates(),
  onlineoja_private.replay_import_target(uuid),public.replay_import_target(uuid),
  onlineoja_private.withdraw_pilot_replay(uuid),public.withdraw_pilot_replay(uuid),
  onlineoja_private.replay_playback(uuid),public.replay_playback(uuid) from public,anon;
grant execute on function onlineoja_private.set_replay_consent(uuid,boolean),public.set_replay_consent(uuid,boolean),
  onlineoja_private.list_replay_lessons(),public.list_replay_lessons(),
  onlineoja_private.list_replay_candidates(),public.list_replay_candidates(),
  onlineoja_private.replay_import_target(uuid),public.replay_import_target(uuid),
  onlineoja_private.withdraw_pilot_replay(uuid),public.withdraw_pilot_replay(uuid),
  onlineoja_private.replay_playback(uuid),public.replay_playback(uuid) to authenticated;
