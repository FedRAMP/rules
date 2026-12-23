# Phase 7B integration and cutover

**2026-12-22 · Phase 7B complete locally · Shared framework authoritative · Fork verification pending**

[Framework](TEST-FRAMEWORK.md) · [Audit decisions](TEST-AUDIT.md#decision-record) · [7A reconciliation](TEST-RECONCILIATION.md#retirement-and-integration) · [Traceability](TEST-TRACEABILITY.md) · [Reproduction](#local-reproduction) · [Actions verification](#actions-verification)

## Stage 3 retirement

`bun run check` runs the TypeScript source checks on Bun. Every push runs the same checks inside `bun run test:all`. Both currently exit **1**. Both source documents pass schema validation. [Seventeen source errors, twelve warnings, seven exporter errors and a null pilot changelog list](#integrity-and-findings) remain open. No finding has an allowance. The maintainer accepted independently reviewed local evidence for both stages and deferred [hosted verification](TEST-HOSTED.md) to a separate fork session.

Stage 3 starts at Stage 2 commit `15e7216e0efa52fa4fad547e4612054534a4e877` on `pwx-1206`. The [tools guide](tools/README.md#checks) lists the supported commands. See [rollback](#retirement-and-rollback) for both stages.

### Coverage and consumers

Matched the [audit](TEST-AUDIT.md#decision-record), [7A reconciliation](TEST-RECONCILIATION.md) and [matrix](TEST-TRACEABILITY.md) against the pre-deletion tree. The 26 Bun files account for all 173 cases, including the live case inspected offline. The matrix classifies 60 as retained, 39 corrected or narrowed, 72 intentionally retired and two deferred. The two deferred cases concern common and framework effective blocks under today’s schema and the proposed merge safeguard. The inventory includes the 17 constituent checks, nine compile-time assertions, all 32 Python method names in order and all 161 decision IDs. Checked replacement references and the 22 explicitly imported [test modules](tools/validation/tests/suite.test.ts).

| Decisions | Disposition and remaining consumers |
| --- | --- |
| 1–13, 19, 22 | [Source registry](tools/validation/src/suites/rules.ts), [catalog](tools/validation/test-failures.json) and shared diagnostics own retained coverage. Removed the old aggregator, parallel schema examples, helper tests, URL requests, mocks and cache, term extraction and derived-list checks. Preserve the current schema and conditional obligations. [Separate schema, type and data work](TEST-RECONCILIATION.md#retirement-and-integration) remains open, including 3D, 5A, 5D and 19B. |
| 14–18 | Removed migration, register, Git reminders, old order policy, in-place writer and repair helpers. [History](tools/validation/src/checks/history.ts) detects duplicate and out-of-order versions and flags uncertain chronology. [Candidate repairs](tools/README.md#fixes) preserve history. Consolidated history uses 11 dated IDs and `33` and `34`. Pilot-specific history uses `01`. [Date lookup](tools/AGENTS-TOOLS.md#changelog-generation) uses the correct dataset and release. The original first-appearance records remain available with `git show 15e7216:tools/version-history.json`. |
| 20–21 | [Output checks](tools/validation/src/suites/outputs.ts) exercise the production downloads independently. Keep [reports](tools/README.md#reports) and the exporter, their paths, read-only loaders, types, class resolution, traversal, schema and enum helpers, release name and profile selector. The [control helper](tools/src/control-metadata.ts) still guards exports. It now owns its two-field issue type. Removed the test-only report loader argument and unused return fields. [Known production gaps](TEST-RECONCILIATION.md#independent-output-comparison) remain with their owners. |
| 23–24 | Removed the discovery runner, preload, wrapper, timing and summary code and hook installer. None of the 20 retired aliases remains in the host scripts. The hook was removed in `dc577ea`. No local Git settings changed. Keep both compiler projects and the [Actions capture](.github/actions/run-check/action.yml) for complete reports and status propagation. |
| 25–27 | TypeScript verifies consolidated history, source agreement, pending versions and JSON pairs. Keep the current release path and its separate gates through the [fork trial](TEST-HOSTED.md#3-verify-release-preparation-and-handoff-separately). |

Tracing imports including type-only edges from the two production commands reaches exactly 12 modules under `tools/src`. The builder stages them and the candidate digest binds them, both manifests and both locks. The host needs Ajv and ajv-formats, including the latter's existing nested Ajv resolution. Pinned the installed versions and moved TypeScript beside Bun types in development dependencies. Dropped host Prettier, xlsx and eight spreadsheet dependencies. The independent package retains its own Ajv, formats, Prettier for source formatting, YAML for changelog verification, compiler and Bun types. Its lock, ordering policy, cases, schema snapshot and packed tests remain required.

**Release transition.** The planned replacement of the Python release implementation with TypeScript and Bun is separate from Phase 7B. Today [packaging](tools/validation/src/outputs/package.py) calls the production rollup and ZIP writer and [archive reading](tools/validation/src/outputs/archive.py) supplies member bytes for verification. The [workflow](.github/workflows/release.yml) still runs Python discovery in preparation. Removing those 32 tests awaits evidence of hosted candidate handoff. The [candidate](tools/release/candidate.py), [production helper](tools/release/release.py), [consumer](tools/release/consume.py) and dependency pins still enforce preparation, identity, eligibility, preview and publication behavior. Preserve those safeguards across the replacement. The Actions report reader and summary also use Python independently of release generation.

**Historical material.** Original implementation links in the audit and matrix use the audited revision. Release data is unchanged. [Consolidated notes](CHANGELOG.yml#L16) and [pilot notes](CHANGELOG.yml#L87) refer to the former register and fixers. [Earlier release notes](CHANGELOG.yml#L64) mention a live command. Use the current guides for instructions and review pending notes with the maintainer before release.

### Stage 3 verification

Fresh macOS copies used Bun 1.4.4, TypeScript 5.9.3, package 0.7.1, Python 3.13.16 and the same seven release pins. [Frozen setup](tools/README.md#setup) from populated writable caches installed 12 host and 13 validator dependencies in 0.066 s without changing either lock. The standalone typecheck and additional host unused-local and unused-parameter checks passed. Run the [local](#local-reproduction) and [independent](#independent-consumer) recipes separately. The following are individual wall times with some concurrent work.

| Workload | Exit and wall time | Outcome |
| --- | --- | --- |
| `check`, `check:rules` | 1 · 0.293 / 0.273 s | Same JSON and text as Stage 2. All 24 checks completed per source. No direct or grouped schema errors. |
| `test:tools`, `test:catalog` | 0 · 41.546 / 3.031 s | Both compiler jobs and 147 tests passed with 2,334 assertions. Seed 20261222, budget 16, 157 cases, 143 detections and 18 valid outcomes. |
| `test:all --keep-build`, local Actions capture | 1 · 43.760 / 44.428 s | Identical text and matching structured results after separating raw child logs. All eight output checks completed. Both summary links and all diagnostic lines present. |
| Packed source, packed full replay | 1 · 0.291 / 43.914 s | Separate host without validator, reversed sources, unrelated working directory. Byte-identical source JSON. Full parity after accounting for child logs and zero builds on replay. The host `bun run test` alias replay matched too. |
| `test:exports`, `test:release`, `test:outputs` | 1 / 0 / 1 · 0.972 / 1.228 / 1.286 s | Generation and replay agreed for each retained build. Same seven download hashes in loose and ZIP form. All nine unsupported requests failed with empty stdout. All nine readable and minified pairs matched. Only CR26.v34 pending. |
| Extended fuzz and single cases | 0 · 6.665 s extended | Seed 314159, budget 256, 397 cases, 323 detections, 78 valid outcomes. Replayed `stale-name` and seed 17 trial `fuzz-2`. No misses, unexpected findings, false positives, gaps or tool failures. |

The [starting shared workloads](#stage-2-verification) took 0.273 s and 43.026 s. Stage 2 took 0.257 s and 38.639 s. Samples do not establish a speedup. In a separately instrumented copy the main process read and parsed each of five configured inputs once and compiled two schemas. Full added 21 output reads and parses, one changelog compile, 16 exporter requests, one build and one ZIP read. Two separate child CLI probes of the same config each recorded their own five reads, five parses and two compiles. These counts exclude production subprocess internals and independent fixtures. The [audited wrapper](TEST-AUDIT.md#performance-observations-for-a-future-framework) alone read and parsed its sources 42 times for 14 checks. Its scope differed.

**Controlled failures.** Repeated the [Stage 2 source and transport probes](#stage-2-verification) on independent copies. Misplacement and grouped schema failures exited 1. Duplicate keys and a missing validator exited 2. The host type fault took 43.331 s and produced TS2322 at 10:7 in the summary, statuses 0/2/0 and exit 2 with unchanged source, case and output evidence. Packed replay of the same fault took 41.294 s and matched after accounting for compiler paths, child logs and the build count. All 22 transport probes across both capture commands passed.

**Maintenance.** Exercised every host script and the package's development scripts. [Schema preview](tools/README.md#catalog-and-schema-review) reported no drift. On copies, the wrong digest exited 2 and the current digest made no change. All four repair modes previewed successfully. Only ordering changed four pilot-specific maps. Writing `all` created only `2-phase4.json`, preserving values and array order. A repeat on that candidate wrote nothing and reuse of an existing destination failed with exit 2. Original inputs, schema and catalog files stayed untouched.

**Production parity.** Compared exit status, stdout and stderr byte for byte against `4496c7c` for 16 export requests, 11 report invocations and both commands on separate copies with a wrong annual flag or invalid version. All 31 matched. The full build ZIP matched the starting build and the disposable production trial, SHA-256 `a91114cdf18a4c11699c56ab1934b0ec47730627961601c3c9dc32eafad10ad5`.

**Offline release.** All 32 Python cases passed with process launches and socket connections blocked. Real preparation stopped at [the null list](CHANGELOG.yml#L83). On a disposable copy only, changing it to `[]` allowed preparation and identity verification using `15e7216e0efa52fa4fad547e4612054534a4e877` as a local label. A wrong commit, wrong digest and 14 independent changes to the asset, notes, evidence, manifest, generator, host helpers, configurations, pins, manifests and locks all failed verification. Restoring the bytes passed. Direct replay and local Actions capture returned identical JSON and text, exit 1, zero builds, all eight checks and the same seven exporter failures. No service command ran.

On a separate copy of the local build, changing only the compact definitions version added one `release.pairs` error at `/info/version` with both member locations. The seven export errors remained visible. An unreadable ZIP exited 2 with four completed and four unavailable output checks. Neither replay rebuilt the files.

**Independent review.** Read-only `gpt-6.3-astra` reviewers at medium reasoning independently reconciled the matrix, traced dependencies and challenged the production changes. The coverage reviewer found three unused private fields in the profile, indicator visit and schema result. Removed them and rechecked the provider filter, indicator paths and formatted errors. Both reviewers repeated production comparisons against Stage 2 on fresh copies, with 24 and 30 matching probes respectively. Strict host typechecks, frozen installs, packed source parity and candidate tamper checks passed.

Review also caught historical links pointing to reordered lines. Pinned those references to the audited bytes and checked all 456 historical targets against local Git objects. A fresh handoff reviewer independently reproduced setup, full Actions capture, packed replay, the compiler diagnostic, the pilot preparation failure and candidate digest rejection after editing a copied host helper. They confirmed the retained modules, removed aliases, hashes and both rollback trees. No review findings remained open.

**Integrity and rollback.** The [source, schema and exporter hashes](#integrity-and-findings) matched before and after each stage. The following release inputs also matched. Checked historical links against local Git objects and confirmed the audit and 7A text were preserved apart from link destinations and historical notices. Reversing the two diffs in order on a disposable tree reproduced all 184 tracked files and executable bits at each starting revision. Actionlint 1.7.12 still flags only the existing `ubuntu-26.04` runner label. Confirm that runner on the fork.

| Release input | SHA-256 before and after Stages 2 and 3 |
| --- | --- |
| [Candidate](tools/release/candidate.py) | `d38bea3c52fa7b874d47cd1f265557d4390234193b88983abdbbedee761bba95` |
| [Release helper](tools/release/release.py) | `9162b71318ddedccd7efbb1d55036f3adcb2b9acc67330942ff4115bb0cad8c2` |
| [Consumer](tools/release/consume.py) | `3f1c743d06c088e868debc63da686112b1499b05ac7cea05e6e1463aca8c74d2` |
| [Release workflow](.github/workflows/release.yml) | `4c27638d0ca807f9873c1e9d37e111d08dc6bbc3c4fcfac6bb784061714e496b` |
| [Changelog](CHANGELOG.yml) | `e368be66c0e83e493c744724f53c1d6ff6914764382da1fbcde10d8542281578` |

## Stage 2 authority

The maintainer accepted independently reviewed local integration for switching authority and retiring superseded components. This replaces the earlier clean-result and hosted-push conditions. Source or production defects still fail validation. Fork-based verification is a separate task. Python discovery remains in release preparation until hosted candidate handoff is verified.

On `pwx-1206`, starting at `4496c7c31868da53b7d15c985453a9bc6976722d`, [the package scripts](tools/package.json) now select `rules` for `check` and `all` for `test:all`. Kept `check:rules` for existing source callers and mapped `bun run test` to the full suite. Removed the legacy aliases. [Rules validation](.github/workflows/check.yml) runs just **Shared rules, tools and outputs** (`shared`) on every push. The full-history job and its setup and capture modes are gone. No change to release job selection, credentials, eligibility or publication. The [hosted checklist](TEST-HOSTED.md) gives the exact jobs, artifacts and deferred tests.

### Stage 2 verification

All tests used Bun 1.4.4, Python 3.13.16 and the [locked installation](tools/README.md#setup). Fresh copies with empty `NODE_PATH` installed 22 host and 13 package dependencies from populated offline caches. A new venv installed all seven pins with `uv pip install --offline --no-deps -r tools/release/requirements.txt` and passed `uv pip check`. [Local reproduction](#local-reproduction) and [independent installation](#independent-consumer) cover these trials. Times are individual macOS samples with some overlap.

| Workload | Exit and wall time | Evidence |
| --- | --- | --- |
| Original shared source and full run at `4496c7c` | 1 · 0.273 / 43.026 s | Package 0.7.0. 145 tests, 2,323 assertions and 157 validator cases passed. Offline preparation failed at the null pilot list. |
| `check` and `check:rules` | 1 · 0.257 / 0.251 s | Identical JSON and text. Both matched the starting reports after accounting for the version change to 0.7.1. JSON SHA-256 `ba7b4af9710c217dc11219f34100ee6d7cb6520ab45af2ba59efa345376ef8a6`. |
| `test:all --keep-build` and local Actions shell | 1 · 38.639 / 41.151 s | Same text and structured report apart from raw child logs. All three jobs passed, including 147 tests and 2,334 assertions. Each summary link and every diagnostic line survived. |
| Independent packed source and full replay | 1 · 0.272 / 48.890 s | Reversed configuration, separate host without the validator, unrelated working directory. Identical source JSON and same full result apart from logs and zero builds on replay. |

All 24 checks completed on each source, including successful schema validation. The [17 errors, 12 warnings, seven generator-path errors and null pilot list](#integrity-and-findings) remain. Seed `20261222`, budget 16, 157 cases, 143 detections and 18 valid outcomes, no failures or gaps. Five inputs each read and parsed once with two compiles. Full added 21 output reads and parses, one changelog compile, one build, all eight checks, nine equivalent pairs and CR26.v34 pending. No new exceptions. All four [protected hashes](#integrity-and-findings) matched before and after.

**Failure trials on disposable copies.** Changing `AGU-SPN-MRC` to `AGU-AAA-MRC` produced just the expected placement error at 1780:13. Empty `/info/version` reported both constraints in one error. A repeated pilot key showed both columns and retained all consolidated diagnostics. Removing the force validator reported both sources unavailable for that check and preserved every other finding. The latter two exited 2. Both renderings retained primary and related locations. Running the Actions shell on a copy with the [host compiler fault](TEST-HOSTED.md#2-verify-every-push) took 47.577 s and exited 2. TS2322 at `report.ts(10,7)` reached the summary. Job statuses were 0, 2, 0. Source, catalog and output evidence matched the intact run. On copies, 22 capture probes across both supported commands verified argument transport, log retention, exits 1, 2 and 7, synthetic clean and warning-only envelopes and rejection of missing, duplicate, truncated and contradictory success reports. Actionlint 1.7.12 flagged only the existing `ubuntu-26.04` label. Confirm runner availability on the fork.

**Independent review.** Read-only `gpt-6.3-astra` agents at medium reasoning used separate copies. The integration reviewer identified Bun's implicit fallback from `bun run fix` to an in-place writer. The file moved to a rollback-only name, and the reviewer verified the shorthand failed without writes. The coverage reviewer demonstrated that a valid citation could introduce another finding during the isolation proof. The [selector](tools/validation/tests/portability.test.ts) now avoids cited, occupied and affected targets. They also found lost schema attribution in grouped findings. [Grouping](tools/validation/src/suites/rules.ts) now preserves structural evidence under `schemaErrors` and [rendering](tools/validation/src/core/render.ts) includes the constraints. Rechecks covered the original citation, blank version, malformed KSI and 40 focused tests. The integration reviewer confirmed 26 transport probes across both commands, including rejection of false success with grouped errors and preservation of exits 1, 2 and 7.

A fresh handoff reviewer independently reproduced frozen installation, source JSON, full run, local Actions capture, summary and reversed-layout packed replay. Their full build took 46.157 s. The three normalized reports matched. Both the duplicate-key and read-only cache trials exited 2 with independent evidence intact. They verified the rollback guidance, alias behavior and historical references. No Stage 2 review issues remained.

### Earlier evidence

The following records describe Stage 1 and the original integration at their respective revisions. Current acceptance and authority supersede their earlier conditions.

## Stage 1 verification at the committed revision

**2026-12-22 · Local evidence only.** The maintainer declined a review push and dry-run dispatch. Read-only inspection found no GitHub push run for `dc577ea969ece8639bd67304e588134f21e203d4`. Remote `pwx-1206` was at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. No hosted log, event, runner, job summary, uploaded report, candidate transfer, required-check setting or service preview was verified. See [Actions verification](#actions-verification) for the outstanding work. No push, dispatch, tag, publication or settings change was made.

**Acceptance.** Correctness, audit coverage, actionable diagnostics, failure propagation and integration parity govern replacement. Existing source and exporter defects must still fail. They no longer have to be corrected before changing authority. Counts below describe specific runs and never grant exceptions. The earlier clean-result condition in the historical evidence is superseded.

### Integrity and findings

The clean starting checkout included the framework commit `d964f521a9da7cb2b7b100474bfa8e7877c67ce2` and the maintainer's `dc577ea` reorder and hook deletion. Git still pointed to the empty `.githooks` directory. Writers, failure injection, fuzzing and repairs ran only in memory or on independent copies, including for reviewers. No hook ran.

| Protected file | Release | SHA-256 before and after Stages 1, 2 and 3 |
| --- | --- | --- |
| [Consolidated](fedramp-consolidated-rules.json) | CR26.v34 · 2027-01-05 | `4a47ca6283941af77ef4cb211f0a8a63a76629eaf5f48d7e27d97878c4f2187a` |
| [Pilot-specific overlay](20x-phase4-pilot-rules.json) | 20xP4.v01 · 2026-12-08 | `32ae620c8b4e22bd26a9a936ce7140d1ef02ef470ffd120f994302095ef06ca6` |
| [Schema](schemas/fedramp-consolidated-rules.schema.json) | Draft 2020-12 | `d2d405f8ac407cb977a633d041f337d5925c5b52dc96dde4bddd1305b329d9ff` |
| [Exporter](tools/export-profile.ts) | Production entry point | `e7477caf0ad2d42bafd6c280f4c7ce14e41c9be2b465ca20d588676ea3ca5fa0` |

Running the committed framework against the prior consolidated bytes reproduced the original routine report SHA-256 `851792800566641e0c4a5b182b12a7c8e2866806fc57bf35d76121fc1a477719`. Both revisions completed all 24 source checks per file including `schema.validate` without schema findings. A recursive comparison found identical values and array sequences. Exactly the 55 previously reported consolidated maps changed key order. Comparing every retained diagnostic except line numbers gave equality. The current routine report SHA-256 is `ed7f3fb442185789251fe8666990e918dae9dc960b5a08f01dd3a049a0e6f6c8`.

- **Eight consolidated errors** remain. The two [name pairs and two spacing locations](TEST-RECONCILIATION.md#differences-on-real-inputs) and four [missing timeframes](TEST-FRAMEWORK.md#phase-3-evidence) still require editing. Ten timing warnings need review.
- **Nine pilot-specific errors** remain. One spacing error and four missing timeframes are joined by ID ordering at `/FRR/APO/data/all/AGP`, `/FRR/FRC/info/20x/subsets`, `/FRR/FRC/data/20x` and `/FRR/FRC/data/20x/CLD`. Two timing warnings need review.
- **Seven exporter errors** remain at `/info/meta/source` (10:17) in definitions and every supported profile. The stored value names `profile-export.ts` instead of `tools/export-profile.ts`. The [controlled 20A and 20C examples and text report gaps](TEST-RECONCILIATION.md#independent-output-comparison) remain separate production work.
- **Preparation fails** at [CHANGELOG.yml line 83](CHANGELOG.yml#L83). Pilot-specific `20x-phase4-pilot-rules[0].rules` is null. Its owner must supply a list. The consolidated-only release checks do not cover this field.

### Local parity and failure propagation

Used [local reproduction](#local-reproduction) and [independent installation](#independent-consumer) with clean archives, empty NODE_PATH, disposable writable dependency caches, Bun 1.4.4, package 0.7.0, TypeScript 5.9.3 and Python 3.13.16. Frozen offline setup installed 22 host and 13 validator packages in 0.069 s. A fresh venv installed all seven exact pins offline and passed `uv pip check`. Times are individual macOS samples. Some checks overlapped.

| Workload | Status and time | Evidence |
| --- | --- | --- |
| Source, installed source | 1 · 0.267 / 0.261 s | Byte-identical JSON. 17 errors and 12 warnings. Five reads and parses, two schema compiles. |
| Full, local Actions shell | 1 · 41.530 / 44.734 s | Identical structured results excluding raw child logs. Three passing jobs including 145 tests and 2,323 assertions. The committed rendering module has five tests. The earlier follow-up recorded four. |
| Packed full replay | 1 · 38.686 s | Same results after accounting for raw logs and zero builds versus one. The separate host had no validator tree. |
| Host compiler fault, packed replay | 2 · 44.626 / 38.031 s | Disposable local branch commit `47edd36305e910191f54188e6ce6a4062c14f8a2` added only the documented type fault. TS2322 at `tools/report.ts(10,7)`. Jobs 0, 2, 0. Same evidence after normalizing the host prefix, child logs and build count. |
| Export, release, combined replay | 1 / 0 / 1 · 0.177 / 0.215 / 0.240 s | No rebuilds. All eight checks completed, nine pairs matched, only CR26.v34 pending before CR26.v33. |
| Tools, schema preview, stale-name replay, extended fuzz | 0 each · 38.295 / 2.719 / 0.292 / 6.135 s | No schema drift. Seed 314159 and budget 256 exercised 397 cases with 323 detections, 78 valid controls and no failed cases. |
| Legacy on independent copy with history, live module excluded | 1 · 5.852 s | 171 passed and one failed. The old term and subset priority policy objected to 13 maps under [16B and 16D](TEST-AUDIT.md#16-property-order-and-editorial-conventions). Its 28 warnings include the retired force grouping and Git reminders. All 32 isolated Python mocks passed. |

The full run read and parsed each of the five source inputs and 21 output inputs once, with two source and one changelog schema compiles. Seed `20261222`, budget 16, all 157 cases completed, 143 detections and 18 valid controls, no misses, unexpected results, false positives, gaps or tooling failures. The installed API and CLI test covered clean, original and edited inputs. The controlled subset change now reports `/FRR/AGU/data/all/SPN/AGU-AAA-MRC` at 1780:13 with expected SPN and observed AAA. No production source was edited.

**Release trial.** Actual offline preparation at the starting SHA exited 1 on the null list. Changing only that list to `[]` on a disposable copy let preparation and identity checks complete. Digest `06c667c25fad6ae89f15f5622fab4325001124cb2e0102426d4a894759a6d282` and ZIP SHA-256 `a91114cdf18a4c11699c56ab1934b0ec47730627961601c3c9dc32eafad10ad5` identify the trial alone. The ZIP matched the local build. Altered notes, evidence, manifest, ZIP, generator copy, revision or digest failed identity. Direct and action-shell verification returned identical JSON and exit 1 with ten prerequisites, eight output checks, seven provenance errors and zero builds. Production candidate upload, restore, preview and publication remain unproven. Keep preparation, identity, verification, privilege separation and Python discovery pending the hosted handoff.

**Independent reviews.** Read-only `gpt-6.3-astra` reviewers at medium reasoning independently reproduced the install, source, full shell, candidate failure, disposable handoff and tamper checks. One reviewer demonstrated that changing only the three status fields to zero in a real failing report fooled the [success guard](.github/actions/run-check/check-report.py). The guard now checks the configured sources, fingerprints, findings, tools exits, logs and case evidence before accepting success. It leaves nonzero process statuses intact. The lead ran 76 disposable capture and summary probes. The first reviewer rechecked 47 probes. A fresh reviewer independently reproduced the reports, flagged missing output evidence and inconsistent artifact hashes, and verified both fixes in 20 shell probes across both suites. Synthetic clean and warning-only envelopes passed, contradictory or incomplete success failed with 2, and process statuses 1, 2 and 7 survived. The post-fix local shell run took 40.713 s, exited 1 and reproduced the complete human report and normalized JSON. The source, compiler failure and candidate summaries retained every reported primary and related location. A 1,044,732-byte truncated multibyte summary kept its beginning, literal diagnostic text and both links. A real successful full report still requires maintainer corrections. Actionlint 1.7.12 reports only the inherited `ubuntu-26.04` runner label as unknown.

To replay the observed transport defect, use the local failing full report from this revision. A fabricated success must be refused. Run from the repository root on a disposable copy.

```sh
jq '.status = 0 | .baseline.status = 0 | .outputs.status = 0' "$work/all.json" > "$work/contradiction.json"
python3 -I -B .github/actions/run-check/check-report.py "$work/contradiction.json" all
```

For a local rollback of Stage 1, revert only its commit on a clean branch. This restores the earlier, less strict report guard. Keep release dispatch suspended if the success guard is withdrawn.

## Original integration record

The following original results describe the earlier working tree and its pre-reorder inputs. Current findings and the revised acceptance criteria are above.

### Integrity and outstanding findings

Branch `pwx-1206`, HEAD `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`, plus the uncommitted Phase 1–7A work and this integration. The starting tracked diff had SHA-256 `40e18b7f987cff4c3f4d2ecd93a9b46c7a13b367e99267c798c8923bed811bca`. The local comparison included the untracked package, actions, pins, configuration and evidence. A checkout of HEAD alone lacks that work.

| Input | Stored release and date | SHA-256 before and after |
| --- | --- | --- |
| [Consolidated](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json) | CR26.v34 · 2027-01-05 | `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` |
| [Pilot-specific overlay](20x-phase4-pilot-rules.json) | 20xP4.v01 · 2026-12-08 | `32ae620c8b4e22bd26a9a936ce7140d1ef02ef470ffd120f994302095ef06ca6` |
| [Schema](schemas/fedramp-consolidated-rules.schema.json) | Draft 2020-12 | `d2d405f8ac407cb977a633d041f337d5925c5b52dc96dde4bddd1305b329d9ff` |

The consolidated file stayed strictly read-only. Every reviewer had the same constraint. All damage, mutations, fuzzing, repair and failure trials used memory or independent disposable copies. The changelog, schema, canonical datasets and production exporter are unchanged. Both documents parsed and passed the matching schema. All counts below are observations. No expected-failure list, severity change, exception or passing threshold was added.

| Owner | Blocking result and next decision |
| --- | --- |
| Source maintainer | **72 errors** across 63 consolidated and nine pilot-specific locations. Two cross-collection name collisions, three doubled spaces, eight missing timeframes and 59 maps out of ID order. Review **12 timing warnings** separately, ten consolidated and two pilot-specific. See [IDs and paths](TEST-RECONCILIATION.md#differences-on-real-inputs), [statement analysis and map list](TEST-FRAMEWORK.md#phase-3-evidence). Keep bulk ordering separate. |
| Exporter maintainer | **Seven errors** at `/info/meta/source` (10:17) in definitions and every supported provider download. [The exporter](tools/export-profile.ts#L129) records `Generated by FedRAMP/rules/profile-export.ts` instead of the actual `tools/export-profile.ts` path. The [controlled 20C declaration and 20A class casing defects](TEST-RECONCILIATION.md#independent-output-comparison) still require separate production work. They were demonstrated on modified inputs only. |
| Changelog maintainer | **Production preparation stops before generating a candidate.** [Line 83](CHANGELOG.yml#L83), pilot-specific `20x-phase4-pilot-rules[0].rules` for 20xP4.v01, parses as null. The helper requires an array of nonempty strings. Supply the intended entries or `[]` if genuinely empty. The consolidated-only 25A check correctly succeeds. The production helper reads both sections. |

Preserve the [remaining 7A decisions](TEST-RECONCILIATION.md#retirement-and-integration), including the report profile issues in 21A–C, type gaps, schema-dependent 3D, 5A and 19B, deferred version and merge work, and the version-register dependencies. No migration, schema acceptance, report fix or new production policy is included.

### Integration changes

1. **Install and dispatch.** [Host scripts](tools/package.json) call the [same CLI](tools/validation/src/cli.ts) with [explicit configuration](tools/validation.config.json). [Setup](tools/setup-validation.sh) installs both frozen Bun locks with lifecycle scripts disabled. A clean parent-only install failed legacy compilation with TS2307 for YAML because its project includes the validator. [Actions setup](.github/actions/setup-tools/action.yml) keeps the mise pin, installs both trees for both push jobs and uses a Python 3.13+ venv with the [seven exact pins](tools/release/requirements.txt), no dependency resolution and a consistency check for build jobs. The legacy job skips the venv. Publication needs Python alone.
2. **Portability.** [Package 0.7.0](tools/validation/package.json) includes the explicit suite, fixtures, compiler project, catalogs and policy. [Packing](tools/pack-validation.sh) supplies the development lock beside the tarball because Bun omits its own lock. The [test child](tools/validation/src/testing/jobs.ts) receives the absolute caller configuration. [Fixtures](tools/validation/tests/project.ts), case, catalog, integration and [portability tests](tools/validation/tests/portability.test.ts) resolve the caller's sources and schema, order by role and use the packaged policy by default. The optional [host compiler project](tools/validation.host.json) keeps the host and package jobs separate.
3. **Every push.** The [workflow](.github/workflows/check.yml) keeps full history for the legacy job and runs `test:all` on a shallow checkout in a separate job, with read access and no path filters or failure override. [Capture](.github/actions/run-check/action.yml) uses `--format both` to collect JSON including raw job logs on stdout and human diagnostics on stderr from one invocation. The shell preserves command status, disables workflow commands during log replay and records `status`, `check.log` and shared `result.json`. On exit zero [transport checks](.github/actions/run-check/check-report.py) reject missing or malformed success evidence with status 2. Validation and check selection belong to the package. Upload and [summary](.github/actions/run-check/summary.py) run even on failure. The summary starts at the beginning and links to the run and complete report.
4. **Manual release.** The [workflow](.github/workflows/release.yml) separates preparation, verification and publication. Each job checks out the dispatched SHA without persisted credentials. Preparation retains Python discovery. [Offline preparation](tools/release/candidate.py) calls the existing [helper](tools/release/release.py) once, recording actual successful exporter calls through an optional observer. The helper now names the version and category on invalid changelog lists. The [request adapter](tools/validation/src/outputs/dispatch.ts) shares request selection and changelog normalization with validation. Unsupported requests are exercised separately. Export processes receive only PATH and NO_COLOR with automatic installs and environment-file loading disabled. The exporter and normal publisher logic are unchanged.
5. **Candidate identity.** Preparation sends an artifact ID and SHA-256 as separate job outputs. The digest binds the dispatched commit, source, schema, whole changelog, exporter and its local TypeScript modules, configuration, locks, package metadata, runtime pins, helper, request adapter, manifest, notes, evidence, generator copy and versioned ZIP. Changed inputs during preparation fail. [Restore](.github/actions/restore-candidate/action.yml) requires one numeric ID and a digest, downloads outside the checkout and checks identity against the same revision. The [reader](tools/validation/src/outputs/artifacts.ts) resolves the versioned ZIP through matching manifest and evidence names. Local isolated builds still use `release.zip`.
6. **Verification and privileges.** Read-only verification runs `test:outputs --build` with the consolidated prerequisites, all export and release checks and zero builds. Pair agreement alone misses the seven errors. Only success permits [remote preview](tools/release/consume.py). Only a non-dry manual dispatch on main with both jobs successful can reach the contents-write job. It restores the same candidate, checks identity again and invokes the existing publisher without a build. Real requests check branch and release eligibility before preview and again before writing. Force replacement, concurrency, retries and publication safeguards remain workflow concerns. Only the two service steps receive an explicit GitHub token.

The [agent guide](AGENTS.md), [maintenance instructions](tools/AGENTS-TOOLS.md), [repository guide](README.md), [tools guide](tools/README.md#checks) and [release guide](tools/release/README.md#local-checks) distinguish routine validation, candidate-only repair, actual dispatch and legacy authority.

### Local results

Bun 1.4.4, TypeScript 5.9.3, Ajv 8.20.0 with ajv-formats 3.0.1, Prettier 3.8.4, yaml 2.8.3, Python 3.13.16 on macOS. Started with ordinary copies of the working files, no Git metadata or installed modules for the shared checks, an empty NODE_PATH and an isolated writable copy of the populated dependency caches. A fresh venv installed all seven pinned dependencies with offline uv and passed `uv pip check`. The two Bun installs added 22 and 13 packages in 0.049 s combined. These trials cover clean installs from cached dependencies. Hosted setup, pip downloads and registry availability remain untested.

| Workload | Exit | Wall time | Result |
| --- | --- | --- | --- |
| Pre-integration 0.6.0 rules and full build | 1 each | 0.270 s / 37.717 s | 139 tests, 2,209 assertions and 157 validator cases in full. The final source and output reports agree with 7A after accounting for the package version. |
| `check:rules` | 1 | 0.257 s | All 24 [registered checks](tools/validation/src/suites/rules.ts) completed per source, no unavailable work. Report SHA-256 `851792800566641e0c4a5b182b12a7c8e2866806fc57bf35d76121fc1a477719`. |
| `test:tools` | 0 | 40.007 s | `tools.typecheck`, `tools.project-typecheck`, `tools.tests` all passed. 140 tests, 2,218 assertions including the new [dual output regression](tools/validation/tests/runner.test.ts). The separate source result remains red. |
| `test:all` with one new build | 1 | 38.437 s | Identical routine result and tools outcomes. All eight [output checks](tools/validation/src/suites/outputs.ts) completed. No unavailable checks. |
| Actions shell locally with CI and GITHUB_ACTIONS set | 1 | 44.006 s clean copy / 37.587 s final checkout | Same structured result except child log presentation and timings. Human output matches after replacing the checkout prefix. |
| Generated exports / release / outputs | 1 / 0 / 1 | 0.888 / 1.082 / 1.103 s | Seven bad paths. CR26.v34 alone pending before CR26.v33. Nine parsed readable and compact pairs agree. |
| Same three against one kept build | 1 / 0 / 1 | 0.176 / 0.216 / 0.244 s | Zero builds. Combined replay matches full output except build count and the separate consolidated prerequisites. |
| Independent packed rules and full replay | 1 each | 0.288 / 43.703 s | Byte-identical routine JSON. Full parity including all three jobs, differing only in raw logs and one build versus zero. |
| Host compiler fault on two copies | 2 each | 37.481 / 37.695 s | Compiler TS2322 at `report.ts(10,7)` in both layouts. Jobs 0, 2, 0. Catalog, source and output evidence preserved. |
| Schema preview / catalog case / extended fuzz | 0 each | 2.457 / 0.265 / 5.413 s | No schema drift. Replayed `stale-name`. Seed 314159, budget 256 produced 397 cases, 323 detections and 78 valid controls. |
| Legacy comparison on copies | 0 each | 4.842 s for Bun | Typecheck plus 172 cases, 4,092 assertions, four Git warnings. Only the copy excluded the live URL module before discovery. All 32 Python mock tests passed with subprocess creation and socket connections blocked. |

The short pass used seed `20261222`, 74 independent cases, 67 schema recipes and 16 generated cases. All 157 passed with 143 detections and 18 valid controls. Both budgets reported zero misses, unexpected findings, false positives, gaps and tool failures. Some cases verify multiple outcomes.

Five inputs (config, schema, ordering and two sources) were each read and parsed once per shared session with two schema compiles. Full adds 21 output inputs read and parsed once each and one changelog schema compile. Test fixtures and child processes have independent counters. The [audit](TEST-AUDIT.md#performance-observations-for-a-future-framework) measured 42 reads for 14 legacy wrapper checks, about 33 ms median schema setup and 0.70 ms median base read/parse. The 172 legacy local tests took 3.93 s median excluding typechecking and live checks. The full suite now includes two compilers, a packed consumer, controlled cases and real output generation. Timings are individual samples and some work overlapped. No speedup claim follows.

#### Release and failure trials

- The real helper stopped at the null pilot list, exit 1. On a separate copy only, setting that single value to `[]` allowed actual production preparation and identity checking to exit 0. The candidate digest was `973a442ef7f941ac4bb2d520f98195ca1d29ca176f84d775a893451b6e3c1bcf`. The versioned ZIP SHA-256 was `863b732fa70dbf08b521efc981b8b378ed22121c3a8eb9f05e1b71ab3700fda4`. These identify the trial only. Its seven supported requests succeeded and nine unsupported requests failed with no download. All ten consolidated prerequisites and all eight output checks completed with zero builds. The resulting **exit 1** reports exactly the seven export defects. The copy was never promoted.
- Independent changes to the ZIP, notes, manifest, evidence, generator, commit, digest, exporter implementation or config, local module, either Bun lock and Python requirements all failed the handoff. A mid-preparation input change also failed. Empty, zero or multiple artifact IDs and missing digest failed before download. No service client ran.
- The installed API and executable agreed with the repository on clean inputs (0), real findings (1), supplied outputs, bounded replay and candidate repairs. On a disposable input, renaming just `AGU-SPN-MRC` to `AGU-AAA-MRC` added one `fedramp.id-placement/misplaced-rule` at `/FRR/AGU/data/all/SPN/AGU-AAA-MRC`, 1965:13. The expected subset was SPN and the observed subset AAA. Every unrelated finding survived. The repair preview and independent candidate agreed.
- The [dual rendering test](tools/validation/tests/runner.test.ts) checked text, JSON and statuses 0, 1 and 2. In 36 disposable capture trials across both shared workflow selections the wrapper preserved failures including exit 7. Missing, truncated, duplicate-key, wrong-suite, boolean-status, inconsistent build and incomplete success fixtures failed with 2. A multibyte log containing Markdown fences and workflow commands retained the complete log. Its summary showed the start and links in 1,044,729 bytes.
- A final clean full rerun took 40.436 s and matched the packaged replay and workflow result after the documented log and build accounting. The retained local ZIP matched the actual trial ZIP byte for byte. The workflow shell also reproduced the real candidate report byte for byte with status 1, the offline legacy result with status 0 and the host compiler fault with status 2. All 157 cases and seven exporter diagnostics survived the compiler fault.
- Static checks covered workflow and composite YAML, shell syntax, Python parsing, local guide links, changed TypeScript formatting at width 100 and `git diff --check`. Actionlint 1.7.12 reports the inherited `ubuntu-26.04` label as unknown. Filtering that diagnostic alone gave a clean run. The pinned actions and runner still need a hosted run.

## Local reproduction

Use a fresh working copy containing the whole integration. Start at its root with [the pinned tools and Python environment](tools/README.md#setup) on PATH. The offline examples require populated caches. Run commands individually and record `$?` immediately, including expected failures. For historical comparisons only, use [the offline procedure](TEST-RECONCILIATION.md#reproduction) at its original revision.

```sh
work=$(mktemp -d)
shasum -a 256 fedramp-consolidated-rules.json 20x-phase4-pilot-rules.json schemas/fedramp-consolidated-rules.schema.json tools/export-profile.ts
(cd tools && bun run setup:validation --offline)
(cd tools && bun run --silent check --format both > "$work/rules.json" 2> "$work/rules.log")
(cd tools && bun run --silent test:all --keep-build "$work/build" --format both > "$work/all.json" 2> "$work/all.log")
(cd tools && bun run test:tools)
(cd tools && bun run test:exports --build "$work/build")
(cd tools && bun run test:release --build "$work/build")
(cd tools && bun run test:outputs --build "$work/build")
(cd tools && bun run schema:preview)
(cd tools && bun run test:catalog --case stale-name)
(cd tools && bun run test:fuzz --seed 314159 --budget 256)
mkdir "$work/action"
(cd tools && CI=true GITHUB_ACTIONS=true RUNNER_TEMP="$work/action" COMMAND=test:all bash ../.github/actions/run-check/run.sh)
shasum -a 256 fedramp-consolidated-rules.json 20x-phase4-pilot-rules.json schemas/fedramp-consolidated-rules.schema.json tools/export-profile.ts
```

Use the [offline dispatch recipe](tools/release/README.md#local-checks) for actual candidates. To reproduce the second trial, use a new independent project copy, install both projects and change **only the copy's** pilot-specific null list as described above. Pass the original full SHA as the commit label if the copy has no Git metadata. Run `candidate.py prepare`, then `check`, then `test:outputs --build`. A local commit label alone cannot authenticate the working tree. Repeat `check` against disposable damaged copies using the original digest. Never run the service-facing consumer as a test.

## Independent consumer

A normal dependency installation exposes `rules-check` and the [API](tools/validation/src/index.ts). The [installed-consumer test](tools/validation/tests/portability.test.ts) resolves the executable and inspects the entire import graph outside the checkout. For the complete workload including package development tools, use the paired lock as follows. Continue from the repository root with the same `work`, jq and the retained build. The separate host supplies the real exporter, changelog and optional compiler project. It contains no validator source tree.

```sh
peer="$work/independent"
mkdir -p "$peer/settings" "$peer/host" "$work/other"
(cd tools && bun run pack:validation "$work/dist")
tar -xzf "$work/dist/validator.tgz" -C "$peer"
cp "$work/dist/bun.lock" "$peer/package/"
(cd "$peer/package" && bun install --offline --frozen-lockfile --ignore-scripts)
tar --exclude node_modules --exclude 'tools/validation' --exclude __pycache__ \
  -cf - tools CHANGELOG.yml | tar -C "$peer/host" -xf -
(cd "$peer/host/tools" && bun install --offline --frozen-lockfile --ignore-scripts)
cp fedramp-consolidated-rules.json "$peer/primary.json"
cp 20x-phase4-pilot-rules.json "$peer/pilot.json"
cp schemas/fedramp-consolidated-rules.schema.json "$peer/settings/contract.json"
cfg="$peer/settings/project.json"
jq '.schema="contract.json" | del(.ordering) |
    .toolsProject="../host/tools/validation.host.json" |
    .sources[0].path="../primary.json" | .sources[1].path="../pilot.json" |
    .sources |= reverse' tools/validation.config.json > "$cfg"
cli="$peer/package/src/cli.ts"
(cd "$work/other" && bun --no-install "$cli" rules --config "$cfg" --format json > "$work/peer.json")
cmp "$work/rules.json" "$work/peer.json"
(cd "$work/other" && bun --no-install "$cli" all --config "$cfg" --project ../host \
  --build "$work/build" --format both > "$work/peer-all.json" 2> "$work/peer-all.log")
```

Compare the full reports with raw logs retained separately. Inspect job IDs, exit codes, summaries, logs, selected and completed checks, fingerprints, exact diagnostics, case evidence, seed, missing work and final status. Only the generation count changes for replay. Absolute diagnostic roots, child timings and CI grouping can differ. In the following comparison use `diff` after reviewing the raw job logs.

```sh
jq -S '.jobs |= map(del(.log))' "$work/all.json" > "$work/local.sorted"
jq -S '.jobs |= map(del(.log))' "$work/action/validation-report/result.json" > "$work/action.sorted"
diff -u "$work/local.sorted" "$work/action.sorted"
jq -S 'del(.outputs.builds)' "$work/local.sorted" > "$work/local.replay"
jq -S 'del(.outputs.builds) | .jobs |= map(del(.log))' "$work/peer-all.json" > "$work/peer.replay"
diff -u "$work/local.replay" "$work/peer.replay"
```

For the incomplete-run trial copy both projects independently into new temporary directories. Append `const deliberateTypeFault: number = 'invalid';` to each **copy's** host `tools/report.ts`. Repeat both full commands with the same supplied `--build`, replacing `--keep-build` and using the copied package, config and host paths. Confirm the same compiler diagnostic and independent results. Discard the copies. Do not edit any original.

## Independent review

Independent read-only reviews used `gpt-6.3-astra` with medium reasoning throughout. All reviewers were restricted to local checks and disposable trials.

| Review | Findings, corrections and retest |
| --- | --- |
| Package and push integration | The initial tarball lacked the tests and compiler project for a full run. Some tests assumed checkout paths or source order. Added the development installation and explicit config propagation, corrected role order, missing-file diagnostics and temporary cleanup. The reviewer repeated clean installs, reversed configuration and missing-input trials. Focused checks and 17 runner tests with 159 assertions passed. Retained both Bun installs after reproducing the parent-only compiler failure. |
| Release handoff | The reviewer identified rebuilding during publication, a release-only green result despite defective exports, weak input binding and environment leakage. Preparation now records actual calls in isolation. Verification covers both suites. The writer consumes the same artifact. The reviewer verified tamper rejection, changed inputs during generation, bad handoff parameters and the actual seven findings on the trial candidate. |
| Fresh end-to-end review | Independent rules, full and local Actions capture took 0.267, 38.844 and 38.208 s. Independent packed full took 38.454 s. All four exited 1. Job availability, controlled ID fault, real findings, input counters, release blocker, zero-rebuild replay and rejection of changed notes agreed. Review found truncated successes and duplicate JSON keys could escape capture checks. The wrapper now rejects those and boolean statuses. The package reviewer reran 18 independent capture probes successfully. |
| Final review of fixes and handoff | The end-to-end reviewer repeated 14 capture controls including both earlier failures, followed the documented independent installation and compared both reports. Routine JSON matched byte for byte. All three jobs succeeded in both layouts. Export, release and combined replay returned 1, 0 and 1. Schema preview and extended fuzz passed. The reviewer found no remaining local handoff defect and confirmed the authority and hosted gates. |

## Terminal report follow-up

The [human report](tools/README.md#checks) now groups findings by severity, source and problem, with a separate correction and the affected locations. The [renderer](tools/validation/src/core/render.ts) shows the first mismatch for each ordering error, marks repeated spaces and distinguishes missing fields from wording that needs review. [Terminal formatting](tools/validation/src/core/terminal.ts) applies selective color and wraps prose to the available width. Long JSON Pointers remain intact for copying. The CLI writes directly to stderr because Bun colored the entire multiline `console.error` message red. The design draws on the [CLI Guidelines for errors](https://clig.dev/#errors), [GCC diagnostic guidance](https://gcc.gnu.org/onlinedocs/gccint/Guidelines-for-Diagnostics.html) and [NO_COLOR convention](https://no-color.org/).

The earlier tables record the original integration. This follow-up added four [rendering tests](tools/validation/tests/render.test.ts). At 100 columns the same `bun run check:rules` command used 170 screen lines, down from 482 including Bun's banner and exit line. Pseudo-terminal trials at 40, 56, 80, 100 and 132 columns retained all 86 primary and related locations. Removing ANSI formatting reproduced plain text exactly at each width. Pipes, `NO_COLOR=1` and `TERM=dumb` produced plain diagnostics. Independent review caught shortened timing ranges and terminal control characters. Retests confirmed that ranges keep both endpoints, control characters are escaped and joined emoji survive.

The final local full run took 39.032 s. Both compilers, 144 tests with 2,301 assertions and 157 validator cases passed. Routine JSON matched byte for byte. Source, output and case results matched the previous full run, including the 72 errors, 12 warnings, seven export errors and exit 1. The consolidated SHA-256 remained unchanged. Hosted gates remain open.

## Actions verification

**Pending on a fork.** Follow the [separate hosted checklist](TEST-HOSTED.md) for fork setup, three push trials, dry-run dispatch and candidate replay. Record each run here after verification. Stage 1 ended at `7d2d969dd75d5bb96935caa2e9a982a2ad7278b5` with local evidence only.

| Evidence | State | Decision |
| --- | --- | --- |
| [Push and failure parity](TEST-HOSTED.md#2-verify-every-push) | Local checks complete. Hosted runs pending. | The maintainer accepted local evidence. The shared command is authoritative. Genuine validation failures stay red. |
| [Candidate preparation and restore](TEST-HOSTED.md#3-verify-release-preparation-and-handoff-separately) | The null pilot changelog list blocks preparation. Only a disposable copy reached local replay. | Preserve Python discovery and the candidate safeguards until the hosted handoff is demonstrated. |
| Read-only service preview | Seven generator-path errors block verification on the trial candidate. | Recheck after production corrections. Publication, tag changes and replacement are outside Phase 7B. |

## Retirement and rollback

If **Basic Integration Check** (`check` in **(Test) Basic Integration Check**) is required, the maintainer should separately review replacing that context with **Shared rules, tools and outputs** (`shared` in **Rules validation**). Check the exact context and app in settings before updating a rule. A stale required context can leave a merge waiting. The new check will fail on the current inputs. No protection or repository setting was changed.

Use a clean branch and identify the retirement commit with `git log --oneline --grep='Phase 7B stage 3'`. First run `git revert <stage-3-sha>` to restore the rollback implementation while keeping shared authority. To restore the old scripts, fixer filename and both push jobs as well, next run `git revert 15e7216e0efa52fa4fad547e4612054534a4e877`. Repeat [frozen setup](tools/README.md#setup) at the selected revision. Review required contexts separately. The old runner may contact live URLs and its fixer writes in place. Neither revert restores the hook removed earlier by the maintainer. Leave local Git configuration and release safeguards intact. Prepare a fresh candidate for any restored revision.
