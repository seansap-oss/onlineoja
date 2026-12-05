---
name: educational-upi-setup
description: Set up or review an Indian education website or tutoring marketplace with UPI checkout, per-course routing, tutor settlements, student enrolment, and finance administration. Use for payment security or to carry the marketplace onboarding, classroom, and support workflows into another educational build.
---

# Educational UPI setup

## Reuse the marketplace blueprint when in scope

For a full tutoring marketplace, start from these workflows and treat pricing, class size, geography, languages, vendors, and launch stages as project choices.

- Support both booking a published class and posting a structured learning request for verified teachers to answer. Show session count, schedule, seat limit, billing unit, and cancellation terms before payment. Create a temporary seat hold and publish the access confirmation after verified payment.
- Provide student, guardian, and teacher sign-in. Use guardian-managed access and consent where required. Keep staff sign-in invitation-only. Give teachers a choice of assisted or self-service onboarding, profile and course approval, device setup, and optional paid coaching.
- Give catalogue staff create/update/publish and assignment controls. Record the source and reason for paid, complimentary, imported, or sponsored enrolment. Add support tickets for lesson drafting, technical issues, and optional services.
- Give teachers a start-class action from the marketplace account. Verify provider plan limits, recording permissions, and low-bandwidth modes. Deliver paid video and PDFs through authorised access with watermarks that use pseudonymous identifiers. Watermark downloadable PDFs on the server and render the identifier into portable video copies where offered.
- Base verified reviews on completed attendance. Handle guardian and eligible student feedback, duplicate review attempts, and age-appropriate display. Rank recommendations by learning fit alongside review quality and count. Keep claimed exam outcomes separate from reviews and require evidence and permission before publishing them.
- Model identity/guardian links, classes and cohorts, orders and versioned payment routes, enrolments, recordings and permissions, and support tickets separately. Share authorisation and business rules across clients. Include staging, provider verification, and tested production handoff in the build plan. Keep the preferred visual design, platform stack, and publication destination specific to the user’s project.

## Establish the money flow

Identify the merchant of record, seller, collecting merchant, and settlement beneficiary for each product. Ask only about unresolved decisions that affect the work. Treat commission, gateway charge, settlement charge, GST, refund rules, and who bears fees as independent inputs. Record assumptions explicitly and leave disputed terms inactive for live charges. Use INR integer paise and versioned terms.

Verify current product, account, and eligibility documentation before choosing a route. Razorpay Route is a product with onboarding and eligibility conditions. Its availability cannot be inferred from ordinary gateway access. For direct UPI, confirm the merchant account and permitted funds flow with the bank or provider. Use a separate approved settlement workflow for teacher payouts. For native apps, verify the current store rules for each sold format and recording entitlement before enabling checkout.

- [Razorpay UPI checkout](https://razorpay.com/docs/payments/payment-methods/upi/)
- [Razorpay Route eligibility and linked accounts](https://razorpay.com/docs/payments/route/)
- [Razorpay QR API](https://razorpay.com/docs/api/qr-codes/)
- [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/)

## Lock the approved payee and order

Keep teacher beneficiaries and collection destinations in separate, server-managed records. Map the course or seller to an approved route version. Protect destination changes with finance roles, recent MFA, a second authorised approver, an ownership check, and an append-only audit history. Allow finance to freeze suspect destinations. Teachers and catalogue editors can request changes through support. They cannot replace an active QR or beneficiary.

On Pay, resolve the active route and amount on the server and bind both to the order. Prefer provider-supported UPI intent or an order-specific, fixed-amount, expiring QR. For a merchant QR constructed by the application, decode and compare supported fields for exact payee, amount, currency, and reference before rendering. For provider-issued QR, use the provider API response and verify the expected merchant/account and order or amount linkage under that provider's contract. Fail closed on mismatches or expired or frozen routes. Show the approved merchant name so the payer can check their UPI app. A pre-payment match validates the destination. It does not establish receipt of funds.

## Confirm and reconcile before granting course access

Verify provider webhook signatures and match provider account, order, amount, currency, and payment status. Treat signed or verified API/bank confirmation as the source of payment truth. Keep a manual business UPI order pending until authorised finance matches the actual credit to a unique reference and order. Never grant access from a redirect, screenshot, or unverified reference alone.

Use idempotent processing and unique provider event or credit references. Post financial entries and grant access consistently under retries. Define handling for late payment after seat expiry, partial refunds, reversals, and payout failures. Log reconciliation exceptions with retry and operator resolution paths. Track gross sales, fees, tax, commission, teacher share, transfers, and settlement events separately. Manual course assignments require separate audited entitlement records with a reason and never imply payment.

## Verify before using live accounts

Work with staging, test transactions, and fictional records until the user authorises live configuration. Verify an eligible payment, mismatched destination, replayed event, expired seat hold, duplicate bank reference, unauthorised role change, partial refund, and settlement discrepancy. Keep secrets out of client code and repository history. Document any provider, tax, or account decisions still open. Preserve the project’s deployment and publication approval boundary.
