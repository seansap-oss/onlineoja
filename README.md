# OnlineOja

The first web release is an interactive preview built with Next.js. Explore the sample classes, switch between demo student, guardian, and teacher views, publish a report with a short voice note, and open and acknowledge it as the guardian. Demo reports stay in the current browser. Use fictional data only. The public preview does not process bookings or payments.

## Run locally

```text
npm ci
npm run dev
npm run build
```

## Build and release reporting

The footer displays the package version and the deployed build's date and time in India Standard Time. The timestamp is captured once before each build. Bump the package version for each release using `npm version patch --no-git-tag-version` or the appropriate minor/major increment, and commit the package file and lockfile together. After each deployment, report the displayed version and timestamp, what changed, what passed verification, and what remains before launch. The build label can be removed from the shared layout when it is no longer needed.

## Private classroom pilot

1. Use a dedicated OnlineOja Supabase project. Apply the migration in `supabase/migrations` in a staging project and verify it against the intended roles. Enable phone OTP with the project's approved SMS provider and invite pilot users.
2. Create a 100ms classroom template with `teacher`, `listener`, and `speaker`. Allow the teacher to change roles. Listeners subscribe to media and can use chat, reactions, and hand raise but do not publish audio or video. Speakers can publish microphone audio after unmuting themselves. Teachers can publish audio and video.
3. Add the four values from `.env.example` as environment variables. Keep the 100ms app secret server-side. Add real session windows and membership records using the same session UUID and 100ms room ID for each participant.
4. Exercise `/live` with teacher and learner accounts in separate browser profiles. Confirm mic permission, hand-raise order as observed by the teacher, speaker promotion and demotion, restricted PDF sharing, and reconnection before inviting students.

The same Supabase pilot also enables `/progress`. Link each invited account to a learner record as student, guardian, or assigned teacher. Verify separate logins, report publishing, private audio playback, and receipt order. The default public profile remains a browser-only demo. Outbound report notifications, administration, attendance-backed reviews, watermarked downloads, payments, and recording/archive processing are separate implementation work. See [PRODUCT.md](PRODUCT.md) for the full product brief.

## Teacher profile pilot

Apply `20261206010000_teacher_profiles.sql` on the same OnlineOja database. Allow `https://onlineoja.vercel.app/account` as an Auth redirect and configure email delivery. Invite an approved test teacher and a separate staff reviewer. Add the reviewer's Auth user ID to `public.teacher_profile_reviewers` through the Supabase dashboard. Deploy with `NEXT_PUBLIC_TEACHER_PILOT=true` only after the migration and sign-in checks pass. Never use the fictional preview identities as verified accounts.

An invited teacher can sign in at `/account`, save a private draft, and submit a snapshot. An authorised reviewer at `/staff/teacher-profiles` can request changes or publish the submitted snapshot. Draft edits and pending revisions do not change the previous approved listing.

## Free lesson pilot

Apply `20261206020000_pilot_bookings.sql` after the audited school and teacher migrations on the same project. Invite a teacher, guardian, and separate staff reviewer via Supabase. After the guardian has confirmed the invitation, obtain their consent and use `/staff/pilot` to link a learner display name. Approve the teacher, create a verified 100ms room using the classroom template, and schedule a class by supplying that room ID in the staff form. Enable `NEXT_PUBLIC_LESSON_PILOT=true` after the teacher pilot, room configuration, and environment checks. Keep each flag off in environments without its prerequisites.

The guardian reserves one free seat in `/pilot` and joins from the guardian account. The database creates the teacher and attendee memberships, grants the assigned teacher access to the booked learner for reports, and serializes reservations per class. Repeated identical reservations return the same result. Failed or duplicate reservations cannot grant another membership. Only authorised room participants can access PDFs during the room window. The guardian can acknowledge the progress report at `/progress`. Verify with separate accounts before inviting families.

The pilot does not accept payment. Live provider access, publication policies, cancellation and rescheduling support, payment and settlement remain production work.

## Learning-request pilot

After applying the school and teacher migrations, apply `20261206030000_learning_requests.sql`. Enable `NEXT_PUBLIC_REQUEST_PILOT=true` after verifying invited accounts and the request permissions. A linked guardian can post at `/requests`. Approved teachers can see an anonymised request summary and submit one offer for the class type they teach. The guardian can accept one offer or close the request. Other offers are marked not selected. Accepting an offer records the match and does not reserve a timed lesson, collect payment, or grant classroom access.

Apply `20261206040000_matched_class_operations.sql` after the requests migration. Staff can schedule a free, one-seat class for an accepted offer from `/staff/pilot`. It is visible only to that family, their assigned teacher, and staff. The guardian still reserves the seat. Staff can cancel before the classroom opens. Cancellation preserves the reservation record and removes classroom access. Staff can schedule a new slot for the request after cancellation.

## Razorpay test checkout

Apply `20261206050000_sandbox_checkout.sql` to the authorized OnlineOja project. Enable `NEXT_PUBLIC_TEST_CHECKOUT_ENABLED=true` only in the approved test environment, alongside the teacher and request pilot flags. Set `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_TEST_KEY_ID`, `RAZORPAY_TEST_KEY_SECRET`, and `RAZORPAY_TEST_WEBHOOK_SECRET` as server settings. Use the existing public Supabase URL and publishable key. The checkout server accepts keys with a `rzp_test_` prefix for the exact OnlineOja project. Configure the Razorpay Test Mode `payment.captured` webhook to `/api/test-checkout/webhook`. Keep test orders and receipts separate from future live orders.

From an accepted priced offer, the linked guardian can open Test Checkout. The server prices the order from the accepted offer. Captures are matched by provider order and amount using a signed webhook or a staff-initiated Razorpay API lookup. Staff can recover an interrupted order creation at `/staff/test-checkout` by looking up its exact receipt in Razorpay Test Mode and entering the order ID. Staff may verify a delayed capture there. The ledger’s 30% display is an illustration before fees and GST. Test payments do not book a seat, grant classroom access, transfer money, or trigger settlement.

## Attendance, verified reviews, and lesson PDFs

Apply `20261206060000_verified_lesson_followup.sql` after the earlier OnlineOja migrations. In an authorised pilot environment, set `NEXT_PUBLIC_FOLLOWUP_PILOT=true` alongside the teacher and lesson flags. The server requires the exact OnlineOja database and its server-only `SUPABASE_SERVICE_ROLE_KEY`. Attendance also uses the existing 100ms management credentials `HMS_ACCESS_KEY` and `HMS_APP_SECRET`.

After a completed class, staff enter its completed 100ms session ID at `/staff/lesson-followup`. The server fetches the provider session, checks the room and scheduled window, and imports booked learners whose attendee accounts overlapped the assigned teacher. Guardians can submit feedback from `/reviews` after verified attendance. Staff moderate the feedback before it appears on the approved teacher’s public profile. Demo profiles do not collect reviews.

Teachers and staff publish private PDFs at `/materials`. Eligible booked accounts can download after class. The API stamps every page with an account-and-class reference and never gives browsers the private source file. Keep the pilot files to 3 MB and 30 pages.

### Private replay pilot

Apply `20261206070000_consented_replays.sql` after the lesson follow-up migration. Start in an authorised test environment with the earlier pilot flags, 100ms management credentials, and `NEXT_PUBLIC_REPLAY_PILOT=true`. Verify the exact provider recording and session roster with an invited teacher, staff reviewer, guardian, and booked attendee. Also test with a signed-in account outside that class. Keep the public flag disabled until the checks pass.

The teacher and each booking guardian set permission at `/replays` before class. Staff can publish an existing 100ms composite MP4 at `/staff/replays` after class. The API checks the assigned room, recording time, and roster. The provider recording must have been started only after permission was confirmed. Automatic recording and permanently watermarked video exports are pending.

Replays remain available for up to seven days, subject to provider retention. The player shows an account-specific watermark. Withdrawal blocks new links immediately. Links already issued can remain valid for up to five minutes, and video already buffered can remain viewable. Use controlled private recording storage in 100ms and verify that the asset remains available for the promised access period.

### Teacher-assisted classroom pilot

Apply `20261206080000_assisted_classroom.sql` to the designated OnlineOja project after the preceding migrations. In an authorised preview set `NEXT_PUBLIC_ASSISTED_CLASSROOM=true` with the teacher and lesson flags, existing 100ms credentials, and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Set `CLASSROOM_INVITE_ORIGIN` to that preview’s HTTPS origin. Add the preview’s `/account?class=…` destinations to Supabase Auth’s allowed redirect URLs and verify both new guardian invitation email and existing-account sign-in with the project mail provider.

On `/live` the assigned teacher can create a guardian invitation for a scheduled group class. The guardian verifies the invited email, accepts the invitation, and reserves a seat for a new or existing learner profile. The learner enters through the guardian’s account for this pilot. The teacher starts the assigned room with microphone and camera off. The waiting page shows when to join and can play a chime if enabled. The teacher can upload a private PDF and share a page number. The page number stays available for late arrivals, and the native browser PDF viewer may open on that page where supported.

For background device alerts configure matching VAPID keys in `NEXT_PUBLIC_CLASSROOM_PUSH_KEY` and `CLASSROOM_PUSH_PRIVATE_KEY` with a contact URI in `CLASSROOM_PUSH_SUBJECT`. Test opt-in, notification delivery to enrolled accounts only, notification tap into the correct class, and removal on sign-out. Test on the actual target phones, including an iPhone Home Screen installation. Device settings govern sound. The installable web app uses the existing sign-in flow, which may request a fresh sign-in when reopened.

### Teacher-scheduled free lessons

Apply `20261206205923_teacher_led_pilot_schedule.sql` to the same OnlineOja Supabase project. In the authorised pilot preview, enable `NEXT_PUBLIC_TEACHER_SCHEDULING` with `NEXT_PUBLIC_TEACHER_PILOT`, `NEXT_PUBLIC_LESSON_PILOT`, and `NEXT_PUBLIC_ASSISTED_CLASSROOM` after the matching checks. Configure `SUPABASE_SERVICE_ROLE_KEY`, `HMS_ACCESS_KEY`, `HMS_APP_SECRET`, and `HMS_PILOT_TEMPLATE_ID` in provider settings. Verify the 100ms template runs in India and has the `teacher`, `listener`, and `speaker` roles. Check that automatic browser recording is off.

Use an invited teacher and separate reviewer to approve a profile. From **Teaching tools**, the teacher chooses an IST time and learner seat count. OnlineOja creates the room and publishes the free class. If provisioning is interrupted, retry with the exact same time and seat count. Open **My classroom** to invite the guardian. The guardian accepts, books and joins when the teacher starts. After the lesson, verify PDF access and report acknowledgement. For a live watermark and attendance check, enable the separate follow-up pilot once its prerequisites are met.

### Website editor

Use `/staff/site-content` or hold the footer copyright symbol for five seconds. The project owner must invite the authorised staff email through Supabase, allow the exact HTTPS `/staff/site-content` Auth redirect, and assign the verified Auth user ID in `onlineoja_private.site_content_editors`. There is no shared admin credential. Roles for site editing and teacher review are separate.

Edit and publish marketplace copy, navigation, images, fictional or approved teacher presentation, Teaching Kits, guide text, and the footer company credit. Site images must be intended for public display. The editor allows JPG, PNG, and WebP up to 5 MB and uses distinct object paths for replacements. To avoid overwriting another editor’s work, a stale revision cannot publish. The teacher plan catalogue is visible only to signed-in approved teachers and site editors. Catalogue changes do not create subscriptions or collect fees.
