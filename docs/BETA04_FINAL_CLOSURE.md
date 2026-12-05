# BETA-04 Validation Hub local closure

## A. Verdict

**PASS.** All six approved methods were activated and accepted for ordinary Free founders at `http://localhost:3000`. This is local acceptance. Hosted release and BETA-05 require separate operator decisions.

## B. Verified baseline

The work started on `codex/local-beta-readiness` at `090a2d88a4a59af4517532436abf1da8f412939b`. The local Supabase project is `saasscout-landing`, database `postgres` at `127.0.0.1:54322`, with API at `127.0.0.1:54321`. The ledger has 60 applied migrations and zero pending. The four BETA-04 files were verified by SHA-256 and each version appears once, in this order.

1. `20261128101721_beta04_survey_questionnaire_results.sql`
2. `20261128102117_beta04_founder_classification.sql`
3. `20261128102118_beta04_public_response_erasure.sql`
4. `20261128103020_beta04_validation_write_budget.sql`

Activation involved zero migration executions or database restarts. The accepted comparison preserved 73 pre-existing data relations exactly, with the expected change in the ledger and the new empty budget table. After browser acceptance and cleanup, the nine populated baseline relations still matched, filtering out only the exact synthetic Auth and profile identities. [Migration and preservation review](./BETA04_ACTIVATION_CHECKPOINT.md#b-migration-ledger)

## C. Effective local settings

The operator approved all six methods. Private access was started first and checked with two ordinary Free founders. The five public flags and cookie credentials were then loaded. The only changes to the local environment file were these approved Validation settings. The application was restarted on the same origin and local Supabase remained healthy.

| Setting | Active value |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` |
| `VALIDATION_PRIVATE_MODE` | `INTERVIEWS_AND_SURVEYS` |
| `VALIDATION_PRIVATE_LANDING_PAGES`, `VALIDATION_PRIVATE_PROTOTYPES`, `VALIDATION_PRIVATE_EXTERNAL_MVP`, `VALIDATION_PRIVATE_COMMERCIAL_INTENT` | `ENABLED` |
| `VALIDATION_PUBLIC_SURVEYS`, `VALIDATION_PUBLIC_LANDING_PAGES`, `VALIDATION_PUBLIC_PROTOTYPES`, `VALIDATION_PUBLIC_EXTERNAL_MVP`, `VALIDATION_PUBLIC_COMMERCIAL_INTENT` | `ENABLED` |
| `VALIDATION_LANDING_COOKIE_SECRET`, `VALIDATION_PROTOTYPE_COOKIE_SECRET` | Separate server-only 32-byte random credentials, encoded as 64 hexadecimal characters |
| `application_beta_release.open_free_beta` | `true` |
| `application_spending_policy.enabled` | `false` |
| `WEEKLY_SCHEDULED_GENERATION_ENABLED`, `SCAN_SERVER_WORKFLOW_ENABLED` | `false` |
| `KNOWLEDGE_EVOLUTION_DUAL_WRITE`, `DISCOVERY_ORCHESTRATOR_ASSISTED_PERSISTENCE`, `SNAPSHOT_PERSISTENCE_ENABLED` | `0` |
| `SNAPSHOT_RETRIEVAL_MODE` | `disabled` |

Validation AI design and interpretation, canonical activation and backfill, shared promotion and shared qualified consumption remain disabled. None of the accepted methods depends on paid AI.

## D. Capability matrix

| Method | Private founder workflow | Public workflow and results |
| --- | --- | --- |
| Customer Interviews | Plan questions, record notes and observations, classify and append corrections, reopen history | Founder-mediated private research. Planned questions and evidence remain linked in history. |
| Surveys | Publish and replace versioned questionnaires, revoke links, reopen per-version results | Anonymous consented responses with exact-version denominators, text and numeric ratings. |
| Waitlists | Author a landing offer, publish and unpublish, review signups and remove a matched contact | Consented interest registration. Recorded signup activity informs interest and carries no sale or revenue claim. |
| Prototype Feedback | Configure a prototype, publish, review navigation and task feedback | Consented interaction and self-reported results. |
| MVP Feedback | Publish an external MVP reference and review qualitative feedback | Consented, self-reported feedback with separate optional contact permission. The test did not visit the external MVP. |
| Non-binding Commercial Intent | Publish the offer, review interest and refusal against the offer revision | Consented non-binding response and optional follow-up. No checkout, completed sale or verified revenue. |

## E. Active-local browser acceptance

Two synthetic ordinary Free founders used the active Auth service. The first account was created by the signup form and signed in again during verification. The second completed an observed signup directly into the Dashboard. The active local Auth server uses its pre-existing auto-confirm policy. Confirmation-email behavior is covered by separate disposable evidence and remains a hosted acceptance requirement.

Eight active-local Chromium scenarios passed at `http://localhost:3000`, in addition to the signup and private-access verification. They covered the six method entry points, owner history, publication and closure, consent and retry, foreign-ID denial, Scan and Discovery context, saved opportunity context, evidence corrections and HTTP 429 at the founder cap. The active test copy reused the accepted browser scenarios with fixed active-local origins and the same two synthetic founders. Concurrency and flag toggling used disposable infrastructure.

## F. Consent, privacy and lifecycle

The active tests enforced consent and separate contact permission. Valid private receipts matched only the synthetic target. Unrelated receipts and raw request IDs failed. Authenticated founders and the service role were denied the full-response erasure RPC. Verified operator erasure excluded the target from current results and revoked its originating link. A different Survey version and its active link survived until explicitly closed. The disposable scope check also preserved a second response on the affected link and another study's ability to collect. Active Prototype, MVP and Commercial Intent owners saw the old link closed, published a distinct replacement and closed it through the supported action.

For a Waitlist participant request, support must verify control of the exact recorded mailbox with an expiring one-time challenge and match it to the study. The active browser exercised the scoped owner removal after unpublication and denied a foreign owner. Mailbox verification is an operator procedure. This run used no external mail. An anonymous request that cannot be reliably matched receives no disclosure or mutation. Keep receipt secrets out of URLs, reports, analytics, application logs and prompts. [Participant support and removal procedure](./BETA04_CLOSURE_CHECKPOINT.md#participant-support-and-removal)

After acceptance, the remaining synthetic Survey response was erased in the exact test scope, eight remaining synthetic experiment versions were closed, and both test accounts were signed out and disabled. The active database retained zero live test links and zero synthetic public participant submissions. Immutable synthetic history stayed protected under the existing account lifecycle. No broad deletion or trigger change was used.

## G. Human evidence and owner isolation

The active Interview workflow preserved questions, private notes, observations and append-only corrections on reopening. Supporting, contradicting and mixed observations remained legitimate. Forged origin, authority, verification and qualification claims were rejected. Foreign reads and mutations of study, notes, classifications and responses were denied through the application API and PostgREST. Founder authority comes from server authentication and owner-scoped database state. AI cannot establish participant identity or qualify human evidence.

BETA-01 shared quarantine, BETA-02 admission and spending isolation, BETA-03 provenance, B3.1 controlled promotion, B4.2 immutable snapshots and B4.3 affected trusted-consumption protections were verified at the migration checkpoint and remained unchanged during activation. There were no new qualified snapshots. B4.3 participant withdrawal and classification supersession restrict current consumption while preserving historical attestations. [Permission and integrity evidence](./BETA04_ACTIVATION_CHECKPOINT.md#e-permissions-and-evidence-integrity)

## H. Limits and containment

- **Founder authoring and publication.** 180 shared metered commands per founder per UTC hour. The active boundary returned HTTP 429 with `Retry-After: 3600` and the hourly-limit message. The same founder could still reopen history and close a study. Browser callers could neither read the private counter nor execute its RPC.
- **Publication.** One active Survey link per experiment and one active public link per Waitlist, Prototype, MVP or Commercial Intent page. New links expire after 720 hours. Issuing a replacement revokes the previous link. Replacing a link does not reset collection capacity.
- **Public ingress.** Up to 600 metered operations per publication per minute. Per-network limits are 10 for Survey, 20 for Waitlist and 60 each for Prototype, MVP and Commercial Intent. Collection limits are 1,000 submissions per experiment version for Survey, Waitlist and Prototype, 1,000 retained responses per page for MVP and Commercial Intent, and 10,000 applicable view/events. Rate exhaustion returns 429 and collection-capacity exhaustion returns 409. Consent, signed cookies where applicable, lifecycle, expiry, payload limits and replay checks are enforced.
- **Containment.** Revoke an individual link in its owner workflow. Turn the relevant `VALIDATION_PUBLIC_*` flag off and restart the app to stop a single method while keeping private history available. All five switches were isolated one at a time in the disposable HTTP probe. A separate all-off probe confirmed historical Survey access. Set `VALIDATION_PRIVATE_MODE=DISABLED` for global containment. The private method flags and base Interview or Survey modes control the owner surface.

## I. Cross-pillar compatibility

Dashboard, Auth and admission remained available to ordinary Free founders. Owned Scan, Discovery, saved-idea and opportunity context was resolved on the server using their identifiers. Foreign context was denied and the imported research generated zero human observations. URLs carried identifiers only. Validation ran with active Scan and Weekly generation, paid dispatch, promotions and advanced shared-learning functions disabled. No changes to the accepted qualification interfaces or Weekly integration were needed.

## J. Verification commands and results

| Command | Result |
| --- | --- |
| `node_modules/.bin/supabase migration list --local`, direct ledger reads and `shasum -a 256 supabase/migrations/2026112810*beta04*` | 60 applied, zero pending, approved hashes and versions matched. |
| `node --env-file=.env.local "$fixture/app/beta04-active-signup.mjs" "$run_dir/founders.json"` | Two ordinary Free founder identities verified through active Auth and Dashboard, then private Validation. Temporary harness and credential file stayed outside Git. |
| `node --env-file="$repo/.env.local" node_modules/@playwright/test/cli.js test e2e/beta04-active-survey.spec.ts e2e/beta04-active-validation.spec.ts --project=chromium --workers=1 --retries=0 --reporter=line --output="$run_dir/playwright-output"` from the temporary source copy with the active-local opt-in and tracked synthetic accounts | 8 passed in 1.1 minutes, zero failed or skipped. |
| `node scripts/beta04-independent-gates.mjs "$fixture/db" --only-gates` from the temporary source copy with the verified disposable target | All five independent resolve and submit switches passed. The all-off pass preserved historical owner access and denied unverified and banned accounts. |
| `node --test tests/validation-release-boundary.test.ts tests/validation-capability-resources.test.ts tests/validation-surveys.test.ts tests/validation-customer-interviews.test.ts tests/validation-customer-interview-shareable-evidence.test.ts tests/validation-workspace-ui.test.ts tests/intelligence-workspace-ui.test.ts` | 3,240 passed. Zero failed or skipped. |
| `node_modules/.bin/tsc --noEmit -p beta04-scoped-tsconfig.json` in the temporary source copy | Passed. |
| `npm run lint` | Zero errors. Three inherited warnings in Discover, Saved and Scan history. |
| `node --import "$run_dir/loopback-egress.mjs" ./node_modules/next/dist/bin/next build` in the isolated source copy | Production build and its TypeScript phase passed. |
| `git diff --check` and `git diff --cached --check` | Passed. |

Accepted prior results include 4,452 of 4,456 unit tests passed, four opt-in skips, the eight original disposable Chromium scenarios, eight B3.1 concurrency cases, 12 attestations and full B4.2. The 164 inherited test-file TypeScript diagnostics remain tracked. Standalone B4.3 stopped at Docker port-binding preflight, and only its affected contracts were independently verified. [Checkpoint commands and limitations](./BETA04_ACTIVATION_CHECKPOINT.md#i-commands-results-and-limitations)

## K. Backup and recovery

The encrypted local database and role archives both verified against their checksums. The isolated pre-migration 74-relation recovery drill remains available. For application rollback, disable Validation before switching to a prior artifact. Keep the reviewed schema in place. For integration, apply the four reviewed migrations to the independently verified target while Validation stays off, check preservation and grants, deploy the reviewed compatible app, enable owner capabilities, then enable the approved public scope. Older artifacts lack the new founder classification and authoring gates. Database recovery requires separate approval and a plan to reconcile intervening records and verified erasures.

## L. Spending and operational boundaries

Zero billable provider calls, zero provider reservations and zero dispatch rows were observed. Active acceptance used loopback-only browser and server request guards. Only framework version-check and telemetry attempts were observed and blocked by that guard. The final application uses the ordinary local startup command with consent and feature controls intact. No real participant was contacted. No hosted environment was changed.

## M–O. Consolidation and next stages

- The local closure commit uses `fix(beta): complete secure validation hub acceptance` and is a direct child of the accepted BETA-03 commit. The pre-existing Studio customization stays unstaged. Local environment values, keys, backups and synthetic test artifacts are excluded.
- BETA-04 is closed locally. BETA-05 Weekly Intelligence work can be authorized separately. Preserve owner boundaries, current read-only behavior and the existing disabled paid and scheduling paths until their own approval.
- BETA-06 retains integrated Beta acceptance, the unmodified standalone B4.3 rerun with CLI 2.118.0 on a verified loopback-bound runner, inherited test-file TypeScript diagnostics, the three lint warnings and the previously tracked opt-in database checks.
- BETA-07 requires separate migration, deployment and activation decisions, the approved HTTPS public serving origin and forwarded-header trust, protected preview/alias behavior, production Auth and email, support and retention arrangements, abuse and capacity monitoring, recovery and kill-switch drills, bounded live-model evaluation and billing reconciliation. Local auto-confirm, Mailpit, loopback and acceptance harnesses stay local. [Hosted public participation release procedure](./VALIDATION_PUBLIC_PARTICIPATION_RELEASE.md)
