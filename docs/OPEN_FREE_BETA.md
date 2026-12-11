# Open Free Beta and owner administration — PR #245 continuation

This document supersedes invitation-only product decisions in BETA_MEMBERSHIP_ACCESS.md and BETA_ADMISSION_SPENDING_AUDIT.md. Their original verification records remain historical evidence. Open Beta does not authorize Validation, AI Validation, shared promotion, qualified consumption or B4.3-F4.

## Baseline and release status

Remote main and PR #245 were verified unchanged before implementation:
`fcb77ea132a11f3ef1b121f2dc98b4a9a4feefb6` and
`709fa8772b6fedcd395a104187e8ba67f499d199`. PR #245 was open, Draft and mergeable. Latest membership, Playwright and Validation workflows on that reviewed HEAD succeeded. Those results are historical, not CI for this local continuation.

The owner confirmed no verified deployment hold and explicitly requested local changes only. No push, new PR, merge, remote migration, Vercel/environment/credential change, real account operation or deployment is authorized/performed. Continue the existing PR after a separately verified hold covers automatic Preview as well as Production.

Read the existing audit, membership rollout/rollback guide, Validation release/default-off/Hub documents, migration sequencing, Discovery Weekly isolation, Scan acceptance/execution and authentication/access contracts before implementation. The actual migration and runtime contracts were inspected; old design descriptions were not assumed current.

## Access and owner authority

`application_beta_member(uuid)` now checks persisted Auth state: confirmed email, nonanonymous identity, no Auth deletion, no current Auth ban, no application suspension and no deletion-review hold. It serves authenticated `application_beta_access()`, all 31 existing restrictive browser policies, protected APIs and scheduled Weekly recipients. Owner predicates/grants remain necessary. Email/OAuth user metadata, payment, signup and frontend state cannot confer administration. OAuth must result in a confirmed Auth identity; an external provider handshake is not claimed by local tests. Password recovery remains independent.

The default-false `application_beta_release.open_free_beta` launch gate is operated by the database owner. Opening it admits every eligible verified user automatically, including new registrations, without requiring an invitation, individual admission row, or subscription. Missing gate state denies. The application has no route that writes the gate.

`application_user_access.owner_administrator` is a separate default-false bit. It preserves existing internal-tester role/activity/expiry/unlimited fields and the founder's existing Auth identity. Administrator assignment bypasses individual Scan and Discovery limits only; it never bypasses ownership, account status, Validation release gates or the required dependent global provider budget. Existing unexpired tester unlimited Scan entitlements remain independent.

### Offline owner bootstrap, after separate Production authorization

Independently verify the founder's existing Auth UUID in the intended Supabase project. Record operator, UUID, reason and source/deployment/migration IDs in the existing owner record; keep connection strings out of chat/logs. As the database owner:

```sh
psql "$OWNER_DATABASE_URL" -X -v owner_user_id=VERIFIED_EXISTING_FOUNDER_UUID \
  -f scripts/open-beta-owner.sql
```

The script checks confirmed active Auth state, rejects suspended/deletion-held accounts, serializes owner assignment and refuses to replace another owner. It changes only the owner bit and update timestamp on an existing access row; no Auth identity, evidence, profile, quota or entitlement is reset. Signup and the web API cannot call it. The historical admit/revoke script now exits without changes; invitation booleans are retained for compatibility/history but no longer grant or deny access. Do not treat an old revoke command as suspension.

## Minimal owner management

`/admin/users` and `/api/admin/users` provide bounded 50-account pages of UUID, email, account dates/status, owner status, deletion-review status, historical Scan counter/plan limit and current-month Scan/Discovery admissions. No tokens, arbitrary Auth metadata, evidence, IPs, provider secrets or private content are projected.

Every API call verifies bearer identity/account access, then independently checks database-owned owner authority. Database management/list RPCs are service-only and recheck the trusted session actor; the browser cannot supply an authoritative actor. POST requires same-origin JSON, bounded streamed input, an allowlisted action and exact UUID confirmation. Owner/self changes are blocked; no web endpoint assigns administrators. Status transitions and a minimal audit record commit together, serialized with offline bootstrap. Reactivation never overrides an Auth ban or pending deletion review.

Suspension takes effect on subsequent API checks and direct database statements with the same issued token. Scan acceptance/claim and Discovery admission also recheck account access in SQL. Already-authorized in-flight work/snapshots may finish; cached/downloaded data cannot be recalled. Auth identity is retained for recovery. Independently published Validation participant links remain under their existing capability/revocation rules; suspension is not participant-link revocation.

### Account deletion: explicitly blocked pending lifecycle review

`request_deletion` suspends the account and records a deletion-review hold and audit event. Its response explicitly says `deleted: false`; it calls no Auth deletion API, cascade, truncate or evidence mutation. Reactivation is blocked until offline review resolves the hold. No erasure completion is claimed.

Reviewed dependencies include Auth-user CASCADE links in historical application tables, RESTRICT owner/evidence links in Validation, append-only Snapshots/qualified attestations/current authority, public participant contacts/tokens, private source content and provenance. The new audit/admission history also restricts Auth deletion. A blanket Auth delete is unsafe even when it happens to succeed for an empty account.

Owner manual procedure: independently verify the request/account and required retention/legal basis; inventory all user-linked rows, nested JSON/source content, contact-removal/publication paths, storage objects, provider copies, logs/exports and backup retention; revoke separately published links using existing authorized operations; identify immutable/shared supporting/contradicting/mixed evidence requiring retention or an approved pseudonymization design. Execute only proven per-domain erasure/anonymization under a separately reviewed procedure. Reconcile residual personal data and backup expiry before reporting completion. Until that lifecycle is proven, retain the suspension/hold and report the blockers; do not delete Auth, disable integrity triggers, cascade, truncate or claim compliance by deleting a profile alone.

## Quota and execution semantics

All months are half-open UTC calendar months, starting at 00:00 UTC on day 1. No scheduled reset or historical counter rewrite is required. Database time is authoritative for admission.

- **Scan:** the existing workflow-enabled feature gate remains. After persisted account verification, Open Beta/owner accounts no longer need the legacy individual rollout allowlist; that list is not a quota or admin grant. At most three admitted new/retry execution attempts per Free Beta user/month, bounded further by any lower configured Free plan limit. Existing lifetime `scans_used` remains cumulative and increments at admission; paid/custom plan limits remain independently enforced. Free-plan exhaustion is evaluated against the current month rather than the lifetime counter, which corrects the missing monthly rollover. Profile locks serialize distinct requests; fingerprints, pending reuse, completed/processing reuse, failed retry lineage and the one-executor claim are preserved. Reuse consumes nothing. As in the established contract, an accepted attempt that later fails remains charged; a failed retry needs another available admission. This is an admission limit, not three free completed successes with unlimited failure retries. Existing current-month Scan rows count without migration rewrites. Historical status/output rows are not edited.
- **Discovery:** service-only admission reserves one `(user_id, request_id)` before collection/model work. A user lock makes distinct-key concurrent admission bounded at three/month. The browser supplies a UUID v4 idempotency key, never identity; key scope includes trusted user ID. An existing key returns 409 without dispatch, including in later months. Confirmed requests resolve the browser key; transport failures retain it. Admitted, failed and ambiguous/crashed attempts remain charged; no lease/reclaim automatically redispatches. Completed output stays in existing owner-scoped Discovery history rather than being duplicated in the ledger. Status updates are diagnostic, not permission to retry. This does not change analysis quality or PR #244 context filtering.
- **Owner:** individual Scan/Discovery quotas are exempt. Existing Scan tester entitlement remains independent; neither authority grants a global budget exception.
- **Weekly:** GET remains owner-scoped reading. POST requires owner administration; ordinary-user UI does not offer manual generation. Cron schedule, profile recipient selection, shared generation service, period claim/reuse and per-recipient account checks remain. Scheduled generation is not activated or manually invoked here.
- **Validation:** preserve all existing method limits and private/public consent/publication gates. No capability is enabled. AI, preparation/promotion and qualified consumption remain denied.

The Free Beta experiment allowance is two account-wide per method across
Customer Interviews, Surveys, Landing Pages, Interactive Prototypes, External
MVP Testing, and Commercial Intent. It counts distinct experiment roots that
have used each method, including archived experiments. Existing experiments
remain accessible. Participants, responses, observations, and revisions within
the same method leave the experiment allowance unchanged. The creation form
shows the server-calculated balance and upcoming paid-plan availability.


One admitted generation is not one paid provider request. Replacement/corrective generations, source searches and transport retries remain separately relevant. See the mandatory dependent scope below.

## Required dependent spending PR — precise scope, not implemented here

The independent implementation and operating policy are now documented in
[GLOBAL_PROVIDER_SPENDING.md](GLOBAL_PROVIDER_SPENDING.md). This section records
the access PR dependency contract; it does not activate budgets or public access.

The original PR 2 spending work spans independent provider/workflow state machines and is not folded into this access/admin adaptation. No dependent PR was created/pushed because deployments are forbidden and the owner requested local work only. Public launch stays blocked until it is implemented and accepted.

1. Use additive PostgreSQL service-owned reservations/claims; no new queue, Redis or external platform. Reserve before every paid dispatch, with stable server-bound workflow/owner/request/attempt identity and durable uniqueness. Make denied/missing/malformed budget state fail closed. Count all outgoing requests, including replacements, corrective calls, retries, external searches and ambiguous failures.
2. Define owner-approved project-wide provider unit/cost ceilings and per-user AI/search ceilings; default missing budgets to denial. The prior 15 AI attempts/60 search requests proposal is not an implemented or newly approved product entitlement. Owner exemption applies only to individual Scan/Discovery limits, never project-wide ceilings, concurrency/abuse controls or authority gates. Bound payload/output sizes as part of the cost contract.
3. Integrate Scan global reservation transactionally with existing admission/claim; budget denial must not charge a new individual attempt or create a false pending Scan. Preserve ordinary quota/fingerprint/reuse/terminal semantics and existing entitlements.
4. Reuse Discovery's admission identity for initial/replacement model and source reservations. Meter `/api/collect-sources` with durable request idempotency and each actual search, including its up-to-four-search fanout; it must not remain an alternate unmetered ingress. Retain x-search's Production 404 and meter any permitted non-Production path.
5. Preserve Weekly automatic schedule and completed/processing reuse. Add a durable cumulative per-period retry/execution ceiling, including failed/stale reclamation, plus global/provider reservations. The prior two-executions/period proposal needs explicit acceptance. Count the one corrective generation separately; do not recollect for it.
6. Set SDK automatic retries to zero or charge each actual outgoing retry. A high-level reservation must never silently finance multiple uncounted transport attempts. Do not refund ambiguous dispatched work or allow a lost lease/crash to replay for free.
7. Test concurrent distinct workflows at the last shared budget unit, same-key races, crash/timeout ambiguity, failure/reclaim ceilings, exhausted-budget provider traps, administrator global-cap enforcement and unchanged output/ownership/Validation contracts. Use disposable DB and mocked providers. Keep the launch gate closed until these checks and abuse/Auth/provider configuration are accepted.

## Migration, maintenance and rollback

Keep `20261116000000_beta_membership_access.sql` unchanged: remote application state has not been authoritatively inspected, and preserving it supports both main-to-final and invitation-schema-to-final upgrades. Apply additive `20261117000000_open_free_beta_access.sql`, then `20261118000000_free_beta_monthly_admission.sql`. No existing data, migration history, credentials or backups are deleted. New metadata defaults to no owner/no suspension and a closed public release; no founder UUID or owner assignment is seeded.

Before separately authorized execution, inspect live migration history/predecessors through `20261115000000`, historical Knowledge Evolution/Snapshot ordering, the original 31 RLS tables, access-role/constraint contract, Auth columns/principal permissions and relevant function ownership/grants. Do not blindly push or repair history. Apply the three pending migrations in order in an atomic reviewed migration operation (or verify already-applied predecessor bytes); refresh/verify PostgREST cache. The account-list function depends on the admission table from the last migration: do not deploy or bootstrap halfway through the chain.

Use the existing coordinated maintenance plan: verified deployment hold including Preview; All Deployments protection across old domains/artifacts with bypasses controlled; cron/scheduler suspension; in-flight drain; migration verification; explicit approved bootstrap of the existing founder; deploy final boundary; bounded non-paid checks; restore scheduling/automation only after acceptance. Keep the public launch gate false. Do not perform acceptance against shared-credential Preview. Email confirmation must be enabled for password signup in the hosted Auth project; do not mistake Auth autoconfirm for proof of a user-controlled mailbox. Effective provider settings and credential isolation remain owner-only deployment facts.

Migration plus a closed gate intentionally denies ordinary workspace access until later launch. Founder continuity requires approved offline owner assignment during the protected window before service restoration; do not infer ownership from email or automatically promote an old tester. Login/recovery remains intact.

Rollback retains new policies, suspension/deletion state, usage/admission history, all evidence and the closed gate. Select an immutable artifact with these access/admin/monthly/Weekly boundaries and disabled Validation; verify its Production environment and supported recovery action. The previous invitation HEAD is not a boundary-preserving rollback for this continuation: its Discovery/Weekly paths can bypass the new product rules. Close privileged/paid ingress and cron before reverting incompatible code; prefer protected downtime and forward repair. Never delete ledgers, reset counters, drop membership policies, widen grants or restore an old privileged application publicly. Physical backups are disaster recovery, not routine app rollback.

Stop for revision drift, missing containment/recovery, unexpected migration history/catalog/grants, incorrect owner identity, missing RPC/cache, quota/claim failure, or enabled Validation/shared authority. No Production execution or public launch is approved by this local work.

## Verification record

Retain original PR evidence rather than rerunning thousands of unchanged cases: 3,109 focused cases, local fresh/upgrade membership acceptance, three membership and three Hub browser checks, strict focused TypeScript, lint/build and successful reviewed-HEAD CI. Original repository-wide TypeScript had 175 inherited diagnostics; a production build is not proof of a clean full-repository tsc.

Continuation verification uses `tests/open-beta-db.ts` with the existing fixed-loopback labeled PostgreSQL 17/GoTrue 2.192.0/PostgREST 14.14 fixture. Upgrade creates existing accounts/tester assignment under main before applying the three migrations. Fresh installs the complete chain first. Both prove real verified signup, nonverified denial, metadata/grant forgery rejection, owner bootstrap/entitlement preservation, cross-owner RLS, same-bearer suspension/reactivation, concurrent three-admission limits, duplicate/claim behavior, UTC rollover without lifetime resets, owner quota exemption and non-destructive deletion blocking. `tests/open-beta.test.ts` covers admin request guards, real owner helper, provider traps on denied Discovery admission and owner-only Weekly POST. Browser checks cover recovery, suspension, unsaved-input preservation, disabled Validation and minimal administration. No paid/provider call or external OAuth handshake is claimed.

Use explicit local opt-ins; never point this runner at Production or shared Preview:

```sh
export BETA_MEMBERSHIP_DISPOSABLE=1
export BETA_MEMBERSHIP_LOCAL_WORKDIR="$PWD/work/open-beta-local"
node scripts/beta-membership-disposable.mjs upgrade
node --loader ./tests/support/server-only-loader.mjs tests/open-beta-db.ts upgrade
node scripts/beta-membership-disposable.mjs fresh
node --loader ./tests/support/server-only-loader.mjs tests/open-beta-db.ts fresh
node scripts/beta-membership-disposable.mjs stop
```

The original `tests/beta-membership-db.ts` CLI now forwards to `open-beta-db.ts` for compatibility; obsolete invitation assertions remain in git history, not in the active acceptance contract. CI invokes the new runner directly. The static/algorithm preservation suites and pinned loaders remain. The workflow adds new tests without Production credentials. A final local verification summary and exact changed-file inventory accompany this continuation; hosted checks must run after an authorized push under deployment hold.

### Completed local results

| Check | Result |
| --- | --- |
| Focused access/admin/Discovery/Scan orchestration tests | 55 distinct cases passed, zero failures/skips in final passing runs; unchanged broad suites reused |
| Real PostgreSQL/Auth/PostgREST main-to-final upgrade | Passed, including existing founder tester assignment and same-bearer RLS/status checks |
| Real complete-chain fresh install | Passed, including automatic verified registration, nonverification/Auth bans, concurrent admission and UTC rollover |
| Chromium membership/recovery/unsaved-input/default-off checks | Three passed |
| Chromium ordinary Weekly and owner deletion-review checks | Two passed on final built application |
| Focused runtime/page TypeScript and new acceptance/unit test TypeScript | Passed |
| Expanded targeted check including legacy Scan orchestration test | Three inherited fixture diagnostics remain; existing problematic assertions were not changed |
| Repository lint | Passed with four inherited warnings, zero errors |
| Production build with synthetic public Auth configuration | Passed |
| Preservation comparison | Original membership migration, PR #244 collector/workflow, Scan acceptance library, Weekly service, Validation implementation/release policy and pinned test loader unchanged |
| Whitespace | Passed |

No Production or shared Preview request, migration, real-account action, paid AI/search call, external OAuth handshake, Validation activation or B4.3-F4 execution occurred. Fixture state was explicitly disposable and removed only through the existing ownership/label guards. A fixture-start timing mistake was corrected with an explicit prepared marker and schema-cache readiness check; final fresh/upgrade runs passed. The new browser assertion initially used the wrong existing Weekly heading; it was corrected without weakening the read-only assertion. Prior passing CI is reused as baseline evidence, not represented as CI for the unpushed continuation.

### Exact continuation file inventory

```text
.github/workflows/beta-membership-access.yml
app/admin/users/page.tsx
app/api/_utils/auth.ts
app/api/admin/users/route.ts
app/api/discover-opportunities/route.ts
app/api/user/capabilities/route.ts
app/api/weekly-intelligence/route.ts
app/discover/page.tsx
app/scan/page.tsx
app/weekly/page.tsx
components/beta-workspace-access.tsx
docs/BETA_ADMISSION_SPENDING_AUDIT.md
docs/BETA_MEMBERSHIP_ACCESS.md
docs/OPEN_FREE_BETA.md
e2e/beta-membership.spec.ts
e2e/open-beta-admin.spec.ts
lib/auth/beta-membership.ts
lib/auth/owner-administrator.ts
lib/auth/workspace-path.ts
lib/scan/server-orchestration.ts
scripts/beta-membership-disposable.mjs
scripts/beta-membership-owner.sql
scripts/open-beta-owner.sql
supabase/migrations/20261117000000_open_free_beta_access.sql
supabase/migrations/20261118000000_free_beta_monthly_admission.sql
tests/beta-membership-db.ts
tests/beta-membership.test.ts
tests/discovery-weekly-owner-isolation.test.ts
tests/open-beta-db.ts
tests/open-beta.test.ts
tests/scan-server-orchestration.test.ts
```

## Named acceptance before public release

Migration `20261125000000_named_beta_admission.sql` adds database-owner-issued,
expiring admission for a verified Supabase Auth UUID. The existing predicate
applies it to app routes, PostgREST RLS, and workflow admission. Grants start
empty. Existing owner, suspension, deletion, entitlement, and public release
rules continue to apply. The grant gives ordinary access with the account's
existing quotas. Keep paid dispatch and Weekly generation closed during the
non-paid acceptance window. Named users with Weekly enabled can become eligible
if the separate scheduler and spending gates are later opened.

After separate approval for the account and migration, confirm the tester's
verified identity in Supabase Auth Users, leave `open_free_beta=false`, and run
the following as database owner using the independently confirmed UUID. Expect
one returned row. The database grant itself sends no email.

```sql
insert into public.application_beta_invitations (user_id, expires_at)
select user_id, statement_timestamp() + interval '24 hours'
from (values ('<verified-auth-uuid>'::uuid)) as tester(user_id)
where public.application_account_verified(user_id)
  and not exists (
    select 1 from public.application_user_access a
    where a.user_id=tester.user_id
      and (a.owner_administrator or a.account_suspended or a.deletion_requested_at is not null)
  )
on conflict (user_id) do update set expires_at=excluded.expires_at
returning user_id, expires_at;
```

Revoke early with
`update public.application_beta_invitations set expires_at=statement_timestamp() where user_id='<verified-auth-uuid>'::uuid;`.
With public Beta closed, the same session loses workspace access on its next
admission check. Auth and previously created records remain available to their
respective recovery and retention processes. Revoke test publications separately.

## BETA-01 local admission

The Docker database for `saasscout-landing` uses the existing gate for invitation-free
local admission. Confirm the active stack, the expected migration ledger, and that
the browser and server point to `http://127.0.0.1:54321`. Confirm that the database
spending policy has `enabled=false` and `weekly_max_executions=0` and that the app
has `WEEKLY_SCHEDULED_GENERATION_ENABLED=false`. The local change is:

```sh
docker exec -i supabase_db_saasscout-landing psql -X -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -c 'UPDATE public.application_beta_release SET open_free_beta=true WHERE singleton AND NOT open_free_beta RETURNING open_free_beta;'
```

The operation updates one existing row. It creates no invitation, access-role
assignment, or entitlement. The public admission default remains false in the
migration chain. Sign in at `http://localhost:3000/login`, confirm that the
Intelligence Control Center and history load, and refresh the Dashboard to
confirm the session persists. Keep using the same app origin during the test.

To reverse the local change and restore invitation-based admission, run:

```sh
docker exec -i supabase_db_saasscout-landing psql -X -U postgres -d postgres \
  -v ON_ERROR_STOP=1 -c 'UPDATE public.application_beta_release SET open_free_beta=false WHERE singleton AND open_free_beta RETURNING open_free_beta;'
```

Refresh a workspace page to recheck admission. Existing eligible named grants
continue to apply. The privacy migration remains in force. This operation is
for the local Docker stack only. Hosted admission requires separate acceptance.

## BETA-02 onboarding and local Auth

The Landing page reads the singleton release state on each request. When the gate
is open, Join Free Beta links to `/register`. Closed Beta still allows account
creation for named admission. Creating an Auth account does not grant workspace
access. The former Landing waitlist form is retired and its stored records are
preserved. Account confirmation, login, and Google all reach the same workspace
gate. The existing Auth profile trigger supplies ordinary Free entitlements.

### Callback contract

Use `http://localhost:3000` as the local app and Supabase Auth Site URL and
`http://localhost:3000/auth/callback` as the exact additional redirect. The
Supabase API remains on its own loopback port. The loopback IP address and
`localhost` are separate browser origins with separate sessions and PKCE
verifiers. Start and finish the flow at the same origin and in the same browser
profile. Open email links in the browser that requested them. If confirmation
succeeds on another browser, sign in there with the confirmed account. Request a
fresh recovery link if a verifier is missing or the link is expired. A new
pending Auth flow in the same browser can replace the previous verifier.

The browser exchanges a one-time Auth code at `/auth/callback`. Session persistence
and renewal use Supabase's browser client. The callback uses fixed internal
destinations, discards callback parameters from the address bar, and only shows
the password update form after a successful recovery exchange. Previously issued
links to `/update-password` lead to the reset request so the user can obtain a new
link. Google falls back to email when the provider is disabled or its
availability check fails. Hosted Google sign-in requires a real handshake in
BETA-07.

The checked-in config sets the local Site URL and callback. These settings are
loaded when the local Auth container starts. The existing local Studio switch
is a separate machine customization. For acceptance, enable email confirmation
in a disposable stack with Mailpit. The active stack can retain its existing
autoconfirm setting until a separately planned local restart.

### Repeatable local acceptance

1. Use unlinked disposable Supabase CLI workdirs. Set the project IDs to
   `beta02-fresh` and `beta02-upgrade`. Give them unique local ports, including
   API, database, and Mailpit on 56721/56722/56724 for fresh and
   56621/56622/56624 for upgrade. The fresh stack starts with all migrations.
   Start the upgrade stack through BETA-01 only. In the fresh fixture set
   `auth.email.enable_confirmations = true`, use the built-in Mailpit, and
   raise the fixture's local email limit as needed for test accounts.
2. Verify each Docker container label, workdir, CLI status target, and the
   disabled spending policy. Use a clean app workdir with only the fresh
   fixture's Supabase environment, no provider keys, and Weekly scheduling
   disabled. Build and run the app on `127.0.0.1:56800`. The Chromium test
   maps `localhost:3000` to that listener and verifies the resolved port.
3. Run `node scripts/beta02-admission-db.mjs upgrade <upgrade-workdir>` and
   `BETA02_APP_ACCEPTANCE=1 node scripts/beta02-admission-db.mjs fresh <fresh-workdir>`.
   The script requires the approved local fixture names, checks the target,
   and returns its release gate to closed. It applies the grant migration
   only to the named upgrade fixture.
4. Use the database owner to open the verified fresh fixture gate. Run
   `BETA02_DISPOSABLE_BROWSER=1 npx playwright test e2e/beta02-auth.spec.ts --project=chromium --workers=1`.
   Set `BETA_ACCEPTANCE_CHROMIUM` if using an installed Chromium/Chrome.
   Run with synthetic addresses and Mailpit. Close or stop the fixture after
   testing. The active development stack requires separate approval before
   applying the BETA-02 migration.

The release gate remains a database-owner operation. Use the targeted
`UPDATE ... WHERE singleton ... RETURNING open_free_beta` shown above against the
independently verified database. The BETA-02 migration gives application
`service_role` read-only access to this table. Browser roles have no grant.
Verify the updated state before switching traffic or changing any separate
spending, scheduling, or sharing controls.

## BETA-03 Scan and Discovery evidence

Discovery publishes a candidate only when it has a supporting external citation.
The server matches the ID and verbatim excerpt against the snippets supplied to
the model. It groups repeated URLs and copied text for coverage, and preserves
separate excerpts when they report different experiences. Citation relevance and
the relationship to a claim still require review. Existing history without
structured provenance shows the original note with unknown attribution.

Discovery labels its proposals as hypotheses and shows alternative workflows,
unknowns, and a next test. An empty search or a response with no supportable
candidate gives an insufficient-evidence result. A total retrieval failure
reports a research failure. A report with one supporting source group or a cited
contradiction hides numerical prioritization. Where shown, the score is a model
estimate. Scan uses its existing evidence-support heuristic and distinguishes
AI inference from source-linked analysis.

Deep Scan links use a Discovery problem ID. Every read and submission verifies
the founder and the parent Discovery run on the server. Only attributed,
original snippets can enter the Scan evidence envelope from Discovery. Summaries
and solution proposals enter the derived context. A historical Discovery without
structured excerpts requires original evidence from the founder. Older
query-string research links leave the evidence field empty. Weekly's Scan link
opens the manual form while a dedicated Weekly handoff remains for BETA-05.

The migration adds nullable research JSON to `discovered_problems` and
`evidence_analysis`. The old text and numeric columns cannot represent multiple
citations, claim references, separate retrieval and publication times, or
versioned grounding. Existing owner and admission RLS controls cover both
columns. Scan stores the same bounded evidence text used in the prompts for
citation review, up to 6,000 characters per source. The result indicates
partial source text. Scan also stores the originating Discovery IDs
when present, the validated claim map, and workflow metadata. It does not store
another copy of the uploaded file. Publication dates are unknown when a
provider did not report them. Historical rows keep their IDs and nullable
provenance. Advanced shared persistence and promotion remain deferred.

### Local acceptance

Use independent, unlinked Supabase fixtures. The browser runner expects project
`beta03-fresh` on ports 56921 and 56922, with all migrations applied. An upgrade
fixture starts with the 55 migrations through BETA-02 on its own ports. Insert
synthetic history, save a row comparison, then run
`supabase migration up --local --workdir "$fixture"` after verifying its
Docker labels, workdir, and loopback database port. Compare the old rows and
IDs, and verify that their new fields are null. Apply the migration to the
active development database only after operator approval.

Run `tests/support/beta03-provenance-db.sql` through Docker `psql` on each
verified disposable database. The script rolls back its synthetic owner and
admission fixtures. It checks open and closed admission, cross-owner reads,
read-only browser access, and BETA-01 quarantine.

Save the output of `supabase status --workdir "$fixture" --output-format json`
to the fresh fixture's private `status.json`. In a separate copy of the repo
with dependencies installed and no environment files, run
`node scripts/beta03-browser.mjs "$fixture"`. Set `BETA_ACCEPTANCE_CHROMIUM`
when using a system Chromium executable. The runner builds the app, starts it
on loopback port 3100, and uses transport mocks for provider traffic. Simulated
reservations reside in the disposable ledger, and the runner closes admission
and disables dispatch in the fixture when it exits.

Test the retired `POST /api/scan/acceptance` route with the Scan workflow flag
off and on under the fixture spending policy. It returns HTTP 410 and cannot
reserve slots or create Scan rows. The canonical route checks usable evidence
before admission. Before BETA-06 integration, enable
`SCAN_SERVER_WORKFLOW_ENABLED=true` only in a migrated disposable app and
verify a normal Free account with mocked providers. Keep the artifact shadow
disabled. BETA-07 must verify the hosted migration and configuration before
starting an approved Scan rollout with bounded spending.

- In the mocked browser, run Discovery, review the source links and conflicting
  excerpt, reload history, and open Deep Scan. Confirm the URL contains only the
  ID and the results show original excerpts separately from AI interpretations.
- In the fixture, submit a manual Scan, view its processing state, resubmit and
  reopen the same result. Open an opportunity and save it. Check a second
  Free user cannot retrieve the first user's handoff, excerpts, or history.
- On the active local app at `http://localhost:3000`, safe checks include
  signing in, reopening existing history and saved ideas, and verifying that
  legacy Scan links leave evidence blank. Use the mocked fixture for generation.

### BETA-07 live quality review

Use OpenRouter `openai/gpt-4.1-mini` after operator approval. Run three Scan
cases and three Discovery cases with synthetic research. Include a well
supported workflow problem, a sparse or empty collection, and a conflict with
syndicated copies. Feed Discovery deterministic snippets through the search
fixture and keep X disabled during the model comparison. Budget up to six
Scan model requests and at most six Discovery model requests for each prompt
version, including bounded replacement. Comparing both versions has a hard cap
of 24 model requests. Use no paid search requests for the model comparison. Use provider
token usage and the approved current input and output prices to estimate and
reconcile model cost. Set a cost ceiling before dispatch. Run hosted search
and billing checks as separate acceptance steps.

For every result, a reviewer must trace each material observation to the input,
check that alternative explanations and contradictions survive, and verify that
duplicates do not increase evidence coverage. Demand, pricing, growth and
market size stay unknown unless supported. Require a segment-specific
description, a hypothesis that differs from the current workflow, and a next
test with an observable outcome. Sparse or contradictory inputs must support an
inconclusive outcome when appropriate. Fail the run for an invented quote,
unsupported factual market claim, private-context leak, or request-budget
overrun. Compare before and after outputs with the same fixtures and retain
the reviewer notes. Mocked cases establish the contract behavior only.

## BETA-05 centralized Weekly Intelligence

The centralized edition contract supersedes the per-founder Weekly generation
and schedule described in earlier acceptance sections. One published edition
is shared by eligible readers, including the owner administrator. The editor
uses an approved public-source allowlist and previously published editorial
history. Existing private reports remain owner-scoped.

Apply the reviewed BETA-05 migration before deploying its reader. Keep old
scheduler ingress and spending contained during the transition. Follow the
[Weekly migration checkpoint and hosted runbook](./BETA05_WEEKLY_INTELLIGENCE.md)
for release switches, Monday schedules, source review, capacity, recovery and
BETA-07 live evaluation. The [migration checkpoint](./BETA05_MIGRATION_CHECKPOINT.md)
records the exact revised digest, active-local backup and paginated archive.
The [formal BETA-05 closure record](./BETA05_FINAL_CLOSURE.md) records operator
acceptance, the Scan handoff correction, scoped removal of all 13 demonstration
editions and the verified empty archive. Weekly reader access remains available
to eligible local founders.

## BETA-06 integrated product acceptance

**Formally closed.** The product owner accepted BETA-06A, BETA-06B and
BETA-06C. The accepted local application candidate is
`c2802bedeac893bcf7d246f4376ae6bd7cf7ae77`. Zero confirmed local P0 or P1
blockers remain. [Formal closure record](./BETA06_INTEGRATED_ACCEPTANCE.md#beta-06-formal-closure)

### Reuse eligible original Weekly sources in Scan

The product owner approved reusing original source material from real,
published Weekly editions so founders can review eligible excerpts already
held by SaaSScout without copying them manually. BETA-06B groups identifiable
copies before Scan assigns evidence IDs and preserves the original links.
Preview and submission use the same server-side grouping. Require more
founder-provided evidence when eligible material falls short of the existing
Scan gate. BETA-07 verifies provenance, approved source usage and live quality
with the first real reviewed edition. [Local assessment and correction](./BETA06_INTEGRATED_ACCEPTANCE.md)

Keep AI interpretations and editorial hypotheses separate from independent
source evidence. Exclude synthetic material, unauthorized private research
and private Validation evidence from other founders. Account for common
origins and duplicates before assessing corroboration. Keep human evidence
qualification, explicit founder review and submission, existing quota and
spending controls, and disabled advanced Data Moat unchanged. Navigation
alone consumes zero Scan quota and starts no execution.

### Contact a Professional

The product owner accepted the local sidebar flow. It prepares a consented
email draft for the configured fixed mailbox and offers manual copy. SaaSScout
neither sends nor stores the inquiry. In BETA-07, verify native desktop and
mobile email handlers, the manual copy fallback, the intended recipient, and
actual receipt of one separately authorized test message. Confirm the UI
describes draft preparation and leaves delivery confirmation to the mail flow.

### BETA-06C landing page acceptance

Review the landing page hero and value proposition on desktop and mobile.
Confirm descriptions of Discovery, Scan, Weekly Intelligence, Validation and,
where relevant, Contact a Professional. Check that CTAs, buttons and links
serve the current journey, including privacy, terms and contact navigation.
Verify Free Beta positioning, plan limits and availability. Review testimonials,
metrics, guarantees and claims about deferred capabilities against available
evidence. Keep the review focused on accurate content and usable navigation.
Hosted public admission remains closed until BETA-07 acceptance.

BETA-06C found material issues in public product claims and release-state
copy. The operator authorized the focused correction batch. The assessment
records the original findings, CTA dispositions and production approval
sequence. [BETA-06C review](./BETA06_INTEGRATED_ACCEPTANCE.md#beta-06c-final-local-acceptance-and-landing-review)

The owner approved the focused landing corrections and confirmed personal
handling and external fulfillment for separately contracted development.
The landing now leads with “From idea to product. We do it for you.” and
discloses that professional development is quoted separately. “Join the
Free Beta” leads to registration while open. “Beta access” leads to the
access section while closed or unavailable. The protected inquiry prepares
a draft and offers manual copy to the definitive recipient,
`cedeomartineze@gmail.com`. Native mail handling and verified receipt
remain BETA-07 checks. The owner manually accepted the corrected landing
and verified the same recipient in the generated draft and manual copy,
with subject “SaaSScout project inquiry.” The owner's observation that both
landing CTAs appeared to lead to login is a non-blocking local finding with
an unconfirmed cause. BETA-07B includes the signed-out hosted check.
[Final operator acceptance](./BETA06_INTEGRATED_ACCEPTANCE.md#beta-06-formal-closure)

### Deferred verification debt

Track standalone B4.3 runner compatibility, 164 inherited test-file
TypeScript diagnostics, four opt-in tests, tracked Scan Artifact database
checks and three inherited ESLint warnings outside the BETA-06C acceptance scope.

## BETA-07 production acceptance and public admission

Keep public Open Beta admission closed until all four pillars pass production
acceptance and at least one real, reviewed, valid Weekly edition is published.
Each of the following blocks requires separate operator authorization. BETA-06
closure authorizes the local documentation commit. BETA-07 has yet to start.

### BETA-07A — Production infrastructure and protected release

- Review the accepted application SHA, documentation-only closure, exact Git change set and current-HEAD checks. Confirm a verified hold for automatic Preview and Production. Obtain separate approval for Git integration and the protected Vercel deployment and promotion plan, including exact target and recovery artifact.
- Verify the intended hosted Supabase project, backup, restore and rollback readiness. Reconcile the hosted migration ledger, approved digests, grants, RLS and integrity guards. With separate migration approval, apply only reviewed pending migrations in dependency order before promoting a dependent build. Verify PostgREST visibility and preserve privately owned history.
- Review Production and Preview environment settings, secret scopes, feature flags, HTTPS origins and forwarded-header trust. Verify Cloudflare settings, the approved canonical domain and redirects, alias protection and the Vercel origin. Keep public admission, paid dispatch, Weekly generation and publication, and advanced Data Moat off while establishing the protected baseline. Protect legacy deployments and contain old Cron and paid ingress before the transition. Verify the rollback or forward-recovery procedure.

### BETA-07B — Live quality and hosted acceptance

- Use the protected candidate accepted in BETA-07A. Verify hosted Auth and onboarding, real email confirmation and recovery, Google OAuth, and hosted Validation consent, ownership, revocation, retention, support and kill switches for all six methods.
- Start the landing CTA check signed out. Exercise the open admission path in a controlled hosted scope while public admission remains closed. **Join the Free Beta** must support new-user registration, and **Login** must support existing-user authentication. Confirm that closed and unavailable states preserve restrictions. Check for unexpected redirects or admission bypass. An open-state registration failure blocks public admission.
- Before live dispatch, obtain separate approval for provider access and permitted sources, current prices, monetary and request ceilings, and retry and concurrency bounds. Run the existing bounded Scan and Discovery quality plans. Review traceable provenance, evidence sufficiency, counterevidence and quota and spending controls. Reconcile actual provider charges with the ledger. Verify controlled Weekly generation and editorial quality, including attributable sources, supporting and contradicting evidence, honest uncertainty and useful next steps.
- Verify native desktop and mobile professional email handling, manual copy, draft wording and the intended recipient. Obtain separate authorization for one controlled inquiry and verify mailbox receipt. Local Beta acceptance establishes draft preparation.

### BETA-07C — Activation and Open Beta launch

- Requires protected infrastructure, hosted acceptance and the approved Weekly sources and spending envelope. Verify authenticated scheduler delivery and recovery, controlled retries and concurrency, safe holdback, and legacy deployment containment. Keep Monday 06:00 `America/Bahia` as the publication target. [Weekly hosted runbook](./BETA05_WEEKLY_INTELLIGENCE.md#hosted-transition-and-live-evaluation)
- Obtain operator approval to publish the first real, reviewed, valid Weekly edition while admission is closed. Verify its reader, archive and Weekly-to-Scan handoff. Complete final production acceptance of Discovery, Scan, Weekly Intelligence and Validation. Obtain explicit final product owner approval before opening public admission, with recovery controls available.
