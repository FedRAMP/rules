# Phase 7A reconciliation

**Historical Phase 7A record.** The [Phase 7B decision and results](TEST-INTEGRATION.md#stage-3-retirement) supersede the switch conditions, counts and proposed sequence below. Reproduce legacy probes at their original revision only. The shared framework is authoritative. [Hosted handoff](TEST-HOSTED.md) remains separate.

**2026-12-22 · Local verification complete · Integration pending**

[Case-by-case matrix](TEST-TRACEABILITY.md) · [Audit decisions](TEST-AUDIT.md#decision-record) · [Framework and previous evidence](TEST-FRAMEWORK.md) · [Reproduction](#reproduction) · [Retirement and integration](#retirement-and-integration)

The parallel framework can enter Phase 7B for integration testing. **Do not switch the gate yet.** The full run exits `1` with 72 source errors and seven export errors. Twelve timing warnings also need editorial review. All tools jobs and consolidated release checks completed successfully. The original source report and the entire output result from before these corrections match the final results. No exceptions or baseline allowances were added to make a gate pass.

The [matrix](TEST-TRACEABILITY.md) covers all 173 Bun cases in 26 test files, all 32 Python release cases, nine compile-time assertions, 17 checks inside the consistency aggregator, additional requirements and execution outside the runner. Its 161 decision IDs span all 27 audit batches. I matched case names to the offline run, the excluded live module and Python definitions in source order. Where several decisions affect one case the row explains the retained behavior and the retired part. The [audit](TEST-AUDIT.md#test-by-test-review) remains the historical inventory.

## Revision and integrity

Branch `pwx-1206`, HEAD `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`, plus the existing uncommitted framework. Both real datasets parsed and passed their matching Draft 2020-12 schema before differential analysis. Pilot-specific inputs stay separate. The consolidated name uses `info.meta.baseline` and `info.version`. The pilot-specific name uses `info.meta.overlay_name` and `info.version`. Its baseline is also CR26. Dates below are stored values.

| Input | Release and last update | SHA-256 before and after |
| --- | --- | --- |
| [Consolidated](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json) | CR26.v34 · 2027-01-05 | `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` |
| [Pilot-specific overlay](20x-phase4-pilot-rules.json) | 20xP4.v01 · 2026-12-08 | `32ae620c8b4e22bd26a9a936ce7140d1ef02ef470ffd120f994302095ef06ca6` |
| [Accepted schema](schemas/fedramp-consolidated-rules.schema.json) | Draft 2020-12 | `d2d405f8ac407cb977a633d041f337d5925c5b52dc96dde4bddd1305b329d9ff` |

The original consolidated file was strictly read-only throughout. Every reviewer received the same restriction. All edits to inputs, injected failures, repairs and fuzzing used memory or independent temporary copies. No hooks, publishing commands, remote calls or credential-dependent release actions ran. The tracked working diff retained SHA-256 `40e18b7f987cff4c3f4d2ecd93a9b46c7a13b367e99267c798c8923bed811bca`. The existing workflow, setup and guide changes remain in place. Phase 7A changes are confined to the parallel validation package, [configuration](tools/validation.config.json), [host compiler project](tools/validation.host.json) and handoff documents. No commit was made.

## Results

Bun 1.4.4, package 0.6.0, TypeScript 5.9.3, Ajv 8.20.0 with ajv-formats 3.0.1, Prettier 3.8.4, yaml 2.8.3 and Python 3.13.16 with the [seven pinned dependencies](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/release/requirements.txt). Times are local wall times. Runs differ in workload and some overlapped other verification. They do not establish a speedup.

| Invocation | Exit | Wall time | Evidence |
| --- | --- | --- | --- |
| Legacy `bun run check` in `tools/` on a copy without live module | 0 | 5.09 s before, 4.81 s final | Compiler and 172 tests in 25 files, 4,092 assertions, four warnings. Live case reviewed offline only. |
| Legacy Python discovery on copy | 0 | 0.087 s test time | 32 mocked tests, with subprocess creation and socket connection blocked. |
| Parallel `rules` | 1 | 0.246 s before, 0.235 s after | All 24 selected checks completed per source. Five inputs read and parsed once each, two schema compiles, no unavailable checks. The JSON report before and after has SHA-256 `5c9e46aa4a2ddbe6ef41bbe7d1ce4cf981ed459510f0c33a3e189b73576347c7`. |
| Parallel `test:tools` | 0 | 39.83 s | Both compilers and 139 tests with 2,209 assertions. All 157 validator cases passed. The separate source result remains visible. |
| `schema:preview` and `test:fuzz --seed 314159 --budget 256` | 0 each | 6.11 s for fuzz | No schema drift. Extended 397 cases, 323 detections and 78 valid controls. Zero misses, unexpected findings, false positives, gaps or failures. |
| `test:all` with a fresh local build | 1 | 38.44 s before, 37.88 s after | Pre-phase 133 tests, 2,074 assertions, 150 cases and two jobs. Final three jobs passed. Source and tools results match standalone runs. One build, all eight output checks completed, no unavailable results. |
| `test:exports`, `test:release`, `test:outputs` on the same build | 1, 0, 1 | 0.215, 0.272, 0.275 s | Zero rebuilds. Combined replay agrees on all output fields except build count. Standalone calls separately expose a consolidated prerequisite report. |

The short pass includes 74 [independent cases](tools/validation/test-failures.json), 67 [schema-derived recipes](tools/validation/schema-golden.json) and 16 generated cases with seed `20261222`. It reports 143 detections and 18 valid controls. Some cases check more than one defect. The extended pass changes only the seed and generated budget. The full run adds 21 output inputs with one read and parse each, including the changelog and 20 artifacts, and one changelog schema compilation. Source inputs belong to the shared session. Separate processes and test fixtures have independent counters.

## Differences on real inputs

| Owner | Legacy observation | Independent check and disposition |
| --- | --- | --- |
| Source, 6C and 6G | Names were unique inside the narrower collections. | Two exact cross-collection collisions. `FRD.data.all.FRD-VLD.term` with `FRR.VDR.data.all.CSO.VDR-CSO-DET.name`, and `FRD.data.all.FRD-VLR.term` with `FRR.VDR.data.all.CSO.VDR-CSO-RES.name`. Editorial decisions remain open. |
| Source, 10B | String hygiene did not check internal doubled spaces. | Consolidated `CTL.SI.SI-08.guidance[1]` and `FRR.SCN.data.all.CSO.SCN-CSO-EVA.following_information[1]`, plus pilot-specific `FRR.APO.data.all.AGP.APO-AGP-POI.following_information[6]`. Spelling remains outside 10G. |
| Source, 3A–3F | Presence permutations did not compare wording with metadata. | Four consolidated and four pilot-specific clear omissions. Ten consolidated and two pilot-specific uncertain statements warn. The [individual statements and judgments](TEST-FRAMEWORK.md#phase-3-evidence) include recurring schedules, the secondary obligation in pilot-specific VER-TFR-MRH, historical coverage, annual events and exceptions. |
| Source layout, 16 and 17 | Definition terms, subset priorities and force grouping allowed the current order. | 55 consolidated and four pilot-specific map locations violate ascending ID order. See [policy](tools/validation/order-config.json) and [map inventory](TEST-FRAMEWORK.md#phase-3-evidence). Count maps, not moved keys. Keep this bulk diff separate. |
| Legacy reminders, 15 | Each dataset warned about the tip date of 2026-12-22 and a version already present at an earlier commit. The pilot reminder used CR26.v01. | Retire the Git comparisons and rollover simulation. Correct pilot series is 20xP4. No merge-date or increment policy is authorized. Newest consolidated changelog version and date still agree. |
| Production exporter, 20I | Legacy tests expected the same obsolete string as the producer. | All seven generated files have `Generated by FedRAMP/rules/profile-export.ts` at `/info/meta/source` (10:17). [The producer](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/export-profile.ts#L129) must record `tools/export-profile.ts`. The file exists. `exports.generator` verifies the implementation and evidence, while `exports.definitions` and `exports.providers` report one wrong value per download. |
| Consolidated release, 25–27 | Passing mocked tests supplied no evidence about this build. | No defect detected in the retained release checks. The actual manifest contains only CR26.v34 before published CR26.v33. All nine actual readable/compact pairs agree. Both members can share an exporter defect. Inventory, bytes, layout and publication safety are outside this result. |

The consolidated input accounts for 63 errors and ten warnings. The pilot-specific file accounts for nine errors and two warnings. A separate Python walk compared full ordered key sequences at each policy path, all internal double-space pointers and all exact term/name pairs with the JSON diagnostics. All locations matched. The original 84 findings remain visible to the maintainer.

### Independent output comparison

A separate Python inspection used `zipfile` and JSON decoding with duplicate detection and decimal values. It used neither the TypeScript projections nor the producer's helpers. It compared all nine pairs and the complete standalone FRD. For each rule it required Providers, a shared or matching bucket, and one compatible declaration supporting type and class together, applying explicit class overrides. It compared full resolved rule objects at process, bucket, subset and ID, replacing whole fields and dropping construction metadata. For 20x it independently resolved the entire KSI collection. For Rev5 it converted enhancement notation to stored IDs and checked all CTL forces and flags against the two source rules, then compared selected control objects including guidance.

| Profile | Resolved FRR count | Other independently confirmed content |
| --- | --- | --- |
| 20x A, B, C | 71, 160, 160 | 46 KSI each, no CTL |
| Rev5 B, C, D | 168, 168, 168 | 155, 322, 409 baseline controls, including 35, 80, 101 annual controls respectively, no KSI |

The authoritative list paths are `FRR.FRC.data.rev5.CSF.FRC-CSF-BSL.varies_by_class.<class>.rev5_controls_list` and `FRR.IVV.data.rev5.CSF.IVV-CSF-AIA.varies_by_class.<class>.rev5_controls_list`. Counts are observations only. All seven supported generation calls succeeded. Nine unsupported pairs returned failure and zero output bytes. No pilot-specific data entered general downloads.

**Controlled producer defects.** Both examples below used independent consolidated copies and the unchanged production command. Neither occurs in the supplied downloads.

- For 20C, add `FRR.CPO.data.20x.ZZZ.CPO-ZZZ-AAA` with Providers and ordinary valid content. Give `FRR.CPO.info.subsets.ZZZ` Rev5/B and `FRR.CPO.info.20x.subsets.ZZZ` 20x/A, both Program and Providers. The exporter leaked the shared declaration into A and emitted the group plus both declarations in B. The verifier found exactly four extra paths beyond the generator metadata. Pooling types and classes in legacy expected values hid this defect.
- For 20A, change only `info.meta.profiles.20x[0]` to `A`. The accepted schema allows this. The exporter normalizes the requested class but performs case-sensitive membership against stored values. The supported call exits 1 with no output. `exports.requests` reports `export-failed`, `exports.providers` is unavailable and the run exits 2.

The legacy [text report](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/reports/index.ts#L46) separately accepted undeclared 20x D, Rev5 A and A-130 G on the copy. The first two showed 94 and 38 MUST rules, the third zero rules. Track 21A–21C as report command work, including rejecting incomplete profiles and preserving primary-force groups. Keep the commands. Decision 21E retires their test suite.

## Differential probes and framework corrections

For each source experiment I started from a fresh in-memory clone of the validated checkout. I compared [legacy schema](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/schema-validation.ts), [force](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/keywords.ts), [alignment](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/id-alignment.ts) and all 17 [consistency checks](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/consistency.ts) with [source session](tools/validation/src/suites/rules.ts) findings. The comparison excluded formatting of serialized in-memory input and separated expected key-order changes from semantic defects. Real source runs kept all checks. The original two documents had zero errors in these legacy paths.

| Change on a clone | Legacy result | Replacement evidence |
| --- | --- | --- |
| Flip primary force on all 22 class-independent rules. Separately remove their common statement and force and give them note-only variants. | Both missed | 22 distinct force mismatches and 22 missing-content findings respectively. Adding a unitless amount to `FRR.MKT.data.all.IAS.MKT-IAS-OFR` also triggers a dependency error. |
| Set `FRR.MAS.data.all.CSO.MAS-CSO-SUP.force` to MUST | Three reports for one inherited field | One mismatch at the stored force with statement evidence. |
| Change `FRR.CCM.data.all.QTR.CCM-QTR-SAR.timeframe_num_min` from 3 to 2, then separately swap the bounds | Both missed | Wording mismatch and non-increasing range respectively. |
| Remove `name` and `varies_by_class.c.force` from `FRR.CCM.data.all.QTR.CCM-QTR-MTG` | Separate structural and consistency errors | Both independent findings survive. |
| Rename `FRR.AGU.data.all.SPN.AGU-SPN-MRC` to AGU-AAA-MRC | Full alignment caught it, dedicated check marked a free destination as a collision | One misplaced rule. Real collision tests identify a separate stored target. |
| Copy `CTL.AC.AC-02` into AU, delete AC-02-01 in a separate trial, then remove CTL and both source rules together | Missed misplaced duplicate, four reports for one missing enhancement, missed absence of all sources | Duplicate plus wrong family, one missing control with four references, then three missing dependencies. |
| Empty `FRR.CCM.info.subsets.QTR.applicability.paths` or `affects` separately | Missed empty paths. Schema and consistency both reported empty audience. | One incomplete applicability or one schema finding with nine linked rule sites respectively. |
| Set `FRD.info.effective.date.obtain` to an invalid date or to 2030-01-01 | Calendar failure or acceptance in the compared functions | Same results. Additional shared, both framework, rule and variant tests verify optional dates without restoring chronology. |
| Add stale `terms` and `related` entries to MKT-IAS-OFR | Old cross-reference and list checks objected | No list-based citation diagnostics under 11C and 12C. Stored strings and schema constraints remain in scope. |
| Change `FRR.AFC.data.all.FRP.AFC-FRP-PNT.notification[0].target` to `no destination` | Accepted | Also accepted. 19B remains blocked by the unchanged schema. No network check would establish the required structure. |

### Changes made in the parallel framework

| Confirmed loss or defect | Resolution and verification |
| --- | --- |
| Host compiler coverage and silently focused Bun tests, 23A and 23D | The [package compiler](tools/validation/src/testing/jobs.ts) alone omitted 58 host inputs. Added the optional [host configuration](tools/validation.host.json) and independent `tools.project-typecheck` job. Comparing sorted `tsc --listFilesOnly` results excluding dependencies gave the exact original 133 inputs, 75 package plus 58 host. Child jobs set CI mode to reject accidental `.only`. A copied exporter type error and a focused test produced statuses 0, 2, 2 locally and under CI with the source and case results intact. [Job cases](tools/validation/tests/jobs.test.ts) and [integration cases](tools/validation/tests/integration.test.ts). |
| Repairs could consume class qualifications, 18C | [Display-name planning](tools/validation/src/repairs/names.ts) protects class lists, ranges and profile qualifications. Six independent examples including `(Rev5 Classes B and C)` survived both modes. A separate stale name still changed. Ambiguous prose remains manual. [Repair evidence](tools/validation/tests/repair-names.test.ts). |
| Empty or missing audience lost the members' evidence, 8C and 22B | [Collect member locations](tools/validation/src/checks/applicability.ts) and [attach them once](tools/validation/src/suites/rules.ts) to the structural error, including standalone output prerequisites. Do not prescribe a union or rewrite the audience. [Applicability cases](tools/validation/tests/applicability.test.ts). |
| Timing and class phrases were missed or partially read, 3A–3F and 10C | [Timing recognition](tools/validation/src/fedramp/time.ts) handles suspended units, paired amounts, spelled compounds through thousands, comma digits and fractional hours. Unfamiliar working days and business hours warn. [Class checks](tools/validation/src/checks/text.ts) recognize mixed-case lists, conjunctions and separators. A lone lowercase article in “give each class a deadline” is ambiguous. [Timing cases](tools/validation/tests/timeframes.test.ts) and [text cases](tools/validation/tests/text.test.ts). Free prose remains heuristic. |
| Changelog aliases and raw characters, 25C and 25D | The [YAML reader](tools/validation/src/outputs/changelog.ts) resolves key aliases before comparison and detects prohibited raw characters before serialization. Prepending `&key ` to the first key of a real copy and appending `*key : []` now reports 91:1 and 1:6. A nested repeat reports 6:5 and 5:8. A raw vertical tab fails at 7:14. Escaped content is distinct. Unrelated section keys remain outside the selected history. [Release cases](tools/validation/tests/release.test.ts). |
| Missing regression cases, 1A, 4C, 5D, 9D, 13 and 22B | Added [nine evidence combinations and twelve date pointers](tools/validation/tests/content.test.ts), [two rejected property names in both files](tools/validation/tests/runner.test.ts) and [reverse list membership changes](tools/validation/tests/controls.test.ts). The [recipe generator](tools/validation/src/testing/schema.ts) now removes four required metadata fields, two required history fields and injects one invalid CTL force. The 60 existing recipes and all constraints remained identical. Preview and explicit acceptance ran on a disposable package with the same approved schema digest. Only the generated recipe inventory came back. |

### Independent review

All reviews used read-only `gpt-6.3-astra` subagents with medium reasoning. The following evidence is separate from the lead runs above.

- **Source review** identified partial ranges, unfamiliar timing and capitalization misses. Rechecks included 18 probes and 2,736 compound quantities. Follow-up ran 54 focused tests with 377 assertions and checked mixed audiences, calendar years 2100 and 2400, property-name alternatives and control edits. A preliminary claim that six CTL map checks were new was corrected by comparing pre-phase case IDs and golden files. The four metadata, two history and one force edits each produced exactly one intended detection.
- **Tools and repair review** found the host omission, focused-test false success and qualifier loss. Rechecked under both caller CI settings with independent file lists, injected compiler and test failures and qualifier probes. The focused recheck passed 13 tests and 1,035 assertions.
- **Output review** ran 15 tests with 84 assertions and independently rebuilt the outputs. Removing FRD-ACV, removing KSI theme CED and reversing six items under CCM-OCR-AVL in readable copies exposed eight differences in both projections and pair comparisons. Removing `/CTL/AC/AC-01/assess_yearly_by_class/b` in both encodings failed only the provider comparison. The reviewer reproduced the uppercase export defect, found both YAML gaps and rechecked the fixes with seven tests, 42 assertions and five replays of one build.
- **Fresh handoff review** matched all recorded legacy names, Python methods and decision IDs. It corrected matrix attribution for calendar checks and numeric changelog order. Real AFC clones accepted common-only and paired framework effective blocks, rejected one alone, common plus one and all three, and accepted omitted grace expiry. A bad PNT history version and an extra history date failed. This review also found uppercase conjunction and spelled-thousand gaps. After correction, 16 focused tests with 175 assertions passed. Independent probes covered mixed lists, an ordinary article, comma ranges, 999,999 days and conflicting written and numeric quantities. A fresh full run on a disposable copy took 41.60 s, passed 139 tests with 2,209 assertions, reproduced the same source, generated cases and outputs, then replayed outputs and release with no rebuild. The full result was 1 and release was 0. Final document review confirmed the links and reproduction comparison and clarified which metadata field names the pilot series.

## Reproduction

Use the checkout revision above including its uncommitted parallel files, with both locked Bun installs, the offline package cache and pinned Python environment available. See [Phase 6 setup](TEST-FRAMEWORK.md#phase-6-evidence). Start at repository root. Run commands individually to preserve the expected nonzero statuses. Use a fresh temporary directory for each build.

```sh
shasum -a 256 fedramp-consolidated-rules.json
proof=$(mktemp -d)
cd tools/validation
bun ./src/cli.ts rules --config ../validation.config.json --format json > "$proof/rules.json"
bun run schema:preview --format json > "$proof/preview.json"
bun run test:tools --format json > "$proof/tools.json"
bun run test:fuzz --seed 314159 --budget 256 --format json > "$proof/fuzz.json"
bun run test:all --keep-build "$proof/build" --format json > "$proof/all.json"
bun run test:exports --build "$proof/build" --format json > "$proof/exports.json"
bun run test:release --build "$proof/build" --format json > "$proof/release.json"
bun run test:outputs --build "$proof/build" --format json > "$proof/outputs.json"
jq -e --slurpfile r "$proof/rules.json" --slurpfile t "$proof/tools.json" \
  --slurpfile o "$proof/outputs.json" \
  '.baseline == $r[0] and .checks == $t[0].checks and
   (.outputs | del(.builds)) == ($o[0] | del(.baseline, .builds))' "$proof/all.json"
cd ../..
shasum -a 256 fedramp-consolidated-rules.json
```

For the legacy comparison, use an independent ordinary checkout copy with local Git history. The legacy runner discovers live network tests, so exclude the live module **only from the copy** before discovery. Do not run the hook. The example assumes the same local checkout layout, installed dependencies and Python environment as above. Use the following from the repository root.

```sh
old=$(mktemp -d)
tar --exclude 'reference-url-reachability.test.ts' --exclude '__pycache__' \
  -cf - .git tools schemas *.json CHANGELOG.yml | tar -C "$old" -xf -
(
  cd "$old/tools" || exit 2
  bun run check
  cd release || exit 2
  env -i PATH="$PATH" python3 -B - <<'PY'
import unittest
from unittest.mock import patch
with patch("subprocess.Popen", side_effect=AssertionError("offline")), \
     patch("socket.socket.connect", side_effect=AssertionError("offline")):
    suite = unittest.defaultTestLoader.discover(".", pattern="test_*.py")
    raise SystemExit(not unittest.TextTestRunner().run(suite).wasSuccessful())
PY
)
```

To repeat an edited export trial, use a new config with an independent consolidated copy, absolute schema and ordering paths and only the consolidated source. Run `bun ./src/cli.ts exports --config "$copy/config.json" --project "$PWD/../.." --format json` from `tools/validation`. To test output damage, clone the kept build independently, replace the indicated ZIP member contents on the copy and replay `test:outputs --build` against that copy. The [Phase 5 instructions](TEST-FRAMEWORK.md#phase-5-evidence) cover candidate-only repairs. Never point a mutating tool at the original source.

## Retirement and integration

**Safe to omit from the replacement.** No new parity work is needed for the retired parts of T rows. This includes live URLs, mocks, cache, timer ranking, manual schema permutations, prefix ban, invented type example and assertions, date chronology and cutoff, Git reminders, force-based ordering, exact terminal colors, schema formatting, text-report tests, list synchronization, title and audience rewrites, historical archive examples, repeat builds, inventory and layout tests and publication simulations. Retiring a test does not retire production reports, eligibility checks, archive handling, retries or publication safeguards. No legacy file was removed in 7A.

**Keep until integration is demonstrated.** [Legacy commands](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/package.json), [test discovery](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/test.ts), [preload](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/check-preload.ts), [wrapper](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/rules-test.ts), [summary](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/check-summary.ts), old order configuration, Python suite, hook, installer and live aliases remain as found. The legacy wrapper repeats a two-file loop and can lose independent local checks when a base fails. The replacement loads configured inputs once and marks only unavailable inherited lookups unverified. The old runner gates tests on compilation, ranks 14 files and places live checks last. The stale `test:schema-urls` alias targets a missing file. The [hook](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/.githooks/pre-commit) actually formats and stages the consolidated source and schema, omitting the overlay despite the maintenance description. Keep it uninvoked. Neither authoritative path is safe for an offline parity run in this checkout.

**Separate migration or maintainer decision.** The existing schema remains authoritative. Per the [audit ownership rule](TEST-AUDIT.md#routine-rules-validation), 3D one-sided storage, 5A common plus one override and 19B method-specific notification syntax await authorized schema and consumer work. Keep 5F rejection of all three. Web and form require HTTP(S), email requires an address, and update or varies can contain instructions. Empty notification arrays and null flow entries remain unresolved under 5D. Preserve `effective.is` and per-rule `affects` while coordinating obsolete statuses, notes, stored relationships and terms, web names, legacy URL spelling and replacement of ignore flags by optional `common`. Term generation is a separate concern. [Host types](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/types.ts) still omit pilot-specific A-130 and Agency Providers. Ordinary typechecking cannot guarantee data-contract equivalence. Remove the version register only after its history, ordering, repair, guide and migration consumers are detached. Leave 15E–15H deferred. Keep bulk ID reordering separate from content changes.

**Recommended Phase 7B sequence**

1. Preserve a reversible legacy path. Provision the [nested package](tools/validation/package.json) and pinned Python build dependencies in addition to the [current parent-only setup](.github/actions/setup-tools/action.yml). Verify clean installation, the installed consumer and the repository command on identical inputs, including a controlled failure. Compare selected checks, fingerprints, outcomes, job availability and logs.
2. Prove the full suite on every push before changing authority. The [current push job](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/.github/workflows/check.yml) uses full history, `bun run check` and the last 10 KB. Preserve status through logging, show the beginning and link the full report. Revisit full history after removing Git consumers. Actions parity remains unverified.
3. Verify the [release workflow](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/.github/workflows/release.yml) against the actual build selected for publication. Preparation currently runs Python discovery, and the publish job can build again. Bind evidence to the exact artifacts, inputs, generator and manifest before removing the old suite. Maintain branch, dry-run, permission and publication controls outside local tests. A locally built ZIP alone cannot establish that equivalence.
4. Keep source corrections with the maintainer and production fixes with the exporter and report owners. Rerun with no suppression after changes. The current full command is red. Switch the authoritative commands only after the results and failure behavior are reconciled in Actions and the required gate can be met. Update guides, aliases and setup together. Retire superseded tests, hook and [installer](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/install-git-hooks.sh) in a separate reversible step.

Phase 7A stops here. No Actions run, live link check, publication, credentialed operation or production change was performed. Remote availability, merge timing, complete ZIP inventory and recovery from publication failure remain outside the local evidence.
