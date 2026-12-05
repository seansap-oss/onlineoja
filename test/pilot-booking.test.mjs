import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('pilot scheduling, guardian reservation and reporting share scoped access', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const user = number => `a0000000-0000-4000-8000-00000000000${number}`;
  const [teacher, staff, guardian, otherGuardian, child, otherChild] = [1, 2, 3, 4, 5, 6].map(user);
  const otherLearner = 'b0000000-0000-4000-8000-000000000002';
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text unique, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth to authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
    grant usage on schema storage to authenticated;
    grant select, insert on storage.objects to authenticated;
  `);
  for (const file of ['20261206000000_school_progress.sql', '20261206010000_teacher_profiles.sql', '20261206020000_pilot_bookings.sql']) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  }
  for (const id of [teacher, staff, guardian, otherGuardian, child, otherChild]) {
    await db.query("insert into auth.users values ($1,$2,now())", [id, `${id}@example.test`]);
  }
  await db.query('insert into public.teacher_profile_reviewers values ($1)', [staff]);
  await db.query("insert into public.learners values ($1,'Second learner')", [otherLearner]);
  await db.query("insert into public.learner_access values ($1,$2,'guardian'), ($1,$3,'student')", [otherLearner, otherGuardian, otherChild]);
  const setRole = async (id, role = 'authenticated') => {
    await db.exec(role === 'anon' ? 'reset role; set role anon' : 'reset role; set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id || '']);
  };
  const profile = { name: 'Pilot teacher', subject: 'Mathematics', category: 'School', level: 'Class 7',
    languages: 'Manipuri', bio: 'Number skills', lesson: 'Practice', schedule: 'Mondays', rate: '200', individual: '' };
  await setRole(teacher);
  const submission = (await db.query('insert into public.teacher_profile_submissions (profile) values ($1) returning id', [JSON.stringify(profile)])).rows[0].id;
  await setRole(staff);
  const link = name => db.query('select public.link_pilot_learner($1,$2,$3) as id', [
    'b0000000-0000-4000-8000-000000000003', `${guardian}@example.test`, name
  ]);
  const learner = (await link('Pilot learner')).rows[0].id;
  assert.equal((await link('Pilot learner')).rows[0].id, learner);
  await assert.rejects(link('Different learner'), { code: '23505' });
  await db.exec('reset role;');
  await db.query("insert into public.learner_access values ($1,$2,'student')", [learner, child]);
  await setRole(staff);
  await db.query("select public.review_teacher_profile($1,'approved','')", [submission]);
  const slug = (await db.query('select slug from public.teacher_public_profiles')).rows[0].slug;
  const starts = new Date(Date.now() + 11 * 60000).toISOString();
  const schedule = room => db.query('select public.schedule_pilot_class($1,$2,1,$3) as id', [slug, starts, room]);
  const session = (await schedule('verified-room-42')).rows[0].id;
  await assert.rejects(schedule('another-room-66'), /already has a class/);
  await setRole(guardian);
  await assert.rejects(link('Pilot learner'), { code: '42501' });
  await assert.rejects(schedule('unauthorized-room'), { code: '42501' });
  const reserve = (learnerId, attendee) => db.query('select public.reserve_pilot_seat($1,$2,$3) as id', [session, learnerId, attendee]);
  await assert.rejects(reserve(otherLearner, guardian), { code: '42501' });
  await assert.rejects(reserve(learner, otherChild), { code: '42501' });
  assert.equal((await reserve(learner, guardian)).rows[0].id, session);
  assert.equal((await reserve(learner, guardian)).rows[0].id, session);
  const memberships = await db.query('select room_role from public.classroom_memberships');
  assert.deepEqual(memberships.rows, [{ room_role: 'listener' }]);
  assert.equal((await db.query('select session_id from public.pilot_bookings')).rows.length, 1);

  const attachment = `${session}/sample.pdf`;
  await setRole(teacher);
  await db.query("insert into storage.objects values ('classroom-pdf',$1)", [attachment]);
  const report = (await db.query("insert into public.progress_reports(learner_id,remarks) values ($1,'Practised fractions') returning id", [learner])).rows[0].id;
  await setRole(otherGuardian);
  await assert.rejects(reserve(otherLearner, otherGuardian), /class is full/);
  assert.deepEqual((await db.query('select id from public.progress_reports')).rows, []);
  assert.deepEqual((await db.query('select room_id from public.classroom_memberships')).rows, []);
  assert.deepEqual((await db.query('select name from storage.objects')).rows, []);

  await setRole(guardian);
  assert.deepEqual((await db.query('select name from storage.objects')).rows, [{ name: attachment }]);
  assert.deepEqual((await db.query('select id from public.progress_reports')).rows, [{ id: report }]);
  const receipt = event => db.query('insert into public.report_receipts(report_id,event) values ($1,$2)', [report, event]);
  await assert.rejects(receipt('acknowledged'), /preceding receipt/);
  for (const event of ['delivered', 'read', 'acknowledged']) await receipt(event);
  await assert.rejects(db.query('update public.report_receipts set event=$1', ['read']), { code: '42501' });
  await setRole(teacher);
  assert.equal((await db.query('select event from public.report_receipts')).rows.length, 3);
  await setRole(null, 'anon');
  assert.deepEqual((await db.query('select id from public.pilot_sessions')).rows, [{ id: session }]);
  await assert.rejects(db.query('select learner_id from public.pilot_bookings'), { code: '42501' });
  await assert.rejects(db.query('select id from public.progress_reports'), { code: '42501' });
});
