# BETA-05 second checkpoint — reader activation approval

**PASS — READY FOR ACTIVATION APPROVAL.** The approved active-local migration passed preservation and authority checks. The editorial archive is empty. This checkpoint requests approval for browser reader acceptance and temporary synthetic editions.

## A–E. Migration, target, ledger and recovery

| Item | Verified result |
| --- | --- |
| Repository | `OsaRete/saasscout-landing`, branch `codex/local-beta-readiness`, HEAD `aa5a3edd78b8dc0d973743dea8a8723b35769677`. The Git index is empty. The pre-existing unstaged Studio customization matches its preflight diff. |
| Target | Project `saasscout-landing`, PostgreSQL 17.12, `127.0.0.1:54322/postgres`. The app is serving `http://localhost:3000`. |
| Applied file | `20261128170349_beta05_central_weekly_editorial.sql` |
| Approved SHA-256 | `e44dfe0a36e75d4cda7534e64f822c70f0246dc9906877b8052ea93207840667` |
| Execution | November 28, 2026 at 15:00:19 Bahia time. `node_modules/.bin/supabase migration up --local` applied the sole approved file. The migration command ran once. The first preflight stopped on a shell variable name before invoking the CLI. |
| Ledger | 60 applied and one pending before execution. 61 applied and zero pending afterward. The approved version appears exactly once, with SQL recorded. The original 60 entries and tracked historical migration files matched the approved baseline. |
| Recovery | Both encrypted archive checksums were reverified. The database-and-roles restore on the matching PostgreSQL image in a network-isolated container matched the backed-up 60-version ledger and 127-relation fingerprints. The active database still matched immediately before migration, so the verified backup remained current. |

The encrypted archive and its independent recovery key remain outside Git. Routine application rollback retains the additive schema and legacy-generation containment. Database restoration requires separate authorization and review of intervening writes and participant removals. [Approved migration and recovery record](./BETA05_MIGRATION_CHECKPOINT.md)

## F–G. Active-local preservation and expected differences

- **126 existing non-ledger relations matched exactly** by row count and SHA-256 row fingerprint. This includes Auth, profiles, ownership, Scan and Discovery, saved opportunities, private and archived Weekly records, Validation studies, responses and consent, qualified evidence, immutable snapshots, release settings and provider reservations. Existing data was compared across `public`, `auth`, `storage` and `supabase_migrations`.
- The **127th baseline relation**, `supabase_migrations.schema_migrations`, changed by exactly one row. The **128th relation** is the new empty `weekly_editorial_editions` table. No prior relation disappeared and no historical report entered the archive. The separate 110-table populated upgrade remains disposable evidence for cases where active-local tables are empty.
- The approved schema adds Weekly edition constraints and indexes, an edition scope and uniqueness constraints to the reservation ledger, the new editorial RPCs and the legacy Weekly restrictions. Existing table ACLs, RLS policy definitions, column grants and unaffected routine definitions and privileges matched their pre-migration catalog snapshots. There were zero unexpected fingerprint or catalog differences.

## H–K. Authority, product preservation and archive readiness

- PostgreSQL verified RLS on the editorial table, zero direct browser grants and no service-role write grant. Authenticated readers receive scoped publication projections, while editorial worker RPCs are service-role only. The internal reader-eligibility routine, retired owner-period claim and renamed legacy spending helpers are outside browser and service-role execution grants. The Weekly routines are owned by `postgres` and use the approved fixed search path.
- The live catalog verified the unique canonical period, single processing lease index, published-period index, system reservation uniqueness, edition foreign key and reservation scope check. The approved reader SQL filters published state, returns one full latest or exact edition and supports a descending archive cursor. The HTTP archive presents 12 metadata entries per page. The accepted populated fixtures established stable navigation, prior-edition fallback for a newer non-published state and identical content for the two Free founders and administrator. Active-local projections ran with transaction-local ordinary-reader context and returned zero rows from the empty archive.
- The four quarantined BETA-01 relations showed zero browser or service-role grants. The preservation and catalog comparison covered private owner history, BETA-02 admission and release protections, BETA-03 provenance and BETA-04 participation, consent and write budgets. Free admission is on, and four profiles retain ordinary Free entitlements and Weekly eligibility. All six Validation methods are still configured. The live API rejected anonymous private Validation access and the five public resolvers reached their invalid-token rejection paths with those methods enabled.
- The manual Weekly generation route returned HTTP 410. The read route rejected POST, and untrusted scheduler access returned HTTP 401. The authenticated read-only status endpoint confirmed generation and publication disabled and zero active reservations. Both legacy spending wrappers rejected Weekly work in a read-only transaction. Active-local global spending is disabled and the Weekly limits are zero. The accepted disposable SQL covers lock behavior, duplicate prevention, zero-limit failure, competing global and Weekly caps, and actual administrator-session denial. No active-local administrator identity was provisioned in this phase.
- The new schema holds editorial observations, interpretations, hypotheses and source provenance. Qualified human evidence remains in private Validation storage, and advanced Data Moat functions remain disabled. Actual provider dispatches, billable calls and active provider reservations were all zero.

## L. Targeted verification

| Command or check | Result |
| --- | --- |
| `node_modules/.bin/supabase migration list --local` before and after, plus the ordered SQL ledger query | 60 applied and one pending before. 61 applied and zero pending after. Approved version recorded once. |
| `shasum -a 256 -c SHA256SUMS` for the encrypted archives, and `shasum -a 256 -c` for the approved SQL digest | Both archives and the applied source digest matched. |
| `psql -XAtq -v ON_ERROR_STOP=1` preservation, catalog and read-only authority probes through the verified Docker database | 127 original relations compared, 126 data relations identical, expected ledger and empty-table changes only. Catalog, authority and role-context checks passed. |
| `node --env-file=.env.local "$run/api-checks.mjs"` | 18 loopback HTTP assertions passed. App 200, retired generation 410, reader POST 405, anonymous reader/archive and untrusted cron 401, authorized status 200 with both switches off, Scan execution 503, private Validation 401, five public Validation invalid-token checks 404, three anonymous PostgREST denials 401 and one empty service read 200. The script and output are in the protected execution record. |
| `node --test tests/{weekly-editorial,weekly-intelligence-consolidation,weekly-intelligence-quality,beta-membership,discovery-weekly-owner-isolation,intelligence-workspace-ui}.test.ts` | 76 passed, zero failed or skipped. |
| `git diff --check` and `git diff --cached --check` | Passed. |

The approved digest and application code match the earlier fresh install, populated upgrade, production build, application TypeScript and Chromium acceptance. That evidence covers the fixture-backed behavior that an empty active-local archive cannot exercise. The entire application suite was not rerun.

## M. Proposed active-local reader activation

| Actual authority or setting | Current | Proposed for reader acceptance |
| --- | --- | --- |
| `application_beta_release.open_free_beta` | `true` | `true` |
| `user_profiles.weekly_intelligence_enabled` | `true` on the four eligible Free profiles | Use the existing entitlement on the temporary Free and administrator fixtures. |
| `WEEKLY_SCHEDULED_GENERATION_ENABLED` | `false` | `false` |
| `WEEKLY_PUBLICATION_ENABLED` | Unset, evaluates off | Leave unset and verify off from the running status endpoint. |
| `application_spending_policy.enabled`, Weekly execution and provider limits | `false`, zero | `false`, zero |
| `SCAN_SERVER_WORKFLOW_ENABLED` | `false` | `false` |
| `KNOWLEDGE_EVOLUTION_DUAL_WRITE`, `DISCOVERY_ORCHESTRATOR_ASSISTED_PERSISTENCE`, `SNAPSHOT_PERSISTENCE_ENABLED` | `0` | `0` |
| `SNAPSHOT_RETRIEVAL_MODE` | `disabled` | `disabled` |
| `VALIDATION_PRIVATE_MODE` and current private and public method flags | `INTERVIEWS_AND_SURVEYS`, all six methods enabled | Preserve the accepted configuration. |

There is no Weekly reader activation environment variable. Published reads require a verified, admitted account and `weekly_intelligence_enabled`. An administrator is subject to the same reader boundary. The running app already serves the reviewed routes and reports the migrated state. No application or database restart is required with these values. A restart would only be needed if the running local artifact or configuration changes. The migration and verification used the existing app process.

## N. Proposed synthetic acceptance and cleanup

1. After approval, reverify project, database, digest, exact flags, empty editorial archive and zero reservations. Create two temporary local Free identities and one temporary administrator fixture through the existing trusted local Auth and owner-assignment paths. Track exact IDs in a restricted manifest. Use local-only synthetic addresses and avoid communications or real accounts.
2. Prepare 13 schema-valid synthetic editions from the accepted fixture structure. Use distinct historical Bahia Mondays before the current period so the newest fixture models previous-edition fallback. Verify payloads before a single operator transaction inserts the exact recorded UUIDs into `public.weekly_editorial_editions` with `state='published'` and `content.synthetic=true`. Use deterministic simulated research and publication timestamps consistent with the generated columns. The reader shows **Synthetic local acceptance edition** on every fixture. Canonical scheduling and publication RPCs stay idle. Synthetic editions stay outside editorial evolution and any future Data Moat ingestion.
3. Use the newest fixture as the proposed demonstration, with the fictional invoice reconciliation exception example. Verify desktop and mobile, first and second archive pages, stable links, source references, delayed fallback, identical reader content and unchanged counters during reads. Browser acceptance blocks non-loopback traffic. Source links can be reviewed by their displayed provenance and URL without following them externally.
4. Open the Weekly-to-Scan handoff for a published opportunity, verify exact source context, and verify that execution remains disabled. Open Weekly-to-Validation as a temporary founder and create one private study containing the hypothesis only. Verify cross-account denial and zero human observations or qualified evidence. Check that the source links and archive data are identical across readers. No Validation participant or publication is needed.
5. At the end of acceptance, remove the synthetic study link and empty study, fixture-only Validation budget and temporary owner assignment, then remove only the manifest's Auth identities and edition IDs. Delete editions in an operator transaction guarded by the exact IDs and `content.synthetic=true`. Check that there are no edition reservations or study descendants requiring an expanded cleanup. Stop and investigate an unexpected dependency. Compare the final active-local data with the pre-fixture snapshot. The default is zero retained demo editions. Separately approved operator review may retain only the newest labeled fixture for up to 24 hours, with its UUID and cleanup deadline recorded for manual removal. Fixture records are excluded from production exports.

Reader acceptance and operator-seeded data do not require the automation switch, spending switch or publication switch. The independent controls are cron authority and scheduling, publication, paid spending, and Scan execution. The synthetic fixture plan uses no provider or real publication path.

## O–P. Remaining gates and approval request

The only remaining gate for local reader acceptance is explicit approval for the proposal above. BETA-05 remains open until active-local reader and synthetic acceptance and scoped cleanup are verified. Git consolidation follows its own final gate. BETA-06 remains outside this checkpoint.

BETA-07 must publish at least one valid, reviewed real Weekly edition **before** hosted public Open Beta admission opens. The target is Monday at 06:00 America/Bahia. Hosting-plan timing, approved public sources, model quality, the monetary ceiling, actual pricing and billing reconciliation, the first edition, authenticated scheduling and recovery, and legacy deployment containment still require hosted acceptance. These activities are outside this local proposal. [First-real-edition procedure](./BETA05_MIGRATION_CHECKPOINT.md#m-o-expected-ledger-compatibility-and-remaining-gates)

**Approval requested:** proceed with active-local reader acceptance and temporary labeled synthetic fixtures, with cleanup at the end of acceptance. Retaining one demonstration edition requires an explicit opt-in.
