create table public.learners (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(display_name) between 1 and 120)
);

create table public.learner_access (
  learner_id uuid not null references public.learners(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('student', 'guardian', 'teacher')),
  primary key (learner_id, user_id, role)
);
create index learner_access_user_idx on public.learner_access(user_id, learner_id, role);

create table public.progress_reports (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners(id),
  author_id uuid not null default auth.uid() references auth.users(id),
  sent_at timestamptz not null default now(),
  assessments jsonb not null default '{}' check (jsonb_typeof(assessments) = 'object'),
  remarks text not null default '' check (length(remarks) <= 1600),
  voice_path text,
  supersedes uuid references public.progress_reports(id),
  check (assessments <> '{}' or trim(remarks) <> '' or voice_path is not null)
);
create index progress_learner_sent_idx on public.progress_reports(learner_id, sent_at desc);

create table public.report_receipts (
  report_id uuid not null references public.progress_reports(id),
  guardian_id uuid not null default auth.uid() references auth.users(id),
  event text not null check (event in ('delivered', 'read', 'acknowledged')),
  occurred_at timestamptz not null default now(),
  primary key (report_id, guardian_id, event)
);

create table public.classroom_memberships (
  session_id uuid not null,
  user_id uuid not null references auth.users(id),
  room_id text not null,
  room_role text not null check (room_role in ('teacher', 'listener')),
  opens_at timestamptz not null,
  closes_at timestamptz not null check (closes_at > opens_at),
  primary key (session_id, user_id)
);

alter table public.learners enable row level security;
alter table public.learner_access enable row level security;
alter table public.progress_reports enable row level security;
alter table public.report_receipts enable row level security;
alter table public.classroom_memberships enable row level security;

create policy "Own learner links" on public.learner_access for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Linked learner profile" on public.learners for select to authenticated
  using (id in (select learner_id from public.learner_access));
create policy "Report author and linked guardians" on public.progress_reports for select to authenticated
  using (
    learner_id in (select learner_id from public.learner_access where role = 'guardian')
    or (author_id = (select auth.uid()) and learner_id in (select learner_id from public.learner_access where role = 'teacher'))
  );
create policy "Assigned teachers publish" on public.progress_reports for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and learner_id in (select learner_id from public.learner_access where role = 'teacher')
    and (voice_path is null or voice_path like (select auth.uid())::text || '/%')
  );
create policy "Receipts for visible reports" on public.report_receipts for select to authenticated
  using (report_id in (select id from public.progress_reports));
create policy "Guardians record their own receipt" on public.report_receipts for insert to authenticated
  with check (
    guardian_id = (select auth.uid())
    and report_id in (
      select id from public.progress_reports where learner_id in (
        select learner_id from public.learner_access where role = 'guardian'
      )
    )
  );
create policy "Own classroom membership" on public.classroom_memberships for select to authenticated
  using (user_id = (select auth.uid()));

create function public.check_report_receipt_order() returns trigger
  language plpgsql set search_path = '' as $$
declare
  prior_event text;
begin
  prior_event := case new.event when 'read' then 'delivered' when 'acknowledged' then 'read' end;
  if prior_event is not null and not exists (
    select 1 from public.report_receipts
    where report_id = new.report_id and guardian_id = new.guardian_id and event = prior_event
  ) then
    raise exception 'The preceding receipt is required.';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_report_receipt_order() from public;
create trigger enforce_receipt_order before insert on public.report_receipts
  for each row execute function public.check_report_receipt_order();

-- Revoke Supabase's broad default grants before granting just the required operations.
revoke all on public.learners, public.learner_access, public.progress_reports, public.report_receipts, public.classroom_memberships from anon, authenticated;
grant select on public.learners, public.learner_access, public.progress_reports, public.report_receipts, public.classroom_memberships to authenticated;
grant insert (learner_id, assessments, remarks, voice_path) on public.progress_reports to authenticated;
grant insert (report_id, event) on public.report_receipts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('progress-voice', 'progress-voice', false, 2097152, array['audio/webm','audio/ogg','audio/mp4']);
create policy "Voice note upload by teacher" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'progress-voice' and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.learner_access where role = 'teacher')
  );
create policy "Author or guardian can play published voice note" on storage.objects for select to authenticated
  using (
    bucket_id = 'progress-voice'
    and name in (select voice_path from public.progress_reports where voice_path is not null)
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('classroom-pdf', 'classroom-pdf', false, 10485760, array['application/pdf']);
create policy "Assigned classroom teacher can upload a PDF" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'classroom-pdf'
    and (storage.foldername(name))[1] in (
      select session_id::text from public.classroom_memberships
      where room_role = 'teacher' and now() between opens_at and closes_at
    )
  );
create policy "Assigned occupants can read session PDFs" on storage.objects for select to authenticated
  using (
    bucket_id = 'classroom-pdf'
    and (storage.foldername(name))[1] in (
      select session_id::text from public.classroom_memberships
      where now() between opens_at and closes_at
    )
  );
