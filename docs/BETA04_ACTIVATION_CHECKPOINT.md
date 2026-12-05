# BETA-04 active-local Validation activation checkpoint

**PASS — READY FOR ACTIVATION APPROVAL.** The four approved migrations are present on the active-local database. Validation remains disabled. This checkpoint precedes activation, active-local browser acceptance and Git consolidation.

The operator subsequently approved activation. See the [final closure report](./BETA04_FINAL_CLOSURE.md) for the effective local settings and active-local acceptance results.

## A. Recovered state

The protected backup directory retained the execution log, before and after ledgers, catalog inventories, row fingerprints and isolated restore evidence. The old scratch directory had expired. The disposable database containers were still available and their project labels and ports were verified. The browser build and eight scenarios were rerun from a fresh disposable copy of the reviewed working tree. The earlier accepted full B4.2 and B3.1 results were reused.

## B. Migration ledger

Verified project `saasscout-landing`, database `postgres`, PostgreSQL 17.12, host `127.0.0.1:54322` and local Supabase API `127.0.0.1:54321`. The prior approved `migration up --local` invocation exited 0 and applied these files in order. Each version is recorded exactly once. The ordered filesystem and database ledgers match at **60 applied, zero pending**. No migrations ran on resumption. All four SHA-256 digests matched the [approved migration checkpoint](./BETA04_CLOSURE_CHECKPOINT.md#migration-review).

| File | Verified effect |
| --- | --- |
| `20261128101721_beta04_survey_questionnaire_results.sql` | Owner and questionnaire index plus exact-version results RPC. |
| `20261128102117_beta04_founder_classification.sql` | Server-derived founder classification and append-only corrections. Interview updates preserve omitted notes. |
| `20261128102118_beta04_public_response_erasure.sql` | Operator-only scoped response erasure and a matching allowance in the survey history trigger. |
| `20261128103020_beta04_validation_write_budget.sql` | RLS-protected per-owner write budget and atomic server command admission. |

## C–D. Preservation

All 74 baseline relations matched the isolated restoration and the immediate pre-migration fingerprints. After migration, **73 pre-existing relations matched exactly**. The 74th was `supabase_migrations.schema_migrations`, whose count and fingerprint changed from 56 to 60 as approved. The only new relation was `public.validation_owner_write_budget`, with zero rows. A fresh read-only comparison matched **all 75** recorded post-migration relations.

The matched data included two Auth users, two identities, 17 sessions and two Free user profiles. Active-local Scan, Discovery, saved opportunities, Validation, participant and consent, qualified evidence and snapshot relations in scope had no rows. The populated disposable upgrade separately verified existing Survey text, fractional ratings, version associations and provenance. The qualified-evidence fixture verified owner-linked restrictions and byte-for-byte unchanged snapshots and proof validation. No unexpected data, owner relationship or consent history change was found.

## E. Permissions and evidence integrity

- The recorded and fresh catalog comparisons showed four added invoker RPCs, one added RLS table and two replaced function bodies. There were zero changes to existing RLS policies or grants. The new budget table has no browser policy or grant. Three new RPCs admit the server service role. Erasure admits only the PostgreSQL operator. Live active-local PostgREST returned null for an absent questionnaire under the service credential and HTTP 401 for the same anonymous request.
- Read-only active-local checks denied browser access to interview notes, private snapshots, classification RPCs and the budget. They denied service writes to snapshots and the release table. Browser and server runtime roles could neither read private B4.3 authority and restriction state nor call its trusted reader. The disposable BETA-03 regression exercised private provenance and admission with both an owner and a foreign founder. It also checked BETA-01 shared catalog quarantine and BETA-02 admission and release grants.
- Two ordinary Free founders in the Chromium run exercised application and direct PostgREST owner isolation, consent, lifecycle controls, and foreign-ID denial. Survey results retained exact published definitions, free text and numeric ratings, answered and unanswered denominators, and stayed isolated across versions. Interview questions, notes, observations, polarities and append-only corrections were reviewable after reopening. Caller-supplied authority, origin, identity, verification and qualification fields could not become trusted evidence. AI has no participant identity or qualification authority.
- The accepted B3.1 suite passed all eight concurrency scenarios, and all 12 version-2 attestations verified. Full B4.2 passed in the pinned 2.118.0 CLI fixture. The affected B4.3 PostgreSQL regression reran successfully. A service-role founder correction and an interview withdrawal inserted the expected scoped restrictions, left the original qualified snapshot unchanged, and kept the complete trusted WITHHELD read empty.

## F. Participant privacy and removal

Survey, Prototype, MVP and Commercial Intent receipts are private browser-generated credentials. The operator matched legitimate receipts and rejected unrelated receipts and raw request IDs. A replay of Prototype feedback with a different request key did not get a receipt. Operators use the private case procedure and the receipt tool with standard input. Public and app-server runtime roles cannot erase full responses. Erasure excludes the matched response from the next no-store results read and revokes its originating publication to prevent replay. The disposable scope test kept a second response on that publication and a different study's live link and responses intact. The unrelated study still accepted another submission.

Waitlist support uses a manual, expiring one-time challenge to verify control of the exact recorded mailbox, then scopes the match to the relevant study. The browser test exercised owner unpublication and single-contact removal and verified no foreign result access. The mailbox procedure was reviewed as an operator workflow. No external message was sent. An unmatched anonymous requester gets no disclosure or mutation. Interview withdrawal uses scoped restrictions on current trusted consumption and preserves existing attestations. Escalate a matched request involving private notes or attested content through the documented support process. Keep case credentials out of URLs, logs and prompts. [Support and removal runbook](./BETA04_CLOSURE_CHECKPOINT.md#participant-support-and-removal)

## G. Backup and recovery

Both encrypted archive checksums passed. The archive directory is mode `0700`, and the key and ciphertext are mode `0600`, outside Git. The previous network-isolated PostgreSQL 17.12 restore exited successfully and matched all 74 baseline relations, including the 56-row ledger. The approved migration preflight matched that restore and the original database. Keep Validation off for containment. An application rollback leaves the additive schema in place. Use the reviewed application before activation because older versions lack the new authoring budget and founder classification gate. Any database recovery requires a separate operator decision and must account for writes and verified erasures after the backup.

## H. Operational containment

The live app at `http://localhost:3000` returned HTTP 503 for the owner endpoint and for both resolve and submit on all five public methods. Invitation-free local admission remains enabled and the two existing profiles are Free. Spending policy remains disabled, with zero reservations and zero dispatched rows. The resumed disposable browser run had zero application egress, and both checked disposable databases had spending disabled and zero reservations. No billable provider calls were made in this verification.

## I. Commands, results and limitations

| Command or check | Result |
| --- | --- |
| `node_modules/.bin/supabase migration list --local` and direct ordered PostgreSQL ledger query | 60 applied, zero pending, four approved versions exactly once. |
| `shasum -a 256 supabase/migrations/2026112810*beta04*` and `shasum -a 256 -c SHA256SUMS` in the protected backup directory | All four reviewed migration hashes and both ciphertext checksums matched. |
| `docker exec -i supabase_db_saasscout-landing psql -XAtq -U postgres -d postgres -v ON_ERROR_STOP=1` with archived preservation and catalog SQL and separate read-only grant assertions | All 75 current fingerprints and the current catalog matched recorded post-migration results. Active invoker, RPC, RLS, admission and spending assertions passed. |
| Loopback HTTP checks with `node --env-file=.env.local --input-type=module` | Owner GET plus five public GETs and five public POSTs returned 503. Service-role absent-plan lookup returned null. Anonymous lookup returned 401. |
| `BETA_ACCEPTANCE_CHROMIUM='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node scripts/beta04-browser.mjs "$fixture/db"` from the disposable source copy | Production build passed. Chromium 8 passed, zero failed, zero skipped. Five kill switches, retained Survey history and denied unverified and banned founders passed. Egress log empty. |
| `docker exec -i supabase_db_beta04-fresh psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 < tests/support/beta04-validation-db.sql` | Populated Survey history, owner isolation, three other public erasures, write budget and grants passed. |
| `docker exec -i supabase_db_beta04-clean psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 < tests/support/beta04-qualification-correction-db.sql` | Affected B4.2/B4.3 restriction, attestation and trusted consumption checks passed. |
| `sed "s/<> '20261127180000' THEN/<> '20261128103020' THEN/" tests/support/beta03-provenance-db.sql \| docker exec -i supabase_db_beta04-clean psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1` | BETA-01, BETA-02 and BETA-03 regression passed. Only the fixture ledger precondition was adapted. |
| `docker exec -i supabase_db_beta04-clean psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1` with rolled-back synthetic Survey scope check | Preserved second response on the revoked link and another study under the same founder. The other study still accepted a submission. |
| `git diff --check` and `git diff --cached --check` | Passed. |

Accepted earlier evidence includes `npm test` with 4,456 total, 4,452 passed, zero failed and four opt-in skips, scoped TypeScript and ESLint with three inherited warnings. The desktop and responsive assertions still test real workspace modes and evidence rendering. The 164 inherited test-file TypeScript diagnostics remain BETA-06 work. [Implementation test inventory](./BETA04_VALIDATION_HUB_ACCEPTANCE.md#o-reproduction-and-test-evidence)

The standalone B4.3 suite remains **unexecuted past preflight**. The runner requires an explicit executable that reports exactly CLI 2.118.0, so the repository's 2.109.1 CLI does not meet its version check. With isolated CLI 2.118.0, Docker Desktop reported wildcard IPv4 and IPv6 bindings where the suite requires loopback bindings. In BETA-06, run the unmodified suite with pinned CLI 2.118.0 on an isolated loopback-bound runner with its existing networking guards. This covers the broader trusted-reader identity, race, mutation and failure cases beyond the independently verified contracts affected here.

## J. Git

`codex/local-beta-readiness` still points to `090a2d88a4a59af4517532436abf1da8f412939b`. The index is empty. The reviewed BETA-04 changes and this checkpoint remain in the working tree. The pre-existing unstaged Studio `enabled=true` customization is preserved. The historical migrations remain unchanged.

## K. Proposed active-local configuration

The current Validation settings below are unset and evaluate to disabled. On approval, serve the reviewed app and use the following at `http://localhost:3000`.

| Method | Private setting | Public setting |
| --- | --- | --- |
| Customer Interviews | `VALIDATION_PRIVATE_MODE=INTERVIEWS_AND_SURVEYS` | Founder records interviews privately. |
| Surveys | Same base mode | `VALIDATION_PUBLIC_SURVEYS=ENABLED` |
| Waitlists | `VALIDATION_PRIVATE_LANDING_PAGES=ENABLED` | `VALIDATION_PUBLIC_LANDING_PAGES=ENABLED` |
| Prototype Feedback | `VALIDATION_PRIVATE_PROTOTYPES=ENABLED` | `VALIDATION_PUBLIC_PROTOTYPES=ENABLED` |
| MVP Feedback | `VALIDATION_PRIVATE_EXTERNAL_MVP=ENABLED` | `VALIDATION_PUBLIC_EXTERNAL_MVP=ENABLED` |
| Non-binding Commercial Intent | `VALIDATION_PRIVATE_COMMERCIAL_INTENT=ENABLED` | `VALIDATION_PUBLIC_COMMERCIAL_INTENT=ENABLED` |

Supply independent high-entropy server-only `VALIDATION_LANDING_COOKIE_SECRET` and `VALIDATION_PROTOTYPE_COOKIE_SECRET` values, each at least 32 characters. Load private settings first and verify the owner surface, then load the approved public settings. Only the application needs a restart for settings changes. The database needs no restart or configuration change. Keep `application_beta_release.open_free_beta=true`, spending disabled, `WEEKLY_SCHEDULED_GENERATION_ENABLED=false`, `SCAN_SERVER_WORKFLOW_ENABLED=false`, `KNOWLEDGE_EVOLUTION_DUAL_WRITE=0`, `DISCOVERY_ORCHESTRATOR_ASSISTED_PERSISTENCE=0`, `SNAPSHOT_PERSISTENCE_ENABLED=0` and `SNAPSHOT_RETRIEVAL_MODE=disabled`. Validation AI design and interpretation, shared preparation, promotion and qualified consumption stay hard-disabled. The six methods have no paid AI dependency.

Turn off the relevant `VALIDATION_PUBLIC_*` setting to stop that method's new public collection while keeping its private method setting on for owner history and removal. Revoke a single publication for immediate database containment. Turn its private setting off to contain a method's founder workflow, or use `VALIDATION_PRIVATE_MODE=DISABLED` for the entire surface. For Survey versus Interview private access, use `INTERVIEWS` or `SURVEYS`. Owned Scan, Discovery, saved opportunities and Dashboard continue through owner-authorized identifiers. Their derived context stays distinct from human evidence. Validation submission does not activate Scan generation or the Weekly schedule.

## L. Limits

- An eligible founder has **180 metered authoring and publication commands per UTC hour**, shared across methods. Exhaustion returns HTTP 429, `Retry-After: 3600`, and “You reached the hourly limit for Validation authoring. Try again later.” The next UTC hour resets the count. If budget admission is unavailable, metered writes fail closed at 503. History, lifecycle transitions, link revocation and participant-contact removal remain available.
- A Survey has one active publication per experiment. Waitlist, Prototype, MVP and Commercial Intent each allow one active publication per page. Publishing a replacement revokes the previous link. New publications expire after 720 hours. Publication commands share the founder's 180-command budget.
- Per minute, the database admits up to **600 metered operations per publication**. Per publication and network, the corresponding limits are **10** for Survey, **20** for Waitlist and **60** each for Prototype, MVP and Commercial Intent. A minute bucket resets rate admission. HTTP 429 tells the participant to wait one minute.
- Capacity is **1,000 submissions per experiment version** for Survey, Waitlist and Prototype and **1,000 retained responses per page** for MVP and Commercial Intent. Applicable view/event caps are **10,000**. These are collection capacities without an hourly or minute reset. Capacity exhaustion returns HTTP 409 and identifies the collection limit. Consent, lifecycle, expiry, payload limits, database-scoped tokens and replay protection apply before accepting new responses.

## M. Remaining work

There is no remaining post-migration blocker to requesting activation approval. After approval, run the active-local browser checklist with two synthetic ordinary Free founders, signed-out synthetic participants and local Auth delivery. Verify all six entry points, owner history, foreign-ID denial, consent, closure, removal and spending. Scope synthetic cleanup to supported operations. The hosted path requires the BETA-07 checks for the approved HTTPS origin and forwarded headers, production Auth and redirects, protected aliases, participant support and retention, monitoring, kill switches, recovery, bounded live-model evaluation and billing reconciliation. Local mail capture, loopback, test egress guards and deterministic fixtures are local acceptance inputs. [Operator browser checklist](./BETA04_VALIDATION_HUB_ACCEPTANCE.md#p-operator-browser-checklist) · [Hosted public ingress runbook](./VALIDATION_PUBLIC_PARTICIPATION_RELEASE.md)

## N. Operator decision

Explicitly approve **active-local Validation activation for all six methods** at `http://localhost:3000` before changing any release setting.
