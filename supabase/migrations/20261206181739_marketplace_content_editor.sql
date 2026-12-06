create table onlineoja_private.site_content_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table onlineoja_private.site_content_editors enable row level security;
revoke all on onlineoja_private.site_content_editors from public, anon, authenticated;

create function onlineoja_private.is_site_content_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from onlineoja_private.site_content_editors e join auth.users u on u.id=e.user_id
    where e.user_id=auth.uid() and u.email_confirmed_at is not null
  );
$$;
create function public.can_edit_site_content() returns boolean
language sql stable set search_path = '' as $$ select onlineoja_private.is_site_content_editor(); $$;
revoke all on function onlineoja_private.is_site_content_editor(),public.can_edit_site_content() from public,anon;
grant execute on function onlineoja_private.is_site_content_editor(),public.can_edit_site_content() to authenticated;

create table public.site_public_content (
  id smallint primary key check (id=1),
  content jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.site_public_content enable row level security;
revoke all on public.site_public_content from public,anon,authenticated;
grant select on public.site_public_content to anon,authenticated;
create policy "Public can read published website content" on public.site_public_content
  for select to anon,authenticated using (id=1);
insert into public.site_public_content(id) values (1);

create table onlineoja_private.site_content_history (
  version integer primary key,
  content jsonb not null,
  actor uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default now()
);
alter table onlineoja_private.site_content_history enable row level security;
revoke all on onlineoja_private.site_content_history from public,anon,authenticated;

create function onlineoja_private.publish_site_content(expected_version integer, values_to_save jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare new_version integer;
begin
  if not onlineoja_private.is_site_content_editor() then
    raise exception 'Website editor access is required.' using errcode='42501';
  end if;
  if jsonb_typeof(values_to_save) is distinct from 'object' or pg_column_size(values_to_save)>262144
    or exists (select 1 from jsonb_each(case when jsonb_typeof(values_to_save)='object' then values_to_save else '{}'::jsonb end) entry
      where entry.key !~ '^[A-Za-z0-9.-]{1,120}$' or jsonb_typeof(entry.value)<>'string'
        or length(entry.value #>> '{}')>4000) then
    raise exception 'Invalid site content.' using errcode='22023';
  end if;
  update public.site_public_content set content=values_to_save,version=version+1,updated_at=now()
    where id=1 and version=expected_version returning version into new_version;
  if not found then raise exception 'The website changed. Reload before publishing.' using errcode='40001'; end if;
  insert into onlineoja_private.site_content_history(version,content,actor) values(new_version,values_to_save,auth.uid());
  return new_version;
end;
$$;
create function public.publish_site_content(expected_version integer, values_to_save jsonb) returns integer
language sql set search_path = '' as $$
  select onlineoja_private.publish_site_content(expected_version,values_to_save);
$$;
revoke all on function onlineoja_private.publish_site_content(integer,jsonb),public.publish_site_content(integer,jsonb) from public,anon;
grant execute on function onlineoja_private.publish_site_content(integer,jsonb),public.publish_site_content(integer,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('site-media','site-media',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy "Assigned website editors can upload public images" on storage.objects
  for insert to authenticated with check (
    bucket_id='site-media'
    and name ~ ('^' || (select auth.uid())::text || '/[a-f0-9-]{36}\.(jpg|png|webp)$')
    and (select onlineoja_private.is_site_content_editor())
  );

create table public.teacher_plan_catalog (
  code text primary key,
  title text not null check(length(title) between 1 and 90),
  monthly_rupees integer not null check(monthly_rupees between 0 and 1000000),
  daily_classes smallint not null check(daily_classes between 1 and 24),
  lesson_minutes smallint not null check(lesson_minutes between 5 and 120),
  class_capacity smallint not null check(class_capacity between 1 and 10),
  description text not null check(length(description) between 1 and 1000),
  sort_order smallint not null unique
);
alter table public.teacher_plan_catalog enable row level security;
revoke all on public.teacher_plan_catalog from public,anon,authenticated;
grant select on public.teacher_plan_catalog to authenticated;
grant update(title,monthly_rupees,daily_classes,lesson_minutes,class_capacity,description) on public.teacher_plan_catalog to authenticated;
create policy "Editors and approved teachers read subscription plans" on public.teacher_plan_catalog
  for select to authenticated using ((select onlineoja_private.is_site_content_editor()) or exists (
    select 1 from public.teacher_profile_submissions s where s.user_id=(select auth.uid()) and s.status='approved'
  ));
create policy "Assigned website editors update subscription plans" on public.teacher_plan_catalog
  for update to authenticated using ((select onlineoja_private.is_site_content_editor()))
  with check ((select onlineoja_private.is_site_content_editor()));
insert into public.teacher_plan_catalog
  (code,title,monthly_rupees,daily_classes,lesson_minutes,class_capacity,description,sort_order) values
  ('trial','Free trial',0,1,30,1,'Introductory 1-to-1 lessons.',1),
  ('solo','Solo',1000,1,60,1,'Teach one learner at a time.',2),
  ('solo-plus','Solo Plus',1300,2,60,1,'Two daily 1-to-1 classes.',3),
  ('group-starter','Group Starter',3000,1,60,10,'One daily group of up to ten.',4),
  ('group-plus','Group Plus',6500,2,60,10,'Two groups of up to ten each.',5),
  ('studio','Studio',10000,4,60,10,'Four daily classes and guided PDF creation, branding, watermarking and sharing.',6);
