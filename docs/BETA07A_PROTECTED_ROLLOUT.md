# SaaSScout Open Beta protected rollout

BETA-07.1 credential recovery, BETA-07.2 commercial AI acceptance, BETA-07.3 final local product acceptance and BETA-07.4 production recovery acceptance are complete. The owner retains the private product acceptance, recovery verification and artifact custody records. The release branch and exact CI results are tracked in [draft PR #261](https://github.com/OsaRete/saasscout-landing/pull/261).

## Accepted application scope

- Discovery uses workflow-specific sources and prioritizes operational friction. Canonical URLs, excerpt deduplication, independent evidence groups and contextual or contradicting sources support grounded opportunities and abstention. Founders can carry evidence into Scan and private Validation.
- Scan uses GPT-5.4 for the problem and solution stages. Strict structured outputs and exact ingested evidence identifiers preserve provenance and uncertainty. Results, Reports, PDF export, Saved Ideas and History remain available. Evidence Alignment excludes the originating Scan and equivalent evidence.
- Weekly Intelligence limits acquisition to approved hosts and editorial beats. Direct official HTML and PDF evidence retains publication times, fingerprints and excerpt locations. Editorial review, withholding and independent source groups control published projections and both opportunity handoffs.
- Validation keeps all six methods under founder ownership and preserves consent, revocation, qualified human-evidence authority and immutable snapshots. AI hypotheses require human evidence before qualification.
- Fresh-founder authentication, profile persistence, three monthly Scan and three monthly Discovery Free Beta admissions under UTC accounting, and the consented Contact a Professional draft flow carry forward. Provider admission, reservation, receipt and settlement controls retain SerpApi archive reconciliation and OpenRouter generation IDs. Uncertain dispatches retain their accounting state for reconciliation.

## Accepted migration checkpoint

Production held 53 migrations at the BETA-07.4 checkpoint. The isolated rehearsal applied the following eight in order, reaching 61 with zero pending. Compare filenames and SHA-256 values in the reviewed release tree and the proposed rollout tree before authorizing hosted SQL.

| Migration | SHA-256 |
| --- | --- |
| `20261127111139_beta01_shared_intelligence_quarantine.sql` | `ed94e9eeb3442b487b53f82560a490db32a98d52089fff4e43acd63f3d8a78c6` |
| `20261127155247_beta02_release_gate_owner_only.sql` | `607a3caa0bc400249e5d1fa807ac081d989adae1aeb28a00e61aef005f3524d9` |
| `20261127180000_beta03_research_provenance.sql` | `d4b50ea18eb3eb472c87beb8301e4b5d9a922cf098e00b04fe4d5cfc267ba820` |
| `20261128101721_beta04_survey_questionnaire_results.sql` | `5d7e4c81892dc2f38a3eb8728de84c30caa8f15cb4d360daa7b82bff42d76264` |
| `20261128102117_beta04_founder_classification.sql` | `59349bb014901c11d3bfc8879f4f1bd4005f78d3927802163bd5c03b3105557c` |
| `20261128102118_beta04_public_response_erasure.sql` | `1c1445e76f1ccdc0b819deb8e1199c2d5777dcd40b0626816f701d76be0f1496` |
| `20261128103020_beta04_validation_write_budget.sql` | `2c92478b7bc7da13dcbac80654517140775abc72b38512375a8f95bb3b603683` |
| `20261128170349_beta05_central_weekly_editorial.sql` | `e44dfe0a36e75d4cda7534e64f822c70f0246dc9906877b8052ea93207840667` |

The first migration quarantines legacy shared intelligence. The final migration retires the legacy Weekly claim and dispatch paths and creates the editorial reader and edition-owned provider contracts. Keep legacy traffic and scheduling contained before either migration. The batch also tightens release-row authority, adds nullable research provenance and preserves founder-owned Validation and immutable evidence. Existing production is a poor rollback target after the batch because its legacy endpoints refer to quarantined or retired contracts.

## BETA-07.4 production recovery and migration rehearsal

Accepted December 5, 2026, America/Bahia. The managed physical recovery point was recorded at 08:20:18. The verified encrypted logical archive was captured at 12:02:07 over Direct PostgreSQL with hostname-verified TLS. Authenticated decryption and SHA-256 verification passed. The dedicated temporary export role was removed and a connection using the former credential was rejected. PostgreSQL role password verifiers were excluded from collection.

The offline, populated restore matched 128 relation fingerprints and 98 RLS policies. Seven private Storage objects, totaling 30,739 bytes, matched their archived checksums and restored metadata. The exact 53-to-61 migration rehearsal preserved 127 existing relation fingerprints outside the ledger. Auth links, owner visibility, cross-founder denial, Validation authority, immutable snapshot guards, admission and dispatch controls passed. The production ledger remained at 53 migrations.

The logical recovery scope includes the application and required managed-schema data, Storage metadata, role metadata and database access policies. The separate object archive covers its recorded capture point. Managed physical restoration and a hosted Storage re-upload were outside this rehearsal. Managed Auth, API, network and scheduling settings, PostgreSQL login credentials, managed service secrets and any Vault key material require their separate recovery procedures.

### Recovery-point refresh

Immediately before cutover, confirm the 53-version ledger and closed controls, refresh the managed backup listing, and capture one fresh authenticated encrypted logical snapshot using the approved short-lived export access procedure. Verify the archive and manifest with the separately held recovery key. Remove the export credential and verify reconnection is denied. Reconcile intervening writes and erasures plus Storage object identities, versions, sizes and checksums. Transfer only new or changed payloads as authorized. Keep the operator's artifact inventory and custody details in the private recovery record. Resolve any scope, ledger, or hash drift before applying hosted migrations.

## BETA-07.6 protected rollout order

1. Obtain owner approval for the maintenance window, exact configuration changes, merge, protected staging, recovery refresh, the eight-migration batch and protected promotion. Confirm Vercel plan eligibility and authorized access to the private recovery material and protected application.
2. Verify All Deployments authentication, no legacy bypasses, the Git build hold, manual domain assignment and suspended project cron. Keep public admission, database provider spending, Scan execution, Weekly generation and Weekly publication closed. Verify production-only server credentials and canonical origin privately. Keep paid-provider keys out of the protected build, Preview held without production backend access, and advanced snapshot writes and retrieval disabled. Reconcile Supabase Auth Site URL and approved exact callbacks after checking consumers and outstanding links. Preserve canonical routing.
3. Merge the reviewed draft PR through the approved merge process, preserving accepted history. Verify that the resulting tree matches the accepted candidate. Stage that clean tree in Vercel with production scope and without assigning production domains. Verify artifact provenance, protection, configuration and unchanged live routing.
4. Refresh and verify the recovery point. Recheck quiescence and lock readiness, then apply only the approved migration batch. Check the 61-version ledger, production access boundaries, immutable Validation evidence, Weekly lifecycle and disabled execution controls before accepting the staged application.
5. Promote only that verified protected artifact after separate owner approval. Retain closed admission, paid dispatch and Weekly publication. Treat any later activation as a separate decision. If verification fails after DDL, keep traffic protected and reconcile the actual ledger for a reviewed forward recovery before considering a compatible rollback.

[Open Beta acceptance gates](./OPEN_FREE_BETA.md#beta-07-production-acceptance-and-public-admission) · [Weekly hosted transition](./BETA05_WEEKLY_INTELLIGENCE.md#hosted-transition-and-live-evaluation)
