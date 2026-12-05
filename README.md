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
