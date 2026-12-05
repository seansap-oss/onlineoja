import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('only approved teachers can respond and only the owner can select one offer', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = number => `a2000000-0000-4000-8000-00000000000${number}`;
  const [guardian, stranger, teacher, secondTeacher, staff, unapproved] = [1, 2, 3, 4, 5, 6].map(id);
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth to authenticated;
    create table public.learner_access (user_id uuid references auth.users(id), role text);
    alter table public.learner_access enable row level security;
    grant select on public.learner_access to authenticated;
    create policy "own links" on public.learner_access for select to authenticated using (user_id=auth.uid());
  `);
  for (const file of ['20261206010000_teacher_profiles.sql', '20261206030000_learning_requests.sql']) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  }
  for (const account of [guardian, stranger, teacher, secondTeacher, staff, unapproved]) {
    await db.query('insert into auth.users values ($1)', [account]);
  }
  await db.query("insert into public.learner_access values ($1,'guardian'), ($2,'guardian')", [guardian, stranger]);
  await db.query('insert into public.teacher_profile_reviewers values ($1)', [staff]);
  async function signIn(account) {
    await db.exec(account ? 'reset role; set role authenticated' : 'reset role; set role anon');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [account || '']);
  }
  const profile = { name: 'Sample teacher', subject: 'Maths', category: 'School', level: 'Classes 6–8',
    languages: 'Manipuri', bio: 'Number skills', lesson: 'Practice', schedule: 'Mondays', rate: '200', individual: '' };
  for (const account of [teacher, secondTeacher]) {
    await signIn(account);
    const { id: submission } = (await db.query('insert into public.teacher_profile_submissions(profile) values ($1) returning id', [JSON.stringify(profile)])).rows[0];
    await signIn(staff);
    await db.query("select public.review_teacher_profile($1,'approved','')", [submission]);
  }
  const createNeed = (notes = 'Work on fractions') => db.query(`
    insert into public.learning_requests(subject,lesson_format,level,language,preferred_time,notes,budget_rupees)
    values ('Maths','group','Classes 6–8','Manipuri','Flexible',$1,250) returning id
  `, [notes]);
  const board = () => db.query('select * from public.list_learning_needs()');
  const submitOffer = (request, amount = 200) => db.query(
    "select public.submit_learning_offer($1,$2,'Weekly practice, evenings') as id", [request, amount]
  );
  const accept = (request, offer) => db.query('select public.resolve_learning_request($1,$2)', [request, offer]);

  await signIn(null);
  await assert.rejects(board(), { code: '42501' });
  await signIn(guardian);
  await assert.rejects(createNeed('Call 9876543210'), { code: '23514' });
  const request = (await createNeed()).rows[0].id;
  const secondRequest = (await createNeed('Practise algebra')).rows[0].id;
  await signIn(stranger);
  assert.deepEqual((await db.query('select id from public.learning_requests')).rows, []);
  await signIn(unapproved);
  assert.deepEqual((await board()).rows, []);
  await assert.rejects(submitOffer(request), { code: '42501' });
  await assert.rejects(createNeed(), { code: '42501' });
  await signIn(teacher);
  const match = (await board()).rows.find(row => row.id === request);
  assert.equal(match.subject, 'Maths');
  assert.equal(Object.hasOwn(match, 'guardian_id'), false);
  assert.deepEqual((await db.query('select id from public.learning_requests')).rows, []);
  const offer = (await submitOffer(request)).rows[0].id;
  const unrelatedOffer = (await submitOffer(secondRequest)).rows[0].id;
  await assert.rejects(submitOffer(request), { code: '23505' });
  await signIn(secondTeacher);
  const rejected = (await submitOffer(request, 225)).rows[0].id;
  assert.deepEqual((await db.query('select id from public.learning_offers')).rows, [{ id: rejected }]);
  await signIn(stranger);
  await assert.rejects(accept(request, offer), { code: '42501' });
  await signIn(guardian);
  await assert.rejects(accept(request, unrelatedOffer), { code: '22023' });
  await accept(request, offer);
  await accept(request, offer);
  await assert.rejects(accept(request, rejected), { code: '22023' });
  await accept(secondRequest, null);
  assert.deepEqual((await db.query('select status from public.learning_requests order by resolved_at')).rows.map(row => row.status), ['matched', 'closed']);
  await signIn(secondTeacher);
  assert.deepEqual((await db.query('select id,status from public.my_learning_offers()')).rows, [{ id: rejected, status: 'not_selected' }]);
  assert.deepEqual((await board()).rows, []);
  await assert.rejects(submitOffer(secondRequest), { code: '22023' });
});
