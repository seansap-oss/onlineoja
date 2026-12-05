# OnlineOja

The first web release is an interactive preview built with Next.js. Explore the sample classes, switch between demo student, guardian, and teacher views, publish a report with a short voice note, and open and acknowledge it as the guardian. Demo reports stay in the current browser. Use fictional data only. The public preview does not process bookings or payments.

## Run locally

```text
npm ci
npm run dev
npm run build
```

## Private classroom pilot

1. Use a dedicated OnlineOja Supabase project. Apply the migration in `supabase/migrations` in a staging project and verify it against the intended roles. Enable phone OTP with the project's approved SMS provider and invite pilot users.
2. Create a 100ms classroom template with `teacher`, `listener`, and `speaker`. Allow the teacher to change roles. Listeners subscribe to media and can use chat, reactions, and hand raise but do not publish audio or video. Speakers can publish microphone audio after unmuting themselves. Teachers can publish audio and video.
3. Add the four values from `.env.example` as environment variables. Keep the 100ms app secret server-side. Add real session windows and membership records using the same session UUID and 100ms room ID for each participant.
4. Exercise `/live` with teacher and learner accounts in separate browser profiles. Confirm mic permission, hand-raise order as observed by the teacher, speaker promotion and demotion, restricted PDF sharing, and reconnection before inviting students.

The same Supabase pilot also enables `/progress`. Link each invited account to a learner record as student, guardian, or assigned teacher. Verify separate logins, report publishing, private audio playback, and receipt order. The default public profile remains a browser-only demo. Outbound report notifications, administration, attendance-backed reviews, watermarked downloads, payments, and recording/archive processing are separate implementation work. See [PRODUCT.md](PRODUCT.md) for the full product brief.

## Teacher profile pilot

Apply `20261206010000_teacher_profiles.sql` on the same OnlineOja database. Allow `https://onlineoja.vercel.app/account` as an Auth redirect and configure email delivery. Invite an approved test teacher and a separate staff reviewer. Add the reviewer's Auth user ID to `public.teacher_profile_reviewers` through the Supabase dashboard. Deploy with `NEXT_PUBLIC_TEACHER_PILOT=true` only after the migration and sign-in checks pass. Never use the fictional preview identities as verified accounts.

An invited teacher can sign in at `/account`, save a private draft, and submit a snapshot. An authorised reviewer at `/staff/teacher-profiles` can request changes or publish the submitted snapshot. Draft edits and pending revisions do not change the previous approved listing.
