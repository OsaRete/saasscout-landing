# BETA-04 Validation Hub acceptance

The [migration checkpoint](./BETA04_CLOSURE_CHECKPOINT.md) records the migration review, restore drill and participant-receipt procedure. The [activation checkpoint](./BETA04_ACTIVATION_CHECKPOINT.md) records the applied ledger and post-migration verification. The [final closure report](./BETA04_FINAL_CLOSURE.md) records the approved settings, active-local acceptance and remaining release requirements. This acceptance report retains the earlier implementation evidence.

## A. Executive verdict

The implementation is ready for operator review. The four BETA-04 migrations and the application were exercised on disposable local infrastructure. Keep active-local and hosted Validation flags off pending authorization. Before approving public collection, confirm the participant support, retention and removal procedure, and verify the intended hosted ingress in BETA-07.

## B. Recovered baseline

- Repository `OsaRete/saasscout-landing`. Branch `codex/local-beta-readiness`. HEAD `090a2d88a4a59af4517532436abf1da8f412939b`.
- Resumed with the pre-existing Studio customization in `supabase/config.toml` as the only tracked diff. No partial code edits had landed. Reused the prior method inspection and the disposable project layout. An internal-only Docker network prevented the CLI from reaching PostgreSQL through the host port during provisioning, so the fixture was provisioned with its own local bridge. The browser used a loopback-only proxy bypass and route allowlists. The application used synthetic environment variables and the existing external-fetch guard.
- Active application origin `http://localhost:3000`. Active local Supabase API `127.0.0.1:54321`, PostgreSQL `127.0.0.1:54322`, Docker project `saasscout-landing`. Active ledger stayed at 56 migrations, through `20261127180000_beta03_research_provenance` after the accepted BETA-01 and BETA-02 migrations. No migrations were pending on entry. Four BETA-04 migrations now await approval.
- Active local Open Free admission was on. Provider dispatch was disabled with zero active reservations. Weekly scheduling, the Scan server workflow, assisted persistence, dual-write and snapshot persistence/retrieval were disabled. Existing Knowledge Evolution diagnostics were on. Validation capability flags were unset and therefore off. Ordinary Free access was checked on disposable Auth, including the absence of owner, internal tester and unlimited allowances.

## C. Initial capability matrix

| Method | Starting state | Release-critical gaps found |
| --- | --- | --- |
| Customer Interviews | Implemented, disabled by release configuration | History omitted observation text and notes, labels were disconnected from observations, and the classification API accepted client-asserted provenance and authority. |
| Surveys | Implemented, private/public flags off | The aggregate pooled questionnaire versions and rendered choice values only. The raw answer read was bounded at the workspace level and could omit older answers. Numeric entry lacked authoring controls for bounds. |
| Waitlists | Implemented, private/public flags off | Consent, normalized-email deduplication, removal and counters existed. The dashboard compared pooled published revisions against a saved draft target. |
| Prototype Feedback | Implemented, private/public flags off | Interactive concept, signed visit grouping and results existed. Identifiable text lacked a bounded operational erasure operation. |
| MVP Feedback | Implemented, private/public flags off | HTTPS prototype/product reference, self-reported outcomes and scoped email removal existed. Full feedback removal required an operational procedure. |
| Commercial Intent | Implemented, private/public flags off | Published version, non-binding options, optional follow-up and private results existed. Full feedback removal required an operational procedure. |

AI design and interpretation, shared preparation, promotion and qualified consumption are permanently denied by the application release policy. The existing B3.1, B4.2 and B4.3 database contracts are retained for controlled verification and historical integrity.

## D. Method capability and acceptance

In the disposable release configuration, ordinary Free founders could create all six methods. The public methods use participant-only routes with no founder sign-in. Each public method remains independently gated for activation. The privacy and hosted prerequisites in sections H and Q apply to all public methods.

| Method | Founder, participant and result flow | Lifecycle, consent and privacy | Local status and dependency |
| --- | --- | --- | --- |
| Customer Interviews | Founder records and reopens sessions, questions, notes, observations and correction history. Supporting, contradictory and mixed classifications stay attached to the observation. Participant access is inapplicable. | Session and experiment lifecycle, founder-recorded consent metadata where present, unverified identity, private notes through the authorized session endpoint. | PASS for private workflow. Controlled qualification was exercised on disposable database fixtures. Positive shared authority stays off. |
| Surveys | Founder prepares and previews a versioned questionnaire. Participants submit five supported types, including numeric ratings with bounds. Review uses exact per-version counts and paginated text/numeric values. | Explicit versioned consent, immutable questionnaire, closure, replacement, expiry, and scoped operational erasure. No contact field. | CONDITIONAL PASS pending participant support and hosted ingress approval. |
| Waitlists | Founder publishes a landing page and reviews accepted retained email signals and browser-event counts. Repeat submission deduplication is scoped to the normalized address and page. | Fixed consent, optional participation, email retained for the stated idea updates only. Founder can revoke and remove a contact. | CONDITIONAL PASS. Confirm contact removal and link-revocation procedure. Email ownership and external delivery were not verified. |
| Prototype Feedback | Founder saves a versioned interactive concept. Participants can explore the simulation and report task outcome and comments. Owner sees revision-specific response rows. | Signed first-party visit identity, explicit research consent, expiry and revocation. Scoped administrator erasure includes that publication's matching visit events. | CONDITIONAL PASS. The browser verifies concept navigation. Identification of anonymous removal requests depends on support. |
| MVP Feedback | Founder publishes an HTTPS product reference. Participants report their experience, including when they did not try it. Owner sees revision, exact questions and feedback. | Separate consent for optional follow-up email, contact removal, expiry, revocation and administrator erasure. | CONDITIONAL PASS. The test verifies the reference and the first-party form without visiting a real external product. |
| Commercial Intent | Founder publishes an offer with price context where applicable. Participants can express interest or decline and explain why. Owner sees answers with the exact offer revision. | Explicit non-binding copy, separate optional follow-up consent, expiry, revocation, contact removal and administrator erasure. | CONDITIONAL PASS. The response is a stated preference. Hosted exposure and operations require approval. |

## E. Founder journey

From the Hub, select a method, create a study from scratch or reference owned research, define the audience and testable hypothesis, and add an experiment. Prepare the instrument, start the experiment, then conduct interviews or publish a participant link. The workspace preserves the instrument, evidence and study lifecycle for later review. Survey drafts can be previewed before publishing. Replacing a survey link revokes the previous link and preserves its questionnaire and results.

## F. Human evidence integrity

The founder classification route accepts a polarity, optional rationale and predecessor reference. The database establishes founder-supplied authority, serializes writes using the existing interview lock order, makes exact retries idempotent, and accepts a correction only against the current founder classification. Historical conflicting authority fails closed. Ordinary founders cannot write a qualification or immutable snapshot or claim participant verification. The privacy path for public responses does not touch qualified evidence. Founder-transcribed quotations are displayed as recordings by the founder. Collection time is persisted by the server, with observed time attributed to the founder.

## G. Public security and resource controls

- Public links use high-entropy tokens with hashes in the database, strip owner/internal projections, use no-store responses and expire after 720 hours. Issuance, closure and revocation checks use the existing database locks.
- JSON bodies are bounded at 64 KB and submit routes accept only the fields used by each operation. Question references, options, types and bounds are checked independently of the browser. Participant text is rendered as text. The MVP reference is a validated HTTPS link and the server does not fetch it.
- Existing method collection limits include 600 operations per publication per minute across each method's metered actions, with method/network limits of 10 for Surveys, 20 for Waitlists and 60 for Prototype, MVP and Commercial Intent. Submission limits are 1,000 per experiment version for Surveys, Waitlists and Prototype, and 1,000 retained responses per page for MVP and Commercial Intent. Applicable view/event limits are 10,000. These limits do not establish participant uniqueness.
- The new owner write budget admits 180 resource-creating or publishing commands per eligible founder per UTC hour. It serializes at PostgreSQL, uses one row per owner, and leaves reads, containment, lifecycle transitions and participant-contact removal available. It is independent of pricing and provider reservations.
- The survey results query is a service-only invoker-rights read over the exact owner and plan in one statement snapshot. Authenticated PostgREST keeps the existing owner/admission policies on underlying rows. Browser roles have no direct execution on new results, classification, budget or erasure RPCs.

## H. Consent, privacy and support

The [closure checkpoint](./BETA04_CLOSURE_CHECKPOINT.md#participant-support-and-removal) provides the current proof-of-control procedure for anonymous receipts, verified mailboxes and unmatched submissions. Participation authorizes private research for the named study. Contact collection and follow-up permission follow the method-specific notice. Consent receipts remain versioned and historical consent is unchanged; the application links the privacy/request path separately. Participants can contact the creator through the sharing channel or use the SaaSScout privacy contact. Do not require participants to disclose their answers in public or request sensitive identity documents as a routine matching step.

- For waitlist removal, revoke the affected public link before deleting the contact using the founder workspace. Republish with a new link if collection should continue. Link rotation blocks old-link replay.
- The MVP and commercial contact controls remove the email while retaining the research answer and its original consent record. To erase identifiable feedback itself, an authorized DB operator can select the exact owner and response, confirm the request matches that record, and run the scoped erasure in section Q.
- The erasure operation closes the originating link and removes the selected response and applicable subordinate rows in one transaction. The survey instrument and unrelated results are preserved. Survey, Landing and Prototype cumulative budget counters are not refunded. An operator must handle backup retention and restoration procedures so removed records are not unintentionally reintroduced.
- For an interview participant who withdraws, use the existing owner-scoped `validation_update_participant_status` procedure through an authorized operator. B4.3 records the restriction on affected contributions. Review requests involving identifying private notes or qualified history with the operator before attempting data removal.
- Anonymous responses may be hard to match. Confirm the support owner, defensible matching procedure, retention and backup handling before live collection. The automated checks establish technical behaviors and do not establish legal compliance.

## I. Validation Intelligence

Survey results count accepted submissions for exactly one questionnaire. They present answered and unanswered totals per question, choice counts divided by answers to that question, numeric mean and range, and paginated text/numeric responses. Multi-select counts can sum to more than the answered count. Waitlist rate is linked retained-signup browser identifiers divided by recorded browser identifiers across the reported revisions. It is not evaluated against a later draft's target. Prototype task feedback and MVP usage are self-reported. Commercial responses remain non-binding and allow refusal. No score or AI-generated market verdict was added.

## J. Research integration

Owned Scan results, Discovery problems, saved ideas and opportunities enter Validation through identifiers. The owner-authorized server lookup supplies the derived context for review. Study links are persisted separately from human evidence. Where supported, the workspace links back to the original result. Human observations, source citations and AI-generated context remain distinguishable. Starting a study or receiving a submission does not rerun Scan, Discovery or Weekly.

## K. Data Moat

Private study, hypothesis, experiment, questionnaire, observation, classification, source and consent identifiers remain available for owner-scoped history. Unknown historical attribution remains unknown. Browser acceptance checks that the promotion and snapshot counts are unchanged. The BETA-01 quarantine, trusted readers, B4.2 attestations and B4.3 restrictions remain independent. No cross-founder retrieval, shared learning, canonical backfill, new AI provider call or model training is activated.

## L. Representative local synthetic results

1. **Reporting reconciliation.** A participant in survey V1 wrote that their team reconciles two spreadsheets every Friday and entered 2.5 hours. V1 retained one accepted submission, one numeric answer with mean 2.5, and one selection for weekly frequency. V2 reused the field reference for a difficulty rating, retained a separate rating of 4 and showed its optional question as unanswered. A founder can interpret the V1 answer as a lead about manual work in that segment. The next test is to interview more operators about their latest exception and whether it delayed the report. No AI interpretation was run.
2. **Prototype workflow.** The synthetic participant traversed the concept and reported partial completion with “The next step was unclear.” The owner had one revision-specific partly-completed result. The MVP fixture also accepted a separate “I did not try it” response. The founder can treat the prototype response as a usability issue. The next test is to show a revised next step and observe whether participants can complete the same task. No usage telemetry outside SaaSScout or AI interpretation was inferred.
3. **Commercial interest.** The synthetic waitlist retained one normalized email after a duplicate request, then zero after owner removal. A participant in a separate non-binding offer selected interest and wrote that the manual process already works. Each is one synthetic signal in its respective study. A founder could interpret the combination as insufficient commercial evidence. The next test is to ask operators with a current workaround how they evaluate the price and what would justify switching. No purchase, payment or AI interpretation occurred.

These are test fixtures and should not be treated as evidence about a market.

## M. Security and spending

The local tests use Supabase Auth, PostgreSQL, PostgREST and Chromium. Independent founders exercise owner API and browser denials and direct responses/snapshot/notes grant boundaries. Provider dispatch stays disabled, no real requests are made, and the fixture launcher verifies zero reservations and unchanged qualification counts. The hosted forwarded-IP contract and monitoring remain BETA-07 work.

## N. Migration report

| Migration | Purpose |
| --- | --- |
| `20261128101721_beta04_survey_questionnaire_results.sql` | Indexed, service-only per-questionnaire results. |
| `20261128102117_beta04_founder_classification.sql` | Founder-only authority, serialized append-only corrections, and notes-preserving status transitions. |
| `20261128102118_beta04_public_response_erasure.sql` | Restricted erasure after operator review, preserving consent/history for unrelated responses and all qualified evidence. |
| `20261128103020_beta04_validation_write_budget.sql` | Atomic per-founder bounded authoring and publication. |

No accepted migration file was changed. The active-local implementation review started at the 56-migration baseline. The disposable populated upgrade seeded a valid Survey response before installing BETA-04 and checked the exact preserved text, fractional rating and provenance afterward. The four migrations applied under separate approval without backfilling historical rows or activating release flags. [Post-migration ledger and preservation](./BETA04_ACTIVATION_CHECKPOINT.md#b-migration-ledger)

## O. Reproduction and test evidence

The shell variable `fixture` below is the external disposable root. The original repository is the working directory unless shown otherwise. Validate the Docker project label, bound ports and migration ledger before each command that writes. The accepted local app and database use different ports from all fixtures.

```sh
npm test
npm run lint
git diff --check
node_modules/.bin/tsc --noEmit --incremental false
node_modules/.bin/tsc --noEmit -p "$fixture/app-tsconfig.json"

node_modules/.bin/supabase --workdir "$fixture/db" start -x studio,meta,storage,realtime,edge-runtime,analytics,imgproxy,vector
docker exec -i supabase_db_beta04-fresh psql -U postgres -d postgres -Xq -v ON_ERROR_STOP=1 < tests/support/beta04-validation-upgrade.sql
node_modules/.bin/supabase --workdir "$fixture/db" migration up --local
docker exec -i supabase_db_beta04-fresh psql -U postgres -d postgres -Xq -v ON_ERROR_STOP=1 < tests/support/beta04-validation-db.sql
node_modules/.bin/supabase --workdir "$fixture/clean" start -x studio,meta,storage,realtime,edge-runtime,analytics,imgproxy,vector
docker exec -i supabase_db_beta04-clean psql -U postgres -d postgres -Xq -v ON_ERROR_STOP=1 < tests/support/beta04-validation-db.sql

# In the disposable source copy with dependencies installed and a private local status.json.
BETA_ACCEPTANCE_CHROMIUM='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
  node scripts/beta04-browser.mjs "$fixture/db"
```

The launcher invokes the normal production Next build, runs `next start` bound to loopback, and runs the disposable Survey and Validation specs in Chromium, one worker, no Playwright retries. Browser and server egress are checked. The scoped TypeScript config extends the repository config, includes app, components, libraries and Next config, and disables incremental writes. Whole-repository diagnostics are reported separately.

The accepted B3.1 command `npm run test:validation-b31-db` ran with `VALIDATION_B31_DB_REQUIRED=1` and a disposable URL ending in `127.0.0.1:57222/postgres`. The local `psql` shim only accepts that fixture URL, rechecks the exact Docker project and port, and uses the PostgreSQL client in that container. All eight concurrency scenarios passed. A real PostgreSQL check found valid version-2 attestations for all 12 promotions produced by that suite.

| Verification | Result |
| --- | --- |
| `npm test` | 4,452 passed, zero failed, four inherited opt-in skips. |
| `npm run lint` | Zero errors and three inherited warnings in Discover, Saved and Scan history. |
| Application TypeScript and normal production Next build | PASS. |
| Whole-repository TypeScript | 164 inherited diagnostics in test files. Application and scripts did not add diagnostics. |
| Chromium from the disposable production build | Eight passed. The preceding run had one transient Auth availability failure in the prototype scenario, which passed on the final run. |
| Browser launcher `--no-build --only-gates` | All five public kill switches denied resolve and submit, an owner retained historical Survey results, and unverified and banned accounts were denied. |
| New migration SQL checks | PASS on clean install and populated upgrade. The upgrade also exercised erasure for Survey, Prototype, MVP and Commercial Intent with verification rolled back. |
| BETA-01 through BETA-03 real PostgreSQL regression | PASS. The accepted BETA-03 provenance SQL was copied to the fixture with only its ledger precondition updated to the BETA-04 head. |
| B3.1 and targeted B4.2/B4.3 verification | Eight B3.1 concurrency cases passed. All 12 version-2 proofs were valid, mutation of an attested row failed, and B4.3 reader grants and restriction persistence passed. Full B4.2/B4.3 standalone runners were not run because the installed CLI is 2.109.1 and the runners require 2.118.0. |
| Accepted public collection SQL suite | PASS on isolated PostgreSQL for all five deadlines, consent, replay, closure, public quotas and concurrent final slots. The four method SQL suites passed. The disposable copy used the local Docker context instead of the Linux socket path. |
| Provider and egress counters | Zero billable calls, zero provider reservations and an empty application egress log. |
| `git diff --check` | PASS. |

Additional reproduction commands run after verifying the fixture targets:

```sh
# Disposable source copy, using its existing tested build.
node scripts/beta04-browser.mjs "$fixture/db" --no-build --only-gates

# BETA-03 regression on the verified clean BETA-04 target.
sed "s/<> '20261127180000' THEN/<> '20261128103020' THEN/" \
  tests/support/beta03-provenance-db.sql > "$fixture/beta03-provenance-final.sql"
docker exec -i supabase_db_beta04-clean psql -U postgres -d postgres -Xq -v ON_ERROR_STOP=1 \
  < "$fixture/beta03-provenance-final.sql"

# In the disposable source copy, with a newly initialized UTF-8 PostgreSQL 17
# container named saasscout-public-integrity-test-beta04-utf8 on Docker network none.
VALIDATION_PUBLIC_COLLECTION_DISPOSABLE=1 \
  VALIDATION_PUBLIC_COLLECTION_CONTAINER=saasscout-public-integrity-test-beta04-utf8 \
  node scripts/validation-public-collection-db.ts --prepare --fresh
```

The full-suite skips are one generic Validation migration test and three Weekly database tests. The BETA-04 SQL, public collection and B3.1 suites ran independently on real PostgreSQL. The inherited Scan artifact DB failures and paid-provider workloads were outside this block's reruns.

## P. Operator browser checklist

Before activation, confirm the unavailable notice, unchanged admission and spending controls, and the 60-migration ledger recorded in the activation checkpoint. Use a disposable fixture for data-writing checks until activation is approved.

1. Sign in with two synthetic ordinary Free founders. Open the Hub and confirm six selectable methods. Create an independent study with a testable hypothesis.
2. Record an interview with a planned question, working notes and three observations with different polarities. Reopen after completion, review question attribution and correct one classification.
3. Publish a survey with required choice, optional text and a bounded rating. Submit from a signed-out session, then change the questionnaire and confirm old and new results stay separate.
4. Publish a waitlist, repeat one normalized email submission, revoke the link, remove the contact and check that results update.
5. Publish a prototype, explore and report a difficulty. Publish an MVP feedback form and submit a self-report. Use an approved synthetic HTTPS reference and leave the external site unopened.
6. Publish a commercial intent offer. Submit one interested and one declined response and review both with the original pricing context.
7. Close the studies and attempt a new submission with the old links. Reopen each founder's history. In the other founder's session, confirm denial of study, notes, contacts, raw feedback and results. Confirm privacy help opens without sending a message.
8. On the disposable target only, test a full public response removal. Verify link revocation, current results, preserved unrelated history and unchanged spending.

## Q. Controlled activation and containment

1. Confirm the approved artifact and database target. Follow the [closure checkpoint](./BETA04_CLOSURE_CHECKPOINT.md) for the exact digests, backup and recovery procedure and separate permission checkpoints. The active local ports are 54321/54322. The disposable browser stack uses 56321/56322, and the clean-install stack uses 57321/57322. On hosted infrastructure use the operator-approved project, exact migration inventory, approved backup/PITR procedure and a separate BETA-07 decision.
2. Keep collection flags off while applying the four new migrations in order. Only after approval, use `node_modules/.bin/supabase migration up --local` for the verified active-local project. Verify 60 applied and no pending migrations and verify the new RPC grants via PostgREST. Keep ordinary Free admission and capabilities under the accepted BETA-02 contract.
3. Enable only private founder functionality first. Set `VALIDATION_PRIVATE_MODE=INTERVIEWS_AND_SURVEYS` and set each of `VALIDATION_PRIVATE_LANDING_PAGES`, `VALIDATION_PRIVATE_PROTOTYPES`, `VALIDATION_PRIVATE_EXTERNAL_MVP` and `VALIDATION_PRIVATE_COMMERCIAL_INTENT` to `ENABLED`. Use exact uppercase values. Use a controlled app restart or a new reviewed deployment to load settings.
4. After separate approval, set `VALIDATION_PUBLIC_SURVEYS`, `VALIDATION_PUBLIC_LANDING_PAGES`, `VALIDATION_PUBLIC_PROTOTYPES`, `VALIDATION_PUBLIC_EXTERNAL_MVP` and `VALIDATION_PUBLIC_COMMERCIAL_INTENT` to `ENABLED` for the intended collection scope. Provide independent high-entropy server-only `VALIDATION_LANDING_COOKIE_SECRET` and `VALIDATION_PROTOTYPE_COOKIE_SECRET` values, each at least 32 characters. Use `http://localhost:3000` for active-local review and the operator-approved HTTPS production origin for hosted links. Follow the repository's established hosted ingress procedure and verify the signed-out production domain, protected Preview and deployment aliases, forwarded-IP provenance and same-origin API access. [Public participation release contract](./VALIDATION_PUBLIC_PARTICIPATION_RELEASE.md)
5. Keep the provider spending policy disabled, `WEEKLY_SCHEDULED_GENERATION_ENABLED=false`, `SCAN_SERVER_WORKFLOW_ENABLED=false`, `KNOWLEDGE_EVOLUTION_DUAL_WRITE=0`, `DISCOVERY_ORCHESTRATOR_ASSISTED_PERSISTENCE=0`, `SNAPSHOT_PERSISTENCE_ENABLED=0` and `SNAPSHOT_RETRIEVAL_MODE=disabled` for this activation. Existing Validation AI capabilities stay hard-disabled, as do shared preparation, promotion and qualified consumption. Any later AI evaluation requires its own approved release code, spending limits and acceptance scope.
6. Establish participants' support and privacy contacts, request owner, record-match procedure, retention handling and backup restoration controls. To erase an identified public Survey, Prototype, MVP or Commercial Intent submission as the authorized database administrator, use a parameterized equivalent of `SELECT public.validation_erase_public_response(:method, :owner_id, :submission_id)`. A false result means the row was absent for that owner. Confirm removal from current results and that the link is revoked. Use a replacement link only after review. Do not log response bodies, access tokens, links, contact information or consented input.
7. Monitor 429s, closed-link and submission rejection rates, authoring 503s, payment/dispatch counters and privacy requests using aggregate operational signals. Disable a method's public flag to contain new public ingress while retaining its private flag for owner access. Revoke a particular publication to close it at the database boundary. Use `VALIDATION_PRIVATE_MODE=DISABLED` to stop the entire application surface if required. Keep additive migrations and historical rows in the event of an application rollback.

## R. Git inventory

The existing Studio diff belongs to the operator. No branch operation, commit, push, pull request, merge or deployment was performed. The implementation and closure inventory follows.

- `app/api/validation/interviews/[id]/route.ts`
- `app/discover/page.tsx`
- `app/opportunity/[id]/page.tsx`
- `app/privacy/page.tsx`
- `app/results/page.tsx`
- `app/saved/page.tsx`
- `app/validation/[id]/page.tsx`
- `app/validation/landing/[token]/public-landing.tsx`
- `app/validation/new/page.tsx`
- `app/validation/prototype/[token]/public-prototype.tsx`
- `app/validation/survey/[token]/public-survey.tsx`
- `components/validation/commercial-intent-experience.tsx`
- `components/validation/customer-interview-workspace.tsx`
- `components/validation/external-mvp-experience.tsx`
- `components/validation/interview-observation-form.tsx`
- `components/validation/landing-workspace.tsx`
- `components/validation/survey-workspace.tsx`
- `components/validation/use-public-submission.ts`
- `e2e/beta-disposable-survey.spec.ts`
- `e2e/beta-disposable-validation.spec.ts`
- `lib/validation/public-submission.ts`
- `lib/validation/server/commercial-intent-http.ts`
- `lib/validation/server/commercial-intent.ts`
- `lib/validation/server/contracts.ts`
- `lib/validation/server/external-mvp-http.ts`
- `lib/validation/server/external-mvp.ts`
- `lib/validation/server/http.ts`
- `lib/validation/server/landing-http.ts`
- `lib/validation/server/landing-pages.ts`
- `lib/validation/server/prototype-http.ts`
- `lib/validation/server/prototypes.ts`
- `lib/validation/server/release-policy.ts`
- `lib/validation/server/repository.ts`
- `lib/validation/server/service.ts`
- `lib/validation/server/surveys.ts`
- `lib/validation/surveys.ts`
- `next.config.ts`
- `tests/intelligence-workspace-ui.test.ts`
- `tests/support/validation-database-fixtures.manifest.json`
- `tests/validation-capability-resources.test.ts`
- `tests/validation-customer-interview-shareable-evidence.test.ts`
- `tests/validation-customer-interviews.test.ts`
- `tests/validation-release-boundary.test.ts`
- `tests/validation-surveys.test.ts`
- `tests/validation-workspace-ui.test.ts`
- `app/api/validation/sources/route.ts`
- `app/api/validation/survey-plans/[id]/results/route.ts`
- `components/validation/participant-privacy-link.tsx`
- `components/validation/participant-receipt.tsx`
- `docs/BETA04_CLOSURE_CHECKPOINT.md`
- `docs/BETA04_VALIDATION_HUB_ACCEPTANCE.md`
- `e2e/beta04-participant-support.ts`
- `lib/validation/participant-receipt.ts`
- `lib/validation/server/write-budget.ts`
- `scripts/beta04-browser.mjs`
- `scripts/beta04-participant-receipt.mjs`
- `supabase/migrations/20261128101721_beta04_survey_questionnaire_results.sql`
- `supabase/migrations/20261128102117_beta04_founder_classification.sql`
- `supabase/migrations/20261128102118_beta04_public_response_erasure.sql`
- `supabase/migrations/20261128103020_beta04_validation_write_budget.sql`
- `tests/support/beta04-qualification-correction-db.sql`
- `tests/support/beta04-validation-db.sql`
- `tests/support/beta04-validation-upgrade.sql`

## S. Remaining release work

- **BETA-04 closure.** Review the diff, approve the exact migrations, verify the active local database target and approve any private or public flag activation separately. Confirm participant support, retention, deletion verification and backup handling before opening public collection. Use the browser checklist for the operator's final acceptance.
- **BETA-05.** Weekly Intelligence implementation and acceptance may proceed after operator review and formal BETA-04 closure.
- **BETA-06.** Perform integrated release acceptance and reconcile the inherited regression/debt items across the full Beta journey.
- **BETA-07.** Verify hosted Auth, production and Preview ingress, anonymous participant forms, contact/removal handling, bounded provider evaluation and billing reconciliation. Obtain distinct approval for production migration, deployment and public admission activation.

## T. Final verdict

**CONDITIONAL PASS.** All six approved methods have a functioning disposable-local journey. The implementation is ready for operator review. Active-local migration and activation remain pending. Production readiness requires hosted and operational acceptance. BETA-05 can begin once the operator formally closes BETA-04.
