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
    create role service_role;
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
  for (const file of ['20261206000000_school_progress.sql', '20261206010000_teacher_profiles.sql', '20261206020000_pilot_bookings.sql',
    '20261206030000_learning_requests.sql', '20261206040000_matched_class_operations.sql', '20261206050000_sandbox_checkout.sql',
    '20261206060000_verified_lesson_followup.sql', '20261206070000_consented_replays.sql',
    '20261206080000_assisted_classroom.sql', '20261206181739_marketplace_content_editor.sql',
    '20261206205923_teacher_led_pilot_schedule.sql']) {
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

  await setRole(guardian);
  const request = (await db.query(`
    insert into public.learning_requests(subject,lesson_format,level,language,preferred_time,notes,budget_rupees)
    values ('Maths','group','Classes 6–8','Manipuri','Flexible','Work on fractions',250) returning id
  `)).rows[0].id;
  await setRole(teacher);
  const offer = (await db.query("select public.submit_learning_offer($1,200,'Fraction practice') as id", [request])).rows[0].id;
  await setRole(guardian);
  await db.query('select public.resolve_learning_request($1,$2)', [request, offer]);
  await setRole(staff);
  assert.equal((await db.query('select request_id from public.list_pilot_matches()')).rows[0].request_id, request);
  const matchedStart = new Date(Date.now() + 3 * 60 * 60000).toISOString();
  const matched = (await db.query("select public.schedule_matched_pilot_class($1,$2,'verified-room-44') as id", [request, matchedStart])).rows[0].id;
  await setRole(otherGuardian);
  assert.deepEqual((await db.query('select id from public.pilot_sessions where id=$1', [matched])).rows, []);
  await assert.rejects(db.query('select public.reserve_pilot_seat($1,$2,$3)', [matched, otherLearner, otherGuardian]), { code: '42501' });
  await setRole(guardian);
  assert.equal((await db.query('select public.matched_class_for_guardian($1) as id', [request])).rows[0].id, matched);
  await db.query('select public.reserve_pilot_seat($1,$2,$3)', [matched, learner, guardian]);
  await assert.rejects(db.query("select public.cancel_pilot_class($1,'No slot')", [matched]), { code: '42501' });
  await setRole(staff);
  await db.query("select public.cancel_pilot_class($1,'Teacher unavailable')", [matched]);
  await setRole(guardian);
  assert.equal((await db.query('select public.matched_class_for_guardian($1) as id', [request])).rows[0].id, null);
  assert.ok((await db.query('select cancelled_at from public.pilot_sessions where id=$1', [matched])).rows[0].cancelled_at);
  assert.deepEqual((await db.query('select room_id from public.classroom_memberships where session_id=$1', [matched])).rows, []);
  await assert.rejects(db.query('select public.reserve_pilot_seat($1,$2,$3)', [matched, learner, guardian]), { code: '22023' });

  const prepared = () => db.query('select public.prepare_test_checkout($1,$2) as checkout', [offer, learner]);
  const order = (await prepared()).rows[0].checkout;
  assert.equal(order.amount_paise, 20000);
  assert.equal((await prepared()).rows[0].checkout.id, order.id);
  await assert.rejects(db.query('select public.claim_test_order_creation($1)', [order.id]), { code: '42501' });
  await setRole(otherGuardian);
  await assert.rejects(db.query('select public.prepare_test_checkout($1,$2)', [offer, otherLearner]), { code: '22023' });
  assert.deepEqual((await db.query('select id from public.test_checkout_orders')).rows, []);
  await setRole(teacher);
  assert.deepEqual((await db.query('select id from public.test_checkout_orders')).rows, []);
  await setRole(staff);
  assert.deepEqual((await db.query('select id from public.test_checkout_orders')).rows, [{ id: order.id }]);
  await db.exec('reset role; set role service_role');
  const claim = () => db.query('select public.claim_test_order_creation($1) as created', [order.id]);
  assert.equal((await claim()).rows[0].created, true);
  assert.equal((await claim()).rows[0].created, false);
  await db.query("select public.attach_test_provider_order($1,'order_test123456')", [order.id]);
  const capture = amount => db.query("select public.record_test_payment_capture('event_capture123','order_test123456','pay_test123456',$1)", [amount]);
  await assert.rejects(capture(19900), { code: '22023' });
  await capture(20000);
  await capture(20000);
  await setRole(guardian);
  assert.equal((await prepared()).rows[0].checkout.status, 'captured');
  assert.deepEqual((await db.query('select room_id from public.classroom_memberships where session_id=$1', [matched])).rows, []);
  await db.exec('reset role');
  assert.equal((await db.query('select count(*)::int as events from onlineoja_private.test_capture_events')).rows[0].events, 1);

  const completed = 'c0000000-0000-4000-8000-000000000001';
  const providerSession = '63172c2d3e3d9fdb008322e1';
  const lessonPdf = `${completed}/c0000000-0000-4000-8000-000000000002.pdf`;
  await db.query("insert into public.pilot_sessions values ($1,$2,'Maths',now()-interval '2 hours',now()-interval '1 hour',3,null)", [completed, slug]);
  await db.query("insert into onlineoja_private.pilot_room_assignments values ($1,$2,'classroom-verified')", [completed, teacher]);
  await db.query("insert into public.pilot_bookings(session_id,learner_id,guardian_id,attendee_id) values ($1,$2,$3,$3),($1,$4,$5,$5)", [completed, learner, guardian, otherLearner, otherGuardian]);
  await db.query("insert into storage.objects(bucket_id,name) values ('lesson-pdfs',$1)", [lessonPdf]);
  await setRole(guardian);
  const postReview = () => db.query("select public.submit_guardian_review($1,$2,4::smallint,'Clear examples and patient guidance') as id", [completed, learner]);
  await assert.rejects(postReview(), { code: '42501' });
  await assert.rejects(db.query('select public.record_provider_attendance($1,$2,$3,$4)', [completed, providerSession, staff, [guardian]]), { code: '42501' });
  await setRole(staff);
  assert.equal((await db.query('select public.attendance_import_target($1) as target', [completed])).rows[0].target.room_id, 'classroom-verified');
  await db.exec('reset role; set role service_role');
  const verify = () => db.query('select public.record_provider_attendance($1,$2,$3,$4) as count', [completed, providerSession, staff, [guardian]]);
  assert.equal((await verify()).rows[0].count, 1);
  assert.equal((await verify()).rows[0].count, 1);
  await setRole(otherGuardian);
  assert.deepEqual((await db.query('select * from public.list_guardian_reviews()')).rows, []);
  await assert.rejects(db.query('select public.publish_lesson_pdf($1,$2)', [completed, lessonPdf]), { code: '42501' });
  await setRole(teacher);
  await db.query('select public.publish_lesson_pdf($1,$2)', [completed, lessonPdf]);
  await setRole(guardian);
  const { material } = (await db.query('select public.lesson_pdf_download($1) as material', [completed])).rows[0];
  assert.equal(material.object_path, lessonPdf);
  assert.match(material.watermark, /^[a-f0-9]{12}$/);
  assert.deepEqual((await db.query("select name from storage.objects where bucket_id='lesson-pdfs'")).rows, []);
  const review = (await postReview()).rows[0].id;
  assert.equal((await postReview()).rows[0].id, review);
  await assert.rejects(db.query('select public.moderate_guardian_review($1,true)', [review]), { code: '42501' });
  await setRole(staff);
  await db.query('select public.moderate_guardian_review($1,true)', [review]);
  await setRole(null, 'anon');
  assert.deepEqual((await db.query('select rating,comments from public.teacher_verified_reviews')).rows,
    [{ rating: 4, comments: 'Clear examples and patient guidance' }]);
  await assert.rejects(db.query('select public.lesson_pdf_download($1)', [completed]), { code: '42501' });

  const consent = (id, decision) => db.query('select public.set_replay_consent($1,$2)', [id, decision]);
  const target = async () => (await db.query('select public.replay_import_target($1) as target', [completed])).rows[0].target;
  const playback = async () => (await db.query('select public.replay_playback($1) as replay', [completed])).rows[0].replay;
  const asset = '6425320e94091a5af841456f';
  const job = '642531cf94091a5af841456d';
  await db.exec('reset role');
  const { start, stop } = (await db.query(`
    select starts_at + interval '1 minute' as start, ends_at as stop from public.pilot_sessions where id=$1
  `, [completed])).rows[0];
  const publish = actor => db.query('select public.publish_verified_replay($1,$2,$3,$4,$5,$6) as expiry',
    [completed, asset, job, start.toISOString(), stop.toISOString(), actor]);
  // Use a test clock fixture for decisions made before an already completed lesson.
  const seedConsent = id => db.query(`
    insert into onlineoja_private.replay_consents (session_id,user_id,accepted,decided_at)
    select id,$2,true,starts_at - interval '1 minute' from public.pilot_sessions where id=$1
  `, [completed, id]);

  await setRole(null, 'anon');
  await assert.rejects(playback(), { code: '42501' });
  await setRole(otherGuardian);
  await assert.rejects(consent(session, true), { code: '42501' });
  await setRole(guardian);
  await consent(session, true);
  await consent(session, true);
  await assert.rejects(consent(completed, true), { code: '22023' });
  await assert.rejects(target(), { code: '42501' });
  await assert.rejects(publish(staff), { code: '42501' });
  const decisions = await db.query('select id,consent from public.list_replay_lessons() where id=$1', [session]);
  assert.deepEqual(decisions.rows, [{ id: session, consent: true }]);
  await setRole(staff);
  assert.equal(await target(), null);
  await db.exec('reset role');
  await seedConsent(teacher);
  await seedConsent(guardian);
  await setRole(staff);
  assert.equal(await target(), null);
  await db.exec('reset role');
  await seedConsent(otherGuardian);
  await setRole(staff);
  assert.deepEqual(new Set((await target()).allowed_users), new Set([teacher, guardian, otherGuardian]));
  await assert.rejects(publish(staff), { code: '42501' });
  await db.exec('reset role; set role service_role');
  await assert.rejects(publish(teacher), { code: '42501' });
  const published = (await publish(staff)).rows[0].expiry;
  assert.ok(published > new Date());
  assert.deepEqual((await publish(staff)).rows, [{ expiry: published }]);
  await setRole(guardian);
  const replay = await playback();
  assert.equal(replay.asset_id, asset);
  assert.match(replay.watermark, /^[A-F0-9]{12}$/);
  await setRole(otherGuardian);
  assert.notEqual((await playback()).watermark, replay.watermark);
  await setRole(child);
  assert.equal(await playback(), null);
  await setRole(staff);
  assert.equal(await playback(), null);
  await setRole(guardian);
  await assert.rejects(db.query('select public.withdraw_pilot_replay($1)', [completed]), { code: '42501' });
  await consent(completed, false);
  await setRole(teacher);
  assert.equal(await playback(), null);
  await setRole(staff);
  assert.equal(await target(), null);

  const newClass = (await db.query("select public.schedule_pilot_class($1,$2,1,'room-assisted-class') as id",
    [slug, new Date(Date.now() + 4 * 3600000).toISOString()])).rows[0].id;
  const invite = (id, email, name) => db.query('select public.invite_classroom_learner($1,$2,$3) as send', [id,email,name]);
  const accept = (id, existing = null) => db.query('select public.accept_classroom_invite($1,$2) as class', [id,existing]);
  const startClass = () => db.query('select public.start_classroom_lesson($1)', [session]);
  const lobby = async () => (await db.query('select * from public.classroom_lobby()')).rows;
  await assert.rejects(invite(newClass, otherGuardian + '@example.test', 'Second'), { code: '42501' });
  await setRole(teacher);
  assert.equal((await invite(newClass, otherGuardian.toUpperCase() + '@EXAMPLE.TEST', 'Second')).rows[0].send, true);
  assert.equal((await invite(newClass, otherGuardian + '@example.test', 'Second')).rows[0].send, false);
  await invite(session, otherGuardian + '@example.test', 'Second');
  await setRole(guardian);
  assert.equal((await db.query('select public.classroom_guardian_invite($1) as name', [newClass])).rows[0].name, null);
  await assert.rejects(accept(newClass), { code: '42501' });
  assert.equal((await lobby()).find(row => row.session_id === session).started_at, null);
  await assert.rejects(startClass(), { code: '42501' });
  await setRole(otherGuardian);
  assert.equal((await db.query('select public.classroom_guardian_invite($1) as name', [newClass])).rows[0].name, 'Second');
  await assert.rejects(accept(session), /class is full/);
  await assert.rejects(accept(newClass, learner), { code: '42501' });
  assert.equal((await accept(newClass, otherLearner)).rows[0].class, newClass);
  assert.equal((await accept(newClass, otherLearner)).rows[0].class, newClass);
  assert.equal((await lobby()).some(row => row.session_id === session), false);

  await setRole(teacher);
  await startClass();
  const firstStart = (await lobby()).find(row => row.session_id === session).started_at;
  assert.ok(firstStart);
  await startClass();
  assert.deepEqual((await lobby()).find(row => row.session_id === session).started_at, firstStart);
  const liveFile = session + '/c0000000-0000-4000-8000-000000000005.pdf';
  const present = (path, page) => db.query('select public.share_classroom_page($1,$2,$3)', [session,path,page]);
  await db.query("insert into storage.objects values ('classroom-pdf',$1)", [liveFile]);
  await assert.rejects(present(lessonPdf, 2), { code: '22023' });
  await present(liveFile, 8);
  await setRole(guardian);
  const lesson = (await lobby()).find(row => row.session_id === session);
  assert.equal(lesson.pdf_path, liveFile);
  assert.equal(lesson.pdf_page, 8);
  await assert.rejects(present(liveFile, 2), { code: '42501' });
  const register = (account, endpoint) => db.query('select public.set_classroom_push_device($1,$2,$3)', [account, endpoint, '{"a":"b"}']);
  const claimPush = account => db.query('select endpoint from public.claim_classroom_push($1,$2)', [session, account]);
  await assert.rejects(register(guardian, 'guardian-device'), { code: '42501' });
  await assert.rejects(claimPush(teacher), { code: '42501' });
  await db.exec('reset role; set role service_role');
  await register(guardian, 'guardian-device');
  await register(otherGuardian, 'other-device');
  await assert.rejects(register(otherGuardian, 'guardian-device'), { code: '42501' });
  assert.deepEqual((await claimPush(guardian)).rows, []);
  assert.deepEqual((await claimPush(teacher)).rows, [{ endpoint: 'guardian-device' }]);
  assert.deepEqual((await claimPush(teacher)).rows, []);

  await db.exec('reset role');
  await db.query('insert into onlineoja_private.site_content_editors(user_id) values ($1)', [staff]);
  const publishSite = () => db.query("select public.publish_site_content(1,'{\"heroTitle\":\"Find your teacher.\"}'::jsonb) as revision");
  await setRole(null,'anon');
  assert.equal((await db.query('select version from public.site_public_content')).rows[0].version, 1);
  await assert.rejects(db.query('select * from public.teacher_plan_catalog'), { code: '42501' });
  await assert.rejects(publishSite(), { code: '42501' });
  await setRole(guardian);
  assert.deepEqual((await db.query('select title from public.teacher_plan_catalog')).rows, []);
  await assert.rejects(publishSite(), { code: '42501' });
  const object = id => id + '/d0000000-0000-4000-8000-000000000001.jpg';
  const uploadSite = id => db.query("insert into storage.objects values ('site-media',$1)", [object(id)]);
  await assert.rejects(uploadSite(guardian), { code: '42501' });
  await setRole(teacher);
  assert.equal((await db.query("select monthly_rupees from public.teacher_plan_catalog where code='solo-plus'")).rows[0].monthly_rupees, 1300);
  assert.equal((await db.query("update public.teacher_plan_catalog set monthly_rupees=1 where code='solo-plus'")).affectedRows, 0);
  await setRole(staff);
  await assert.rejects(uploadSite(teacher), { code: '42501' });
  await uploadSite(staff);
  assert.equal((await publishSite()).rows[0].revision, 2);
  await assert.rejects(publishSite(), { code: '40001' });
  await setRole(null,'anon');
  assert.equal((await db.query('select content from public.site_public_content')).rows[0].content.heroTitle, 'Find your teacher.');

  const selfStart = new Date(Date.now() + 6 * 3600000).toISOString();
  const prepareRoom = async (actor, time = selfStart, seats = 1) =>
    (await db.query('select public.prepare_teacher_room($1,$2,$3) as result', [actor, time, seats])).rows[0].result;
  await setRole(teacher);
  await assert.rejects(prepareRoom(teacher), { code: '42501' });
  await db.exec('reset role; set role service_role');
  assert.equal((await prepareRoom(guardian)).status, 'forbidden');
  assert.equal((await prepareRoom(teacher, selfStart, 11)).status, 'invalid');
  const reservation = await prepareRoom(teacher);
  assert.equal(reservation.status, 'prepare');
  assert.deepEqual(await prepareRoom(teacher), reservation);
  assert.equal((await prepareRoom(teacher, selfStart, 2)).status, 'different_capacity');
  assert.equal((await prepareRoom(teacher, new Date(Date.parse(selfStart) + 30 * 60000).toISOString())).status, 'overlap');
  const finishRoom = async (actor, room) => (await db.query('select public.finish_teacher_room($1,$2,$3) as id',
    [actor, reservation.request_id, room])).rows[0].id;
  const assignedRoom = '642531cf94091a5af841456e';
  await assert.rejects(finishRoom(guardian, assignedRoom), { code: '42501' });
  assert.equal((await prepareRoom(teacher)).status, 'prepare');
  const selfClass = await finishRoom(teacher, assignedRoom);
  assert.equal(await finishRoom(teacher, assignedRoom), selfClass);
  await assert.rejects(finishRoom(teacher, asset), { code: '23505' });
  assert.deepEqual(await prepareRoom(teacher), { status: 'scheduled', class_id: selfClass });
  await setRole(teacher);
  assert.ok((await lobby()).some(row => row.session_id === selfClass && row.room_role === 'teacher'));
  await invite(selfClass, otherGuardian + '@example.test', 'Second');
  await setRole(otherGuardian);
  assert.equal((await accept(selfClass, otherLearner)).rows[0].class, selfClass);
  assert.ok((await lobby()).some(row => row.session_id === selfClass && row.room_role === 'listener'));
});
