create schema if not exists onlineoja_private;
revoke all on schema onlineoja_private from public;
grant usage on schema onlineoja_private to authenticated;

create table public.teacher_profile_reviewers (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.teacher_profile_drafts (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  profile jsonb not null check (jsonb_typeof(profile) = 'object' and octet_length(profile::text) <= 10000)
);

create table public.teacher_profile_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  profile jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'changes_requested')),
  review_note text check (length(review_note) <= 600),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  constraint complete_public_profile check (
    jsonb_typeof(profile) = 'object'
    and octet_length(profile::text) <= 10000
    and profile ?& array['name','subject','category','level','languages','bio','lesson','schedule','rate','individual']
    and profile - array['name','subject','category','level','languages','bio','lesson','schedule','rate','individual'] = '{}'::jsonb
    and jsonb_typeof(profile->'name') = 'string' and length(trim(profile->>'name')) between 1 and 120
    and jsonb_typeof(profile->'subject') = 'string' and length(trim(profile->>'subject')) between 1 and 120
    and jsonb_typeof(profile->'category') = 'string' and profile->>'category' in ('School','College','Exams','Arts','Technology','Languages','Other')
    and jsonb_typeof(profile->'level') = 'string' and length(trim(profile->>'level')) between 1 and 120
    and jsonb_typeof(profile->'languages') = 'string' and length(trim(profile->>'languages')) between 1 and 120
    and jsonb_typeof(profile->'bio') = 'string' and length(trim(profile->>'bio')) between 1 and 550
    and jsonb_typeof(profile->'lesson') = 'string' and length(trim(profile->>'lesson')) between 1 and 400
    and jsonb_typeof(profile->'schedule') = 'string' and length(trim(profile->>'schedule')) between 1 and 120
    and jsonb_typeof(profile->'rate') = 'string' and profile->>'rate' ~ '^(|0|[1-9][0-9]{0,4})$'
    and jsonb_typeof(profile->'individual') = 'string' and profile->>'individual' ~ '^(|0|[1-9][0-9]{0,4})$'
    and (profile->>'rate' <> '' or profile->>'individual' <> '')
  )
);
create unique index teacher_profile_one_pending_idx on public.teacher_profile_submissions(user_id) where status = 'pending';
create index teacher_profile_owner_history_idx on public.teacher_profile_submissions(user_id, submitted_at desc);
create index teacher_profile_review_queue_idx on public.teacher_profile_submissions(submitted_at) where status = 'pending';

create table public.teacher_public_profiles (
  slug text primary key,
  profile jsonb not null,
  published_at timestamptz not null default now()
);

alter table public.teacher_profile_reviewers enable row level security;
alter table public.teacher_profile_drafts enable row level security;
alter table public.teacher_profile_submissions enable row level security;
alter table public.teacher_public_profiles enable row level security;

revoke all on public.teacher_profile_reviewers, public.teacher_profile_drafts,
  public.teacher_profile_submissions, public.teacher_public_profiles from public, anon, authenticated;
grant select (user_id) on public.teacher_profile_reviewers to authenticated;
grant select on public.teacher_profile_drafts to authenticated;
grant insert (user_id, profile), update (user_id, profile) on public.teacher_profile_drafts to authenticated;
grant select (id, user_id, submitted_at, profile, status, review_note, reviewed_at)
  on public.teacher_profile_submissions to authenticated;
grant insert (profile) on public.teacher_profile_submissions to authenticated;
grant select on public.teacher_public_profiles to anon, authenticated;

create policy "Reviewers read their own membership" on public.teacher_profile_reviewers
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Teachers access their own drafts" on public.teacher_profile_drafts
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Teachers create their own drafts" on public.teacher_profile_drafts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Teachers update their own drafts" on public.teacher_profile_drafts
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Teachers and assigned reviewers read submissions" on public.teacher_profile_submissions
  for select to authenticated using (
    user_id = (select auth.uid()) or exists (select 1 from public.teacher_profile_reviewers)
  );
create policy "Teacher submits their own profile" on public.teacher_profile_submissions
  for insert to authenticated with check (user_id = (select auth.uid()) and status = 'pending');
create policy "Approved profiles are listed publicly" on public.teacher_public_profiles
  for select to anon, authenticated using (true);

create function onlineoja_private.review_teacher_profile(
  submission_id uuid, decision text, feedback text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  reviewer uuid := auth.uid();
  submission public.teacher_profile_submissions%rowtype;
begin
  if reviewer is null or not exists (
    select 1 from public.teacher_profile_reviewers where user_id = reviewer
  ) then
    raise exception 'Teacher profile review is restricted.' using errcode = '42501';
  end if;
  if decision is null or decision not in ('approved', 'changes_requested')
    or length(coalesce(feedback, '')) > 600
    or (decision = 'changes_requested' and length(trim(coalesce(feedback, ''))) = 0) then
    raise exception 'Choose a decision and include feedback when requesting changes.' using errcode = '22023';
  end if;
  select * into submission from public.teacher_profile_submissions where id = submission_id for update;
  if not found or submission.status <> 'pending' then
    raise exception 'This submission is no longer pending.' using errcode = '22023';
  end if;
  if reviewer = submission.user_id then
    raise exception 'Reviewers cannot review their own profiles.' using errcode = '42501';
  end if;
  update public.teacher_profile_submissions set
    status = decision, review_note = nullif(trim(coalesce(feedback, '')), ''),
    reviewed_by = reviewer, reviewed_at = now()
    where id = submission_id;
  if decision = 'approved' then
    insert into public.teacher_public_profiles (slug, profile)
      values ('t-' || md5(submission.user_id::text), submission.profile)
      on conflict (slug) do update set profile = excluded.profile, published_at = now();
  end if;
end;
$$;
revoke all on function onlineoja_private.review_teacher_profile(uuid, text, text) from public;
grant execute on function onlineoja_private.review_teacher_profile(uuid, text, text) to authenticated;

create function public.review_teacher_profile(submission_id uuid, decision text, feedback text)
  returns void language sql security invoker set search_path = '' as $$
  select onlineoja_private.review_teacher_profile(submission_id, decision, feedback);
$$;
revoke all on function public.review_teacher_profile(uuid, text, text) from public, anon;
grant execute on function public.review_teacher_profile(uuid, text, text) to authenticated;
