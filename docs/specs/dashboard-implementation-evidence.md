# Useful dashboard implementation evidence

This records implementation checks for spec #40. It is not production cutover approval. The current dashboard remains available while replacement capabilities are verified.

## Shared targets, overview and imports — 23 October 2026

The integration branch contains authenticated versioned Rebalancing Targets, a canonical-data overview and durable CSV upload processing. Uploads run through the existing Python ingestion/calculation boundary in a hosted Actions job; they do not introduce a second browser ledger.

Local baseline checks passed: 76 Python tests, 155 frontend tests, 19 hosted tests, frontend production build and hosted typecheck. Following the first integration batch, 78 Python tests and 30 hosted tests passed, with hosted typecheck and the pinned Wrangler dry-run build. Hosted tests and typecheck now run in CI.

Hidden Chrome checks used an explicitly synthetic local HTTP fixture at exact 390px and 1440px viewports. Both rendered the canonical EUR1,100 holdings value, EUR1,005 contribution and EUR95 net gain without horizontal overflow. A failed reread kept the last accepted generation and displayed a warning. An edit based on an old targets version was rejected, retained the draft and offered reload; reload displayed the other device's version. The phone header was adjusted after screenshot inspection to keep the brand and sign-out control readable.

These browser checks verify visible behavior against controlled responses. They do not establish deployed database concurrency, authentication, network latency or Cloudflare CPU usage. Previous real Google sign-in and Worker-to-Neon Snapshot evidence remains documented in [hosted deployment](hosted-snapshot-deployment.md).

## Latest local checks

The verified implementation now includes daily history and supported returns, current valuation refresh, ETF exposure availability, fee-aware ETF/crypto contribution previews, rolling crypto market suggestions and durable accepted Crypto Plans. Review corrections preserve exact execution identities, reconcile corroborating AutoFX charges, reduce persisted history payloads and distinguish financial settings from Rebalancing Targets versions. See [prefix review corrections](prefix-review-corrections.md) and [accepted plans](../accepted-crypto-plans.md).

After integrating accepted plans, 124 Python tests and 82 hosted tests passed, with hosted typecheck, the frontend production build and the Worker dry-run build. The latest previously pushed main batch passed remote CI. Repeat synthetic Chrome checks at 390px and 1440px passed navigation bounds, empty personal plan defaults, disabled acceptance before review, target-conflict recovery and retention of the previous accepted Snapshot after a failed read.

An isolated local PostgreSQL engine executed the actual accepted-plan function successfully: identical retries return the original result, operation reuse and stale versions conflict, existing plans require replacement, and BTC acceptance leaves ETH unchanged. The SQL checks reproduced and corrected a valuation-publication operator-precedence defect. Two permanent PostgreSQL regressions now cover publication guards, immutable ledger facts, plan acceptance and restricted Worker permissions, and run in CI using a development-only dependency. These checks use synthetic records and one connection; they do not demonstrate Neon concurrency.

Reached-stage review now consumes canonical bounded cost projections and separately reviewed sale-fee evidence. An independent review found a quantity-rounding counterexample; producer and consumer now reject unsupported precision rather than mislabel profit. The supported range and error bound are documented in [reached stages](reached-crypto-stages.md). Following integration, 132 Python tests, 90 hosted tests and two actual SQL regressions passed, with typecheck and the Worker dry-run build. Synthetic Chrome checks at both viewports displayed the first two stages reached by EUR118,000, current-price proceeds, and a rounding-boundary result labelled profit unverified without horizontal overflow. Earlier fee expiry clears current review prompts without changing accepted plans; this is covered by a controlled-clock workflow test.

Reviewed Crypto Plan replacements retain old plan/stage identities and all report/allocation history. Pending remainders must be resolved first; explicit cancellation records the original report and reason without releasing matched execution capacity. Replacement checks the Snapshot, plan and shared execution versions under the same locking order as matching. A synthetic PostgreSQL regression covers partial execution, reduced holdings, pending rejection, cancellation retry/audit, stale execution conflicts, replacement retries and independent ETH state. Following execution reconciliation integration, 99 hosted tests and five actual PostgreSQL regressions passed, with hosted typecheck and the frontend production build. Browser workflow tests verify explicit replacement review and reason-based cancellation. These are local synthetic checks; live concurrency and private correction/reversal reconciliation remain release gates. See [Crypto Plan replacements](../crypto-plan-replacements.md).

## Final combined local verification — 28 October 2026

The combined integration passed 141 Python tests, 99 hosted tests, 156 frontend tests and five actual PostgreSQL regressions, plus typechecks, the frontend production build and the pinned Worker dry-run build. Synthetic hidden Chrome checks at 390px and 1440px verified sale reports, partial execution matching and the actual allocation receipt without horizontal overflow. Standards review reported zero findings through `eb86fc5`; specification review reported zero findings through `fa84eb3`.

These results establish local behavior with synthetic records. They do not establish live integration, measured production concurrency/latency, private financial reconciliation, deployment or cutover. Follow the [private reconciliation and recovery runbook](private-reconciliation-and-recovery.md) before satisfying the remaining release gates.

## Authorized synthetic staging verification — 28 October 2026

Following explicit owner authorization, the reviewed schemas and least-privilege Worker grants were applied atomically to the existing isolated synthetic staging database. A new canonical synthetic generation was published and the current Worker deployed. The previous generation, original Google owner binding/session and empty legacy tables were preserved. Preview URLs remain disabled. No private production records or existing Pages deployment were changed.

Live authenticated Worker-to-Neon checks verified exact generation/decimal/null reads, protected assets, expired/unknown session rejection and logout revocation. Two independent temporary owner sessions raced shared target writes: one succeeded, the stale write conflicted, and an identical retry returned its original result. Cross-origin writes were rejected. The Worker cannot directly mutate protected Snapshot/plan/allocation records or read raw CSV bytes. Missing quote mappings retained the previous complete generation; contribution requests with stale target versions conflicted. Snapshot request samples took 198–407ms end to end; these are ordinary reads, not isolated cold-start or mobile-network measurements.

An explicitly invented 365-day crypto series and canonical synthetic CSV records exercised the deployed acceptance, pending reporting, partial matching, cancellation and replacement interfaces across both sessions. The partial match produced EUR18.50 actual gain for 0.2 units against independently checked fee-inclusive cost; retries did not consume more quantity. Cancellation retained matched capacity and its audit reason. Replacement preserved the old plan and global consumed units while ETH remained unchanged. Probe configuration, plans and sessions were removed afterward and the original accepted synthetic generation restored. Immutable synthetic probe generations remain retained. This verifies staged application behavior; it does not validate real broker rules, historical provider coverage or private execution reconciliation.

The four pre-migration hosted tables were exported privately outside the repository, restored exactly into a disposable schema in the same approved database, and compared before rolling back the rehearsal schema. The accepted generation remained unchanged. This proves that export's round trip, not full post-migration database recovery.

The rehearsal reproduced a canonical calculation defect when valid imports mixed minute, second and fractional-second timestamps. A regression first failed at the public import-to-calculation boundary; cutoff filtering, chronological sorting and baseline checks now parse each timestamp's precision consistently. All 142 backend tests passed after the fix. The deployed Worker has no Python ledger runtime to redeploy for this correction.

Cloudflare's sampled aggregate metrics recorded 92 invocations with zero runtime errors. This small rehearsal does not establish sustained free-tier CPU/resource fit; retain the [resource limits](https://developers.cloudflare.com/workers/platform/limits/) and [CPU rollover](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/#cpu-time-per-execution) caveats when assessing the complete workload. Private imports remain disabled until the publisher job and its configuration are verified. No production cutover is claimed.

## Import, recovery and provider follow-up — 28 October 2026

The deployed dashboard passed hidden Chrome checks with independent sessions at 390px and 1440px: canonical overview values fit, a stale target edit displayed conflict recovery without losing its draft, reload recovered the shared version, and both coin forms retained empty personal core/stage defaults. Temporary browser sessions were revoked afterward. Together with the earlier live retry/version checks, this completes the shared-target behavior in #46.

The actual Python import publisher passed an isolated Neon staging rehearsal using invented records. Failed imports and retries retained the previous generation; identical uploads reused a completed job; overlapping source files preserved EUR1005 fee-inclusive acquisition cost, EUR1100 observed value and EUR95 gain. Missing historical observations remained explicitly unavailable. The disposable schema was removed and the public staging pointer stayed unchanged. A dedicated manual Actions workflow uses environment-scoped staging credentials and leaves private-import feature flags disabled.

Actual public CoinGecko requests supplied the required 365 completed UTC observations for BTC and ETH, and both series passed through the deployed authenticated suggestion interface with 90-day context. The verified window was 28 October 2025 through 27 October 2026. These anonymous probes do not establish the documented authenticated Demo contract or account quota; no paid provider was introduced. The official iShares CSV adapter also parsed 398 rows dated 27 October 2026, retaining its reported 99.97% partial coverage, unknown stable identifiers and unavailable exact cross-provider overlap. Synthetic regressions verify those limitations and source/transport validation; this is not a private broker mapping.

The full-database recovery package is manual and staging-only. It captures a consistent `pg_dump` plus private data/schema/grant fingerprints, restores into a newly owned empty database on the same staging branch, and checks rollback and immutability on the restored copy. Unexpected application schemas and unsupported relations fail before export. Both staging CLIs reject libpq URI/ambient destination overrides before any connection. Review reproduced that destination defect before repair; both review axes now report it resolved. Hosted recovery execution remains pending until the manual job runs; its temporary archive is not a retained durable backup.

Combined local verification passed 173 Python tests, 99 hosted tests and five PostgreSQL regressions, hosted typecheck, frontend production build and the pinned Worker dry-run build. The unused Auth, Functions, Object Storage, AI Gateway and Realtime skill directories were archived outside `.agents/skills`; all 20 files retained their original hashes. The overview and database guides remain discoverable.

The [manual hosted import rehearsal](https://github.com/Jazenn/DEGIRO/actions/runs/40750605517) and [CI](https://github.com/Jazenn/DEGIRO/actions/runs/40750567734) passed on `da1d916`. Ticket #46 is closed with its live target evidence. The first full-recovery job stopped at the missing PostgreSQL client prerequisite before connecting to the database; the workflow now installs missing major-17 clients from the official signed package source and verifies both versions before using staging secrets. A separate authenticated staging crypto job is prepared with a default-off daily schedule; it requires a Demo key and preserves each coin's previous series independently if its new completed-day window is incomplete. No production flags or secrets were changed.

Deployed current-price testing exposed Binance HTTP 403 despite successful local requests. The reviewed fix adds explicit Kraken EUR reference mappings without fallback or private identity assumptions. With temporary invented holdings, the deployed refresh completed in 518ms, published one coherent generation equal to the canonical calculator's cash/value/gain results, preserved record versions and reused the short cache on reread. The prior synthetic generation and empty mapping configuration were restored afterward. The additive migration preserves existing mappings and grants. See [current crypto quote sources](current-crypto-quote-sources.md). The updated Worker passed 104 hosted tests, six PostgreSQL regressions, typecheck and its dry-run build; both review axes found no remaining source-adapter defects.

The [hosted application recovery rehearsal](https://github.com/Jazenn/DEGIRO/actions/runs/40761113963) passed on `cad7f3e` in 68.13 seconds. Its complete private archive restored all 29 public application tables with matching data, schema, explicit grants and application-owned defaults. Effective Worker privileges, pointer rollback and immutable-generation rejection passed on the restored copy. Only the two catalog-verified provider-owned default-privilege entries (nine grants) were excluded from replay because the publisher cannot assume `cloud_admin`; they remained in the archive. The result explicitly reports `full_platform_metadata_equal=false`. Permission comparison expands implicit defaults and preserves grantor, grantee, privilege and grant option, including column privileges; it does not discard real grant differences. The owned restore database and private runner archive were cleaned up. This proves application recovery for that synthetic capture, not a retained durable backup, a platform metadata clone, private reconciliation or production cutover.

Final local backend verification passed 195 tests. The independent reviews found no remaining defects in the implemented fixes. Operational scratch, disposable worktrees, browser captures and pytest caches are now ignored to prevent accidental publication. The dedicated daily crypto job remains off pending authenticated Demo-key verification. Actual portfolio-derived Yahoo price requests remain pending destination-specific owner authorization; the prepared identity/source notes are private outside the repository.

The [authenticated Demo-key history job](https://github.com/Jazenn/DEGIRO/actions/runs/40876151180)
passed on 29 October 2026. Both coins published 365 completed days; deployed
authenticated Worker reads returned ready with no missing days and 90 context
days for 29 October 2025 through 28 October 2026. The environment-scoped key was
never logged or committed, and the temporary session was removed. Daily scheduling
remains off because the temporary staging branch expires on 30 October at 10:32
UTC. This verifies keyed hosted publication and durable reads, while sustained
quota, private coverage and full-workload resource checks remain open.

## Continued staging and source checks — 29 October 2026

The complete deployed import API, queue, canonical publisher and status round trip
passed with invented records in an owned temporary database on the approved
staging branch. Owner authorization and same-origin checks passed; failed uploads
and explicit retries retained the accepted generation. Identical uploads reused
their completed identity, and overlapping files preserved the independent
EUR1,005 cost / EUR1,100 value / EUR95 gain example. History status remained
separately unavailable. The original Worker bindings, routes and synthetic source
pointer were restored and imports again returned `imports_not_configured`.
The owned temporary database was removed after its pooled connection expired,
without forcing a disconnect.
This does not prove browser file selection or unattended private publishing.

Destination-specific owner consent enabled private current/daily-history source
probes. The checked EUR sources responded, but internal missing closes and
calendar/corporate-action conventions still need classification. A source
inventory omission was corrected privately; absence of an ISIN does not establish
absence of an Asset. No private identities, rows or prices are published here.
Limited local source checks matched the statement's latest cash balance and net
execution quantities, including closed Assets. This is not full matched-cutoff
cost, price, income and gain reconciliation.

A subsequent independent private raw-source FIFO/classification review matched
all 163 current-cutoff comparison fields exactly under the canonical Decimal40
operation policy, including cash, quantities, fee-inclusive costs, realized and
held results, recorded charges and the equity bridge. The reference was built
from source records, not copied from the canonical output; observed quotes and
their provenance were shared inputs. An exact-rational diagnostic is retained
privately and explains finite-operation rounding separately, without a tolerance
being applied to the accepted comparison. This is one local current-cutoff
accounting comparison, not historical-return coverage or production cutover.
Three representative completed-sale cutoffs also passed 66 independently checked
known-accounting fields. Historical market values and total gains at those
cutoffs remained unavailable because the required observed prices were absent.

The owner explicitly chose Europe/Amsterdam as the fallback timestamp convention.
It remains an owner assumption, with separate persisted and visible provenance;
it is not broker verification. Missing recorded times and ambiguous/nonexistent
DST wall times remain rejected. This supersedes the earlier pending timing
decision without asserting new source evidence.

Deployed synthetic execution checks verified that owner-assumed timing survives
independent execution reads and newly retained actual-gain receipts. A live
correction after plan replacement exposed a query that only checked allocations
from the current plan. The reviewed fix checks all consumed executions for the
same coin and Asset. Repeating the deployed workflow passed both corrected facts
and reversal after replacement: reconciliation is required and original receipts
and consumed capacity remain. The SQL regression separately verifies independence
from unrelated Assets. The
original synthetic generation, actual public market series, empty plans and
temporary sessions were restored; immutable synthetic probe generations remain.

Cloudflare's existing 24-hour aggregate reported 230 successful synthetic staging
invocations with no reported execution errors; CPU p50 was 3.466ms and p99
41.307ms. A bounded filtered trace then measured crypto-level request CPU at
9–36ms, Snapshot reads at 2–5ms and one target read at 11ms. The
[free-tier CPU allowance](https://developers.cloudflare.com/workers/platform/limits/)
is 10ms per HTTP request, so aggregate success is not sufficient free-tier-fit
evidence. Measurements use local-network synthetic traffic, not controlled cold
starts, a mobile network or the full private workload.

### Completed current/history separation (#51)

The same invented two-year workload reproduced 39–41ms of deployed Snapshot-read
CPU with a 2.08MB complete generation. Current reads and bounded revaluation now
project finalized history out inside Postgres. The valuation publisher preserves
the original history server-side under the existing generation/settings checks
and rejects a client-supplied history change. An owner-only, generation-pinned
history interface separately returns every selected chart point and matching
attribution/return summary; seven-day audit pages retain original sources and
flow-weight details. Performance loads on demand and retains the prior displayed
period on failure. Return-opening validation and the evidenced first-funded
exception are preserved.

Repeating the deployed workload returned 28,406-byte Snapshots at 3–6ms CPU and
148–364ms end to end. The complete selected all-time chart response was 44,283
bytes; an audit page was 9,510 bytes. All sampled reads succeeded and the original
synthetic generation/session state was restored. Historical reads sampled 8–10ms
CPU, with one audit page at 13ms. Crypto-level reads still showed higher CPU
variation; sustained overall free-tier fit remains a release gate in #60. An
additional public-series cache experiment did not reliably improve deployed
results and was reverted. No extra cache remains in the implementation.

Verification passed 221 backend tests, 111 hosted tests, 11 actual SQL regressions,
typecheck and both builds. Independent review findings were fixed and rechecked.
Feature tickets #47, #48, #55, #58 and #59 were closed against their own acceptance
criteria; private release and cutover remain separate from those closures.

## Spec #40 local pre-cutover verification — 7 December 2026

Additional local/pre-cutover checks for Spec #40 tickets #50, #56, #57 and #60 passed against synthetic inputs before any live production cutover:

- **#50 (Portfolio history & return sequences)**: Unsupported full-withdrawal/refunding zero-capital boundaries retain separate `supported_sequences` without linking across zero capital, `validHistory` enforces period/sequence/timestamp contracts, the Performance UI distinguishes `Current intraday EUR cutoff` from `Finalized percentage cutoff`, and controlled-clock workflow regressions cover expiry/boundary handling.
- **#56 (Accepted Crypto Plans)**: `hosted/public/crypto-plan.js` uses exact `BigInt` decimal-string comparison (`parseScaledDecimal`/`formatScaledDifference`) to flag differences from suggested levels without altering accepted plans; expanded regressions cover independent BTC/ETH empty defaults, level drift, new purchases, conflict/reload recovery, decimal proportions summing to 100%, and PGlite SQL constraint rejection (`hosted/sql-regression.mjs`).
- **#57 (Reached Crypto Stages)**: Stage review displays explicit sale fees and spread allowance plus `proceeds_destination` ETF contribution guidance, enforces the exact five-minute quote-freshness boundary and multi-lot FIFO consumption (`hosted/crypto-stage-review.test.ts`), and executes the stage-review MVCC query in PGlite under least-privilege `SELECT`-only Worker privileges (`hosted/sql-regression.mjs`).
- **#60 (Pre-cutover security audit & route hardening)**: Route/origin/asset security audit hardened `hosted/application.ts` and `hosted/import-store.ts`: `sameOrigin` (`403 origin_rejected`) is enforced before `IMPORTS_ENABLED` checks on `/api/imports` and `/api/imports/:id/retry` mutations, and `isReservedPath` safely decodes/normalizes paths so case-variant, multi-slash, percent-encoded, or dot-segment `/api` and `/auth` paths return `404` (`Cache-Control: private, no-store`) instead of falling through to `ASSETS.fetch`. Expanded regressions in `hosted/application.test.ts` and `hosted/worker.test.ts` cover every protected `/api/*` read/write route, `/auth/logout`, and static assets across unauthenticated, expired, revoked, non-owner, tampered, and cross-origin/missing-origin requests, plus a scan of all 14 `hosted/public/` asset files confirming zero privileged connection strings, credentials, tokens, or server-only env variable names. The legacy dashboard under `src/` remains intact.

Combined pre-cutover verification passed cleanly in this checkout:

- `python -m pytest`: 226 passed, 2 skipped (228 collected; the 2 existing environment-dependent skips in `test_backend_ingestion.py` and `test_end_to_end_audit.py`).
- Legacy frontend `vitest run` (`src/`): 19 files, 156 passed.
- Hosted `vitest run --config hosted/vitest.config.ts`: 28 files, 137 passed.
- Hosted SQL regressions (`node --test hosted/sql-regression.mjs hosted/crypto-execution-sql.test.mjs hosted/crypto-replacement-sql.test.mjs` + `vitest run --config hosted/vitest-sql.config.ts`): 9 node SQL tests + 3 vitest SQL tests passed (12 total).
- Legacy frontend build (`tsc && vite build`): passed.
- Hosted typecheck and Worker dry-run build (`tsc -p hosted/tsconfig.json` + `wrangler@4.152.0 deploy --dry-run`): passed (14 asset files, 471.30 KiB).

**#60 and #40 remain open** pending owner-authorized live production gates: private matched-cutoff source reconciliation, live database export/restore and rollback rehearsal on production data, measured cold/warm authenticated load, provider request, coherent refresh and mobile-network latency, actual free-tier account usage/coverage verification, and owner-authorized cutover/retirement of legacy paths.

## Outstanding release gates

Ticket #58 now connects the sale reporting UI to owner-only durable operations,
canonical actual-disposal receipts and reached-stage progress. Its interim checks passed
131 Python tests (two environment-dependent skips), 95 hosted tests and four actual
PostgreSQL regressions, including the new execution scenarios. See
[execution reconciliation](crypto-execution-reconciliation.md) for the contract and
remaining staged verification gates. The final combined counts above supersede these interim counts and skips. The dated staging section records subsequent live checks; no private import or production cutover is claimed.

- Reviewed staging schemas, restricted grants, real durable target conflicts and isolated publisher retry/publication behavior are verified. Complete the separate manual hosted-job checks before enabling private imports.
- Configure and verify the hosted Python job with server-only publisher credentials and reviewed calculation settings. Keep import feature gates disabled until this passes. No private CSV or settings belong in repository files, Actions logs or public issue comments.
- Verify exact broker Asset identities, source timezone, quantity precision/minimums, historical coverage and fee assumptions before dependent recommendations are complete.
- Current crypto Worker refresh and synthetic application recovery are verified. Complete actual-portfolio current/historical coverage, authenticated provider quota and full-workload free-tier resource checks. Local clocks and dry-run builds are not latency or quota evidence; the provider-default exception does not prove complete platform metadata recovery.
- Complete private matched-cutoff source reconciliation and demonstrate backup, export/restore and rollback before switching production or retiring legacy calculations/access paths.

Tickets remain open where their required live checks have not passed. Missing source coverage must remain an explicit unavailable state, never a generated history, zero value or fee-free recommendation.
