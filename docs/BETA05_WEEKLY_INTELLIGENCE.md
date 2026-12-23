# BETA-05 centralized Weekly Intelligence

The [WI-INC-01.3 local checkpoint](./WI_INC_01_3_LOCAL_ACCEPTANCE.md) supersedes the acquisition limits, scheduling authorization, draft classification and release procedure below for the correction branch. This earlier baseline remains historical evidence.

## Implementation and baseline

The first [active-local migration checkpoint](./BETA05_MIGRATION_CHECKPOINT.md) supersedes this report's historical migration digest and 20-edition reader projection. The revised reader uses metadata-only pages and stable edition links.

BETA-05 implements one editorial edition per Bahia week. Eligible ordinary Free readers and the administrator use the same publication. The accepted branch is `codex/local-beta-readiness` at `aa5a3edd78b8dc0d973743dea8a8723b35769677` before this uncommitted change. BETA-01 through BETA-04 are the baseline.

The active-local database at `127.0.0.1:54322/postgres` retains 60 applied migrations through `20261128103020`. Its release gate admits verified Free founders without invitations. Four profiles had the ordinary Free limits and the Weekly reading entitlement at verification. All six Validation methods were configured on. The local app responded at `http://localhost:3000`. Scan execution, Weekly generation, provider spending, and advanced Data Moat settings were off. The ledger had zero active and zero unsettled reservations. The BETA-05 migration is now the single pending migration there.

### Earlier Weekly capability

The previous cron paged eligible recipients, rotated processing priority, and ran a durable owner-period claim for each founder. That generation could consume founder research, accepted Discovery, saved ideas, and private Weekly history. The reader projected private runs, problems and external evidence. The legacy generation endpoint already returned 410 and the read route accepted GET only. PR #260 added zero-default Weekly OpenRouter and SerpApi shares under the existing global spending-row lock. The existing private owner tables, private children and their access policies remain in place for historical data and current private consumers such as Discovery and legacy Validation links.

The current reader, dashboard and cron use the editorial contract. The migration removes runtime execution of the legacy owner-period claim and blocks new legacy Weekly reservations and dispatches, including calls from older builds. Existing in-flight records can still settle. Existing BETA-01 quarantined `problem_intelligence`, `opportunity_intelligence`, `weekly_reports` and `weekly_niches` remain inaccessible to browser and service roles. The editorial workflow queries none of them. The historical store has no backfill into editions.

## Publication and privacy boundaries

`public.weekly_editorial_editions` stores a single system-owned row per canonical Monday date, with a stable edition UUID, immutable published JSON, a research window, creation time, publication target and actual publication time. There is no founder identity in the record. The runtime role has SELECT and narrowly scoped lifecycle RPCs. Authenticated readers can execute the published-only projection. The projection verifies the persisted account and `weekly_intelligence_enabled` entitlement using the request identity, and excludes all internal status and lease fields. An administrator gets the same result and has no generation authority from a browser session. The reader exposes the 20 most recent editions in history. Individual published editions remain available by exact edition UUID, including older editions.

Publisher writes use an independently enabled, scheduler-authenticated phase. Publication changes a ready row atomically and never overwrites a published row. If a correction is needed, document it with cited evidence in a subsequent edition. A blocked or delayed edition leaves the prior publication available with its original date. The scheduled target and delayed state use Bahia time regardless of browser or server timezone.

There is no feedback path from reader interactions, bookmarks, founder records, private Scan or Discovery, Validation studies and participant information, qualified evidence, or immutable snapshots into editorial research or prompts. Approved public search and the immediately preceding published editorial edition are the only editorial inputs. Validation and Scan resolve an edition UUID and bounded opportunity key in their existing authenticated workflows. They recheck eligibility and status. Scan sends only the reviewable underlying excerpts grouped by origin, persists source links alongside its own research provenance, and retains explicit submission, admission, quota and budget checks. Validation creates a private study only on explicit submission. Its server-derived linked snapshot labels the material as an editorial hypothesis. It starts without observations, human evidence or qualification.

## Editorial coverage

The default research beats cover invoice reconciliation and access-review evidence. An operator can set `WEEKLY_PUBLIC_SOURCE_PLAN` to a JSON array of up to two queries. Each entry supplies a catalog `beat` and a nonempty array of exact `hosts` from `WEEKLY_PUBLIC_SOURCE_HOSTS`. The catalog also covers disbursement controls. Two entries for one beat must use disjoint hosts. The global allowlist supports up to eight explicitly approved public HTTPS hostnames and rejects restricted social platforms and local or reserved hosts. Use only operator-reviewed hosts and authorized collection and redistribution terms.

Searches use the prior-Monday 04:00 to current-Monday 04:00 research window. Weekly records the SerpApi search ID against its reservation before polling the free archive. The original search is submitted once. The collector screens titles and excerpts for the relevant workflow before sending them to the model. It normalizes ISO dates and absolute English dates supplied by the search index. It excludes known dates outside the window and dates after actual collection, leaves ambiguous or relative dates unknown, and keeps collection timestamps separately. Search mode uses bounded indexed excerpts and canonical HTTPS links. Candidates with embedded credentials or other query parameters are excluded. Known duplicate URLs, repeated normalized excerpts and contained copies are removed. Different domains alone do not establish independent corroboration.

For an edition based on reviewed official reports, an operator can instead set `WEEKLY_PUBLIC_DOCUMENTS` to a JSON array of up to two entries with `beat`, `url`, and optional `pdfUrl`. Review the official publisher, originality, permitted access and attributed excerpt reuse before configuring a URL. Search results and founder input cannot trigger a document fetch. The collector requires exact approved HTTPS hosts and keeps redirects on the original host. A PDF must also appear as a link on the same official report page. The publication timestamp comes from the page and must be inside the edition's research window and at or before collection. The collector also accepts canonical-page Open Graph publication timestamps and same-page schema.org publication timestamps. A labeled date without a time requires an exact linked PDF whose cover confirms the date. The full possible publication day must fit inside the research window and the stored provenance retains its date-only precision. Pages without a report content region can use a verified PDF attachment. The collector does not extract HTML evidence from a generic page body. Each request has an eight-second deadline and a four MiB cap. PDF text extraction runs without document scripts in a bounded Node worker. The edition records the official landing page, document fingerprint, publication timestamp, and paragraph or page reference. Multiple excerpts from one publisher count as one supporting origin. Review and refresh the configured Production document URLs for each research window. Vercel environment changes require a new deployment. The existing indexed source plan can collect new results automatically when its approved search allowance is available. Both modes require exact-edition editorial approval.

An edition can present an executive brief, opportunities with supporting and contradictory excerpts, potential segments and problems, hypotheses, differentiation, commercial assumptions, falsifiable validation actions and source limitations. Alternatives, consequences and limitations appear when they can be attributed to supplied excerpts. Proposed differentiation is labeled a hypothesis. The model must provide a valid source ID and exact excerpt for the brief and each evidence observation. The validator rejects guessed IDs, invented excerpts, omitted opportunity-cohort sources, cross-beat citations, unsupported precision, malformed output and made-up commercial scores. The output uses no numeric demand or confidence score. Brief context can survive when the opportunity bar is unmet. Citation identity, host diversity and substring matching establish traceability. Semantic support remains a separate editorial judgment and is part of the BETA-07 gate.

Each beat has a stable opportunity key. Evolution compares only the preceding published period under the same versioned research strategy and host set. Repeated excerpts, a newly covered opportunity, a changed excerpt, contradictory coverage and insufficient evidence have distinct presentations. Indexed excerpts do not provide a comparable denominator or direction measurements. The current product therefore reports direction as unknown and does not infer strengthening or weakening from coverage. Shared editorial history is never promoted into canonical knowledge.

### Three synthetic examples

All extracts below use fictional fixture content.

| Edition | Brief and sources | Opportunity and next action |
| --- | --- | --- |
| Supported, November 30, 2026 | [Finance operations note](https://example.com/accounting/exception-queue) reports “Our reconciliation team manually matches credits when the invoice identifiers differ.” [Workflow forum discussion](https://example.org/finance/credits) reports exporting exception records before close for review. Publication dates are unknown. | Investigate when mismatched credit identifiers trigger manual review. Test a focused exception queue with finance operators. Reconsider if the existing system resolves the sampled cases without extra work. No earlier comparable period. |
| Contradictory, December 7, 2026 | The two earlier accounts recur. A [counterexample](https://example.net/accounting/matching) reports “Our standard identifier mapping handles these credits without a separate manual review.” | Keep the distinction between workflows with and without effective identifier mapping. Trace an unresolved case with a finance operator. Direction and prevalence remain unknown. |
| Insufficient, December 14, 2026 | The [finance operations note](https://example.com/accounting/exception-queue) alone supports a narrow reported experience. It cannot establish an underserved segment or commercial demand. | The edition retains the observation and source. There is no opportunity, competitive claim, or trend comparison. |

## Monday schedule and recovery

| Phase | UTC cron | Bahia target | Contract |
| --- | --- | --- | --- |
| Prepare | `0 7 * * 1` | Monday 04:00 | Acquire the global system-period claim and prepare the edition when scheduled generation and spending are enabled. |
| Publish | `0 9 * * 1` | Monday 06:00 | Expose a ready edition atomically after owner review when publication is enabled. This path performs no research. |
| Reconcile | `0 10 * * 1` | Monday 07:00 | Publish an already approved edition or consider bounded preparation recovery when enabled. A recovered draft waits for review. |

`America/Bahia` defines the week and dates in the application and database. The cron uses UTC. Verify all three UTC offsets against timezone data during hosted acceptance. The endpoint uses Vercel's `Authorization: Bearer <CRON_SECRET>` contract and a fixed-time comparison. HEAD and other mutation methods cannot start Weekly. The route rejects arbitrary parameters and founder IDs. Use a dedicated secret, keep it deployment-only, and verify the schedule's protection/production domain behavior from Vercel logs. [Vercel Cron setup and authentication](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)

Vercel currently documents 100 Cron Jobs per project on all plans. Hobby provides hour-level precision and at most one invocation per day per job. The three distinct weekly schedules fit that documented frequency. Hobby's normal publication invocation would be between 06:00 and 06:59 Bahia time and its recovery invocation between 07:00 and 07:59, with processing time added in the recovery case. Pro and Enterprise document minute-level precision. No plan supplies an unconditional 06:00 delivery guarantee. The route uses at most 180 seconds per invocation and a separate five-minute database lease. Verify the actual project subscription, Fluid Compute, the route duration allowance, Cron availability, alias protection and Cron routing at hosted acceptance. No SaaSScout hosted configuration was accessed. [Cron plan limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) and [Function duration limits](https://vercel.com/docs/functions/configuring-functions/duration)

A missing row means preparation has yet to claim that period. The processing row carries the claim and fencing attempt. An expired lease is recovered only before noon Bahia time on Monday for that period and only when there was no provider charge. The next authorized cycle can close an expired prior-period claim. At most two attempts are possible and the database policy can lower that ceiling. An ambiguous external result is charged and remains unresolved for concurrency purposes. It cannot be retried automatically. A complete successful transport can settle concurrency. One structurally invalid success response can trigger one model replacement over the identical sources, subject to a new budget debit. A second invalid result withholds publication. Missing configuration or disabled spending fails before a claim. Failed or withheld editions never become reader-visible. A ready edition still needs owner approval. The scheduler holds synthetic editions and editions without an evidence-supported opportunity.

For operations, trusted automation can call `/api/cron?phase=status` with the deployment's scheduler credential. It returns the current period, claim state and attempt, bounded failure, last publication, next target, Weekly limits and unresolved Weekly reservation count. Check Vercel invocation logs for missed or rejected runs. On authentication failure, reconcile the deployment and secret then retest the status phase. On configuration or budget failure, confirm approved values and the ledger. On source, model or quality failures, keep the previous edition visible and review within the scheduled recovery policy. When paid outcomes are ambiguous, reconcile against provider records before settling the corresponding exact reservation using the privileged database operation after explicit operator approval. Do not retry paid work or reset charged budgets. When the database is unavailable, restore connectivity and use the status and reconciliation phases after confirming the current period and claim. An approved operational delivery of the trusted reconcile request passes the same lease, time, flag and spending checks. It cannot override an existing publication.

### Approve an exact edition

Use a private database owner session to read the ready edition and calculate
the review digest alongside the content.

```sql
SELECT id, period, attempt, research_start, research_end,
       encode(sha256(convert_to(content::text, 'UTF8')), 'hex') AS review_digest,
       content
FROM public.weekly_editorial_editions
WHERE state = 'ready'
ORDER BY period DESC
LIMIT 1;
```

Review the original publications, exact excerpts and timestamps, independent
origins, available counterevidence, uncertainty, and proposed founder actions.
Withhold the edition if the evidence cannot support an opportunity or either
handoff. After the owner approves that exact edition, set psql variables
`reviewed_edition` and `reviewed_digest` to the values reviewed. In the same
private owner connection, record the approval with the SQL below.

```sql
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('weekly_editorial_approval', 0));
INSERT INTO public.operational_events
  (workflow, event_type, status, user_id, request_id, safe_metadata)
SELECT 'weekly_intelligence', 'editorial_approved', 'completed',
       a.user_id, e.id::text,
       jsonb_build_object('attempt', e.attempt, 'contentSha256', :'reviewed_digest')
FROM public.weekly_editorial_editions e
JOIN public.application_user_access a ON a.owner_administrator
  AND public.application_beta_member(a.user_id)
WHERE current_user IN ('postgres', 'supabase_admin')
  AND e.id = :'reviewed_edition'::uuid AND e.state = 'ready'
  AND encode(sha256(convert_to(e.content::text, 'UTF8')), 'hex') = :'reviewed_digest'
  AND coalesce(e.content -> 'synthetic', 'false'::jsonb) = 'false'::jsonb
  AND jsonb_typeof(e.content -> 'opportunities') = 'array'
  AND e.content #> '{opportunities,0}' IS NOT NULL
  AND (SELECT count(*) FROM public.application_user_access
       WHERE owner_administrator AND public.application_beta_member(user_id)) = 1
  AND NOT EXISTS (
    SELECT 1 FROM public.operational_events o
    WHERE o.workflow = 'weekly_intelligence' AND o.event_type = 'editorial_approved'
      AND o.status = 'completed' AND o.user_id IS NOT NULL AND o.request_id = e.id::text
      AND o.safe_metadata = jsonb_build_object('attempt', e.attempt, 'contentSha256', :'reviewed_digest')
  )
RETURNING request_id, created_at;
COMMIT;
```

Migration `20261210151130_weekly_editorial_approval_authority` restricts
these approval events to the database owner and requires an eligible
application owner. The publication RPC checks the approval, attempt, and
reviewed content digest in the same update that publishes the edition.
The scheduled publish and reconcile phases use this RPC. The edition can publish
after its target through a
secret-authenticated publish invocation during that edition's Bahia week. If
review finishes after the scheduled invocations, the operator can invoke that
phase manually. Keep the publication setting disabled when publication must
pause. Verify the reader and archive after release.

## Spending envelope

| Limit | Value |
| --- | --- |
| Concurrent Weekly jobs | One durable processing lease globally |
| Execution attempts | At most two per period and bounded by `weekly_max_executions`. A retry requires zero charged calls from the earlier attempt. |
| Research | At most two sequential SerpApi requests, eight candidates per query and eight stored public excerpts of at most 420 characters each. |
| OpenRouter | `openai/gpt-4.1-mini`, at most two calls including one structural replacement, 12,000 estimated upper-bound input tokens per call including framing and 3,000 max output tokens. No application or SDK transport retries. |
| Provider policy | Existing global monthly total, provider, aggregate search and active-concurrency limits. Also requires the Weekly OpenRouter and SerpApi monthly shares in every admission mode. The founder-specific quota remains for founder workflows. |
| Accounting | Atomic charge and dispatch admission under the shared policy lock. A complete successful HTTP response settles active concurrency. Ambiguous or unsuccessful transport stays charged and receives no automatic cancellation/refund. |

Public standard pricing checked November 28, 2026 was USD 0.40 per million input tokens and USD 1.60 per million output tokens for the named model. At the maximum two calls the nominal OpenRouter token estimate is USD 0.0192 per edition, or USD 0.096 for five maximally charged editions. This excludes regional rates, account fees and taxes. SerpApi exposure is two search credits per edition, or `2 × the effective per-search rate` if the approved account has a marginal search rate. The public site lists monthly subscriptions. The actual account plan, incremental rate, billing adjustments and hosted charges require operator verification. Zero live provider requests were authorized for BETA-05. No positive release budget is included in this migration. [OpenRouter listing](https://openrouter.ai/openai/gpt-4.1-mini) and [SerpApi plans](https://serpapi.com/pricing)

## Active-local closure checkpoint

1. Verify the branch, exact migration hash, local target, the existing 60-row ledger, current Validation capabilities, and the baseline release and spending settings. Keep the user-owned Studio change. Record the active application's source and configuration privately.
2. Before migration approval, take an encrypted local PostgreSQL backup and a logical schema/data copy outside Git with restricted permissions. Record checksums. Use a disposable, network-isolated PostgreSQL restore with compatible extension versions and roles. Compare the ordered ledger, schema, privileges, and row counts and fingerprints for Auth, private research, Validation, qualified snapshots and reservation history. Retain the original ciphertext and key independently. A routine application rollback leaves the additive schema installed. A disaster restore requires separate authorization and a plan to account for subsequent writes and participant removals.
3. Apply only `20261128170349_beta05_central_weekly_editorial.sql` to the independently verified active-local database. Expect 61 applied, zero pending. Compare preserved data and grants. Restart the application on the same origin after rebuilding with the reviewed local configuration. Keep invitation-free admission and the six accepted Validation methods enabled. Direct reading requires authentication, membership and the existing Weekly entitlement, with no spending or publication setting.
4. Perform local empty-state and denied-write checks before any fixture material is installed. Keep `WEEKLY_SCHEDULED_GENERATION_ENABLED=false`, `WEEKLY_PUBLICATION_ENABLED=false`, spending disabled, Scan disabled and advanced Data Moat disabled. Approved synthetic reader content requires a separate local-only fixture decision and a reviewed, visibly labeled seed. For synthetic generation, use the isolated acceptance launcher with fake credentials, deterministic sources and model responses, and default-deny egress. Never promote fixture rows or configuration into hosted data.
5. With separate operator approval for the closure check, verify identical content for two Free founders and the administrator, historical dates, delayed state, explicit Scan context while Scan generation remains disabled, private Validation context, all existing public Validation methods and zero local provider reservations. Review the final diff before requesting the closure commit. BETA-06 starts only after separate authorization.

## Hosted transition and live evaluation

Before any hosted migration, approve the deployment, verified backup and recovery, source allowlist, provider contracts and budgets. Suspend old cron/privileged ingress, protect old deployment URLs and previews, switch off paid dispatch, and drain or reconcile old jobs. Apply the migration before deploying the new app. The new reader depends on the published projection RPC. Older apps cannot acquire new per-founder Weekly claims or dispatch paid Weekly work after the migration. Keep their old endpoints and broad credentials isolated. Use protected downtime and forward repair if rollback would expose a retired boundary. Keep hosted public admission closed until the first real edition passes BETA-07 review and is published. Confirm invitation-free admission is enabled only where approved. Preserve BETA-01 grants, BETA-04 public method kill switches and privately owned history.

Verify each capability independently after deployment. Reading published content requires the new schema and an eligible verified account. Synthetic generation belongs to disposable environments. Real preparation requires the exact scheduler flag, authorized Cron and provider/source configuration. Paid dispatch additionally requires approved positive global and Weekly policy limits. Production publication requires the explicit publication flag and a ready edition after its target. Keep release switches off until hosted acceptance verifies delivery, costs, support, privacy and containment. Inspect each phase and the first authorized Monday in Cron logs and reconcile database reservations against provider billing. Prefer private logs and aggregate identifiers rather than model prompts or source text.

For BETA-07, run two independent initial completions per fixture, with structural replacements disabled during the evaluation. Use three reviewed public-source packs modeled on the supported, contradictory and insufficient examples above. Score each completion manually for exact citations and semantic support, source diversity and duplicated reporting, specificity and commercial usefulness, novelty, uncertainty, counterevidence and actionable falsifiers. Critical unsupported claims or disclosure require withholding. Compare whether repeated completions preserve evidence and uncertainty. The first evaluation is limited to six OpenRouter requests, zero searches, at most 72,000 input tokens and 18,000 output tokens, and zero retries. The current standard token-price estimate is USD 0.0576, before fees and taxes. An integrated follow-up requires separate approval for at most two searches and two model calls within the edition envelope above. Recheck availability, provider routing, current rates, SerpApi quota and the complete monetary ceiling before dispatch. Mocked acceptance establishes data flow, boundaries and deterministic quality checks. Live editorial fitness remains an open BETA-07 decision.

BETA-06 still needs the accepted standalone B4.3 suite on a compatible loopback-bound runner, the inherited test-file TypeScript diagnostics and lint warnings, opt-in database checks, and the previously tracked Scan Artifact database failures. Hosted public Auth/email, HTTPS and forwarded-header trust, participant support, retention, recovery drills, first Monday delivery and billing reconciliation remain BETA-07 acceptance.

## Acceptance and Git record

| Check | Result |
| --- | --- |
| `npm test` | 4,460 total, 4,456 passed, zero failed, four opt-in skips. The skips are two historical owner-period claim tests, the historical Weekly external-evidence database test, and the opt-in Validation migration database test. The new system-period contract was executed separately on PostgreSQL. |
| `npm run lint` | Zero errors and three inherited warnings in Discover, Saved and Scan History. |
| `node_modules/.bin/tsc --noEmit --pretty false -p "$fixture/app-tsconfig.json"` | Passed with application, component, library and root TypeScript included. The all-files check, `node_modules/.bin/tsc --noEmit --incremental false --pretty false`, retains 164 inherited test-file diagnostics. |
| `BETA_ACCEPTANCE_CHROMIUM="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/beta05-weekly-acceptance.mjs "$fixture/fresh"` | Production Turbopack build and its TypeScript phase passed. The scripted Chromium run completed all assertions with two ordinary Free founders, the administrator, desktop and mobile, empty/upcoming and delayed states, history selection, invalid credentials and forged references, explicit Scan, and private Validation. The fixture also exercised eight Auth identities, direct PostgREST role/RPC denials, concurrent schedule delivery, process restarts, independent containment, budget exhaustion and four ambiguous provider outcomes. |
| Disposable PostgreSQL | A clean 61-migration install, a CLI 60-to-61 upgrade and a separately restored populated upgrade passed `tests/support/beta05-weekly-db.sql`. Populated Auth and public row counts and fingerprints matched across 110 prior tables after allowing the new null ledger scope column. The restored database contained archived global and private Weekly rows, private Scan, Discovery and saved data, historical provider reservations, interviews, qualified records and immutable snapshots. |
| BETA-01 through BETA-04 database regressions | `tests/support/beta03-provenance-db.sql`, `tests/support/beta04-validation-db.sql` and `tests/support/beta04-qualification-correction-db.sql` all passed with only their expected migration ledger adapted to 61. The qualified-evidence regression ran on the populated restore. The previous standalone B4.3 suite remains an open BETA-06 item. |
| Privacy and spending | Synthetic markers in private profiles, Scan, Discovery, saved opportunities, private Weekly history, Validation studies, interview notes and observations, survey answers and qualified evidence were excluded from prompt fixtures, shared publications and operational status. The synthetic run made 14 search and seven editorial model transport attempts plus two explicit Scan model attempts, all intercepted. Unexpected application and browser egress, real billable provider requests and reservations from rejected requests were all zero. |
| Repository checks | `git diff --check` passed. The BETA-04 baseline, index and existing Studio edit were preserved. No commit, push, merge or deployment was made. |

The BETA-05 migration SHA-256 is `ac9402bd9f38786babd97d62f9992620414ba179a838d52869a5752cd7e21164`. Use the migration and its digest at the separate active-local checkpoint.

### Changed-file inventory

| Area | Files and purpose |
| --- | --- |
| Scheduler and reader routes | `.env.example`, `vercel.json`, `app/api/_utils/auth.ts`, `app/api/cron/route.ts`, `app/api/weekly-intelligence/route.ts`. Exact opt-ins and independent cron phases, shared admission, private reader projection and protected operations. |
| Editorial service | `lib/weekly-editorial/contract.ts`, `lib/weekly-editorial/period.ts`, `lib/weekly-editorial/generation.ts`, `lib/weekly-editorial/quality.ts`, `lib/weekly-editorial/read.ts`. Typed editorial content, calendar, bounded writing, quality validation and scoped reading. |
| Providers and source handling | `lib/spending/provider-budget.ts`, `lib/weekly-external-evidence.ts`, `lib/intelligence/discovery-response-normalization.ts`. Shared transport settlement, reuse of the SerpApi adaptor and matching of repeated public excerpts. |
| Reader and handoff presentation | `app/weekly/page.tsx`, `app/dashboard/page.tsx`, `app/scan/page.tsx`, `app/results/page.tsx`, `app/validation/new/page.tsx`. Publish-only reader, dashboard summary, source review and private study links. |
| Handoff authority | `lib/scan/server-orchestration.ts`, `lib/scan/request-fingerprint.ts`, `lib/scan/research-provenance.ts`, `lib/validation/server/repository.ts`. Server resolution, Scan request identity, source provenance and private Validation links. |
| Migration | `supabase/migrations/20261128170349_beta05_central_weekly_editorial.sql`. System edition, scoped RPCs, privileged writes, global ledger scope and legacy generation containment. `supabase/config.toml` remains the operator's pre-existing unstaged Studio edit. |
| Release documentation | `docs/BETA05_WEEKLY_INTELLIGENCE.md`, `docs/OPEN_FREE_BETA.md`, `docs/SYSTEM_ARCHITECTURE.md`. Implementation/acceptance report, activation and hosted runbook, and architecture update. |
| Executable BETA-05 acceptance | `scripts/beta05-weekly-acceptance.mjs`, `tests/support/beta05-weekly-db.sql`, `tests/support/beta05-weekly-upgrade.sql`, `tests/support/beta05-weekly-egress.mjs`, `tests/support/beta05-weekly-fixture.mjs`, `tests/weekly-editorial.test.ts`. Cross-layer acceptance, populated migration fixtures, deterministic editorial output and transport traps. |
| Retired browser fixture | `scripts/beta-acceptance-browser.mjs`, `tests/support/beta-acceptance-provider.mjs`, removed `e2e/beta-disposable-weekly.spec.ts`. The old per-founder workflow had its own phase in the historical launcher. Centralized Chromium acceptance now runs in the dedicated BETA-05 fixture. |
| Regression assertions | `tests/beta-membership.test.ts`, `tests/discovery-weekly-owner-isolation.test.ts`, `tests/intelligence-workspace-ui.test.ts`, `tests/legacy-scan-lifecycle.test.ts`, `tests/legacy-scan-status-regression.test.ts`, `tests/provider-spending.test.ts`, `tests/scan-server-orchestration.test.ts`, `tests/validation-release-boundary.test.ts`, `tests/weekly-diagnostics.test.ts`, `tests/weekly-intelligence-consolidation.test.ts`, `tests/weekly-intelligence-quality.test.ts`. Current contracts supersede per-founder scheduling assertions. Historical isolation, accepted Scan/Validation assertions and BETA-01 quarantine retain their own coverage. |

### A–Y assessment

| Requested area | Outcome |
| --- | --- |
| A. Executive verdict | Conditional pass for local implementation and disposable acceptance. |
| B. Baseline | Required branch and accepted HEAD verified. Active-local 60 applied, one now pending, zero active reservations. |
| C. Initial architecture | Reviewed earlier owner claims, private evidence, archival globals, read/write entry points and PR #260. |
| D. Shared architecture | One system-owned system-period row, a published-only projection and durable history. |
| E. Legacy disposition | Removed generation entry paths. The migration denies legacy claim/reserve/dispatch and preserves historical data. |
| F. Privacy boundary | Existing private and quarantined ownership and grants verified. |
| G. Editorial format | Brief, researched workflows, counterevidence, hypotheses, competitive differentiation and falsifiable actions. |
| H. Provenance and grounding | Reviewable approved-source excerpts and exact references. Mocked structural checks passed. Semantic quality requires live review. |
| I. Novelty | Prior comparable edition only. Repeated, new, contradictory and unknown coverage tested. Direction remains unknown with the indexed evidence. |
| J. Schedule | Three independent Bahia Monday phases. Documented Vercel timing verified. Actual hosted settings and delivery require hosted acceptance. |
| K. Lifecycle | Durable one-period claim, atomic publish, attempt fencing, terminal failures and bounded recovery exercised. |
| L. Spending | Global and Weekly limits exercised. Zero billable calls. Public-price estimates require operator pricing and budget review. |
| M. Readers and operations | Two Free founders and administrator received identical content. Scheduler status is secret-authenticated. |
| N. Handoffs | Explicit Scan with reviewable provenance and private Validation study verified. |
| O. Experience | Empty, delayed, historical and published states verified on desktop and mobile Chromium. |
| P. Security | Auth, PostgREST, RLS and RPC denials plus private marker exclusion verified with disposable PostgreSQL. |
| Q. Migration | One additive migration. Clean install and populated preservation verified. |
| R. Tests | Commands, counts, inherited diagnostics and skips are listed above. |
| S. Examples | Supported, contradictory and insufficient editions shown in the synthetic examples. |
| T. Active-local plan | Separate encrypted-backup, migration, reader and activation checkpoint prepared. |
| U. Hosted plan | Runbook and monetary envelope prepared. Deployment, billing and live evaluation need authorization. |
| V. Git | Working tree reviewed, approved HEAD and branch retained, no commit. Inventory above. |
| W. BETA-05 closure | Operator approval for active-local migration and subsequent reader verification and closure commit. |
| X. BETA-06 and BETA-07 | Pending as recorded above. |
| Y. Final verdict | **CONDITIONAL PASS.** Disposable implementation and acceptance are complete. Active-local closure and hosted acceptance remain pending. |
