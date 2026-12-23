# WI-INC-01.3 · Local reliability acceptance

December 22, 2026 · America/Bahia · branch `codex/wi-inc-01-2-weekly-reliability`

**WI-INC-01.3 — WEEKLY RELIABILITY LOCAL ACCEPTANCE PASS — READY FOR PRODUCTION REVIEW.**

This checkpoint implements the [accepted design](./WI_INC_01_2_WEEKLY_RELIABILITY.md). Production remains on the accepted baseline. The incident is open. The project scheduler was suspended and verified in WI-INC-01.2. No new remote verification or change was made in this step. There is no authorization for December 28, January, recurring spending or automatic publication.

## What changed

**A · Acquisition and admission.** Require a matching operator-created Monday grant, deployment ID, ordered plan, reviewed documents and expiry at claim. No grant is seeded. The service account cannot use the old claim or completion RPCs. Keep the original 04:00–before-noon Bahia Monday claim window, five-minute lease, one active claim and at most two attempts. A reservation permanently excludes another attempt for that edition. A structural correction within one attempt may use the next model slot over identical evidence. Transport, receipt or persistence uncertainty never starts a new search or a replacement model run.

Each configured step has one exact approved host and one built-in query template. Run two primary searches, then each required fallback until one topic has independent problem observations from two publisher groups or the authorized plan ends. Search and model dispatch are sequential. The model has no research tools. Inspect up to eight results per step, 48 total. Reject undated, relative, invalid, future and boundary-straddling dates. For date-only results require the full possible UTC interval from −14 through +36 hours, end exclusive, inside the window. Search operators narrow discovery. Indexed dates are labels and require owner scrutiny before substantive approval.

Exclude repeated URLs, documents, normalized titles and overlapping excerpts, including earlier system draft evidence. Collapse publisher aliases conservatively by domain, using three labels for country suffixes. This heuristic cannot establish common ownership across unrelated domains or detect every paraphrase. Exclude syndication and shared upstream reports at plan review and again at editorial review. Preserve qualifying observations from the same original. Select at most eight excerpts of 420 characters. Above the cap favor different topics, publishers and roles, record truncation and prohibit opportunities. Only comparable actual executed scopes can inform evolution.

Optional originals require separate exact URLs and an allowed plan that fits the time envelope. The existing fetcher revalidates HTTPS, public IPv4 DNS and pinned TLS connections, up to two same-host redirects, identity encoding, exact HTML/PDF MIME and 4 MiB per body. A PDF must be a named same-host link from the authorized page. Structured dates and PDF cover corroboration apply to date-only originals. The isolated PDF worker has a seven-second cap. One required document failure fails the attempt. Search results and document text never authorize a fetch. Original retrieval is off for the proposed six-search path.

| Candidate | Assessment and disposition |
|---|---|
| audit.wa.gov.au and www.auditor.ca.gov | Historically used for indexed disbursement controls. Prior use did not authorize a new week. Recheck date quality, reuse rights, exact independent reports and relevance. Invoice reconciliation and access review are existing alternative beats. |
| [US GAO](https://www.gao.gov/reports-testimonies/month-in-review) | Official monthly listing grouped by topic. Its [crawler rules](https://www.gao.gov/robots.txt) restrict paths including search. Do not crawl the listing or assume a listing date applies to a report. Require a product-specific access, reuse, release-date, canonical URL and PDF-link review. A differing publication and public-release date fails the date-only parser. Candidate only. |
| [UK NAO](https://www.nao.org.uk/reports/) | Relevant reporting catalogue. The [copyright statement](https://www.nao.org.uk/copyright/) requires express permission for commercial reproduction of NAO material. Exclude unless the specific rights and technical gates are cleared. A Crown licence cannot be assumed across the catalogue. |

No new live evidence was acquired. No new publisher is approved. Real publisher response times, date consistency, index yield and parser compatibility remain unverified. Choose a shorter authorized plan if other hosts fail review. A previously used host can be paired with another approved topic only under a new explicit scope.

**Budget.** The spending-policy row serializes grants and debits. Each slot is limited by the immutable plan length or model limit, UTC-month Weekly remainder, global provider, combined search and total allowances, outstanding allocations of other live authorized cycles and shared concurrency. Settled reservations still count. Founder admission logic is untouched. Reserve and dispatch atomically once per edition, provider and slot. Require a durable receipt, settlement and successful step before the next slot. Poll the original SerpApi archive only. Ambiguous work remains charged and occupies concurrency until independently reconciled.

The December 21 snapshot in the design recorded 2 of 10 Weekly searches and 2 of 10 model requests used. Six plus two would leave 2 searches and 6 model requests **only if** no other usage or earmarks intervene. No current balance was inferred. With 10 monthly searches, four Mondays can use 2+2+2+4 or 2+2+3+3, five can use 2 each. Two model requests per edition fit 8 or 10. Six every Monday would need 24 or 30 searches and is outside these limits. Grant only explicitly funded cycles. Future unapproved weeks receive no implicit allocation. The database preserves other already-authorized cycles, and the owner must reserve any additional planned capacity when choosing the plan length.

**Deadline.** One monotonic clock begins at route entry. Acquisition has 50 seconds including original inspection. Plans with nominal fetch time above 44 seconds are rejected before claim. Six 7-second searches and two 42-second model calls total 126 seconds of nominal provider time. Admission checks headroom before the debit and again before transport. RPCs are capped at three seconds each. External work stops by 150 seconds, persistence by 165, leaving 15 seconds within the unchanged 180-second route. Lease and grant expiry independently fence writes. Signal cancellation cannot prove remote termination. The schedule cannot promise six searches under poor latency. A missing required step is incomplete research.

**B · Outcomes and release.**

| Durable outcome | Authority and reader behavior |
|---|---|
| Opportunity | Complete acquisition, verbatim evidence, full cohort, two independent supporting problem origins, assumptions and falsifiable action. Exact human approval and publication gates. Only published opportunities resolve Scan and Validation references. |
| Monitoring | Complete acquisition, cited brief, eligible evidence and zero opportunities. Same human gate. No handoffs. |
| Coverage | Complete acquisition, zero eligible excerpts, zero models, null content and terminal `coverage_complete`. Held by default. Optional `empty-v1` publishes a fixed factual notice with the research interval, actual scope, counts, exclusions, limits and previous publication link. |
| Failure or partial work | A failed required step, uncertain provider work, exhausted capacity, deadline or invalid output cannot generate a completed notice. Preserve earlier releases. Missing phase or status data stays unconfirmed. |

The optional `empty-and-pending-v1` policy also permits a factual snapshot for a valid unapproved draft at Reconcile from 07:00 Bahia. It identifies review as pending at that time and exposes no draft text. Approval takes precedence under the same edition lock. The policy event records the edition, attempt, policy version, plan, facts and notice digests separately from human approval. One immutable notice and at most one dated substantive supplement share one UUID and archive row. The original notice remains readable. No cross-week backfill or rewrite. The legacy empty ready row remains ineligible and unchanged.

**C · Review and authority.** The dashboard badge and user administration lead to `/admin/weekly`. The server verifies the bearer, Beta admission and owner role. The no-store response shows the attempt, dates, execution and phase history, exclusions, actual steps, receipts, original references, exact content and digest, approvals and publication state. An owner can inspect a prior Monday. The inbox refreshes while visible and clears on account changes, denial and sign-out. This is in-app discovery only. Assign a person to check at 05:05, 08:05 and before noon Bahia. No outbound notification was installed.

POST requires the canonical origin and host, explicit confirmation, unique JSON keys and at most 512 bytes. The service mints a 30-second single-use ticket bound to owner, edition, attempt, kind and database SHA-256. The server redeems it with the verified user's JWT. The ticket never goes to the browser. The database derives the actor from auth.uid(), locks the access and edition rows, rechecks eligibility, exact tuple and typed evidence, then appends the existing approval event. Identical replay is idempotent. A service token alone cannot confirm, authenticated users cannot mint and direct approval inserts remain operator-only. The operator path is preserved. Private tables have RLS, no application grants and no exposed schema usage. Privileged functions run under postgres with a fixed pg_catalog, pg_temp search path and explicit grants. Authorization to deploy this delegation remains separate.

**D · Execution evidence.** Private phases store invocation identity, start and terminal times and bounded codes. Steps retain attempt, ordered provider and slot, scope from the frozen plan, candidate reason by ordinal and sufficiency. The outcome records selected and truncated counts, exclusions and a plan digest. Join receipts to reservations for dispatch and settlement. No rejected text, raw provider payload, secrets or founder prompts are stored. Missing terminal records require inspection. Coverage authorization and publication events are inserted atomically with their releases.

## Forward migrations

| Apply in order | SHA-256 |
|---|---|
| `20261222190000_weekly_bounded_acquisition.sql` | `141dd2123c092dee0b061bf509e646d770c01cd5ee93e204ed5ac6ecd60687ab` |
| `20261222190100_weekly_editorial_releases.sql` | `1106a7ea0877b1ed905506759e6865854ddf89d5aba58695ec78cdc9ba7ca68c` |

The 67 baseline versions matched the accepted tree. Neither new version appeared on any other local branch, including both frozen MON-01 checkpoints. A later integration of a frozen branch with an earlier pending version needs its own reconciliation review. Both migrations use transactions and a three-second lock timeout. They seed no cycle or activation. The archive RPC gains a nullable supplement timestamp. No historical migration changed.

## Acceptance evidence

Disposable loopback Supabase stacks only. Fresh creation and the populated upgrade both reached 69. The upgrade preserved the exact row-set hashes for auth users, user profiles, access, editions, approval and receipt events, reservations, spending policy, Stripe account and all 90 prior RLS policies. The published legacy fixture stayed published and the empty ready fixture remained ineligible. Both stacks passed the SQL grant, ownership, search-path, budget, revocation and incomplete-step assertions. Earlier authority, MON-01 commercial and MON-01.2 billing scripts passed on the upgrade stack. The commercial test assumes four free slots. Running it after deliberately creating an unresolved Weekly timeout on the other stack blocked its fourth slot as required. The timeout fixture was never settled to make a test pass.

| Requested checks | Local result |
|---|---|
| 1–3 | Two primary searches stopped on sufficient independent evidence. Two empty primaries and two qualifying fallbacks stopped at four. |
| 4–6 | Monitoring used six searches and required approval. Zero eligible excerpts used six and no model. A second-search timeout left one completed step, one unresolved debit, withheld state and no notice. |
| 7–9 | A one-search balance blocked further work. SQL protected six other authorized slots, all global limits and concurrency. Simulated 38-second elapsed acquisition refused a second debit. At 103 seconds the correction was refused. A six-plus-two simulated path reached 126 seconds. Simultaneous deliveries produced one claim. |
| 10–15 | Missing approval, wrong UUID, attempt, kind and digest rejected. Disabled policy held coverage. Both explicit policies produced idempotent notices and no artificial human events. An approved supplement kept the same UUID, first notice, exact digest and both publication times. |
| 16–20 | Legacy rows and paged archive preserved. Chrome checked dashboard, review, approval, reader, handoff links and cross-tab sign-out. Both Scan and Validation source APIs resolved the approved reference. Monitoring resolution was denied. Anonymous, ordinary, internal non-owner, direct RPC, cross-account ticket, forged body and origin checks passed. A reader without the entitlement received no notice or archive. |
| 21–23 | Before disabled-mode probes, 21 invocations produced 42 phase records. Of 32 synthetic reservations, 31 received references and settled. One timed-out search intentionally stayed open. Commercial and Stripe checks passed in isolation. A second local server with both flags false logged all three disabled outcomes and zero new provider calls. No grant also prevented acquisition with flags enabled. |

58 focused Node tests passed, including document parsing, address rejection, evidence normalization, selected Scan and Stripe regressions, receipt loss and deadline boundaries. Application-only TypeScript, Next production build and lint passed. Lint retains the three pre-existing warnings in discover, saved and scans. Deadline figures are simulated bounds. No live provider, real publisher download, hosted cold-start test or funded-cycle verification was performed.

### Local reproduction

Use an isolated temporary directory matching `/private/tmp/wi013.XXXXXXXX`. Copy the repository config into fresh and upgrade Supabase directories. Change **only the copies** to project IDs wi013fresh and wi013upgrade, port prefixes 5812 and 5822 in place of 5432, and application URL http://127.0.0.1:3189. Copy the accepted 67 migrations to upgrade, all 69 to fresh. Use the local Supabase stacks with no remote link. The simulated clock replaces a private function only on a disposable stack. Never use these fixtures against any other database.

1. On the empty 67 stack, run `tests/support/wi013-upgrade.sql` with psql and ON_ERROR_STOP. Fingerprint the listed tables and pg_policies using ordered JSONB aggregates. Copy just the two migrations and run local `supabase migration up --workdir "$WI013_TMP/upgrade"`. Compare the fingerprints. Run wi013-guards.sql, beta077-weekly-approval-db.sql, mon01-commercial-db.sql and mon012-billing-db.sql from tests/support in individual sessions. Run guards on fresh too.
2. Use loopback port 58121 and only that disposable stack’s public and service keys. Set NEXT_PUBLIC_SITE_URL to http://127.0.0.1:3189. Build with `npm run build`. Run `npm run lint`, application TypeScript without tests or e2e, and the focused Node command below.
3. For the browser fixture only, set WI013_TMP, VERCEL_DEPLOYMENT_ID=dpl_fixture, CRON_SECRET=fixture-only, VALIDATION_PRIVATE_MODE=INTERVIEWS, both Weekly flags true, both provider keys to the literal fixture, and unset WEEKLY_PUBLIC_DOCUMENTS. Use hosts a-example.org through f-example.org in comma order. Map each to one invoice-reconciliation step with a singleton hosts array. Initialize fixture.json in the temporary directory with `{"now":"2032-03-01T07:20:00Z"}`. Start the loopback Next process with the blocked-egress preload. Run the local harness in another process with the same fixture environment. It requires its own empty cycle dates. Restart only that local server with both flags false to verify disabled responses and a stable dispatch log.

```sh
node --loader ./tests/support/server-only-loader.mjs --test tests/weekly-editorial.test.ts tests/weekly-editorial-documents.test.ts tests/weekly-reliability.test.ts tests/weekly-scan-evidence.test.ts tests/stripe-billing.test.ts tests/discovery-weekly-owner-isolation.test.ts
node --import ./tests/support/wi013-egress.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3189
# Separate process
node --loader ./tests/support/server-only-loader.mjs tests/support/wi013-local.mjs
```

## Future protected release and one-cycle acceptance

**All steps below require separate authorization. Stop at any unmet gate.**

1. Resolve [Vercel Hobby eligibility, section 4](https://vercel.com/legal/terms). A public SaaS with Live purchasing disabled does not establish personal or non-commercial use. Confirm the project can use the configured 180-second Node route under its actual [duration settings](https://vercel.com/docs/functions/configuring-functions/duration), including Fluid compute, then test blocked-egress cold starts and persistence headroom on isolated infrastructure. The [Cron Jobs migration announcement](https://vercel.com/changelog/vercel-cron-jobs-will-migrate-to-schedules) schedules managed migration after June 30, 2027. It requires no December 28 infrastructure change. Recheck platform notices before activation.
2. Verify the canonical www.trysaasscout.com alias, deployment `dpl_7C9dvSEwDUVqBSQvAmKojipjk9pR`, accepted source `a1d48a013d80313b4f25de58868bb9ca8817dcac`, ledger 67, firewall 18, suspended toggle, three jobs, disabled Live purchases and both frozen branch heads. Capture preflight fingerprints for December 14 and 21, approvals, reservation IDs, receipts, archive and protected user and commercial data. Obtain a restorable database checkpoint and verify the restore rehearsal. Retain the previous deployment. Confirm rollback read compatibility while scheduling stays off. A previous application build cannot run new generation and may lack notice rendering. After a new release prefer a compatible forward repair.
3. Approve the precise candidate commit and migration digests. Recheck the ledger against local versions. Dry-run only the two expected versions on a verified target, then apply A followed by B under operator control. Verify 69, owner and EXECUTE grants, private schema isolation, historical fingerprints, no grants seeded and no new reservations. On drift, timeout or partial application keep execution off, inspect the ledger and repair forward. Do not replay legacy preparation.
4. Keep automatic Git deployment on hold and cron off. Use a clean, verified checkout linked to osaretes-projects / saasscout-landing. Verify access protection **before** staging. Stage with `vercel deploy --prod --skip-domain --scope osaretes-projects`. Domain skipping alone does not confer access protection. Record candidate deployment ID, source/tree, generated hostname and function duration. Verify the effective site URL, exact source configuration, no stale original overrides, system deployment ID, secrets present without revealing them, and independent generation and publication flags. Keep the cycle table unarmed. Validate protected access, read-only status, reader privacy, archived edition and owner view. Do not call real phases as probes.
5. After separate promotion approval use `vercel promote <verified-candidate-id> --scope osaretes-projects`. Recheck canonical alias, candidate identity, unchanged firewall, owner review origin, read paths, policy state and suspended scheduler. Confirm registered hostname, GET query and cron bearer contract. Check Prepare, Publish and Reconcile individually at `/api/cron?phase=prepare`, `/api/cron?phase=publish`, `/api/cron?phase=reconcile`. Verify registrations without invoking them. Any firewall adjustment requires separate review.
6. Obtain a signed-off ordered host/topic matrix, query templates, original rights and exact optional URLs. Review the JSON from `configuredWeeklyPlan().authorization` on the approved build. Independently compare each `{beat,host,query}` and document entry. Recheck current UTC ledger, active and unfinished work, protected founder headroom, other committed weeks, actual SerpApi balance and expiry, OpenRouter key limit, funded balance, routed GPT-5.4 availability and price ceiling. Verify external cost headroom for both requests at the configured input/output limits. No speculative call. A shortfall requires a smaller reviewed plan or suspension.
7. Only after owner approval, the operator may create **one** private cycles row for 2026-12-28. Bind the verified deployment ID, exact plan (length 2–6 is the search cap), documents (empty for six), model_limit at most 2, an agreed short expiry such as 2026-12-28 15:00 UTC, allow_publication only if approved, and coverage_policy NULL unless separately authorized as empty-v1 or empty-and-pending-v1. Read back the plan hash, expiry, policy and flags before enabling delivery. No January row, recurring grant or implicit plan extension. Expiry also ends supplementation. A revoked row cannot be rearmed. Keep the scheduler off if the approved plan is wrong.
8. Enable the project toggle only with explicit reactivation approval and only if those three jobs remain the complete list. Research interval is [2026-12-21 07:00 UTC, 2026-12-28 07:00 UTC). Under [Hobby precision](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) observe within the 07, 09 and 10 UTC hours, respectively 04, 06 and 07 Bahia. Capture actual hostname, timestamps, response and duration from short-lived logs and correlate private phases, edition, claim, outcomes, steps, ledger receipts, balances and settlement. Check the inbox after Prepare. Review originals, independence, dates, limitations and the exact digest before approving. Verify the due release or authorized factual notice, previous edition, archive and both handoffs. If approved late, require a separate publish-only action within the same valid grant. Never rerun acquisition to fill a sparse week.
9. Suspend again after reconciliation and verify persisted OFF state, no subsequent dispatch, no future grants, final ledger, policy or approval event, release digests and isolation. On an incident immediately suspend delivery under emergency authority, revoke that period’s grant, preserve logs, receipts and open reservations, and verify no further dispatch. An already-started operation may still settle. Do not reset accounting, retry uncertain work, delete evidence or force publication. If rollback is authorized, restore the known compatible alias while preserving the forward ledger. Owner acceptance and incident closure are separate decisions.

## Local checkpoint inventory

Relative to accepted parent `a1d48a013d80313b4f25de58868bb9ca8817dcac`. The accepted 01.2 report was already present as an untracked file in this worktree and is included unchanged. No commercial, Stripe, entitlement, scheduler definition or Supabase configuration file is part of this change.

- `app/admin/users/page.tsx`
- `app/admin/weekly/inbox.tsx`
- `app/admin/weekly/page.tsx`
- `app/api/admin/weekly/route.ts`
- `app/api/cron/route.ts`
- `app/api/weekly-intelligence/route.ts`
- `app/dashboard/page.tsx`
- `app/weekly/page.tsx`
- `docs/BETA05_WEEKLY_INTELLIGENCE.md`
- `docs/SYSTEM_ARCHITECTURE.md`
- `docs/WI_INC_01_2_WEEKLY_RELIABILITY.md`
- `docs/WI_INC_01_3_LOCAL_ACCEPTANCE.md`
- `lib/weekly-editorial/contract.ts`
- `lib/weekly-editorial/deadline.ts`
- `lib/weekly-editorial/document-fetch.ts`
- `lib/weekly-editorial/documents.ts`
- `lib/weekly-editorial/generation.ts`
- `lib/weekly-editorial/model-prompt.ts`
- `lib/weekly-editorial/quality.ts`
- `lib/weekly-editorial/read.ts`
- `lib/weekly-editorial/review.ts`
- `supabase/migrations/20261222190000_weekly_bounded_acquisition.sql`
- `supabase/migrations/20261222190100_weekly_editorial_releases.sql`
- `tests/support/weekly-scan-fixture.ts`
- `tests/support/wi013-egress.mjs`
- `tests/support/wi013-guards.sql`
- `tests/support/wi013-local.mjs`
- `tests/support/wi013-upgrade.sql`
- `tests/weekly-editorial.test.ts`
- `tests/weekly-reliability.test.ts`
