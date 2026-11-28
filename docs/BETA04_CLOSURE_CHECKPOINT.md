# BETA-04 migration approval checkpoint

This records the migration approval checkpoint at the 56-migration baseline. The operator subsequently approved the four migrations. The [activation checkpoint](./BETA04_ACTIVATION_CHECKPOINT.md) records the resulting ledger, post-migration checks and separate pending activation decision.

## Verified target

- Repository `OsaRete/saasscout-landing`, branch `codex/local-beta-readiness`, HEAD `090a2d88a4a59af4517532436abf1da8f412939b`. The index is empty. The existing Studio customization remains in `supabase/config.toml`.
- Docker project `saasscout-landing`, database `postgres` in `supabase_db_saasscout-landing`, PostgreSQL 17.12 on host port 54322, and API on port 54321. The application origin is `http://localhost:3000`.
- There are 56 applied migrations through `20261127180000_beta03_research_provenance.sql`. The four pending files are listed below in order. The baseline migration diff is empty. The expected result is 60 applied and zero pending.
- Open Free admission is on. The owner Validation endpoint returns 503 under the disabled capabilities. Provider dispatch, Weekly scheduling, Scan workflow, shared promotion, assisted persistence, dual-write and snapshot persistence/retrieval are off. The active provider reservation count is zero. Existing Knowledge Evolution diagnostics remain on.

## Migration review

The SHA-256 digests match the files used in the accepted fresh installation and populated upgrade. No migration was changed during closure.

| Order and exact filename | Schema, logic and permissions | Historical effect, execution risk and recovery |
| --- | --- | --- |
| 1. `20261128101721_beta04_survey_questionnaire_results.sql` | Adds the owner/plan index to survey submissions and a stable, invoker-rights results RPC. Execution is service-role only. Existing table grants and RLS policies remain in place. The RPC reads the exact questionnaire and linked submissions, with denominators and bounded answer pages. | The index build takes a write-blocking lock on the submission table. The active table is empty. Existing questionnaires, consent receipts and submissions are read in place. Earlier apps can continue using the prior reads, which lack version-isolated results. Keep Validation disabled during rollback or forward-fix. |
| 2. `20261128102117_beta04_founder_classification.sql` | Adds the service-only founder-classification RPC and replaces the existing interview transition function. It fixes source and authority server-side and appends a correction against the current classification. Interview transitions preserve notes when the input omits them. Existing RLS and promotion/snapshot grants remain in place. | No historical evidence rows change. Writes use the existing experiment-to-participant lock order, so competing writes may wait. The older application does not use the new classification gate and can bypass its checks. Keep the older artifact off and deploy the reviewed app before activation. |
| 3. `20261128102118_beta04_public_response_erasure.sql` | Replaces the survey history trigger function with a scoped deletion allowance and adds an invoker-rights erasure RPC restricted to `postgres`. Existing RLS policies and application role grants remain in place. Only a verified operator case uses the new path. It revokes the originating publication before erasing public Survey, Prototype, MVP or Commercial Intent feedback. | Migration execution does not erase any row. The operator command locks the publication before erasing the selected response, its survey answers or scoped prototype visit events. Unrelated responses, policies, questionnaires and qualified evidence stay in place. Earlier applications ignore the operator path. Contain by stopping new collection or revoking individual links. Keep the stronger erasure guard and review a forward-fix if necessary. |
| 4. `20261128103020_beta04_validation_write_budget.sql` | Adds a private per-owner counter table with an Auth foreign key and RLS enabled, without browser policies. Service-role permissions are scoped to SELECT, INSERT and UPDATE. The service-only invoker RPC admits 180 authoring/publishing commands per UTC hour. | Creates an empty table. The Auth foreign key briefly locks its parent, and the runtime counter serializes concurrent writes for a single owner. Earlier app versions do not call the budget RPC. Keep owner authoring off on earlier artifacts. |

The migrations do not introduce a consent backfill, rewrite historical research provenance, or change BETA-01 shared catalogs, BETA-02 release-table authority, B3.1 promotion, B4.2 snapshots or B4.3 trusted readers. Consent and public ingress retain their existing contracts. The receipt correction uses existing request keys and introduces no fifth migration.

```text
5d7e4c81892dc2f38a3eb8728de84c30caa8f15cb4d360daa7b82bff42d76264  20261128101721
59349bb014901c11d3bfc8879f4f1bd4005f78d3927802163bd5c03b3105557c  20261128102117
1c1445e76f1ccdc0b819deb8e1199c2d5777dcd40b0626816f701d76be0f1496  20261128102118
2c92478b7bc7da13dcbac80654517140775abc72b38512375a8f95bb3b603683  20261128103020
```

## Participant support and removal

- **New Survey, Prototype, MVP and Commercial Intent submissions.** The browser generates a 256-bit secret. A scoped digest is stored in the existing request-key field. The receipt includes the method and publication hash and is displayed on the successful confirmation. The submission request, public responses, database, analytics and model prompts do not receive the receipt or its secret. Save it privately. Uncertain retries reuse the original key. An acknowledgment for an existing prototype visitor response issues a receipt only when its request key matches the originally accepted response.
- **Receiver and authority.** Participants use the private SaaSScout support contact shown on the policy page. Staff must confirm the requested action and use the receipt to verify the exact method, publication and response. The operator verifies the case separately and uses a trusted database operator session. Treat the receipt as a bearer secret. Keep it out of issue trackers, URLs, analytics, shell arguments and ordinary logs. Store minimal case metadata separately from the credential and response.
- **Waitlist and known-contact records.** Verify control of the exact collected mailbox via an expiring, one-time challenge sent only as part of a private support case. Match the verified normalized email to the selected study or publication and request disambiguation where needed. A creator who receives a request forwards it through the private support process. An email string, name, timestamp, study ID or submission ID alone grants no participant authority. Waitlist removal uses the verified study owner and the existing owner action. Revoke the affected public link before removal to stop an old-link replay. Existing MVP/commercial contact removal can erase only the email when the verified participant wishes to retain the response.
- **Missing receipt or legacy anonymous responses.** Ask for non-sensitive context to narrow the search. Match only when there is independently verifiable evidence that binds the requester to one response, such as control of the exact collected mailbox and an unambiguous study match. Otherwise make no disclosure or mutation. Tell the requester what could be verified and that the record could not be safely identified. Do not ask for government identification or new personal details just to distinguish anonymous answers.
- **Access and correction.** Share only the matched response through the same verified private channel after operator review. Public response history is immutable. A verified participant can request withdrawal of the original and submit a corrected response under a new open link. Where the exact flags and publication are available, the operator can arrange that new submission with fresh consent. Closing or erasing a response does not imply consent for a replacement.
- **Interviews and qualified evidence.** A founder-recorded participant is managed in private support with a separately verified match. Use the existing participant withdrawal path. B4.3 records the restriction and removes the contribution from trusted current consumption. Restricted interview history remains owner-scoped. Escalate an identified private-note or attested-content erasure request before making any promise about what is retained. The public receipt procedure does not alter historical observations or existing attestations.
- **Current results and backups.** Verified public response removal invalidates the original link, removes the response and applicable child rows, and excludes it from the next no-store results read. An already-open results panel can be refreshed. The existing AI interpretation and shared-consumption gates remain off. Track completed erasures by internal record reference so an authorized restoration can replay them before service resumes. The release sets no new retention period.

In zsh, an operator can pass the receipt without exposing it in arguments or shell history. Run this only after the migrated target has been independently verified. Use `locate` first, confirm the case privately, then use `erase` only for an approved erasure.

```zsh
read -rs 'participant_receipt?Private participant receipt: '
printf '%s' "$participant_receipt" |
  node scripts/beta04-participant-receipt.mjs locate active-local
unset participant_receipt
```

## Preservation and recovery

- A consistent PostgreSQL custom dump and the database roles archive were streamed directly into encrypted files. The operator-owned backup directory sits outside Git under `~/Library/Application Support/SaaSScout/`. The directory uses mode 0700, and the encrypted files and recovery key use mode 0600. Ciphertext checksum verification passed. The key and recovery artifacts stay private.
- Restored both archives into the same PostgreSQL 17.12 image with no Docker network or host ports and a temporary data directory. The role recovery must bootstrap as `supabase_admin` to preserve the original built-in-role grant authority. Restore verified 56 ledger rows. There was an exact SHA-256/count match across 74 relations. Existing Auth users (2), profiles (2), identities (2) and sessions (17) were preserved. Scan, Discovery, saved opportunity, Validation response and qualified-evidence tables had zero rows in this baseline. Historical populated-upgrade behavior was verified separately using synthetic data.
- After approval, drain the active app's traffic and rerun the preserved read-only checks immediately before migration. Refresh the recoverable backup if data changed since the checkpoint. Compare the existing application and Auth relations after migration, excluding the expected ledger changes and the newly created empty budget table. Verify grants and the active flags independently. The protected backup directory contains the preservation SQL and comparisons.
- Use the four pending files in the approved order and retain all 56 historical migrations. If any migration fails or preservation differs unexpectedly, stop at the applied ledger and keep Validation off. Diagnose affected objects and prefer an authorized forward-fix. Any backup recovery is a separately authorized operation, using the verified restore procedure and pre-migration configuration. Keep BETA-01 quarantine enforced, and replay approved erasures before reopening access. The existing database volume remains untouched by this checkpoint.

## Activation dependencies after migration

The reviewed app must be serving the requests before any Validation flags are enabled. No database restart is required for the migrations or the application flags. Restart the application only when loading the approved settings. The private foundation uses `VALIDATION_PRIVATE_MODE=INTERVIEWS_AND_SURVEYS`. The other private and public method flags, cookie secrets, public origin, safeguards and containment steps are listed in section Q of the acceptance runbook. A public flag can be disabled independently while leaving private reads and operator removal available. Revocation remains the per-publication database containment action.

Private receipts require browser Web Crypto on localhost or HTTPS. Mailpit, disposable flags and deterministic mocks are acceptance tools and do not enable the application capabilities. The receipt script does not accept a hosted target. BETA-07 must verify the actual hosted Auth, public origin and forwarded headers, private support channel, role authority, legal/retention arrangements and explicit provider billing reconciliation before public collection.

## Test evidence at the checkpoint

The receipt changes were tested against the exact four-migration disposable stack. All six methods remain in the same application capability policy. Accepted interview, Survey, owner isolation, Free entitlement, spend and kill-switch scenarios were reused or rerun as noted below.

| Check | Result |
| --- | --- |
| Full Node suite | `npm test` reported 4,456 tests, 4,452 passed, four opt-in skips and zero failures. |
| Desktop and responsive assertions | The desktop test still verifies all labels and exactly three display modes. Its root-layout assertion now requires the actual admission wrapper. The responsive tests check session grouping and question/classification association. Chromium also verifies exactly one corrected observation and its correction at mobile and desktop widths, with no document overflow. |
| Latest disposable Chromium and build | Eight scenarios passed against the production build on the 60-migration disposable target. Those scenarios covered all six methods, interview history, survey versions and denominators, real Auth, two-founder isolation, Free admission, public consent, closure, no-store results, the five public kill switches and correct removal. Presented raw request IDs and unrelated receipts were refused. Valid receipts erased only their target. Prototype acknowledgment of a different retry key issued no replacement receipt. |
| B3.1 | The tested migration bytes and qualification code are unchanged. Reused eight independent-connection concurrency passes and 12 valid attestations from the accepted run. |
| B4.2 | The full PostgreSQL/PostgREST runner passed after isolating CLI 2.118.0 outside the repository and pointing a disposable copy at ports 57321/57322. The port adapter preserves the SQL and HTTP assertions. The packaged CLI remains 2.109.1. |
| B4.3 | The pinned CLI starts a disposable local stack. Docker Desktop supplies wildcard IPv4/IPv6 host bindings even with the requested loopback network option. After normalizing the macOS temporary-directory path, the unchanged assertions correctly stopped at the Docker identity gate before test SQL. The isolation checks were retained. |
| B4.3 affected contract | The targeted real-PostgreSQL check passed. Under the service role, a BETA-04 correction and an interview withdrawal appended the expected restrictions. The original attestation remained byte-for-byte equivalent, the complete trusted read returned no observations, and browser/service/authenticator roles lacked read access to the private trust state. This and the full B4.2 suite verify the security contracts touched by these migrations. The broader standalone B4.3 suite remains BETA-06 work on a supported loopback-bound runner. |
| Application checks | The scoped application TypeScript check and normal production Next build passed. ESLint passed with three inherited warnings. The whole-repository TypeScript check still reports 164 inherited test-file diagnostics. `git diff --check` and `git diff --cached --check` passed. |
| Provider controls | Zero billable calls, zero active reservations and an empty disposable application egress log. |

Commands run from the repository unless marked otherwise:

```sh
node_modules/.bin/supabase migration list --local
npm test
npm run lint
node_modules/.bin/tsc --noEmit -p "$fixture/app-tsconfig.json"
node_modules/.bin/tsc --noEmit --incremental false
git diff --check
git diff --cached --check

# A clean disposable source copy, with the known loopback Supabase target.
BETA_ACCEPTANCE_CHROMIUM='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
  node scripts/beta04-browser.mjs "$fixture/db"

# After independently verifying the B4.2 disposable stack and its pinned CLI.
PATH="$fixture/b42-bin:$PATH" VALIDATION_B42_DISPOSABLE=1 \
  VALIDATION_SUPABASE_CLI="$fixture/b42-bin/supabase" npm run test:validation-b42-db

# On the verified synthetic B4.2 disposable database only.
docker exec -i supabase_db_beta04-clean psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1 \
  < tests/support/beta04-qualification-correction-db.sql

# The exact preflight, with approved disposable manifest, network ID and
# ports in VALIDATION_B43_* and CLI 2.118.0 in VALIDATION_SUPABASE_CLI.
node scripts/validation-b43-db.ts --preflight-only
```

## Migration approval record

The operator approved application of the four digest-matched migrations to the verified active-local database on port 54322, with Validation remaining disabled. Activation, active-local browser acceptance and consolidation follow the separate activation decision.
