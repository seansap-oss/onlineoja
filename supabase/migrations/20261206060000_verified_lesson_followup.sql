create table onlineoja_private.pilot_attendance_imports (
  provider_session_id text primary key check (provider_session_id ~ '^[a-fA-F0-9]{24}$'),
  session_id uuid not null references public.pilot_sessions(id),
  imported_by uuid not null references auth.users(id),
  imported_at timestamptz not null default now()
);

create table onlineoja_private.pilot_attendance (
  session_id uuid not null,
  learner_id uuid not null,
  provider_session_id text not null references onlineoja_private.pilot_attendance_imports(provider_session_id),
  primary key (session_id, learner_id),
  foreign key (session_id, learner_id) references public.pilot_bookings(session_id, learner_id)
);

create table onlineoja_private.guardian_reviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  learner_id uuid not null,
  guardian_id uuid not null references auth.users(id),
  teacher_slug text not null references public.teacher_public_profiles(slug),
  rating smallint not null check (rating between 1 and 5),
  comments text not null check (length(trim(comments)) between 10 and 400 and comments !~* '(@|https?://|www\.|[0-9]{7,})'),
  submitted_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'published', 'withheld')),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  unique (session_id, learner_id),
  foreign key (session_id, learner_id) references onlineoja_private.pilot_attendance(session_id, learner_id)
);

create table public.teacher_verified_reviews (
  id uuid primary key default gen_random_uuid(),
  teacher_slug text not null references public.teacher_public_profiles(slug),
  rating smallint not null check (rating between 1 and 5),
  comments text not null,
  published_at timestamptz not null default now()
);
create index teacher_verified_reviews_recent_idx on public.teacher_verified_reviews(teacher_slug, published_at desc);
alter table public.teacher_verified_reviews enable row level security;
revoke all on public.teacher_verified_reviews from public, anon, authenticated;
grant select on public.teacher_verified_reviews to anon, authenticated;
create policy "Published reviews are public" on public.teacher_verified_reviews for select to anon, authenticated using (true);

create table onlineoja_private.lesson_pdfs (
  session_id uuid primary key references public.pilot_sessions(id),
  object_path text not null,
  uploaded_by uuid not null references auth.users(id),
  uploaded_at timestamptz not null default now()
);
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('lesson-pdfs', 'lesson-pdfs', false, 3145728, array['application/pdf']);

create function onlineoja_private.attendance_import_target(class_id uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare target jsonb;
begin
  perform onlineoja_private.require_pilot_staff();
  select jsonb_build_object('room_id',a.room_id,'teacher_id',a.teacher_id,'starts_at',s.starts_at,'ends_at',s.ends_at)
    into target from public.pilot_sessions s
    join onlineoja_private.pilot_room_assignments a on a.session_id=s.id
    where s.id=class_id and s.cancelled_at is null and s.ends_at <= now();
  return target;
end;
$$;

create function onlineoja_private.record_provider_attendance(
  class_id uuid, provider_id text, staff_id uuid, attendee_ids uuid[]
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  teacher uuid;
  matches integer;
begin
  if not exists (select 1 from public.teacher_profile_reviewers where user_id = staff_id)
    or provider_id is null or provider_id !~ '^[a-fA-F0-9]{24}$'
    or attendee_ids is null or cardinality(attendee_ids) > 10 then
    raise exception 'Invalid attendance import.' using errcode = '42501';
  end if;
  select a.teacher_id into teacher from public.pilot_sessions s join onlineoja_private.pilot_room_assignments a on a.session_id=s.id
    where s.id=class_id and s.cancelled_at is null and s.ends_at <= now();
  if not found or teacher = any(attendee_ids) then
    raise exception 'This lesson is unavailable for attendance import.' using errcode = '22023';
  end if;
  insert into onlineoja_private.pilot_attendance_imports values (provider_id,class_id,staff_id,now())
    on conflict (provider_session_id) do nothing;
  if not exists (select 1 from onlineoja_private.pilot_attendance_imports where provider_session_id=provider_id and session_id=class_id) then
    raise exception 'The provider session belongs to another lesson.' using errcode = '23505';
  end if;
  insert into onlineoja_private.pilot_attendance (session_id,learner_id,provider_session_id)
    select b.session_id,b.learner_id,provider_id from public.pilot_bookings b
    where b.session_id=class_id and b.attendee_id = any(attendee_ids)
    on conflict (session_id,learner_id) do nothing;
  select count(*)::integer into matches from onlineoja_private.pilot_attendance where session_id=class_id;
  return matches;
end;
$$;

create function onlineoja_private.list_guardian_reviews() returns table (
  session_id uuid, learner_id uuid, class_title text, learner_name text, class_start timestamptz, review_status text
) language sql stable security definer set search_path = '' as $$
  select b.session_id,b.learner_id,s.title,l.display_name,s.starts_at,r.status
  from onlineoja_private.pilot_attendance a
  join public.pilot_bookings b on b.session_id=a.session_id and b.learner_id=a.learner_id
  join public.pilot_sessions s on s.id=b.session_id
  join public.learners l on l.id=b.learner_id
  left join onlineoja_private.guardian_reviews r on r.session_id=b.session_id and r.learner_id=b.learner_id
  where b.guardian_id=auth.uid() and s.cancelled_at is null
    and s.teacher_slug <> 't-' || md5(auth.uid()::text)
    and exists (select 1 from public.learner_access x where x.learner_id=b.learner_id and x.user_id=auth.uid() and x.role='guardian')
  order by s.starts_at desc limit 40;
$$;

create function onlineoja_private.submit_guardian_review(class_id uuid, learner uuid, stars smallint, review_text text)
  returns uuid language plpgsql security definer set search_path = '' as $$
declare
  guardian uuid := auth.uid();
  approved_teacher text;
  review_id uuid;
begin
  select s.teacher_slug into approved_teacher from onlineoja_private.pilot_attendance a
    join public.pilot_bookings b on b.session_id=a.session_id and b.learner_id=a.learner_id
    join public.pilot_sessions s on s.id=b.session_id
    where b.session_id=class_id and b.learner_id=learner and b.guardian_id=guardian
      and s.cancelled_at is null and s.ends_at <= now()
      and exists (select 1 from public.learner_access where learner_id=learner and user_id=guardian and role='guardian');
  if not found or approved_teacher = 't-' || md5(guardian::text) then
    raise exception 'Verified attendance in another teacher’s class is required.' using errcode = '42501';
  end if;
  insert into onlineoja_private.guardian_reviews(session_id, learner_id, guardian_id, teacher_slug, rating, comments)
    values (class_id, learner, guardian, approved_teacher, stars, trim(review_text))
    on conflict (session_id, learner_id) do nothing returning id into review_id;
  if review_id is null then
    select id into review_id from onlineoja_private.guardian_reviews
      where session_id=class_id and learner_id=learner and guardian_id=guardian and rating=stars and comments=trim(review_text);
    if not found then raise exception 'A review has already been submitted.' using errcode = '23505'; end if;
  end if;
  return review_id;
end;
$$;

create function onlineoja_private.list_pending_guardian_reviews() returns table (
  id uuid, teacher_name text, class_title text, rating smallint, comments text
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform onlineoja_private.require_pilot_staff();
  return query select r.id,p.profile->>'name',s.title,r.rating,r.comments
    from onlineoja_private.guardian_reviews r join public.pilot_sessions s on s.id=r.session_id
    join public.teacher_public_profiles p on p.slug=r.teacher_slug
    where r.status='pending' order by r.submitted_at asc limit 40;
end;
$$;

create function onlineoja_private.moderate_guardian_review(review_id uuid, publish boolean)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  reviewer uuid := onlineoja_private.require_pilot_staff();
  item onlineoja_private.guardian_reviews%rowtype;
begin
  select * into item from onlineoja_private.guardian_reviews where id=review_id for update;
  if not found or item.status <> 'pending' or publish is null then
    raise exception 'This review is not awaiting moderation.' using errcode = '22023';
  end if;
  if item.guardian_id=reviewer or item.teacher_slug='t-' || md5(reviewer::text) then
    raise exception 'Use a different staff reviewer.' using errcode = '42501';
  end if;
  update onlineoja_private.guardian_reviews set status=case when publish then 'published' else 'withheld' end,
    decided_by=reviewer,decided_at=now() where id=item.id;
  if publish then
    insert into public.teacher_verified_reviews(teacher_slug,rating,comments) values (item.teacher_slug,item.rating,item.comments);
  end if;
end;
$$;

create function onlineoja_private.can_manage_lesson_pdf(class_id uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pilot_sessions s join onlineoja_private.pilot_room_assignments a on a.session_id=s.id
    where s.id=class_id and s.cancelled_at is null and (
      a.teacher_id=auth.uid() or exists (select 1 from public.teacher_profile_reviewers where user_id=auth.uid())
    )
  );
$$;

create function onlineoja_private.publish_lesson_pdf(class_id uuid, object_key text)
  returns text language plpgsql security definer set search_path = '' as $$
declare
  previous_object text;
  unavailable_at timestamptz;
begin
  select cancelled_at into unavailable_at from public.pilot_sessions where id=class_id for update;
  if not found or unavailable_at is not null or not onlineoja_private.can_manage_lesson_pdf(class_id)
    or object_key is null or object_key !~ ('^' || class_id::text || '/[a-f0-9-]{36}\.pdf$') then
    raise exception 'Only the assigned teacher or staff can publish this material.' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects where bucket_id='lesson-pdfs' and name=object_key) then
    raise exception 'The uploaded lesson file is unavailable.' using errcode = '22023';
  end if;
  select object_path into previous_object from onlineoja_private.lesson_pdfs where session_id=class_id;
  insert into onlineoja_private.lesson_pdfs(session_id,object_path,uploaded_by)
    values (class_id,object_key,auth.uid())
    on conflict (session_id) do update set object_path=excluded.object_path,uploaded_by=excluded.uploaded_by,uploaded_at=now();
  return previous_object;
end;
$$;

create function onlineoja_private.lesson_pdf_download(class_id uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('object_path',p.object_path,'watermark',left(md5(auth.uid()::text || ':' || s.id::text),12))
    from onlineoja_private.lesson_pdfs p join public.pilot_sessions s on s.id=p.session_id
    where s.id=class_id and s.cancelled_at is null and (
      onlineoja_private.can_manage_lesson_pdf(s.id) or (s.ends_at <= now() and exists (
        select 1 from public.pilot_bookings b join public.learner_access a on a.learner_id=b.learner_id
        where b.session_id=s.id and a.user_id=auth.uid()
          and ((a.role='guardian' and b.guardian_id=auth.uid()) or (a.role='student' and b.attendee_id=auth.uid()))
      ))
    );
$$;

create function onlineoja_private.list_lesson_pdf_classes() returns table (
  id uuid, title text, starts_at timestamptz, ends_at timestamptz, can_upload boolean, has_pdf boolean
) language sql stable security definer set search_path = '' as $$
  select s.id,s.title,s.starts_at,s.ends_at,onlineoja_private.can_manage_lesson_pdf(s.id),
    exists (select 1 from onlineoja_private.lesson_pdfs p where p.session_id=s.id)
  from public.pilot_sessions s where s.cancelled_at is null and (
    onlineoja_private.can_manage_lesson_pdf(s.id) or exists (
      select 1 from public.pilot_bookings b join public.learner_access a on a.learner_id=b.learner_id
      where b.session_id=s.id and a.user_id=auth.uid()
        and ((a.role='guardian' and b.guardian_id=auth.uid()) or (a.role='student' and b.attendee_id=auth.uid()))
    )
  ) order by s.starts_at desc limit 40;
$$;

create function public.attendance_import_target(class_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$ select onlineoja_private.attendance_import_target(class_id); $$;
create function public.record_provider_attendance(class_id uuid, provider_id text, staff_id uuid, attendee_ids uuid[]) returns integer
  language sql security invoker set search_path = '' as $$ select onlineoja_private.record_provider_attendance(class_id,provider_id,staff_id,attendee_ids); $$;
create function public.list_guardian_reviews() returns table (
  session_id uuid, learner_id uuid, class_title text, learner_name text, class_start timestamptz, review_status text
) language sql stable security invoker set search_path = '' as $$ select * from onlineoja_private.list_guardian_reviews(); $$;
create function public.submit_guardian_review(class_id uuid, learner uuid, stars smallint, review_text text) returns uuid
  language sql security invoker set search_path = '' as $$ select onlineoja_private.submit_guardian_review(class_id,learner,stars,review_text); $$;
create function public.list_pending_guardian_reviews() returns table (
  id uuid, teacher_name text, class_title text, rating smallint, comments text
) language sql stable security invoker set search_path = '' as $$ select * from onlineoja_private.list_pending_guardian_reviews(); $$;
create function public.moderate_guardian_review(review_id uuid, publish boolean) returns void
  language sql security invoker set search_path = '' as $$ select onlineoja_private.moderate_guardian_review(review_id,publish); $$;
create function public.can_manage_lesson_pdf(class_id uuid) returns boolean
  language sql stable security invoker set search_path = '' as $$ select onlineoja_private.can_manage_lesson_pdf(class_id); $$;
create function public.publish_lesson_pdf(class_id uuid, object_key text) returns text
  language sql security invoker set search_path = '' as $$ select onlineoja_private.publish_lesson_pdf(class_id,object_key); $$;
create function public.lesson_pdf_download(class_id uuid) returns jsonb
  language sql stable security invoker set search_path = '' as $$ select onlineoja_private.lesson_pdf_download(class_id); $$;
create function public.list_lesson_pdf_classes() returns table (
  id uuid, title text, starts_at timestamptz, ends_at timestamptz, can_upload boolean, has_pdf boolean
) language sql stable security invoker set search_path = '' as $$ select * from onlineoja_private.list_lesson_pdf_classes(); $$;

revoke all on function onlineoja_private.record_provider_attendance(uuid,text,uuid,uuid[]),
  public.record_provider_attendance(uuid,text,uuid,uuid[]) from public,anon,authenticated;
grant execute on function onlineoja_private.record_provider_attendance(uuid,text,uuid,uuid[]),
  public.record_provider_attendance(uuid,text,uuid,uuid[]) to service_role;

revoke all on function onlineoja_private.attendance_import_target(uuid), public.attendance_import_target(uuid),
  onlineoja_private.list_guardian_reviews(), public.list_guardian_reviews(),
  onlineoja_private.submit_guardian_review(uuid,uuid,smallint,text), public.submit_guardian_review(uuid,uuid,smallint,text),
  onlineoja_private.list_pending_guardian_reviews(), public.list_pending_guardian_reviews(),
  onlineoja_private.moderate_guardian_review(uuid,boolean), public.moderate_guardian_review(uuid,boolean),
  onlineoja_private.can_manage_lesson_pdf(uuid), public.can_manage_lesson_pdf(uuid),
  onlineoja_private.publish_lesson_pdf(uuid,text), public.publish_lesson_pdf(uuid,text),
  onlineoja_private.lesson_pdf_download(uuid), public.lesson_pdf_download(uuid),
  onlineoja_private.list_lesson_pdf_classes(), public.list_lesson_pdf_classes() from public,anon;
grant execute on function onlineoja_private.attendance_import_target(uuid), public.attendance_import_target(uuid),
  onlineoja_private.list_guardian_reviews(), public.list_guardian_reviews(),
  onlineoja_private.submit_guardian_review(uuid,uuid,smallint,text), public.submit_guardian_review(uuid,uuid,smallint,text),
  onlineoja_private.list_pending_guardian_reviews(), public.list_pending_guardian_reviews(),
  onlineoja_private.moderate_guardian_review(uuid,boolean), public.moderate_guardian_review(uuid,boolean),
  onlineoja_private.can_manage_lesson_pdf(uuid), public.can_manage_lesson_pdf(uuid),
  onlineoja_private.publish_lesson_pdf(uuid,text), public.publish_lesson_pdf(uuid,text),
  onlineoja_private.lesson_pdf_download(uuid), public.lesson_pdf_download(uuid),
  onlineoja_private.list_lesson_pdf_classes(), public.list_lesson_pdf_classes() to authenticated;
