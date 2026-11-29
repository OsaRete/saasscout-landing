# BETA-05 technical acceptance and operator review

**PASS — TECHNICAL ACCEPTANCE COMPLETE; READY FOR OPERATOR REVIEW.** Active-local Weekly is ready for manual review. Formal closure awaits operator review and explicit cleanup authorization for the 13 retained synthetic editions.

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

## K–L. Verification and zero spending

| Verification | Actual result |
| --- | --- |
| `node_modules/.bin/supabase migration list --local`, approved SHA-256 and archive checksums, protected PostgreSQL preservation scripts | Passed. Only the approved migration is recorded for BETA-05. No migration ran during reader acceptance. |
| `node --env-file=.env.local "$closure/run.mjs" "$closure" active` | Desktop and mobile Chromium and 25 explicit loopback API assertions passed. The original cleanup transaction then rolled back when the append-only trigger rejected deletion. The corrected cleanup was verified separately in the disposable database and executed against the exact active fixture IDs. |
| `node "$closure/run.mjs" "$closure" disposable "$scratch"` and protected `cleanup-study.sql` probe | Exact archive cleanup removed 13 fixtures and preserved an unrelated edition. Invalid manifest was refused. Study cleanup rejected a mismatched subject and preserved an unrelated study, its link and the append-only guards. |
| `node --test tests/{weekly-editorial,weekly-intelligence-consolidation,weekly-intelligence-quality,beta-membership,discovery-weekly-owner-isolation,intelligence-workspace-ui,scan-server-orchestration,legacy-scan-lifecycle,legacy-scan-status-regression,provider-spending,validation-release-boundary}.test.ts` | **3,242 passed**, zero failed or skipped. |
| `node_modules/.bin/tsc --noEmit --pretty false -p "$scratch/app-tsconfig.json"` and `npm run build` in the disposable source copy | Application TypeScript and the production build passed. |
| Disposable `scripts/beta05-weekly-acceptance.mjs` using the closure project's local ports and mocked provider preloader | Passed desktop/mobile, lifecycle, provider budgets, scope denial, and both cross-pillar handoffs including the synthetic Scan rejection. One disposable server initially needed forced shutdown after releasing its port. The launcher bounds graceful shutdown for its own child process, and the rerun passed. The separate `disposable-fallback.sql` probe confirmed the last valid edition ID and publication time while newer processing, ready and retryable rows were present and hidden. |
| `npm run lint`, `git diff --check` and `git diff --cached --check` | Zero lint errors, three inherited warnings, both diff checks passed. |

Previously accepted evidence includes 4,456 application tests passed, four opt-in skips and zero failures, the fresh install, the 110-table populated upgrade, and 18 active-local HTTP checks. The full application suite was not rerun. Active-local had **zero generation claims, reservations, provider dispatches and billable calls** throughout reader acceptance. The disposable run intercepted 14 searches, seven Weekly model and two Scan model transport attempts. Unexpected browser and application egress was zero.

## M–N. Archive durability and temporary inventory

The existing canonical table stores one edition per Bahia Monday with stable IDs and explicit research, creation and publication timestamps. Versioned editorial payloads preserve supporting and contradictory evidence, source IDs, bounded excerpts, origin, URLs, fingerprints, known dates and available model and prompt metadata. The archive keeps source and editorial interpretation separate. Synthetic editions carry an explicit marker and do not enter editorial evolution comparisons. Future Data Moat reuse requires separate privacy, source licensing, deduplication, provenance and qualification review. No ingestion, embeddings, cross-founder retrieval, backfill, assisted persistence or training was enabled.

The accepted PostgreSQL storage projection including indexes, inline excerpts and four reservation rows per edition is **425,984 B at 52 editions**, **811,008 B at 156**, and **1,212,416 B at 260**. These are measurements of fixture-shaped tables and do not include backups, WAL, bloat, logging or billing. [Archive storage methodology](./BETA05_MIGRATION_CHECKPOINT.md#j-editorial-archive-retention-and-future-data-moat)

The 13 retained published fixtures cover the distinct Bahia Mondays from **August 24 to November 16, 2026**. Each is labeled as a synthetic local acceptance edition. They use reserved example hosts and have zero provider reservations and zero dependent Validation links. The exact UUIDs, periods and database content digests are in `active-edition-manifest.json` in the permission-restricted local review directory under `~/Library/Application Support/SaaSScout/beta05-closure.5sOJmd/`. The matching manifest, scripts and hashes are outside Git.

Three temporary Auth identities, their sessions, profiles and permission rows, the fixture's Validation write budget, the private study and its link were removed. The cleanup took exclusive locks on the two Validation tables, verified the exact synthetic ownership and lack of descendants, and restored both append-only guards within the same transaction. The unrelated control and unchanged enabled guards were independently verified in disposable PostgreSQL. The active post-cleanup data comparison found only the 13 retained editions and 12 appended Supabase Auth audit entries from fixture operations. All 2,912 pre-existing audit entries matched their original fingerprint. The audit trail remains append-only.

## O–P. Operator review and authorized cleanup

Sign in with your existing local account. Open **Open Weekly Intelligence** from the Dashboard, or open [Weekly Intelligence](http://localhost:3000/weekly). Check the synthetic label, November 16 edition date, research window, executive brief, supporting excerpts and counterevidence. Open the [edition archive](http://localhost:3000/weekly?archive=1), select **Older editions** and open the remaining historical edition. Refresh the detail and return to the archive. Try **Open in Scan** to review the source link and disabled synthetic execution. **Plan a private validation study** should prefill the hypothesis context. For manual review, inspect the prefill without saving a study, because a saved link will block archive cleanup until reviewed.

Once you complete review and explicitly authorize cleanup, the guarded operator command is:

```bash
bash "$HOME/Library/Application Support/SaaSScout/beta05-closure.5sOJmd/cleanup-retained.sh" --operator-approved
```

The script reverifies the active-local project, socket binding, approved ledger, zero spending limits and private manifest hashes. One transaction locks the relevant tables and checks all 13 exact IDs, periods and payload digests, the local marker, published state, and absence of reservations and Validation dependencies. A mismatch or dependency aborts the transaction. After deletion, verify an empty published projection, unchanged unrelated relations and zero reservations. The archive stays available for manual review until cleanup is expressly approved and must be removed before BETA-06 starts. No automatic cleanup is scheduled.

## Q–R. Git and remaining release requirements

The local closure commit is recorded on `codex/local-beta-readiness` with the accepted BETA-04 commit as its direct parent. The Git index is clean and the operator's pre-existing Studio customization remains the only unstaged tracked change. Resolve the local commit identifier with `git rev-parse HEAD`. Database rows, protected manifests, backup files, private data and local credentials are outside the commit.

BETA-06 retains standalone B4.3 runner compatibility, 164 inherited test-file TypeScript diagnostics, four opt-in checks, tracked Scan Artifact database checks and three inherited lint warnings. It awaits manual BETA-05 review and demonstration cleanup before any work begins.

BETA-07 must publish a reviewed real edition **before public Open Beta admission opens**, with approved public sources, useful and reviewable findings, uncertainty, counterevidence and next steps. The target remains Monday at 06:00 America/Bahia. Hosted scheduling compatibility, authenticated Cron, source approval, retry and concurrency bounds, model quality, monetary approval, provider pricing and reconciliation, recovery and legacy deployment containment remain production acceptance requirements. [First real edition and hosted controls](./BETA05_MIGRATION_CHECKPOINT.md#m-o-expected-ledger-compatibility-and-remaining-gates)
