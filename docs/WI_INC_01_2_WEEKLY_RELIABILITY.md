# WI-INC-01.2 — Weekly reliability and editorial recovery

**Decision draft · December 21, 2026 · America/Bahia**

**Containment verified. Implementation, policy activation, Production release and December 28 spending remain unapproved.**

The two December 21 searches completed and yielded zero eligible excerpts. The existing approval guard correctly blocked the empty draft. Preserve it and the December 14 publication. For future weeks, record whether the work finished independently of what it found. Publish substantive interpretations only after exact owner review. A separately authorized, fixed-format coverage notice can communicate completed work while review is pending. A failed operation must remain visible as a failure.

## 1. Containment and preservation

The owner approved suspension alone. On the [project Cron Jobs page](https://vercel.com/osaretes-projects/saasscout-landing/schedules/cron-jobs) I checked the complete list, selected **Disable Cron Jobs** and confirmed once. The dashboard marked Prepare, Publish and Reconcile disabled. Vercel's project API recorded `disabledAt=1797885030258` on December 21 at **20:30:30.258 UTC / 17:30:30.258 Bahia**. The separate Schedules page showed setup only. No project pause, phase invocation, flag change or redeploy occurred.

The three definitions remain on `saasscout-landing-a4ckitadu-osaretes-projects.vercel.app` at `/api/cron?phase=prepare`, `publish` and `reconcile`, Mondays 07:00, 09:00 and 10:00 UTC respectively. The app's generation and publication switches and authenticated route remain intact. Unattended delivery from these registrations is suspended until explicit reactivation. [Vercel documents persistence across promotions and rollbacks](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

| Verified boundary | Value |
|---|---|
| Canonical Production and registered deployment | `www.trysaasscout.com` · `dpl_7C9dvSEwDUVqBSQvAmKojipjk9pR` |
| Accepted source and tree | `a1d48a013d80313b4f25de58868bb9ca8817dcac` · `196e2167fc847d71be5a133a84aad9939489bf97` |
| Production controls | 67 migrations, firewall 18, Live purchasing disabled. MON-01 remains frozen. |
| December 14 · attempt 1 | `e8b3b6a5-ce96-47d6-af36-4ec8de27940a` · published · digest `f4f0af8546d028b61d5dcb1b9ee00a565506c2a904f514f47fd5f781c6ecb75b` |
| December 21 · attempt 1 | `b646b416-4c5b-4cbc-9480-79a924f405b6` · legacy ready, ineligible · digest `da910fd90bce2345c3215da6fda2897a5a9823aa7cc2c24afd396be2e8e9eed5` |
| Pre/post check | Edition identifiers, attempts, states, timestamps and digests matched. All four Weekly reservations remained settled. Full Weekly reservation and operational event fingerprints matched, including receipts and approval history. |

No retroactive conversion to coverage, backfill, further acquisition, reset, forced approval or republication. The December 21 private view may explain the accepted diagnosis without rewriting the row.

## 2. Extend the existing boundaries

Keep one system-owned edition UUID per Bahia Monday, the five-minute fenced preparation lease, one active preparer, two-attempt ceiling, immutable publications and entitled reader. Keep the three phases and bearer checks. Keep the shared spending-policy lock, reservation uniqueness by edition/provider/slot, exact citations, context and counterevidence, model validation, archive and published opportunity resolver. Keep founder histories and private Validation out of research.

The main contracts are [preparation](../lib/weekly-editorial/generation.ts), [quality](../lib/weekly-editorial/quality.ts), [cron](../app/api/cron/route.ts), [edition lifecycle](../supabase/migrations/20261128170349_beta05_central_weekly_editorial.sql), [approval authority](../supabase/migrations/20261210151130_weekly_editorial_approval_authority.sql) and [founder admission](../supabase/migrations/20261214231316_commercial_entitlements.sql).

Three current behaviors require changes. The planner and database each cap searches at two. Completion maps any non-null JSON to ready. Publication returns a null UUID for several distinct holds. The optional operational-event writer can drop events and a finished search can have a terminal provider error. None of these signals alone proves research completion.

## 3. Bounded acquisition in one attempt

**Proposed contract.** Bind a versioned, owner-authorized plan to one period, deployment, query templates, ordered host/topic pairs, optional exact document URLs, expiry and ceilings. Store its digest at claim. Fail closed on unknown keys, missing authorization, duplicate steps, conflicting document overrides, date or deployment drift. The model cannot request research. Never substitute more hosts, widen dates, paginate, or retry a failed dispatch.

| Order | Proposed topic and host | Status and purpose |
|---|---|---|
| 1–2 | Disbursement controls on `audit.wa.gov.au` and `www.auditor.ca.gov`, one search each | Verified historical origins. The last approval covered December 21 only. Preserve a comparable primary pair. |
| 3–4 | Disbursement controls on [US GAO](https://www.gao.gov/reports-testimonies/month-in-review) and [UK National Audit Office](https://www.nao.org.uk/reports/), one each | Proposed only. Official report indexes exist. Federal oversight and UK financial audit add independent publisher candidates. Weekly yield, access rules, publication metadata and parser compatibility remain unverified. |
| 5–6 | Invoice reconciliation on two distinct approved origins, proposed WA and California | Existing alternate topic. Pair origins to give corroboration a chance. Access-review evidence may replace this pair in a separately approved plan. Never add a seventh call. |

Review publisher access terms, source provenance, republication overlap and date reliability before allowlisting. If a candidate is unsuitable, approve a smaller explicit plan or another pair before starting. No live searches were used to assess these candidates.

1. Read only authorized prior editorial fingerprints and provenance for deduplication and comparability. Freeze the December 28 interval as **[December 21 07:00 UTC, December 28 07:00 UTC)**, or 04:00 to 04:00 Bahia. Search date operators only narrow discovery. Verify dates independently. Reject unknown, conflicting, future, ambiguous relative or boundary-straddling dates unless an approved original establishes the date. Require the entire possible interval for date-only evidence inside the window. Historical and syndicated copies cannot count as fresh observations.
2. Run both primary searches sequentially. Reassess after the pair and after each subsequent search. Stop when one topic has two independent, deduplicated problem-bearing origins that could support a hypothesis, or when all approved steps finish. This threshold ends searching only. It never creates an opportunity. When evidence is insufficient, the next approved fallback is required until the plan ends. An unavailable required step is an incomplete run.
3. Retain the HTTPS host, URL, provenance, excerpt, topic, noise and evidence-role checks. Group mirrored documents, common underlying reports, overlapping normalized excerpts and publisher aliases. Require distinct origins and genuinely separate underlying evidence. Keep qualifying and contradictory material. Inspect at most eight results per query, 48 total. Select at most eight sources of up to 420 characters with stable ordering, prioritizing independent evidence and limitations. Record qualified, duplicate, excluded and truncated counts separately. Suppress an opportunity if material counterevidence cannot fit. Compare evolution only across compatible actual coverage, including executed steps.
4. Original inspection defaults off. Permit at most two explicitly reviewed landing pages and their named same-host linked PDFs under a separate authorization and time allowance. Reuse public IPv4 validation and pinning, TLS, same-host redirects, 4 MiB body limit, 8-second fetch cap, MIME checks, bounded extraction, canonical publication metadata, PDF date corroboration, document hashes and excerpt locations. Never follow arbitrary search/model links. A required document failure cannot disappear behind another document's success. No paid downloads.
5. Zero eligible sources skips the model. Otherwise allow one validated GPT-5.4 output and one conditional structural-quality replacement over identical evidence. No extra work for a valid empty opportunity array. Transport uncertainty, invalid final output, missing receipts or persistence failure block release. Keep the attempt and all debit records.

## 4. December 28 budget and runtime

Production snapshot on December 21. Counts include every UTC-month reservation, even if settled. The proposed maximum assumes no intervening work.

| Limit | Ceiling | Used | Proposed addition | Remaining afterward |
|---|---:|---:|---:|---:|
| Weekly SerpApi | 10 | 2 | 6 | 2 |
| Weekly OpenRouter | 10 | 2 | 2 | 6 |
| All SerpApi and combined search, X disabled | 614 | 6 | 6 | 602 |
| All OpenRouter | 613 | 5 | 2 | 606 |
| All requests | 1,227 | 11 | 8 | 1,208 |

**Conditional fit for one cycle.** No monthly increase is needed. The founder admission wrapper protects the full 10+10 Weekly allocation, leaving founder ceilings of 604 searches, 603 models and 1,207 overall. After the four founder searches and three founder models already counted, nominal founder headroom remains 600, 600 and 1,200. Preserve per-founder rules and shared concurrency of four, currently zero active. Sequential Weekly dispatch occupies at most one active slot and stops on contention. Ledger headroom is not guaranteed external capacity.

SerpApi showed 244 searches left on the free plan, zero extras, renewal January 7. Six successful uncached searches would leave 238 absent other usage. OpenRouter showed $7.98 available. The [listed GPT-5.4 route](https://openrouter.ai/openai/gpt-5.4) and accepted price caps imply approximately $0.09 per request at 12,000 input and 4,000 completion tokens, or $0.18 for two before any separate fees. The commercial envelope controls the actual output cap. The dashboard and public listing cannot prove that the deployed key will have access on December 28. Recheck account and key restrictions, permitted route, available balance and outstanding founder commitments before activation. The free search allowance and current model balance cannot guarantee all global ledger ceilings. Six searches every Monday would require 24–30 per month. Keep this proposal period-specific.

**Dispatch change.** The ledger supports slots 1–20. Retain it. Raise the planner ceiling and the Weekly dispatch RPC ceiling only for an exact authorized plan, at most six sequential SerpApi slots and two model slots. Under the existing read-committed policy lock, recheck enabled status, attempt, live lease, plan, next ordinal, recorded prior outcomes, stop condition, UTC limits and concurrency. Commit a unique debit before each transport. Poll only its receipt within the same deadline. A terminal error may settle concurrency but never counts as successful coverage. An ambiguous dispatch remains charged and unresolved. No second attempt after any reservation. Retain the existing zero-reservation retry rules, Monday 04:00–before 12:00 Bahia and policy maximum of two attempts. Reconcile may publish first, then consider only eligible recovery. It must leave completed, held and charged work alone.

**Time constraint.** Six current 15-second search timeouts plus two 55-second model deadlines could consume 200 seconds before database work. The route allows 180 seconds. For local evaluation reserve 50 seconds for acquisition including polls, documents and receipt writes, 110 for model work and 20 for setup, validation, finalization and safety. Use one monotonic deadline from route entry, bounded by the remaining lease. Cap individual searches at seven seconds for this test plan. Check time before each debit and bound the whole operation including settlement. Optional document inspection stays off unless a separately tested envelope fits. Never dispatch a correction without sufficient remaining time. Missing a required step produces an explicit failure. Measure worst-case and cold-start paths on the protected candidate before relying on this proposal.

## 5. Editorial outcome and reader contract

Keep the existing edition and distinguish research completion, editorial type and publication independently. For new attempts require a durable assessment with plan digest, executed steps, stop reason and totals. Only a complete required sequence or a proven sufficiency stop can set research complete. Keep old version-1 JSON unchanged. Treat legacy `ready` with zero opportunities as ineligible. Never infer a successful coverage record from it.

| Outcome | Required proof | Reader and approval behavior |
|---|---|---|
| Opportunity | Complete run, ≥1 validated opportunity, two independent supporting origins on the same topic, every selected observation for the topic, verbatim citations, limitations, hypotheses, assumptions and falsifiable next action | Human approval for exact content. Preserve published Scan and Validation references. |
| Market monitoring | Complete run, ≥1 eligible attributable source and ≥1 validated cited finding, zero opportunities | Human review for all initial monitoring releases. No handoffs, invented demand, unsupported change or opportunity framing. |
| Research coverage | Complete run, zero eligible sources, durable counts and validated stop reason, no model or free-form claims | New terminal `coverage_complete` state with null editorial content and no active lease. Release only through an explicit coverage authorization. |
| Operational failure | Required search, original inspection, budget, model, quality, receipt, lease or storage step failed or remains uncertain | Preserve a retryable or withheld outcome when writable. No successful edition. Previous publication stays accessible. |

Use a separate status view restricted to entitled readers for pending, awaiting review, incomplete, unknown and published. If the database is unavailable, say status is unavailable. A missing phase after its allowed window is unconfirmed, never proof of a zero-result search. If research finished but publishing failed, report that distinction. Show the latest earlier substantive edition alongside coverage and failures. Keep draft content, reasons containing internal details and provider IDs private.

Example for a **synthetic** completed coverage case with no eligible sources:

> We completed six searches across four approved audit publishers for December 21–28. No excerpts met this week's sourcing rules. Some results lacked a verifiable publication date. These searches cover only the listed sources. Read the previous published edition.

Render dates, monitored topics and hosts, counts, exclusions, limitations and the previous-edition link only when the corresponding records support them. Never imply the market has no opportunities.

## 6. Approval, publication and later supplements

**Substantive content.** Retain the database-owner guard for legacy events and the opportunity minimum for opportunity editions. Introduce an explicit monitoring branch with its own schema, validated citation and nonempty finding requirements. Refuse synthetic, unknown or mixed types. At completion, review and publication check the same typed contract and exact edition, fenced attempt and PostgreSQL SHA-256 of UTF-8 `content::text`. Include type and immutable research-facts digest in new content. Never accept a digest derived from browser reserialization. Lock and reread the row, reject stale decisions, enforce the due target, current Bahia period and publication switch, then atomically record the decision or publication. Review does not itself authorize a provider call.

**Coverage policy, initially off.** A database-owner-controlled record scopes version, period, plan digest, permitted cases, expiry, template and revocation. Only a trusted publisher may apply it. Require a complete immutable assessment, verified successful receipts for every required step, no unresolved work or operational error, non-synthetic data and the publication gates. Render only fixed text plus approved scalar facts. Record a distinct `coverage_policy_authorized` event with policy version, edition, attempt, facts digest, output digest and timestamp in the publication transaction. Never insert `editorial_approved` for policy use. Without policy, hold coverage for explicit one-off owner authorization and show the entitled status. No current authorization is implied.

**Pending substantive draft.** Recommend permitting a factual notice at Reconcile only if separately included in the policy. Prefer the approved substantive edition under the same row lock. For a pending draft the notice reports actual eligible counts and “Editorial review is pending.” It contains no finding, excerpt, recommendation, draft digest or claim that evidence was insufficient. A rejected, failed or incomplete run cannot use this route.

Keep one canonical period and UUID. Insert at most one immutable coverage publication keyed to that UUID, with its own timestamp, snapshot and digest. Leave the private draft and its digest unchanged. A later valid same-week publication appends the approved substantive release as a dated supplement. The archive projects one entry with first publication and supplement timestamps, retains access to the original notice and shows both histories. Suppress a late notice after substantive publication. A published payload is never edited in place. Further revisions and cross-week backfills are outside this scope. The opportunity resolver accepts only a published, approved opportunity, including supported legacy content. Neither notice nor monitoring may create a Scan or Validation reference.

## 7. Owner review and notification

Add `/admin/weekly` and a small owner-only dashboard indicator driven by unresolved Weekly status. Offer an entry from user administration. Show current period, source window, phase and research status, attempted and completed counts, exclusions, current attempt, draft and original citations, precise digest, eligibility and blocking reasons, approval history, release times and next action. Render provider text as untrusted text and validate external links. Clear private state on logout, account changes and denied reloads. Review and approval controls never run the scheduler.

Use `requireOwnerAdministrator` on the private no-store GET and same-origin POST. Require a verified bearer, bounded strict JSON, explicit confirmation of the displayed edition, attempt, type and digest, and current Beta membership. Reject extra fields, including caller-supplied identity, arbitrary content and timestamps. Return 401 for missing authentication, 403 for ineligible users, 409 for changed state and an idempotent result for an identical approved replay.

**Authority decision required.** The existing trigger admits database operators only. A generic service-role insert or an RPC trusting a supplied owner UUID would undermine it. For integrated approval propose a narrowly scoped, audited database-owner-defined function called with the verified user's JWT. Derive the actor from `auth.uid()`, recheck owner, membership and active status in PostgreSQL, validate the full tuple and lock the reviewed row. Use a fixed search path, qualified objects, explicit grants and no dynamic SQL. Enforce the same checks even on direct RPC calls. Deny anonymous and service-role execution and retain the direct-insert prohibition. The application server never hands database credentials to the browser. Test forged identities and direct ordinary-user requests. This delegation requires explicit approval. Until then use the existing private operator procedure for eligible legacy opportunities only.

The accepted application has contact email links and best-effort operational logging. Neither delivers owner alerts. Derive a persistent inbox from unresolved facts, show a badge at owner sign-in and refresh while visible. Distinguish action required, coverage, incomplete run, overdue phase and publication failure. Optionally use a locally permitted browser notification while open. No paid service. Until off-site delivery exists, assign an owner to check after Prepare at 05:05 and after Reconcile at 08:05 Bahia, plus a final recovery check before noon. These are proposed checks, not scheduled reminders. An unattended substantive publication remains impossible without prior human review.

## 8. Durable evidence and change boundary

Reuse the edition, reservation, receipt and approval records. Keep generic operational events best-effort. Add a private append-only Weekly execution table with bounded event types and database times, keyed by period, phase invocation, edition when known, attempt, step and outcome. Include authenticated starts before claim, exits, no-op reasons, lease loss, ordered host/topic IDs, raw/eligible/selected counts, mutually exclusive exclusion counts, a bounded candidate ordinal and reason, provider/slot and receipt references, settlement outcome, readiness, review eligibility, publication and reconciliation results. Do not duplicate raw payloads, prompts, secrets, personal data or rejected snippets.

Require durable acknowledgment of receipt identity, successful terminal status and step counts before the next dispatch. Commit the completion summary with the edition transition, and commit release evidence with the release. Prevent duplicate terminal summaries and releases with unique keys. Reconcile a started phase without a terminal record against leases and reservations. If storage fails, fail closed and preserve the last known state. A totally unavailable database or undelivered request cannot create its own record. Detect missing expected starts on the next healthy check. Keep durable facts separate from public projections. Suggested reason codes include `no_results`, `unverified_date`, `outside_window`, `host_rejected`, `duplicate_origin`, `irrelevant`, `insufficient_independence`, `budget_blocked`, `receipt_missing`, `review_pending`, `digest_mismatch`, `policy_disabled`, `already_published` and `claim_unavailable`. Record receipt IDs and clock times privately. Count exclusions at the first applicable rule so totals reconcile.

| Focused implementation unit | Candidate files and migration scope |
|---|---|
| Acquisition and evidence | `lib/weekly-editorial/{contract,generation,documents,quality,period}.ts`, small plan and outcome helpers, `app/api/cron/route.ts`. Reuse `document-fetch.ts`, `document-text.ts`, `lib/weekly-external-evidence.ts` and `lib/spending/provider-budget.ts`. Preserve shared founder logic. |
| Migration A · attempt and evidence | New forward SQL under `supabase/migrations/`. Add private per-period authorization, execution facts, coverage-complete constraints and typed completion. Update claim, Weekly-only dispatch and settlement checks. Revoke obsolete bypass paths. Default to no expanded dispatch. |
| Migration B · review and publication | Add owner decision function and typed approval checks, policy and immutable coverage relation, transactional publish and entitled status/read/archive projections. Keep resolver restricted to published opportunities. Use RLS, revoke default grants and test all roles. No historical DML. |
| Reader and owner interface | `lib/weekly-editorial/read.ts`, `app/api/weekly-intelligence/route.ts`, `app/weekly/page.tsx`, new `app/admin/weekly/page.tsx` and `app/api/admin/weekly/route.ts`, owner navigation in dashboard/admin. Reuse `lib/auth/owner-administrator.ts`. |
| Verification and operating guide | Extend Weekly editorial, document, spending, approval SQL, handoff and browser fixtures. Update `docs/BETA05_WEEKLY_INTELLIGENCE.md` and the shared Weekly section of `docs/SYSTEM_ARCHITECTURE.md` only on approved implementation. Keep prior migrations, Stripe, commercial admission and entitlement code untouched. |

No SQL was authored or applied. Migration names and version numbers are intentionally unassigned.

## 9. Local acceptance plan

Use disposable fresh and upgraded databases, fake clocks and identities, mock transport including async polling, synthetic documents and a network deny rule outside loopback. Never import owner sessions, real receipts, Production keys or private founder data. Start with the existing BETA-05 mock harness and BETA-07.7 approval tests. Correct legacy fixture assumptions about model metadata, approval and founder headroom in disposable tests only. Assert database rows, reader responses, egress counts and audit events together.

| # | Fixture | Required result |
|---:|---|---|
| 1 | Independent primary evidence with counterevidence | Exactly two searches, stop before fallback, exact citations and human gate. |
| 2 | Empty primary, qualifying fallback | Stop at first sufficient step, one attempt, no duplicate debits. Repeat with mirrored origins, stale dates and ambiguous boundaries. |
| 3 | Relevant finding, no valid opportunity | Monitoring only after exact human review. Zero opportunities and handoffs. |
| 4 | Six successful empty or excluded results | No model, terminal coverage assessment, balanced counts and no market conclusion. |
| 5 | Provider error, timeout, required document failure, missing receipt, invalid final model or failed storage | Incomplete or withheld. No successful coverage. Preserve charged and uncertain slots, including crash after dispatch. |
| 6 | Weekly/global/search/concurrency exhausted at each ordinal, expired authorization or deadline | No prohibited outbound call. Refuse slot 7 and model 3. Preserve founder admission and two-slot Scan behavior. |
| 7 | Concurrent deliveries, restarts and lease expiry | One debit per slot and one canonical release. Only zero-reservation eligible retries before noon. |
| 8 | Missing approval | Draft stays private. Policy off holds notice. Separately permitted pending notice contains counts only. |
| 9 | Stale digest, wrong attempt/edition/type, changed draft, revoked owner | Reject decision and release atomically. Valid replay never duplicates events. |
| 10 | Policy enabled, disabled, expired, revoked or mismatched | Only exact policy publishes due factual coverage once. Race with human approval and verify dated supplement and retained notice. |
| 11 | Previous published and legacy empty records | Stable digests, receipts, archive pagination, exact links and unchanged fallback. |
| 12 | Published opportunity, monitoring, coverage, unpublished and forged references | Only entitled valid opportunity handoffs work. Preserve evidence grouping, counterexamples and private Validation ownership. |
| 13 | Owner, founder A/B, tester, suspended account, anonymous and direct database access | Owner-only review, denied cross-account reads/writes, no leaked draft after session change, no privileged browser credentials. |

Also assert 48-candidate, eight-source, 420-character, 48,000-byte content and token limits. Exercise time overruns, duplicate rejection counts, stalled polls, invalid redirects and conflicting dates. Run lint, focused suites, fresh/upgrade SQL and concurrency tests, production build and desktop/mobile acceptance after each relevant increment.

**Baseline only, executed locally.** On the isolated accepted source, lint had zero errors and three existing warnings in Discover, Saved and Scans. The production build passed. The existing editorial, document and Weekly-to-Scan suites passed 25 of 25. These checks do not validate unimplemented behavior.

## 10. Implementation order and December 28 decision

1. Review and approve the outcome definitions, hosting gate, delegated approval boundary, exact plan and spending ceiling separately. Keep Cron Jobs disabled. Implement bounded facts, lifecycle and dispatch first, with expanded plans off. Test the prior two-search behavior and the proposed six-step path.
2. Introduce typed review and read projections, then the owner inbox, then optional coverage publication behind a default-off policy. Verify each slice with the matrix. Require separate review of all security-definer functions and rollback compatibility before any remote change.
3. For a future protected release, capture the canonical deployment, source/tree, firewall, migration ledger, edition and audit fingerprints, provider balances and flags. Verify backups and a compatible rollback. Rehearse on disposable infrastructure. Obtain explicit migration and deployment approval. Build the approved commit protected with domain assignment skipped, Git hold and scheduler suspension intact. Verify production-scope configuration without exposing secrets. Use only nonspending checks on the hosted candidate, including reader isolation, read-only status and authorization denials. Never exercise real phases as probes. Test timing under blocked egress with mocks. Confirm the future registered hostname, exact path, bearer contract, publication gate, plan digest and absence of stale document overrides.
4. Obtain separate approval for promotion, any exact firewall change, activation and the one-period dispatch envelope. Verify actual aliases, retained suspension, registered host, original archive, no new receipts and candidate identity. Recheck the three definitions and absence of unrelated schedules. Keep activation blocked on unresolved host eligibility, capacity, local acceptance or review availability. Bind authorization to December 28 only, even if the project toggle is left on.
5. If separately cleared, enable only before the authorized window. Observe actual deliveries, UTC/Bahia times, outcomes, durable records, provider receipts and costs. Existing [Hobby cron precision](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) permits Prepare 04:00–04:59, Publish 06:00–06:59 and Reconcile 07:00–07:59 Bahia. Capture short-lived logs promptly per phase. Review exact originals and digest before any substantive approval. If review finishes after scheduled delivery, use the separately authorized same-week publish-only process. Never rerun acquisition to fill a sparse week.
6. After reconciliation, disable the project Cron Jobs switch again and verify it before January 4. On unexpected spend, exposure, drift, missing proof or unsafe release, suspend immediately, reconcile existing receipts, retain history and require owner review. Never reset reservations or promote an incompatible reader. Confirm one archive entry, accurate outcome or honest failure, immutable previous content, correct handoffs, no unauthorized access, settled or explicitly escalated reservations and preserved founder capacity. Record acceptance separately.

### Hosting and remaining approvals

[Vercel's Hobby terms, section 4](https://vercel.com/legal/terms) restrict use to personal or non-commercial purposes. Disabled Checkout does not settle eligibility for this public SaaS. Obtain confirmation of permitted use or separately authorize a compliant hosting arrangement before a Production release or December 28 activation. Vercel also labels legacy Cron Jobs deprecated. [Migration to Schedules](https://vercel.com/docs/schedules/migrate-from-cron-jobs) is a separate decision with different timing and controls. Do not create parallel delivery paths.

The owner still needs to decide whether to accept December 21 as a preserved missed edition, authorize implementation and database delegation, approve hosts/topics and any originals, choose the factual policy including pending-review notices, assign the review operator and monitoring times, clear hosting and approve the release, spend and reactivation gates. No decision here grants a standing monthly budget.

**WI-INC-01.2 — WEEKLY RELIABILITY CORRECTION DESIGNED — READY FOR IMPLEMENTATION REVIEW.**

The incident remains open. December 28 execution is unauthorized.
