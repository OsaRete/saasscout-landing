# MON-01.2 Stripe billing

## Payment authority

The application uses Stripe Node 23.3.0 with API version `2026-11-18.endive`. The webhook destination uses the same snapshot API version. The private catalog and `commercial.paid_periods` from MON-01.1 remain authoritative for feature access and quotas. Billing binds a customer to a verified Supabase account, and binds a subscription only to a completed Checkout Session whose ID the server recorded when creating Checkout. Stripe metadata locates that attempt. A redirect to Billing displays a confirmation state while its entitlement is still Free.

Checkout accepts a plan name. The server resolves the monthly USD price and verifies its product, mode, active state and exact amount against the catalog. A persisted customer creation key and Checkout attempt ID give retries stable Stripe idempotency keys. The account lease serializes Checkout, reconciliation and plan changes. A two-hour Checkout attempt can expire, be reused, or be replaced after the old session is expired. The server checks for an existing open subscription or paid period before offering a new one. Fixed configured URLs determine Checkout and Portal returns.

Webhook handlers check the signature over up to 512 KiB of raw bytes, reject mismatched versions or modes, and accept only the configured event types. The durable record stores event ID, type and processing timestamps. The event identifies the Stripe customer, and a fresh Stripe read under the account lease determines the changes. The lease token fences expired work. One database transaction records the verified periods, their invoice references, Billing state and event completion. Retries can recover from a network or database interruption. Duplicate deliveries and newly delivered older events use the latest Stripe state and preserve period usage. Failed delivery and contention return a retry status.

Reconciliation checks the customer, subscription, currency, single licensed subscription item, invoice parent, plan price, eligible service dates, captured Stripe payment and relevant payment exceptions. Normal periods require a paid subscription invoice whose line covers the entire interval. Pro upgrades require a paid Starter base and a settled Pro debit with the corresponding Starter proration credit. A legitimate zero-due upgrade adjustment is supported. Manual invoices, claimed out-of-band payment, unrelated lines and subscription status alone are insufficient. Payments recorded on other systems and fully credited base invoices require operator review under this initial card-only contract.

## Lifecycle

| Operation | Behavior |
| --- | --- |
| First purchase | Stripe-hosted Checkout collects a card. Verified payment opens the current monthly period using MON-01.1 Free carry-in rules. |
| Starter to Pro | Stripe pending update uses immediate proration. A settled upgrade raises the same allowance to 40 and keeps the counting start and renewal date. A payment action or failure leaves verified Starter access intact. |
| Pro to Starter | A Stripe schedule retains Pro through its paid boundary, applies Starter at the next boundary and releases after the first Starter phase. The next Starter allowance requires its own verified payment. |
| Cancellation | Stripe Portal and SaaSScout support cancellation at period end. SaaSScout releases a pending downgrade if the user cancels renewal. Reversing cancellation before the boundary retains the current period and usage. |
| Renewal and expiry | A verified renewal establishes the next interval. A failed renewal leaves only the previous verified coverage. If that coverage ends, access falls back to Free with existing history. An eligible recovered payment can establish coverage for the remainder of that interval. |
| Payment exceptions | A confirmed partial refund retains access while tracked consideration remains. A full refund, pending refund on a current proof, or adverse dispute withholds or revokes affected access. An unresolved refund or an adverse dispute blocks new verified periods while billing reviews the payment. A successful reversal can restore the same period and counting start. An upgrade-proof refund revokes the affected paid period under the initial conservative policy. |

The Stripe Customer Portal allows payment method changes, hosted invoice history and cancel-at-period-end. Disable portal plan changes, public portal sign-in, immediate cancellation, cancellation prorations and cancellation offers. SaaSScout owns plan changes and provides a link to the associated open Stripe invoice when payment needs attention. No card details, hosted payment URLs, Stripe event bodies, private research or evidence are persisted or copied into Stripe. Synthetic Stripe customers start with an opaque association key. Stripe collects the billing details needed to process payment.

The database migration `20261215140235_stripe_billing.sql` adds the private Stripe association, Checkout attempts, invoice proofs, payment exception references and event records. RLS is enabled, the tables grant no direct API role access and the service-only RPCs use fixed search paths. The migration keeps the original catalog, historical evidence, records and quotas in place.

## Local Sandbox setup

1. Use an isolated Supabase stack on loopback and apply the migrations. Use an app origin on loopback and a synthetic confirmed SaaSScout account. Configure an explicitly authorized Stripe Sandbox account and test key in the ignored `.env.stripe-sandbox.local` file under `BILLING_SANDBOX_ACCOUNT_ID` and `BILLING_SANDBOX_SECRET_KEY`. Keep the file private to the local user.
2. Run `node --env-file=.env.stripe-sandbox.local scripts/stripe-sandbox-setup.ts`. It verifies the expected Sandbox account before mutation and reuses the namespaced products, recurring prices and portal configuration. It prints only product, price and portal references. If the account already has approved prices created separately, wire those product and price IDs through the same server-side variables and verify them against the catalog.
3. Supply the Sandbox variables in [.env.example](../.env.example) to the isolated app. Set `BILLING_STRIPE_MODE=sandbox`, `BILLING_SANDBOX_PURCHASES=enabled`, and `BILLING_SANDBOX_APP_ORIGIN` to the isolated app origin. Forward only the events in `lib/billing/webhook.ts` with Stripe CLI, using the Sandbox key through its secure environment, `--latest` while its version matches the pin, `--events-from @self`, and `--forward-to <app-origin>/api/billing/webhook`. Put the CLI listener signing secret in the isolated app's `BILLING_SANDBOX_WEBHOOK_SECRET`. Use a pinned snapshot destination when the latest version differs. Keep listener output containing the signing secret private.
4. Sign in as the synthetic account, start Checkout, use Stripe's official successful test card, and confirm the local webhook received a success response. Verify Billing and the correct Discovery, Scan and Validation allowances. Open Customer Portal, execute a paid upgrade or a scheduled downgrade, and check period-end cancellation. Capture only Sandbox object IDs, status, dates and allowance results. Exercise failure and recovery with Stripe test scenarios or deterministic fixtures. Use generated test data for card fields and keep real payment details out of the test.

Official references include [Stripe Sandbox payments](https://docs.stripe.com/testing), [webhooks](https://docs.stripe.com/webhooks), [invoice payments](https://docs.stripe.com/api/invoice-payment/list), [pending updates](https://docs.stripe.com/billing/subscriptions/pending-updates), [subscription schedules](https://docs.stripe.com/billing/subscriptions/subscription-schedules), and [Customer Portal](https://docs.stripe.com/customer-management).

## Recovery and activation

For failed deliveries, inspect Stripe Workbench and the private event ledger by event reference. Correct the configuration or failure, then resend from Stripe. For a missed event, a trusted operator can call `POST /api/billing/reconcile` with `{"account":"<Supabase Auth UUID>"}` and a separate bearer token injected via `BILLING_RECONCILIATION_TOKEN`. Use at least 32 characters of random secret material and keep it server-side. The route reconciles known Stripe objects and accepts no entitlement fields. Replay missed dispute or refund events from Stripe so the affected payment reference is reviewed. An interrupted post-Stripe observation can be recovered by replay or the same Checkout attempt. For configuration error responses, inspect only safe status and object references.

The default mode is off. In configured environments, set the relevant `*_PURCHASES` variable to `disabled` to stop Checkout and paid upgrades while keeping renewals, webhooks, cancellation, Portal and recovery available. Sandbox accepts test keys only and requires the app and database API on loopback. Live mode requires Vercel Production, a configured HTTPS application origin, a separate `BILLING_LIVE_*` credential, account, product, price, signing secret and portal mapping. A project uses one Stripe realm for its billing records.

For MON-01.3, verify the owner's Stripe account eligibility and settlement configuration. Confirm applicable Brazilian tax obligations, consumer rights, terms and refund/dispute rules, including treatment of refunded upgrades and adverse closed disputes. Confirm production provider funding and the protected Weekly budget independently. Review backup and rollback, verify the migration and deployment, configure separate Live objects and a Workbench destination pinned to the same API version, and validate Live reads with `BILLING_LIVE_PURCHASES=disabled`. Enable purchases only after owner approval and the required production acceptance. Restore `disabled` to stop purchases while keeping reconciliation and existing customer functions available.

## Capacity

| Plan | Normal / replacement-heavy model reservations | Primary searches / optional X | Modeled cost with every Discovery replacement, primary / with X |
| --- | ---: | ---: | ---: |
| Free | 9 / 12 | 12 / 3 | USD 1.43 / 1.73 |
| Starter | 45 / 60 | 60 / 15 | USD 7.13 / 8.63 |
| Pro | 120 / 160 | 160 / 40 | USD 19.00 / 23.00 |

The replacement adds one metered model call per Discovery. Scan claims at most two model slots per accepted attempt; a separately admitted retry consumes another admission and pair of slots. Founder UTC headroom adds the full model and search allowance for each begun verified paid period intersecting the month. An upgrade replaces the period's allowance and a renewal can add one further allowance in the same UTC month. The pre-existing period overlap and revocation rules keep replay, cancellation and resubscription from multiplying headroom. Revocation retains already counted reservations. The configured Free base, provider kill switches, global and Weekly reserved ceilings, shared in-flight limit and receipt ledger continue to apply. X uses combined-search capacity above the configured primary allocation and the founder-level space left after protecting admitted primary work and future Discovery capacity. The cost figures are planning estimates at the MON-01.1 unit assumptions. Paid availability does not guarantee funded provider capacity.

The separate Weekly host-scoped indexed acquisition commitment remains due before December 20, 2026, ahead of the December 21 edition.

## Acceptance evidence

Local verification used isolated Supabase projects with database ports 58732 and 58742, plus the Mailpit Auth project on 58752. The fresh installation applied 66 migrations. The populated upgrade began at migration 65 and preserved 103 synthetic rows across 30 full-row table digests. The rows covered Auth and profiles, Discovery and Scan history, Saved Ideas, Weekly history, Validation versions and observations, qualified evidence and its immutable snapshot, provider reservations and a synthetic receipt.

| Check | Command or fixture | Result |
| --- | --- | --- |
| Build and lint | `npm run build`, `npm run lint` | Production build passed. Lint passed with three inherited warnings. |
| Application types and repository diagnostics | `npx next typegen`, `npx tsc --noEmit --pretty false` | The build passed its application type check. Full TypeScript reproduced the baseline's 164 test-file diagnostics. |
| Stripe deterministic suite | `node --test tests/stripe-billing.test.ts` | 12 passed. |
| Full Node suite | `npm test` | 4,521 tests, 4,508 passed, nine inherited failures and four skips. The MON-01.1 baseline reproduced the same five Discovery evidence-stub failures and four Scan prompt failures. |
| Install and populated upgrade | `supabase db reset --local --no-seed` and `supabase migration up --local` on verified fixtures | Fresh migration and upgrade passed. All 30 preservation digests matched. |
| Database contracts | `psql -v ON_ERROR_STOP=1` with `tests/support/mon012-billing-db.sql`, `tests/support/mon01-commercial-db.sql`, `tests/sql/validation-schema-integrity.sql`, `tests/support/beta077-weekly-approval-db.sql` | All four suites passed on both targets. |
| Concurrent admission and delivery | `MON01_DISPOSABLE=1 MON012_DISPOSABLE=1 node tests/mon01-commercial-concurrency.ts` | Last-slot serialization, revocation contention, the billing lease and duplicate delivery succeeded. |
| Provider spending | `node tests/provider-spending-db.ts` on the isolated fixture | 12 groups passed, including Weekly reservations, shared capacity, guarded transport and the two-slot Scan path. |
| Advisors | `supabase db advisors --local --type security --level warn --fail-on none` | Seven inherited warnings and zero Stripe findings. |
| Billing and product browser tests | `playwright test e2e/mon012-billing.spec.ts e2e/beta-disposable-{account,commercial,discovery,scan,survey,validation}.spec.ts --project=chromium --workers=1 --retries=0` | 14 passed, including desktop and mobile Billing. One legacy Scan test skipped because it requires the older BETA-03 migration fixture. |
| Email confirmation and recovery | `playwright test e2e/beta02-auth.spec.ts --project=chromium --workers=1 --retries=0` | Five passed on isolated Mailpit, including paid-plan continuation when confirmation opens in another tab. |
| Weekly handoff and professional inquiry | `playwright test e2e/contact-a-professional.spec.ts e2e/weekly-scan-source-independence.spec.ts --project=chromium --workers=1 --retries=0` | Seven passed. Inquiry testing stopped at the local draft. |

The Playwright and provider suites used fixture copies with loopback addresses adjusted to the isolated projects. A supplementary loopback HTTP run used real local Auth, PostgREST, raw Stripe SDK signatures and a synthetic Stripe transport. It exercised concurrent Checkout and signed delivery, Checkout expiration, unpaid completion, a late failure event, a verified Starter projection, hosted Portal redirection, cancellation reversal and pending, partial and full refunds. That run did not contact Stripe.

**Real Sandbox acceptance remains open.** The authorized Stripe credentials file was unavailable to this run. No Sandbox account, product, price, Checkout, payment, hosted Portal, or Stripe-delivered event is recorded as verified. No production service or real research provider was mutated or dispatched.
