# BETA-05 first checkpoint — migration approval

**Ready for migration approval.** This checkpoint covers the reviewed migration, disposable acceptance and verified active-local recovery. Formal closure and reader activation are separate steps.

## A–D. Repository, database and migration inventory

| Item | Verified value |
| --- | --- |
| Repository and branch | `OsaRete/saasscout-landing`, `codex/local-beta-readiness` |
| Approved parent | `aa5a3edd78b8dc0d973743dea8a8723b35769677`. BETA-05 is uncommitted and the Git index is empty. |
| Active-local target | Project `saasscout-landing`, PostgreSQL 17.12, database `postgres` at `127.0.0.1:54322`. App at `http://localhost:3000` returned HTTP 200. |
| Current ledger | 60 applied through `20261128103020`. The ordered versions match every tracked historical SQL migration. |
| Sole pending migration | `20261128170349_beta05_central_weekly_editorial.sql` |
| Reviewed SHA-256 | `e44dfe0a36e75d4cda7534e64f822c70f0246dc9906877b8052ea93207840667` |
| Effective active-local setup | Invitation-free Free admission, four ordinary Free profiles with the Weekly reader entitlement, and six configured Validation methods. Weekly scheduling and publication, paid dispatch, Scan execution and advanced Data Moat settings are off. Zero provider reservations and dispatches. |

The revised digest supersedes the digest in the original disposable acceptance. No historical migration changed. The unstaged Studio customization remains the operator's edit.

## E. Complete migration effect

- Creates `weekly_editorial_editions` as one RLS-protected canonical record per Monday, with a stable UUID, generated Bahia research window and publication target, actual timestamps, lifecycle state, fencing attempt, lease and editorial JSON. A partial unique index caps active preparation at one job globally. A partial published-period index supports both the latest-edition read and descending keyset pagination.
- Extends `application_provider_reservations` with an optional edition foreign key, enforced mutually exclusive with founder identity. Replaces the original primary key with equivalent founder-key uniqueness and a partial unique system key on edition, provider and slot. Existing founder rows retain their identifiers and charges. All dispatch entry points continue to use the same spending-policy lock.
- Revokes runtime execution of the legacy owner-period claim. Renames the existing founder reservation and dispatch functions to internal helpers with revoked direct execution. Their public wrappers reject legacy Weekly requests and delegate ordinary Scan and Discovery workflows. Earlier active reservations can still be settled.
- Adds the service-only claim, complete, publish, dispatch, finish and published handoff resolver RPCs. Adds the authenticated latest or exact-edition read and the metadata-only archive RPC. A private invoker function enforces the common read entitlement for the two published projections. PostgreSQL owns the new functions. They have `search_path = pg_catalog, pg_temp`. Reader scope derives from `auth.uid()`.
- Browser roles receive no table access. Service role receives table SELECT and scoped RPC execution. It receives no table write grant. Claiming, completing and dispatching enforce the established lock and attempt boundaries; publication updates only a ready row after its target. Quarantined legacy tables, private Weekly records and other product storage remain separate. The migration performs no backfill or release-setting writes and requests a PostgREST schema reload.

## F. Fresh install and populated upgrade

The revised SQL installed from scratch in the disposable `beta05-fresh` project at `127.0.0.1:57522`, producing 61 applied versions and a working PostgREST schema. Its PostgreSQL assertions and Chromium acceptance passed.

A second local fixture restored the earlier synthetic BETA-04 database into a separate database on port 57322. That fixture retained qualified interview evidence and immutable snapshots, and added private Weekly and archived global history, founder research, saved state and a historical reservation at the 60-version baseline. The migration ran as the verified database owner. An initial run against the first clone configuration was denied before creating the schema because that clone had been created under the restore role. The clone owner was corrected and the complete SQL passed. Counts and row fingerprints matched for **110 existing Auth and public tables**, with the newly nullable edition column excluded from the comparison. The BETA-05 SQL and BETA-04 qualification-correction checks passed on the upgraded fixture.

## G–H. Active-local backup, restore and preservation baseline

A new backup was captured **November 28, 2026 at 14:46:33 Bahia time**. The PostgreSQL custom archive and roles archive were streamed into AES-256 encrypted files outside Git. The backup and the separate recovery-key directory use mode `0700`. The archives and key use mode `0600`. The following SHA-256 checksums were verified before restore.

| Encrypted file | SHA-256 |
| --- | --- |
| `postgres.dump.enc` | `8a004c876b1463f7a31816da0e3b5f6e797b31bb62e5c32856fae56fe9827b13` |
| `roles.sql.enc` | `6dbc59c63270713983c3a0f8b09d323e824aca87b12319b992e149f60dd7cfaf` |

Both archives restored with the same PostgreSQL image into an isolated container with no Docker networking or published port and PostgreSQL storage on a temporary filesystem. The baseline and restored ordered migration ledgers matched. Before backup, after backup and after restore, counts and SHA-256 row fingerprints matched across **127 active-local relations** in `public`, `auth`, `storage` and `supabase_migrations`. The scope includes Auth records and identities, application profiles and ownership, Scan and Discovery, saved state, Validation, B4.2 evidence and snapshots, private and archived Weekly records, storage metadata and reservations. The active-local baseline contains four Auth users and zero owner-administrator assignments, storage objects, qualified snapshots, historical Weekly runs or archived Weekly reports. Populated historical behavior is independently covered by the synthetic upgrade. The protected backup directory contains the relation inventory, comparisons and verified ledger.

Reverify the target, digest, application state and preservation fingerprints after approval, immediately before migration. A stale baseline requires a fresh backup and comparison. The restore check ran in the disposable container. A routine application rollback leaves the migrated database intact. Database recovery is a separately authorized operation and must account for writes and approved participant removals after the backup.

## I. RLS, grants and private history

The live read-only check found zero SELECT grants for `anon`, `authenticated` and `service_role` on the four quarantined legacy relations. The migrated disposable fixtures enforced those same restrictions. Anonymous and ineligible readers, private and unpublished edition IDs, direct table access and unauthorized RPCs were denied or returned no rows as appropriate. Both ordinary Free fixtures and the administrator received identical published data and identical archive metadata. Private founder research, participant information and accepted BETA-01 through BETA-04 storage remain outside the editorial query path. The disposable run excluded the seeded private markers from prompts, publications and operations.

## J. Editorial archive, retention and future Data Moat

The latest route fetches a single published payload. The archive uses newest-first, 12-entry metadata pages with an exclusive Monday cursor and one lookahead row. Archive pages contain no editorial JSON or excerpts. Stable edition URLs load a single immutable published record by UUID. The UI shows the actual edition date and research period, with clear latest, historic, empty, error and delayed states. A newer draft, withheld run or depleted budget cannot displace the latest valid publication.

One versioned JSON payload preserves stable beat identifiers within an edition, segments, observations, interpretations, hypotheses, counterevidence and next steps. Source records include identifier, origin, URL, content fingerprint, bounded excerpt and known dates. Citations carry their source ID and quoted text. Generated editions that actually use a model record the requested model identifier and prompt contract version. Earlier records without that metadata and editions generated without a model leave it absent. There is no in-place correction or revision path. An operator can document a correction in a subsequent publication with the original stable edition link and the correcting sources.

| Editions | Editorial table, excerpts, TOAST and indexes | Reservation ledger and indexes | Combined |
| ---: | ---: | ---: | ---: |
| 52 | 253,952 B | 172,032 B | 425,984 B |
| 156 | 491,520 B | 319,488 B | 811,008 B |
| 260 | 729,088 B | 483,328 B | 1,212,416 B |

The three generated fixture JSON payloads measured 1,505–3,779 bytes, averaging 2,785 bytes. The table estimates are physical measurements of temporary PostgreSQL copies with the same schema and indexes, cycling those payloads and projecting four ledger rows per edition. Source excerpts are inline. There are no separate editorial child tables. The archive plan used an index scan bounded to 13 rows. The projection excludes PostgreSQL bloat, backups, WAL, provider billing and log storage. It supplies no fixed infrastructure price.

Published editions have no automatic expiry. Retain only bounded provenance that remains licensed for the intended use. Escalate source removal, corrections and retention constraints through an operator-reviewed procedure. Failed attempts retain bounded state and diagnostic codes. Temporary research stays transient. Operational logs follow the platform's restricted retention policy, reservation history follows spending and reconciliation requirements, and founder interaction state retains its existing private lifecycle. A future approved ingestion can compare stable beat and edition identities, source hashes, windows and citation stances. It must first review reliability, privacy, reuse rights, duplicates and comparability. It must distinguish newly collected public evidence from repeated excerpts and prior editorial interpretation. Synthetic records are visibly marked and excluded from editorial evolution comparisons. Shared promotion, backfill, retrieval, embeddings, assisted persistence, training, dual-write and automatic qualification stay off.

## K–L. Changes since accepted evidence and affected checks

The single pending migration gained the keyset archive index and metadata RPC, and the reader now returns only the latest or requested full edition. The editorial writer records the available model and prompt provenance. Existing format version and prior records remain compatible with optional metadata. The UI now has accessible archive and pagination links, stable historical URLs and separate loading and unavailable states. Scheduler timing and spending, Scan handoff authority, Validation behavior and the source-selection boundary preserve their accepted contracts.

| Command or check | Result |
| --- | --- |
| `node --test tests/{weekly-editorial,weekly-intelligence-consolidation,weekly-intelligence-quality,beta-membership,discovery-weekly-owner-isolation,intelligence-workspace-ui}.test.ts` | 76 passed, zero failed or skipped. |
| `npm run lint` | Zero errors, three inherited warnings. |
| `node_modules/.bin/tsc --noEmit --pretty false -p "$fixture/app-tsconfig.json"` | Application TypeScript passed. |
| `node_modules/.bin/supabase --workdir "$fixture/fresh" db reset --local --no-seed` | Fresh **disposable** migration chain through the exact revised migration. |
| `BETA_ACCEPTANCE_CHROMIUM="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/beta05-weekly-acceptance.mjs "$fixture/fresh"` | Production build and build TypeScript passed. Desktop and mobile Chromium passed, including keyboard pagination, two metadata pages, deep-link reload, unavailable detail, reader parity, fallback, both handoffs and controlled schedule tests. |
| `psql -Xq -v ON_ERROR_STOP=1 < tests/support/beta05-weekly-db.sql` | Passed on the fresh stack and populated clone. The clone command adapted only its database-name precondition. |
| `psql -Xq -v ON_ERROR_STOP=1 < tests/support/beta04-qualification-correction-db.sql` | Passed on the populated clone with its expected ledger count advanced to 61. |
| `git diff --check` and `git diff --cached --check` | Passed. |

The browser fixture intercepted 14 search and seven Weekly model calls, plus two model calls from the explicit disposable Scan. Unexpected browser and application egress, actual provider dispatches and billable calls were all zero. The earlier full suite result of 4,456 passed, four opt-in skips and zero failures is accepted historical evidence. The current check reran the 76 affected tests. Standalone B4.3, the four opt-in checks, the inherited test TypeScript diagnostics and the tracked Scan Artifact failures remain BETA-06 items.

## M–O. Expected ledger, compatibility and remaining gates

After approval, the exact migration will bring active-local to **61 applied, zero pending**, with one record of the reviewed version. Inspect exact relation and authority changes against the verified baseline. Keep the active application on its existing release configuration through the migration and preservation check. Then return the separate reader-activation checkpoint before restarting into the new reader or adding synthetic content. The new reader requires the migrated RPCs. After migration the previous build cannot use retired Weekly claim, reservation or dispatch entry points. Keep scheduling, publication, paid dispatch, Scan execution and advanced Data Moat off throughout local integration. There is no new Weekly reader environment flag. Admission plus `weekly_intelligence_enabled` controls published reads.

The Monday UTC expressions remain `0 7 * * 1`, `0 9 * * 1` and `0 10 * * 1` for Bahia preparation at 04:00, publication at 06:00 and reconciliation at 07:00. A 180-second execution allowance and five-minute lease apply per invocation. Preparation and publication run separately. Hosting plan precision, configuration and actual delivery remain BETA-07 checks. The existing per-edition maximum is two SerpApi searches, eight excerpts of up to 420 characters, and two model calls of up to 12,000 estimated input tokens and 3,000 output tokens each. One call can be a structural replacement. Provider transport retries are zero. A period admits at most two fenced attempts, with any recovery blocked after a charge. Global and Weekly limits default closed. The accepted standard-price estimate remains USD 0.0192 per maximally charged edition plus up to two search credits, subject to live verification and approval. [Schedule and cost assumptions](./BETA05_WEEKLY_INTELLIGENCE.md#spending-envelope)

For BETA-07, keep the public admission gate closed until a real edition is generated using approved public sources and bounded spending, passes human review and is published. Prepare in an authorized Bahia Monday window with publication disabled. The operator reviews the ready edition using authorized operational access. If reviewed and approved, trigger the trusted publication path for that same period at or after the target. The one-period claim and transition guard prevent duplicate generation and publication. The current scheduler has no off-window preparation path. The first real edition, approved monetary ceiling and reconciliation, hosted Auth and schedule, and actual semantic editorial quality remain BETA-07 gates.

**Approval pending:** apply the reviewed file and digest in section A–D to the verified active-local database. Reader activation and clearly labeled local fixtures require their own checkpoint after migration and preservation verification.
