# OnlineOja product and build brief

Use this document as the build prompt after design approval. Build **OnlineOja**, a Manipur-first online marketplace that connects families and adult learners with independent teachers. OnlineOja earns a service commission and runs the booking, classroom, payments, and support infrastructure. Let a teacher using an ordinary phone start class from their OnlineOja account. Make optional concierge services available throughout the teacher journey.

## 1. Platforms and design decision

Deliver mobile-first responsive web for desktop, phone, and tablet, then iOS and Android apps using the same backend and data model. Use Next.js and TypeScript for the website and admin console. Use Expo and React Native for the native apps, sharing validation, types, and design tokens where practical. Keep the classroom and payments behind provider interfaces. Verify phone/tablet features in the actual browser or native client. Review Apple and Google billing rules for live 1-to-1, group, subscription, and replay products before opening native checkout for each format.

- **A · Original look** — Warm cream, violet, and marigold, with expressive portraits and category illustrations. This is the recommended public marketplace direction. The original concept images remain as supplied. Apply **OnlineOja** as one word during implementation.
- **B · Updated look** — Warm cream, deep forest, mint, and coral. Use a quieter, denser layout with practical navigation for teachers and staff. This is recommended for the dashboards. It can also serve as the public design if a consistent, calmer visual style is preferred.
- If the combined direction is approved, keep one logo, shared typography, component shapes, iconography, interaction patterns, and accessibility standards across both surfaces. Use palette tokens for the public and work surfaces.

At launch use INR, Asia/Kolkata, and Manipur as the default region. Design English and Manipuri interface support and searchable subject aliases. Include Manipuri, English, Hindi, and configurable teaching languages. Use accessible contrast, keyboard navigation, resizable text, low-bandwidth pages, and actionable empty, waiting, error, and offline states.

Use stacked result cards and a filter sheet on phones, a two-column grid and a landscape classroom on tablets, and a filter sidebar and multi-column results on desktop. Keep the next booking or join action visible on small screens. Allow use of the tablet classroom in portrait when rotation is unavailable.

## 2. Discovery, enrolment, and learning requests

Use **Manipur first** as the small homepage label and **Find the right teacher. Grow with every class.** as the main tagline. Supporting copy reads **Explore live classes and feedback from families who attended.** Keep the tagline and search visible near the top on phones.

Let visitors browse without signing in. Lead with search and **Explore classes**, **Post a learning need**, and **Teach with us**. Support editable categories for Classes 1–5, 6–8, and 9–12, college, UPSC/State PSC, professional and vocational skills, coding, AI, design, music (including Pena), dance, arts, and languages. Let teachers propose new categories. Filter by subject, class level, school board, teaching language, format, billing unit, price, availability, and verified reviews. Include results counts, active filters, and a request CTA when results are empty.

Show teacher profiles with bio, credentials where verified, intro video, teaching languages, available times, class formats, and verified-attendance reviews. Class details show syllabus, duration, price and billing unit, actual dates or session count, remaining seats, prerequisites, cancellation terms, and replay policy. Teachers control individual and group rates. Offer earnings and price guidance as optional and explain any Featured Oza criteria. Never raise a rate or alter existing bookings automatically.

- **Private lesson** — Select one available time, confirm the price and policy, pay, and receive reminders and calendar details.
- **Group class** — Select a scheduled cohort with up to 10 learners plus one teacher. For 20 or 100 learners, create separate cohorts. Default to 60 minutes. Support single sessions, fixed courses, and monthly enrolments. Show dates and cadence such as three or four days per week. Plan for manual renewal first. Treat automatic renewal as a separate, explicitly enabled provider flow.
- **Post a learning need** — Parent or adult student enters subject, grade, language, budget, timing, format, and goals. Verified teachers send price and schedule proposals. The family compares offers, accepts one, and checks out. Keep personal contact information and child identifiers away from public or teacher-facing request listings.
- **Booking lifecycle** — Hold the seat or slot during checkout, handle expired holds and late payments explicitly, and prevent overlapping teacher sessions and oversold cohorts. Support waitlists, reschedules, cancellations, no-shows, refunds, receipts, attendance, and reviews.

### Verified reviews and teacher recommendations

- Invite reviews only after a completed class with confirmed attendance. Tie each review to the reviewer, attendee, teacher, and qualifying booking or enrolment. For recurring classes, define a review opportunity and let people update their original feedback. Prevent repeated reviews from a single enrolment inflating the score. Use **Verified class**, **Parent**, and **Student** labels where appropriate, and show review count and date.
- For younger learners, ask the parent or guardian for feedback. Allow students in **Class 9 and above** to write their own feedback through the guardian-managed flow when eligible under the platform's age and consent settings. Adult learners can review directly. Use age-appropriate public display names and keep identifying details private.
- Invite feedback on clarity, pacing, engagement, reliability, and progress. Accept positive and critical feedback. Moderate spam, harassment, conflicts of interest, and personal information. Allow teacher replies and appeals with an audit history. Never populate live profiles with demo reviews or remove a review merely because it is negative.
- Recommend teachers by subject, class level, teaching language, schedule, budget, and format. Use the number, quality, and recency of verified reviews as ranking signals alongside fit. Avoid ranking a new teacher solely by a small sample of ratings. Explain matches plainly, such as **Teaches Class 7 Maths in Manipuri · 24 verified reviews**. Keep exam outcomes separate from reviews. Show results only when evidence and permission support publication, with context and without implying guaranteed marks.

## 3. Sign-in and the teacher experience

Offer **Student**, **Parent or guardian**, and **Teacher** with +91 SMS OTP. Offer Google sign-in for eligible adult users. Preserve the booking or application context after sign-in. Use a parent-managed learner profile and the required guardian consent for underage students. Parents can manage multiple learners, pay, receive reminders, and set recording permissions. Display required permissions separately from optional recording consent.

Keep messages involving minors visible to the guardian under the chosen safeguarding policy. Give families a clear way to report a class or message and contact support. Obtain teacher approval before publishing promotional assets that use their likeness or voice.

Teachers complete a short application with phone verification, subjects, levels, languages, village/city, availability, equipment and connectivity needs, and optional kit interest. Give teachers an assisted or self-service route. Staff can draft profiles, biographies, introduction videos, marketing and social media assets, course plans, and availability. Teachers approve their profile, prices, schedule, and commercial terms. Finance verifies payout details, while support provisions the classroom and runs a device check. Put the next class and **Start class** first on the teacher dashboard.

Let teachers compose drafts, write lesson notes, upload material, and send a course draft, classroom diagnostic, or written question to customer or technical support. Add ticket threading, attachments, triage, and status. Offer optional paid training, profile production, lesson setup, and in-person room setup with a defined scope and quote. A teacher can select **Use my own phone**, request help, or hire OnlineOja for a service. Show which assistance is included and which carries a fee before booking.

For administrators, grant access by invitation and server-managed role. Require MFA and verified session state for finance changes and other privileged actions. Use separate roles for catalogue, onboarding, technical support, finance, and fulfilment. Show sign-in, MFA, invite expiry, and access-denied screens. Log sensitive operations with actor, time, reason, and affected record.

## 4. Live classroom, learning materials, and recording

### School learner profile and private progress

Use one school learner record with separate student, linked guardian, and assigned teacher logins and views. A teacher can optionally send a weekly report or write an update at any time. Include quick marks for punctuality, homework, participation, understanding, and progress, plus a specific strength and what to practise next. Support a short voice note with preview before sending. Keep private remarks separate from public teacher reviews. Guardians can read, listen to, and explicitly acknowledge a report in their private timeline. Store delivery, read, and acknowledgment as separate timestamped events per guardian. Append corrections as new reports and preserve earlier reports and receipts.

Browsing and student or guardian accounts are free. Families pay for lessons, and the agreed OnlineOja commission comes from teacher proceeds. Four cohorts of ten learners represent up to 40 paid seats, depending on actual enrolments. Use those bookings and the teacher's rates to calculate revenue.

Use 100ms as the first web classroom provider. Assign teacher, listener, and speaker permissions. Order hand raises as the teacher receives them. The teacher can grant and revoke a learner's speaking permission, and the learner unmutes their own mic. Include in-room chat, reactions, and separately authorised private PDFs.

Evaluate 100ms first and a platform-managed Zoom integration as an alternative. Teachers and learners use one OnlineOja login. Platform accounts and licensing provide any required host identities. On booking confirmation create the room and reminders. Issue short-lived room tokens scoped to host or enrolled participant at start time. Verify the plan supports 60-minute classes, 10 learners plus the teacher, provider concurrency, and recording. Keep 1080p available where devices, networks, and provider entitlement support it. Adapt to weak networks with low-resolution, audio-only, and reconnect flows.

Include mic/camera preflight, input level meter, screen sharing or whiteboard, attendance, supervised chat or Q&A, and a teacher-controlled presenter mode. Expose compatible software audio controls such as input selection, noise suppression, echo cancellation, and voice or instrument presets. For audio DSP and mixer settings the browser cannot control, use a supported device utility or preconfigured hardware profile. Calibrate audio on the actual teaching device.

Make recording optional and visible before and during class. Start it automatically only where policy, consents, and provider settings permit. Prefer teacher video and lesson content where supported. A consent refusal or recording failure must have a clear class participation path. Use private storage and offer replays in My Classes with configurable expiry and download policy. Optionally archive an authorised copy to OnlineOja’s restricted Google Shared Drive. Monitor recording processing, failed transfers, retries, and deletion.

Watermark paid replays during playback with OnlineOja and a pseudonymous enrolment or session code. If portable video download is enabled, issue an authorised copy with the mark rendered into the video. Let the teacher retrieve their permitted copy under the recording policy. Watermark PDFs on the server when generating each learner’s downloadable copy, and keep original files private. Use short-lived access, revocation, and access logs. Avoid displaying children’s full names, phone numbers, or email addresses in any watermark. Watermarks discourage redistribution and help trace a copy. They cannot prevent screen capture.

## 5. Payment design and safeguards

Support two explicit course-level payment routes. Keep checkout collection and teacher settlement as separate fields and workflows. Show the legal payee and exact INR amount before payment.

1. **Gateway checkout** — Evaluate Razorpay UPI Intent or supported order-linked QR and Route linked-account settlements for verified teachers. Confirm access before enabling live marketplace splits. As of review, Razorpay publishes turnover and payer-payee eligibility requirements for Route. Evaluate a second eligible provider, such as Cashfree, only if OnlineOja needs it. Avoid changing the provider or payee during an existing checkout.
2. **OnlineOja business UPI** — Offer the organisation’s approved merchant UPI where the bank/payment provider explicitly supports the intended business and settlement flow. Prefer an order-specific, expiring, fixed-amount QR or approved UPI intent. If the approved path supports manual reconciliation only, show payment pending and let authorised finance staff match the actual bank credit and unique reference to the order. Payment screenshots can assist an investigation. They do not grant access or prove payment. A merchant UPI collection does not automatically create a teacher payout.

Show each course’s active collection route, masked verified teacher beneficiary, status, and approval history. Store approved payee and route versions server-side. To change a route or beneficiary, require separate proposer and approver, recent MFA, verified ownership through the provider or approved bank process, a change reason, and an audit record. Course editors and teachers cannot update a live payment destination. Provide **Freeze route** for a suspected issue.

On **Pay**, the backend resolves the active approved route, fixes the order amount, and creates the checkout with the provider. If OnlineOja generates its own allowed UPI QR, decode and compare the exact payee, amount, currency, and order reference against the approved order before display. For a provider-generated QR, validate its provider QR ID and use the response for the expected merchant account and order or amount under the provider's API contract. Fail closed on unknown, mismatched, disabled, or expired data. Display the verified business name and ask the payer to confirm it in their UPI app. Grant enrolment only after authenticated provider or bank confirmation matches the order. Verify webhook signatures, provider references, amount, currency, and permitted state transitions. Dedupe callback events and transaction references. Handle duplicated, late, and out-of-order events, partial refunds, transfer reversals, and charge disputes. A matching QR confirms the checkout destination. It does not confirm the transfer.

Separate **platform commission**, **gateway and settlement fees**, **GST or other tax**, **teacher proceeds**, and **adjustments** in the ledger. Store amounts as integer paise and snapshot the applied pricing and fee-rule versions per order. Seed the preview with the earlier 30/70 teaching commission example. Keep the mentioned **2.3% including GST** as an unresolved commercial term until confirmed as either a replacement platform commission or a provider fee reference. Confirm the actual contracted fees, GST basis and invoice issuer, who bears fees, and refund treatment before live charging. Provide receipts, tax-invoice support, payout histories, ERP exports, and exception reconciliation.

## 6. Admin console and operational workflows

- **Courses** — Create, duplicate, update, preview, publish, unpublish, archive, and version courses, classes, fee plans, and resources. Assign a teacher and substitute coverage as needed. Preserve sold terms and active enrolments when publishing edits. Highlight changes that require learner notification.
- **Enrolments** — Find a learner and assign a course/cohort with an access start, expiry, reason, and source such as paid, complimentary, imported, or sponsored. Apply booking and capacity rules. A manual assignment changes access and never fabricates a payment. Show audit history, progress, attendance, replay access, and revocation.
- **Teachers and support** — Review and verify applications, log coaching, create portfolios and marketing drafts, manage course assistance, test devices, triage teacher/student tickets, and schedule on-site visits.
- **Payments** — View collections, teacher beneficiaries, per-course routes, changes awaiting secondary approval, gateway and manual reconciliation, matched and unmatched transactions, refunds, transfers, settlements, and CSV/ERP sync status. Show a recoverable pending state for unmatched business UPI payments.
- **Tutor kits** — Track quotes, orders, stock, delivery, setup, and warranty. Target prices include **₹50,000 Phone Classroom** with compatible interface/mixer, close-talk mic, monitoring headphones, mount, lighting and power backup, **₹1,00,000 Pro Classroom** with XLR mic, DSP mixer, 1080p camera, acoustics and setup, and **₹2,00,000 Teaching Studio** with premium DSP mixer, two camera views or document camera, capture, calibrated audio, recording and installation. Verify compatibility and availability before quoting. Show which bundles assume existing hardware. Display instalment or EMI options only when the merchant and provider support them.

## 7. Supabase data model and ownership

Use Supabase Auth, Postgres, and private Storage, with server handlers or Edge Functions for trusted operations and background workers for recording processing and ERP retries. Use public catalogue projections for published content. Put financial and operational data in private schemas or otherwise restrict API access explicitly. Enable row-level security for exposed tables and scope policies to ownership, enrolment, or server-managed roles. Keep provider credentials and privileged service keys server-side. Use an SMS provider for OTP, rate-limit abuse, and avoid exposing private contact data in logs.

| Area | Proposed entities and relationships |
|---|---|
| Identity | `profiles`, `role_memberships`, `learner_profiles`, `guardian_links`, `teacher_profiles`, `teacher_applications`, `consents` |
| Catalogue | `subjects`, `teacher_subjects`, `courses`, `course_versions`, `offers`, `cohorts`, `sessions`, `availability`, `reviews`, `review_moderation_events`. Courses belong to a teacher, offers define formats and prices, and cohorts group scheduled sessions. Reviews link to attendance-backed eligibility. |
| Requests | `learning_requests`, `teacher_proposals`, `request_messages`. An accepted proposal references the resulting offer or booking. |
| Booking | `seat_holds`, `bookings`, `enrolments`, `enrolment_periods`, `attendance`. Enrolments connect learners to course access. Grant them from verified payments or audited admin assignments. |
| Payments | `payment_accounts`, `payment_route_versions`, `fee_rule_versions`, `orders`, `order_items`, `provider_events`, `ledger_entries`, `invoices`, `refunds`, `transfers`, `settlements`, `reconciliation_cases`. An order item snapshots its price and approved course route. Use unique provider event IDs and transaction references. |
| Teaching | `classrooms`, `recordings`, `media_assets`, `lesson_notes`, `access_grants`, `support_tickets`, `support_messages`. Check active access before issuing a recording, PDF, or room token. |
| Operations | `kit_products`, `kit_orders`, `service_quotes`, `service_visits`, `audit_events`, `erp_exports`. |

Use database transactions for seat claims, payment posting, and paired enrolment creation. Index foreign keys and browse, schedule, and access-policy predicates used by normal screens. Use signed links or authorised streaming for private media. Keep development, staging, and production integrations separate. Document privacy, parental consent, refund, recording, and retention policies. Schedule retries for recoverable failures and give staff a queue for irreconcilable records.

## 8. Build order and approval criteria

1. **Design approval.** Select public and staff visual directions. Review signup, course assignment, payment routing, and assisted teacher screens using sample data. Resolve the 2.3% commercial term before enabling live payment settings.
2. **Working web vertical slice.** Build search, course detail, OTP/Google and guardian flows, teacher onboarding, requests and offers, course creation and assignment, booking, and payment simulation against local or staging Supabase. Commit schema migrations, sample data, and setup instructions.
3. **Provider pilot.** Validate a 60-minute class with 10 learners and one teacher, low-bandwidth reconnect, consent and watermark access, successful live-mode test procedures through approved accounts, and teacher onboarding. Test competing final-seat purchases, invalid rate/route changes, payment retries and reversals, screenshots awaiting bank reconciliation, unauthorised replay/PDF access, revoked or expired roles, and review attempts without attendance or the required guardian permissions.
4. **Release.** Push to the user-supplied GitHub repository once authorised. Use a deployment service for the public web app, connect the domain, configure protected production secrets and provider callbacks, and validate the live site. Keep preview and production separate. Release native apps after device, checkout policy, signing, and store-review readiness. Hand over setup and recovery instructions and list any gated integrations.

### Implementation references

- [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Razorpay UPI](https://razorpay.com/docs/payments/payment-methods/upi/) and [Route eligibility](https://razorpay.com/docs/payments/route/)
- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) and [Google Play Payments policy](https://support.google.com/googleplay/android-developer/answer/10281818)
- [100ms pricing](https://www.100ms.live/pricing) and [Zoom's meeting limits](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0067966)
