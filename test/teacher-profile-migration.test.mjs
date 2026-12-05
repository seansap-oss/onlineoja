import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('teacher draft access, moderation and last approved profile are isolated', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const teacher = 'a0000000-0000-4000-8000-000000000001';
  const reviewer = 'a0000000-0000-4000-8000-000000000002';
  const visitor = 'a0000000-0000-4000-8000-000000000003';
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth to authenticated;
  `);
  const sql = await readFile(new URL('../supabase/migrations/20261206010000_teacher_profiles.sql', import.meta.url), 'utf8');
  await db.exec(sql);
  await db.query('insert into auth.users values ($1), ($2), ($3)', [teacher, reviewer, visitor]);
  await db.query('insert into public.teacher_profile_reviewers values ($1)', [reviewer]);

  async function signIn(user) {
    await db.exec('reset role; set role authenticated;');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  }
  const original = {
    name: 'Sample teacher', subject: 'Number skills', category: 'School', level: 'Class 7',
    languages: 'Manipuri', bio: 'Teacher biography', lesson: 'First lesson activity',
    schedule: 'Mondays 5 PM', rate: '200', individual: '450'
  };
  const submit = profile => db.query(
    'insert into public.teacher_profile_submissions(profile) values ($1) returning id', [JSON.stringify(profile)]
  );
  const readPublished = () => db.query('select profile from public.teacher_public_profiles');

  await signIn(teacher);
  await db.query(
    'insert into public.teacher_profile_drafts (user_id,profile) values ($1,$2) on conflict(user_id) do update set user_id=excluded.user_id,profile=excluded.profile',
    [teacher, JSON.stringify(original)]
  );
  await assert.rejects(submit({ ...original, school_pupil_name: 'Private field' }), { code: '23514' });
  const first = (await submit(original)).rows[0].id;
  await assert.rejects(submit(original), { code: '23505' });
  await assert.rejects(db.query('select public.review_teacher_profile($1,$2,$3)', [first, 'approved', '']), { code: '42501' });
  assert.deepEqual((await readPublished()).rows, []);

  await signIn(visitor);
  assert.deepEqual((await db.query('select profile from public.teacher_profile_drafts')).rows, []);
  assert.deepEqual((await db.query('select id from public.teacher_profile_submissions')).rows, []);

  await signIn(reviewer);
  const queue = await db.query("select id from public.teacher_profile_submissions where status='pending'");
  assert.equal(queue.rows[0].id, first);
  await db.query('select public.review_teacher_profile($1,$2,$3)', [first, 'approved', '']);
  await assert.rejects(db.query('select public.review_teacher_profile($1,$2,$3)', [first, 'approved', '']), { code: '22023' });

  await signIn(teacher);
  await assert.rejects(submit({ ...original, rate: '', individual: '' }), { code: '23514' });
  const revision = { ...original, rate: '', individual: '500' };
  await db.query('update public.teacher_profile_drafts set profile=$1', [JSON.stringify(revision)]);
  const second = (await submit(revision)).rows[0].id;
  await db.exec('reset role; set role anon;');
  assert.deepEqual((await readPublished()).rows, [{ profile: original }]);
  await assert.rejects(db.query('select profile from public.teacher_profile_drafts'), { code: '42501' });

  await signIn(reviewer);
  await db.query('select public.review_teacher_profile($1,$2,$3)', [second, 'changes_requested', 'Describe the class size.']);
  await signIn(teacher);
  const result = await db.query('select status, review_note from public.teacher_profile_submissions where id=$1', [second]);
  assert.deepEqual(result.rows, [{ status: 'changes_requested', review_note: 'Describe the class size.' }]);
  assert.deepEqual((await readPublished()).rows, [{ profile: original }]);
});
