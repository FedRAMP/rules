# Phase 7B integration and cutover

**2026-12-22 · Local integration verified · Hosted verification, authority change and retirement pending**

[Framework](TEST-FRAMEWORK.md) · [Audit decisions](TEST-AUDIT.md#decision-record) · [7A reconciliation](TEST-RECONCILIATION.md#retirement-and-integration) · [Traceability](TEST-TRACEABILITY.md) · [Reproduction](#local-reproduction) · [Actions verification](#actions-verification)

Legacy authority remains in place during Stage 1. [Current evidence](#stage-1-verification-at-the-committed-revision) supersedes the original uncommitted results.

## Stage 1 verification at the committed revision

**2026-12-22 · Local evidence only.** The maintainer declined a review push and dry-run dispatch. Read-only inspection found no GitHub push run for `dc577ea969ece8639bd67304e588134f21e203d4`. Remote `pwx-1206` was at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. No hosted log, event, runner, job summary, uploaded report, candidate transfer, required-check setting or service preview was verified. See [Actions verification](#actions-verification) for the outstanding work. No push, dispatch, tag, publication or settings change was made.

**Acceptance.** Correctness, audit coverage, actionable diagnostics, failure propagation and integration parity govern replacement. Existing source and exporter defects must still fail. They no longer have to be corrected before changing authority. Counts below describe specific runs and never grant exceptions. The earlier clean-result condition in the historical evidence is superseded.

### Integrity and findings

The clean starting checkout included the framework commit `d964f521a9da7cb2b7b100474bfa8e7877c67ce2` and the maintainer's `dc577ea` reorder and hook deletion. Git still pointed to the empty `.githooks` directory. Writers, failure injection, fuzzing and repairs ran only in memory or on independent copies, including for reviewers. No hook ran.

| Protected file | Release | SHA-256 before and after Stage 1 |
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
| [Consolidated](fedramp-consolidated-rules.json) | CR26.v34 · 2027-01-05 | `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` |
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

Use a fresh working copy containing the whole integration. Start at its root with [the pinned tools and Python environment](tools/README.md#setup) on PATH. The offline examples require populated caches. Run commands individually and record `$?` immediately, including expected failures. Never run the hook. For the legacy comparison use [the 7A offline isolation procedure](TEST-RECONCILIATION.md#reproduction).

```sh
work=$(mktemp -d)
shasum -a 256 fedramp-consolidated-rules.json
(cd tools && bun run setup:validation --offline)
(cd tools && bun run --silent check:rules --format both > "$work/rules.json" 2> "$work/rules.log")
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
shasum -a 256 fedramp-consolidated-rules.json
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

**Pending, for a later authorized remote session.** Local shell execution cannot establish hosted event delivery, runner availability, action resolution, job permissions, artifact transport, service behavior or required-check settings.

1. Obtain explicit authorization for each exact push or dispatch. Use a clean independent checkout of the committed revision and verify the input hashes. The maintainer removed the pre-commit hook in `dc577ea`. Do not install or run hooks.
2. After authorization push the reviewed revision, then a documentation-only revision. Record each exact SHA, run URL, attempt, trigger and job conclusions. Verify both jobs start on each push. Inspect the runner label, action pins, Bun version, both frozen installs, Python version and pinned dependency check. Verify read access, no persisted checkout credentials, full legacy history and the shallow shared checkout. Confirm legacy discovery including live work on the runner. Distinguish remote link failure from local results.
3. Inspect the start of each job summary, links and the full `checks-check-<attempt>` and `checks-shared-<attempt>` artifacts, even on failure. Compare `status`, `check.log` and shared `result.json` with [local reproduction](#local-reproduction) and the [independent consumer](#independent-consumer) on the **same SHA** and seed. Use the comparison above with the downloaded report. For unchanged data expect shared exit 1 and a failed job, all findings visible and no unavailable work. Check the installed-consumer controlled replay in the `tools.tests` log. Record job timings, counters and any unaccounted difference.
4. For hosted failure propagation use an isolated disposable branch copy with only the host type fault described above. Compare with that revision locally. Expect shared status 2, a failed job, the compiler diagnostic, completed independent work, report upload and summary. Discard the trial branch changes. Never carry test damage into the intended branch.
5. In **Actions → Release FedRAMP Consolidated Rules → Run workflow** select the exact review revision by branch, `dry_run=true` and `force_replace=false`. Check the dispatched SHA. On the current inputs expect preparation to stop at 20xP4.v01 and both dependent jobs to skip. After a separate authorized changelog correction, repeat. Confirm Python discovery and one preparation, the artifact ID for `Rules Release Candidate <attempt>`, the digest printed by preparation and the identical digest in verification. Inspect `checks-verify-<attempt>`. With the current exporter expect exit 1, all seven findings and no preview or write.
6. Download and extract that candidate outside a clean checkout of the dispatched SHA. Use the digest from the preparation log, never from the downloaded candidate. With `candidate`, `sha` and `digest` set, run the commands below and compare the complete output JSON to the verification artifact. Verify the exact asset name and manifest, request results, all eight checks, pending versions, pair results and zero builds.

   ```sh
   python3 -I -B tools/release/candidate.py check "$candidate" --commit "$sha" --digest "$digest" &&
   (cd tools && bun run --silent test:outputs --build "$candidate" --format both)
   ```

7. After separate source and production corrections repeat the local and hosted checks with no allowances. Verify the corrected full push, parity on the controlled failure and a successful read-only dispatch with service preview. These follow-ups do not make clean source or export results a condition for switching authority. Verify the publish job skipped throughout. Review the dependency graph, permissions, main restriction, release flag and force defaults. Do not trigger a real publication to test this stage. Actual writes, tag protection, remote recovery and successful publication remain unverified.

## Retirement and rollback

Stage 1 removed no legacy component. The maintainer already removed the tracked hook in `dc577ea`. The [matrix](TEST-TRACEABILITY.md) and [retirement decisions](TEST-RECONCILIATION.md#retirement-and-integration) govern the subsequent removal review. Keep the legacy runner, wrapper, preload, automatic discovery, summaries, old ordering and fixes, version register, live tests and aliases, Python suite, installer and dependencies. The stale `test:schema-urls` alias still names a missing file. An intentional retirement decision alone does not prove integration.

- Keep the additive scripts and the parallel push job separable from the release handoff. To back out push integration, retain the legacy job and both Bun installs while the nested package remains in its compiler scope. Keep the shared capture action while release verification uses it. To withdraw the release integration, suspend dispatch and revert the preparation, restore, verification and consumption changes together against the saved pre-7B state. Do not publish via an unchecked fallback. Preserve the earlier working-tree changes and avoid a repository-wide reset.
- After independent integration review including hosted push parity or an explicit maintainer decision to accept local evidence, change the default `check` to the shared rules suite, move required push authority to the shared full suite and update setup, guides and aliases together in a reversible change. Verify the required status names and behavior. Keep the previous runner available for rollback.
- Retire superseded components in a separate reviewed change after checking each retained matrix row, remaining consumers and outstanding migrations. Remove the unused installer and account for already-configured local hook paths. Leave local Git configuration to its owner. Preserve production reports, release safeguards and the deferred decisions. No later phase is part of this handoff.
