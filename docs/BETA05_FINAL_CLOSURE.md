# BETA-05 formal local closure

**PASS — BETA-05 FORMALLY CLOSED; READY FOR BETA-06.** The product owner accepted Weekly and the corrected Scan handoff, then authorized the removal of all 13 temporary editions. The guarded cleanup and final active-local acceptance passed. BETA-06 integrated acceptance and BETA-07 production acceptance are separate release stages.

## A–D. Baseline, migration and reader activation

| Item | Result |
| --- | --- |
| Repository | `OsaRete/saasscout-landing`, branch `codex/local-beta-readiness`, accepted parent `aa5a3edd78b8dc0d973743dea8a8723b35769677`. |
| Local target | Project `saasscout-landing`, PostgreSQL 17.12 at `127.0.0.1:54322/postgres`, app at `http://localhost:3000`. The existing application and database processes served acceptance. |
| Migration | `20261128170349_beta05_central_weekly_editorial.sql`, SHA-256 `e44dfe0a36e75d4cda7534e64f822c70f0246dc9906877b8052ea93207840667`. The ledger reads **61 applied, zero pending** and contains the approved version once. |
| Original preservation | 127 relations were compared before and after migration. 126 were identical. The migration ledger added one row and the new editorial table started empty. November 29 acceptance matched all 128 relations against the post-migration snapshot before creating fixtures. |
| Recovery | Both encrypted archive checksums matched. The retained isolated-recovery evidence matched the 60-version ledger and the original 127-relation pre-migration fingerprints. The local backup and key remain separately protected outside Git. |
| Reader activation | Existing Free admission and persisted `weekly_intelligence_enabled` authorize the published reader. The three temporary fixtures used this contract. Two existing entitled ordinary Free founders were verified after cleanup. A read-only PostgreSQL role-context probe returned the latest edition and 13 archive metadata rows, including the API lookahead row. |

Publication was simulated by seeding only the authorized local fixtures as published records. All six Validation methods remain enabled. `WEEKLY_SCHEDULED_GENERATION_ENABLED=false`, `WEEKLY_PUBLICATION_ENABLED` unset and off, global spending disabled with zero Weekly limits, and `SCAN_SERVER_WORKFLOW_ENABLED=false`. The snapshot, assisted persistence, dual-write and advanced Data Moat settings remain disabled. [Migration and settings checkpoint](./BETA05_ACTIVATION_CHECKPOINT.md)

## E–G. Latest edition, archive and reader equality

The app selected the **November 16, 2026** edition independently of the current Bahia week, whose unavailable edition produced the delayed notice. The page preserved the actual simulated publication date and research window. The latest payload contained one full edition. The archive sent metadata only, with 12 newest-first entries on page one and one on page two. Stable detail links, return to archive, browser refresh, signed-in session reload and genuine loading and unavailable states passed. Desktop and mobile Chromium exercised the Dashboard link, editorial brief, structured opportunities, citations, counterevidence, limitations and recommended actions. The mobile viewport had no horizontal overflow and keyboard pagination showed visible focus.

Two ordinary Free founders and one authorized administrator received identical latest edition IDs, editorial response fingerprints and archive metadata. The actual fingerprint and IDs are in the protected acceptance record. The active read remained available with real scheduling, real publication and paid dispatch disabled. Disposable controlled-clock and database tests covered empty history and fallback when newer records were processing, ready, failed, withheld, invalid or budget-blocked. The earlier publication kept its original period.

## H–J. Authority, handoffs and browser acceptance

Active-local checks denied anonymous readers, a founder with the Weekly entitlement removed and a suspended founder. Browser and PostgREST identities could neither directly read the protected table nor invoke the publisher or insert canonical rows. This held for both a Free founder and the administrator. The retired generator returned HTTP 410, the reader rejected POST with HTTP 405 and the administrator browser token received HTTP 401 from the scheduler. The migration checkpoint and unchanged baseline cover BETA-01 quarantine and BETA-02 through BETA-04 preservation. The disposable private-marker tests cover exclusion of private Scan, Discovery, saved, founder, Weekly, Validation and qualified evidence.

The Weekly-to-Scan handoff resolved the published edition and opportunity to three reviewable source groups and linked back to the excerpts. A forged opportunity returned 404. Synthetic origin is visible in Scan and on the Dashboard preview, and the Scan UI disables submission for fixture-linked context. Active-local Scan execution returned 503. With Scan enabled only in the disposable, mocked environment, an explicit synthetic request returned 422 before claiming an execution or reserving capacity. The same disposable run exercised an explicit real-shaped Weekly handoff using mocked model responses and preserved Scan spending and provenance boundaries.

The Weekly-to-Validation handoff resolved the published identifier and recorded synthetic provenance on the authoritative source link. The temporary study remained private to its initiating founder and contained hypothesis context. The other Free founder received 404, and the study had zero experiments, human observations or qualified evidence. No participation link was created. The active Validation browser showed Interviews, Surveys, Landing Pages, Interactive Prototypes, External MVP Testing and Commercial Intent. Existing consent, identity, corrections, removal and evidence integrity are covered by the accepted BETA-04 tests and unchanged data and catalog evidence.

## K–L. Earlier technical acceptance and zero spending

| Verification | Actual result |
| --- | --- |
| `node_modules/.bin/supabase migration list --local`, approved SHA-256 and archive checksums, protected PostgreSQL preservation scripts | Passed. Only the approved migration is recorded for BETA-05. No migration ran during reader acceptance. |
| `node --env-file=.env.local "$closure/run.mjs" "$closure" active` | Desktop and mobile Chromium and 25 explicit loopback API assertions passed. The first temporary study cleanup rolled back when an append-only trigger rejected deletion. The corrected study cleanup was verified in disposable PostgreSQL and executed against the exact study and link. The 13 editions remained for operator review. |
| `node "$closure/run.mjs" "$closure" disposable "$scratch"` and protected `cleanup-study.sql` probe | Exact archive cleanup removed 13 fixtures and preserved an unrelated edition. Invalid manifest was refused. Study cleanup rejected a mismatched subject and preserved an unrelated study, its link and the append-only guards. |
| `node --test tests/{weekly-editorial,weekly-intelligence-consolidation,weekly-intelligence-quality,beta-membership,discovery-weekly-owner-isolation,intelligence-workspace-ui,scan-server-orchestration,legacy-scan-lifecycle,legacy-scan-status-regression,provider-spending,validation-release-boundary}.test.ts` | **3,242 passed**, zero failed or skipped. |
| `node_modules/.bin/tsc --noEmit --pretty false -p "$scratch/app-tsconfig.json"` and `npm run build` in the disposable source copy | Application TypeScript and the production build passed. |
| Disposable `scripts/beta05-weekly-acceptance.mjs` using the closure project's local ports and mocked provider preloader | Passed desktop/mobile, lifecycle, provider budgets, scope denial, and both cross-pillar handoffs including the synthetic Scan rejection. One disposable server initially needed forced shutdown after releasing its port. The launcher bounds graceful shutdown for its own child process, and the rerun passed. The separate `disposable-fallback.sql` probe confirmed the last valid edition ID and publication time while newer processing, ready and retryable rows were present and hidden. |
| `npm run lint`, `git diff --check` and `git diff --cached --check` | Zero lint errors, three inherited warnings, both diff checks passed. |

Previously accepted evidence includes 4,456 application tests passed, four opt-in skips and zero failures, the fresh install, the 110-table populated upgrade, and 18 active-local HTTP checks. The full application suite was not rerun. Active-local had **zero generation claims, reservations, provider dispatches and billable calls** throughout reader acceptance. The disposable run intercepted 14 searches, seven Weekly model and two Scan model transport attempts. Unexpected browser and application egress was zero.

## M–N. Archive durability and temporary inventory

The existing canonical table stores one edition per Bahia Monday with stable IDs and explicit research, creation and publication timestamps. Versioned editorial payloads preserve supporting and contradictory evidence, source IDs, bounded excerpts, origin, URLs, fingerprints, known dates and available model and prompt metadata. The archive keeps source and editorial interpretation separate. Synthetic editions carry an explicit marker and do not enter editorial evolution comparisons. Future Data Moat reuse requires separate privacy, source licensing, deduplication, provenance and qualification review. No ingestion, embeddings, cross-founder retrieval, backfill, assisted persistence or training was enabled.

The accepted PostgreSQL storage projection including indexes, inline excerpts and four reservation rows per edition is **425,984 B at 52 editions**, **811,008 B at 156**, and **1,212,416 B at 260**. These are measurements of fixture-shaped tables and do not include backups, WAL, bloat, logging or billing. [Archive storage methodology](./BETA05_MIGRATION_CHECKPOINT.md#j-editorial-archive-retention-and-future-data-moat)

The 13 temporarily retained fixtures covered the distinct Bahia Mondays from **August 24 to November 16, 2026**. Each displayed the synthetic local acceptance label and used reserved example hosts. The protected `active-edition-manifest.json` under `~/Library/Application Support/SaaSScout/beta05-closure.5sOJmd/` records the exact UUIDs, periods and content digests. The matching manifest, scripts and hashes are outside Git. All 13 editions have since been removed.

Three temporary Auth identities, their sessions, profiles and permission rows, the fixture's Validation write budget, the private study and its link were removed. The cleanup took exclusive locks on the two Validation tables, verified the exact synthetic ownership and lack of descendants, and restored both append-only guards within the same transaction. The unrelated control and unchanged enabled guards were independently verified in disposable PostgreSQL. The active post-cleanup data comparison found only the 13 retained editions and 12 appended Supabase Auth audit entries from fixture operations. All 2,912 pre-existing audit entries matched their original fingerprint. The audit trail remains append-only.

## O–P. Operator review and authorized cleanup

The product owner accepted the editorial structure, historical archive, fallback behavior, cross-pillar continuity and corrected Weekly-to-Scan interface. They expressly authorized removing the exact 13 fixtures and any verified fixture dependencies. The browser and API assertions in this record were run by automation.

The approved transaction ran once with this command.

```bash
bash "$HOME/Library/Application Support/SaaSScout/beta05-closure.5sOJmd/cleanup-retained.sh" --operator-approved
```

The script verified the project, port, database, approved ledger, zero spending limits and protected file checksums. One transaction locked the relevant tables, rechecked the 13 IDs, periods, payload digests, published state and fixture marker, and required zero linked reservations and Validation provenance rows. The deletion count had to be exactly 13 before commit. Preflight found the only inbound foreign key used `ON DELETE RESTRICT` and the edition table had zero user-defined triggers. The transaction completed with integrity protections intact.

## Q–R. Git and remaining release requirements

The accepted BETA-05 implementation follows BETA-04, and the focused closure commit follows the accepted Scan correction `2b8ff122951ba1d4db54e1d984be4ed7ed644033` on `codex/local-beta-readiness`. The Git index is clean and the pre-existing Studio customization remains the only unstaged tracked change. Database rows, manifests, backups, private data and credentials stay outside Git.

BETA-06 retains standalone B4.3 runner compatibility, 164 inherited test-file TypeScript diagnostics, four opt-in checks, tracked Scan Artifact database checks and three inherited lint warnings. The tests run for formal closure reproduced the three lint warnings. The remaining debt figures come from prior acceptance.

BETA-07 must publish a reviewed real edition **before public Open Beta admission opens**, with approved public sources, useful and reviewable findings, uncertainty, counterevidence and next steps. The target remains Monday at 06:00 America/Bahia. Hosted scheduling compatibility, authenticated Cron, source approval, retry and concurrency bounds, model quality, monetary approval, provider pricing and reconciliation, recovery and legacy deployment containment remain production acceptance requirements. [First real edition and hosted controls](./BETA05_MIGRATION_CHECKPOINT.md#m-o-expected-ledger-compatibility-and-remaining-gates)

## Product-owner feedback and Scan handoff correction

The product owner accepted the editorial structure, latest edition, archive, sources and excerpts, supporting and contradicting evidence, competitive gaps, hypotheses, commercial assumptions, recommended Validation actions, Market Evolution, fallback, and the Weekly-to-Validation experience. Their remaining finding was that **Open in Scan** took them to a form with empty inputs.

The desktop failure reproduced as an ordinary eligible Free founder. The authenticated Scan context request returned HTTP 200 for the chosen published edition. The response contained the title, edition ID, synthetic marker and source group count. The title went into the Market / Niche placeholder while the controlled input remained empty. The server had resolved the opportunity, but its segment, problem and recommended action were missing from the response.

The existing authenticated context request now projects those three values from the authorized published opportunity. The Scan form derives its initial values from that response and keeps founder edits scoped to the Weekly reference. Edits made while the request is loading, including a cleared field, survive subsequent renders. The handoff requires an explicit submit, and the synthetic edition keeps the button and submit handler disabled.

| Scan surface | Imported value |
| --- | --- |
| Market / Niche | The selected opportunity's canonical title. Editable. |
| Target audience | The selected opportunity's affected segment. Editable. |
| Imported context panel | Editorial problem hypothesis and suggested research objective from the recommended next action. Scan has no visible description or objective input. |
| Region and pasted research evidence | Start empty. Founders can supply their own region and research. |
| Weekly source link and synthetic indicator | The link opens the resolved edition at its reviewable source excerpts. The local synthetic label stays visible in Scan. |

The same server-side resolver enforces reader eligibility and publication and verifies the requested opportunity's association with the edition. The response is private and uncached. The UI displays a loading status while resolving and a neutral unavailable message for denied or missing context. Submitted research and authorized source excerpts retain their existing provenance paths. Editorial hypotheses stay outside pasted evidence and qualified evidence. Disposable tests verified that unpublished and forged requests fail safely, and that a synthetic request sent directly to an enabled mocked Scan instance is rejected before any claim or reservation.

### Focused verification

| Command or probe | Result |
| --- | --- |
| `node --env-file=.env.local "$evidence/active.mjs" before` and `node --env-file=.env.local "$evidence/active.mjs" after` | Reproduced the empty form. Corrected desktop and Pixel 5 Chromium flows passed with an ordinary Free founder. They covered exact prefill, editable values, clearing an imported field, edits during a delayed response, direct Scan, three reviewable reserved-domain excerpts, forged and ineligible links, and Validation title and synthetic context prefill. Anonymous GET returned 401, denied context GET returned 404, and the disabled execution endpoint returned 503. Browser navigation sent zero Scan POSTs. No Validation study was created. |
| `node --test tests/{weekly-editorial,weekly-intelligence-consolidation,weekly-intelligence-quality,beta-membership,discovery-weekly-owner-isolation,intelligence-workspace-ui,scan-server-orchestration,legacy-scan-lifecycle,legacy-scan-status-regression,provider-spending,validation-release-boundary}.test.ts` | 3,242 passed, zero failed or skipped. |
| `node_modules/.bin/tsc --noEmit --pretty false -p "$evidence/app-tsconfig.json"` and `npm run lint` | Application TypeScript passed. Lint had zero errors and three inherited warnings. |
| `BETA_ACCEPTANCE_CHROMIUM="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/beta05-weekly-acceptance.mjs "$fixture/db"` | In a disposable source copy using project `beta05-handoff`, the launcher's production Next.js build and Chromium suite passed. The suite exercised both handoffs, unauthorized and unpublished references, a real-shaped explicit Scan with mocked providers, and synthetic rejection. It intercepted 14 search, seven Weekly model and two Scan model transport attempts. Unexpected egress was zero. |
| `git diff --check` and `git diff --cached --check` | Both passed. The Studio customization is outside the focused commit. |

The protected handoff verification logs and browser probe are under `~/Library/Application Support/SaaSScout/beta05-closure.5sOJmd/handoff/` (`$evidence` above). Two interrupted browser harness runs left temporary identities. Both were removed through local Auth, and all 2,927 pre-existing audit entries matched their original fingerprint. The sole data difference across the 128 relation fingerprints was 24 appended Auth audit rows from testing. Founder records, Scan quotas and claims, Validation and the editorial archive matched. All 13 retained editions matched the approved manifest by ID, period and payload digest. The local ledger remains 61 applied, zero pending, with the approved BETA-05 migration recorded once. Both encrypted backup checksums passed.

Local Open Free admission and all six Validation methods remain enabled. The legacy quarantine had zero application-role grants, and the editorial resolver remained executable by the service role only. The live scheduler reported generation and publication off, the retired generation route returned 410, and Scan execution and advanced Data Moat settings remained disabled. Spending policy and Weekly limits remained at zero. The handoff produced zero generation claims, quota consumption, reservations, real provider dispatches or billable calls.

## Formal closure verification

### Exact inventory, backup and preservation

The complete removed inventory is the approved manifest, SHA-256 `1b4ee42830606c05fb31f6151e40f574212b42abbe5c92887e64d3584b98beb6`, and its matched `inventory-before.json` in the protected verification directory. The latter records the opportunity keys and source IDs within each exact edition. The 13 rows contained **9 embedded opportunities and 27 embedded source entries**, which were removed with their parent payloads. There were zero separate fixture reservations, Validation links or persisted Scan provenance records. The post-cleanup inventory found zero edition rows, matching fixture IDs or fixture dependencies. Required immutable audit history was retained.

The verified local target was `saasscout-landing`, `127.0.0.1:54322/postgres`, with the app at `http://localhost:3000`. The branch and its two accepted commits matched the baseline. The ledger remains **61 applied, zero pending**, with migration `20261128170349_beta05_central_weekly_editorial.sql` recorded exactly once. Its approved digest above matched. The earlier pre-migration backup checksums and isolated 127-relation recovery evidence matched.

A fresh encrypted database and roles backup covered the exact pre-cleanup state. Both checksums passed. The archives restored into the matching PostgreSQL image with no networking or published port and with database files on a temporary filesystem. The fresh restore matched all **128** pre-cleanup relation fingerprints. The encryption key is stored separately. This backup contains the pre-cleanup state and remains protected for local recovery.

The immediate comparison found **127 unchanged relations** and one changed relation, `public.weekly_editorial_editions`, from 13 to zero rows. The only further difference after the browser probe was **five appended Supabase Auth audit entries** for the temporary reader. All **2,951** pre-existing audit entries matched. Across the full task, **126 relations were identical**. Founder accounts, private research, Scan and Discovery history, owner-scoped Weekly records, Validation studies and responses, qualified evidence, immutable snapshots, spending and quotas, and migration history were preserved. No temporary reader remains. Identical pre- and post-cleanup schema fingerprints cover grants, RLS and integrity guards. Legacy quarantined tables had zero application-role grants.

### Final reader, handoffs and spending

An eligible temporary ordinary Free founder opened Weekly from the Dashboard on desktop and Pixel 5 Chromium. Latest and archive showed **No Weekly editions have been published yet**. The archive stayed empty after reload and the latest route exposed no fabricated fallback. All 13 removed edition links returned 404. The nine removed opportunity references returned 404 for both Scan context and Validation sources. The browser showed safe unavailable states and empty fields. A direct attempt to create a study from a removed reference returned 404 without persisting a study. Direct Scan and independent private Validation remained editable, and all six Validation methods were visible.

The running scheduler status showed generation and publication off, provider spending disabled, and zero Weekly limits and reservations. The retired Weekly generator returned 410 and Scan execution returned 503. Local settings kept Scan execution and advanced Data Moat off. Ordinary local Free admission remains enabled. The acceptance run caused zero generation claims, quota consumption, reservations, provider dispatches and billable calls. Application browser navigations caused zero writes, uncaught page errors or non-loopback requests. Hosted release gates remain in the runbook.

### Commands and results

`$closure` is `~/Library/Application Support/SaaSScout/beta05-closure.5sOJmd/` and `$evidence` is its protected `formal.vqTjdx/` subdirectory.

| Verification | Result |
| --- | --- |
| `node_modules/.bin/supabase migration list --local` and `shasum -a 256 supabase/migrations/20261128170349_beta05_central_weekly_editorial.sql` | 61 applied, zero pending, approved version once and approved digest matched. |
| `pg_dump --format=custom --serializable-deferrable -U supabase_admin -d postgres`, `pg_dumpall --roles-only -U supabase_admin -l postgres`, and `shasum -a 256 -c SHA256SUMS` | Streamed into protected AES-256 archives. Both checksums passed. `pg_restore --exit-on-error` in isolated PostgreSQL and `cmp "$evidence/before.txt" "$evidence/restored.txt"` passed. |
| `bash "$closure/cleanup-retained.sh" --operator-approved` and local PostgreSQL probes using `"$evidence/inventory.sql"` and `"$closure/preservation.sql"` | Committed the exact 13 deletions. Zero dependencies or orphans. Schema fingerprints matched. Previously accepted disposable checks cover refusal of an invalid manifest and preservation of an unrelated control edition. |
| `node --env-file=.env.local "$evidence/reader.mjs" "$evidence/inventory-before.json"` and `node --env-file=.env.local "$closure/settings.mjs"` | Desktop, Pixel 5, 39 loopback HTTP checks and three PostgREST denials passed. Six Validation methods and containment settings verified. |
| `node --test tests/{weekly-editorial,weekly-intelligence-consolidation,weekly-intelligence-quality,beta-membership,discovery-weekly-owner-isolation,intelligence-workspace-ui,scan-server-orchestration,legacy-scan-lifecycle,legacy-scan-status-regression,provider-spending,validation-release-boundary}.test.ts` | 3,242 passed, zero failed or skipped. |
| `node_modules/.bin/tsc --noEmit --pretty false -p "$evidence/app-tsconfig.json"`, `npm run lint`, `git diff --check`, and `git diff --cached --check` | Passed. Lint reported zero errors and three inherited warnings. The accepted production build still applies because this closure changed only documentation and fixture data. |

### BETA-06 product decisions and BETA-07 gates

- **Original Weekly sources in Scan.** The product owner approved reusing eligible original source material from real published editions to avoid manual copying. Inspect the current implementation first. Verify provenance, authorization, source independence, evidence quality, publication eligibility, privacy, permitted usage and Scan grounding. Propose the smallest secure change if required. When eligible material is insufficient, require founder-provided evidence. Keep explicit founder review and submission. Exclude AI interpretations as independent evidence, unproven hypotheses as facts, synthetic sources, unauthorized private research, cross-founder Validation evidence, duplicate corroboration, automatic human qualification, automatic execution or quota use, and advanced Data Moat.
- **Contact a Professional.** The product owner confirmed the existing sidebar entry point. BETA-06 will verify its actual journey, forms, links and actions, input validation, error and success states, authentication and authorization, privacy and consent before external disclosure, abuse and spam controls where applicable, delivery or persistence, desktop and mobile usability, and external side effects or costs. A delivery claim requires verified evidence. [BETA-06 acceptance workstreams](./OPEN_FREE_BETA.md#beta-06-integrated-product-acceptance)
- **Production.** BETA-07 requires real source URLs and provenance, provider and price verification, explicit monetary and request ceilings, hosted scheduler compatibility and authentication, bounded retries and concurrency, recovery, billing reconciliation, legacy deployment containment, and production acceptance across all four pillars. The first real edition needs supporting and contradicting evidence, honest uncertainty and actionable next steps. Keep public Open Beta admission closed until a real, reviewed, valid edition is published and the production gates pass. The target remains Monday 06:00 `America/Bahia`. [BETA-07 production gates](./OPEN_FREE_BETA.md#beta-07-production-acceptance-and-public-admission)
