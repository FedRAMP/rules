# FedRAMP Rules Maintenance Tools

Use these tools for validation, reporting, exports, and authorized changes to the dataset. For edit boundaries and branch changelogs, see the [maintenance instructions](AGENTS-TOOLS.md).

## Setup

Use the exact Bun version in [mise.toml](../mise.toml). The [push workflow](../.github/workflows/check.yml) and the [release workflow](../.github/workflows/release.yml) use the [same setup action](../.github/actions/setup-tools/action.yml). Update the pin in `mise.toml` when upgrading. Start at the repository root with [mise](https://mise.jdx.dev/getting-started.html) installed.

```bash
mise install
cd tools
mise exec -- bun run setup:validation
mise exec -- bun run check
```

Run subsequent commands from `tools/` unless specified otherwise. Prefix Bun commands with `mise exec --` if mise is inactive. Installation may require network access. `setup:validation` installs the [host](bun.lock) and [portable package](validation/bun.lock) independently with frozen locks and lifecycle scripts disabled. Use `bun run setup:validation --offline` with a populated writable Bun cache. The tools suite also needs a writable cache for its offline packed-consumer proof. Install both projects even if you only plan to run the fast check.

For `test:all`, `test:release` and `test:outputs` generation use Python 3.13+ and the [pinned release dependencies](release/requirements.txt). With a fresh virtual environment in the current shell, run the following from `tools/`.

```bash
work=$(mktemp -d)
python3 -m venv "$work/venv"
source "$work/venv/bin/activate"
python3 -m pip install --disable-pip-version-check --no-deps -r release/requirements.txt
python3 -m pip check
bun run test:all
```

The builder runs isolated Python via `PATH`. ZIP replay uses the standard library. Loose exports and routine source validation need only Bun. The [Phase 7B findings](../TEST-INTEGRATION.md) currently make both source and full checks exit `1`.

## Configuration And Implementation

[validation.config.json](validation.config.json) registers each input with an ID, role, path and explicit overlay base. Resolve paths relative to the config. The [shared policy](validation/order-config.json) applies ascending IDs to configured maps. Other fields follow the schema. The package typechecks itself and the [host project](validation.host.json) independently. Keep the [source](validation/src/suites/rules.ts), [output](validation/src/suites/outputs.ts) and [tool](validation/src/suites/tools.ts) registrations explicit. Import new test modules in [suite.test.ts](validation/tests/suite.test.ts).

### Production and legacy helpers

The existing exporter, reports and legacy tools use separate helpers. [fedramp-rules.config.json](fedramp-rules.config.json) centralizes the canonical
paths, resolved relative to that configuration file:

| Setting      | Value                                               |
| ------------ | --------------------------------------------------- |
| `rulesFile`  | `../fedramp-consolidated-rules.json`                |
| `schemaFile` | `../schemas/fedramp-consolidated-rules.schema.json` |

Standard object property order follows each schema object's `properties` order.
[order-config.json](order-config.json) owns repository-specific ordering for
dynamic object keys and array items.

| Area                                       | Implementation                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Test runner and final reports              | [test.ts](test.ts), [check-summary.ts](src/check-summary.ts)                                                 |
| Fix CLI and shared planning/application    | [rollback-fix.ts](rollback-fix.ts), [src/fix.ts](src/fix.ts)                                                                   |
| Paths and document loading/cloning/writing | [src/config.ts](src/config.ts), [src/rules.ts](src/rules.ts)                                                 |
| FRR/KSI class resolution | [src/class-content.ts](src/class-content.ts) |
| CTL source agreement | [src/control-metadata.ts](src/control-metadata.ts) |
| FRD, FRR, and KSI traversal                | [src/traversal.ts](src/traversal.ts)                                                                         |
| Schema constraints and validation          | [src/schema-metadata.ts](src/schema-metadata.ts), [src/schema-validation.ts](src/schema-validation.ts)       |
| Consistency checks and metadata freshness  | [src/consistency.ts](src/consistency.ts), [src/metadata-freshness.ts](src/metadata-freshness.ts)             |
| Property and dynamic ordering              | [src/property-order.ts](src/property-order.ts), [src/order-config.ts](src/order-config.ts)                   |
| IDs, normative force, and terms            | [src/id-alignment.ts](src/id-alignment.ts), [src/keywords.ts](src/keywords.ts), [src/terms.ts](src/terms.ts) |
| Reference URL reachability                 | [src/reference-urls.ts](src/reference-urls.ts)                                                               |
| Types and CLI helpers                      | [src/types.ts](src/types.ts), [src/cli.ts](src/cli.ts)                                                       |

See [package commands](package.json), [legacy tests](tests/) and the [explicit shared test suite](validation/tests/suite.test.ts).

## Class Content

For production commands use [the host resolver](src/class-content.ts) for FRR/KSI field inheritance and FRR class membership. The schema defines which fields can vary. Validation checks effective statements, forces, and timeframe dependencies after inheritance. Term extraction reads common supporting text and class-specific statements. When moving text, check the resulting term lists as well as effective rule content. [Class semantics and examples](../README.md#class-specific-metadata)

### Rev5 Control Metadata

The [control metadata checker](src/control-metadata.ts) verifies each class B–D force against FRC-CSF-BSL and each annual assessment flag against IVV-CSF-AIA. It also checks enhancements, missing controls and source lists, and annual-list membership in the class baseline. Preserve common and class-specific guidance and parameters. Use `bun run check` for the independent source check and `bun test ./validation/tests/controls.test.ts` for controlled examples. [Source fields and control notation](../README.md#rev5-control-metadata)

## Provider profile and definitions JSON

Run `bun tools/export-profile.ts 20x A` or `bun tools/export-profile.ts rev5 C` from the repository root after installing the tools dependencies. Arguments are case-insensitive. The supported downloads are 20x A–C and Rev5 B–D. The 20x Class D profile is incomplete.

The command reads the rules and schema relative to its own checkout and writes one formatted JSON document to stdout. Errors go to stderr with a nonzero exit status. FRR selection follows the profile report below. Each 20x output includes resolved KSI indicators. Each Rev5 output includes only controls in the selected class’s FRC-CSF-BSL baseline, with their class metadata and annual-assessment flags. Run `bun tools/export-profile.ts definitions` from the repository root for the full FRD collection and release metadata without `default_artifacts`.

A caller with this repository checked out at `tools/rules` can invoke `bun tools/rules/tools/export-profile.ts rev5 B` from its own root. The caller chooses filenames and handles minification and publication.

## Reports

Reports read the configured rules and schema, validate the dataset, and print
plain text without modifying files. Each report includes the dataset version
and update date. Run these commands from `tools/`:

```sh
bun report profile 20x a
bun report profile rev5 c
bun report overall
bun report --help
bun report profile --help
```

Type and class arguments are case-insensitive and use the local schema's
allowed values. Missing/extra arguments, unknown values, invalid schema data,
and report errors exit nonzero with diagnostics on stderr.

### Profile

The report considers shared rules and the selected framework bucket. It combines the applicable subset type and class lists, applies the rule’s class inclusion or exclusion, and requires the rule’s own `affects` to contain `Providers`. It includes every certification path and does not filter on status or dates. Use those dimensions when deciding what applies to a particular offering.

Output lists each matching ID and name under its effective primary force, with a count for each group and dataset order within the group. Secondary forces in statement text do not contribute to the count. An empty selection prints `0 rules`.

### Overall

`bun report overall` counts FRR rulesets (including empty ones), populated subsets per ruleset and data bucket, FRR rules, KSI indicators, and CTL controls. A class variant does not add another record.

## Checks

Use `bun run check` for fast, read-only source validation. The [push workflow](../.github/workflows/check.yml) runs `bun run test:all` on every push. Both use the same source checks without network access. Run package scripts with `bun run`. Bare `bun test` uses Bun discovery and skips parts of the integrated workload. During Stage 2 it can also discover the legacy live URL test. See [current findings and verification](../TEST-INTEGRATION.md).

| Command | Scope |
| --- | --- |
| `bun run check` (also `check:rules`) | Check the configured consolidated source, then the pilot-specific overlay. Validate schema, semantics, citations, controls, history, ID order and formatting. |
| `bun run test:tools` | Typecheck both projects, run the explicit tests and packed consumer, catalog and short seeded pass. The source result remains separately visible. |
| `bun run test:exports` | Check the actual definitions and provider downloads and unsupported requests. |
| `bun run test:release` | Check consolidated changelog, source agreement, pending versions and readable/compact JSON pairs. |
| `bun run test:outputs` | Run both groups of output checks against one build. |
| `bun run typecheck` | Run the TypeScript compiler without emitting files. |
| `bun run test:all` (also `bun run test`) | Run the shared push workload with one source session and one temporary release build. |

Use `--format json` for the complete result including child logs, or `--format both` for JSON on stdout and human diagnostics on stderr. Use `bun run --silent` to omit Bun's script banner. Exit `0` means the selected work succeeded, `1` indicates findings or failed tests, and `2` takes precedence for unavailable or incomplete checks. Review the independent `baseline` in tooling reports. In `test:all`, ordinary source errors also fail the overall run. Standalone outputs check only their consolidated prerequisites. Warnings remain visible. To determine schema validity, verify `schema.validate` completed on the input. Check direct findings and `schemaErrors` nested under contextual findings. A blank string, for example, can violate multiple schema constraints while counting as one defect.

The terminal report groups findings by severity, file and issue. Use the line and column to jump to a value and the JSON Pointer to identify the record or variant. A pair of dots (`··`) marks two spaces in a spacing excerpt. **Add** identifies missing fields. **Review** flags wording that needs judgment. Ordering rows show the first position that differs in each group, counting from one. JSON retains the complete key lists and statements.

Colors are enabled on interactive stderr. Use `NO_COLOR=1 bun run check` for plain text. To keep the terminal report and save all evidence in one run, use `bun run --silent check --format both > "$work/rules.json"` with a fresh output directory. A clean source run has no diagnostics.

Supply one fresh `--keep-build "$work/build"` to `test:all` or `test:outputs` to retain the ZIP, evidence, generator and manifest. Replay that set using `--build "$work/build"` with any output command. Generation and replay are mutually exclusive. Relative build and project paths resolve beside the config. Use the [release guide](release/README.md#local-checks) for actual candidate verification. The release-only command cannot detect a defect shared by both encodings of an export.

For each source check the entire stored record and its actual variants. Match type and class within a single compatible subset declaration. Require a local declaration with one stakeholder in agreement with its members. Shared subset identities must agree within a file, with the IAS description exception. Subset IDs ending in X retain the 20x Program restriction. Consolidated citations never see pilot-only entries. An overlay resolves its IDs locally before inheriting base matches. Historical IDs remain historical.

### Catalog and schema review

Run `bun run test:catalog` for known cases and the short pass (seed `20261222`, budget 16). Run `bun run test:fuzz --seed 314159 --budget 256` for longer exploration or replay a single trial with `bun run test:catalog --seed 17 --budget 16 --case fuzz-2`. Retain the version, input hashes, seed, budget, edit and replay command. Investigate missing selectors and unexpected findings. A dirty starting record cannot satisfy a controlled defect.

After an authorized schema change run `bun run schema:preview --format json`. Review constraint and recipe changes, affected independent cases and gaps. Only after explicit approval in a development copy, run `bun run schema:accept <reviewed-sha256>` using the exact `schema.current` value. Inspect [schema-golden.json](validation/schema-golden.json), verify [independent expectations](validation/test-failures.json) are unchanged, repeat for zero diff and rerun `test:tools`. Never accept during ordinary validation.

### Independent installation

`bun run pack:validation "$work/dist"` writes an npm tarball and its companion development lock to a new directory. Pin the tarball and lock dependencies in the consuming project. A runtime install exposes `rules-check rules --config ./settings.json` and the importable [API](validation/src/index.ts). Supply your own sources and schema. Omit `ordering` to use the package policy. For supplied output verification provide the matching generator and changelog via `--project` and evidence via `--build`. For compilers and the full test suite use the [development installation](../TEST-INTEGRATION.md#independent-consumer) with the paired lock.

## Update history

Use the current file's `info.version` for each new `updated` entry. Combine changes into one comment per version, preserve links and keep the newest entries first. Modern two-digit versions sort numerically, followed by dated history by date and sequence. Review identifiers whose order cannot be determined. Only the maintainer increments the version.

The [migration register](version-history.json) remains for legacy history, ordering, fixes and historical lookups until those consumers are detached. The shared suite neither checks register membership nor compares Git dates. For legacy lookups use the exact identifier in the appropriate dataset list. The register records the first commit and stored update date in the branch's ancestry. The old checks also accept the current working version before its first commit. No register update is part of the framework transition.

## Fixes

Use the shared **repair** command on independent copies. It previews by default and writes changed candidates only to a new directory. It never writes in place. Choose `ids`, `display-names`, `order` or `all`. Specify each selected source explicitly. An example with a configuration pointing only to copies follows.

```bash
bun run repair order --config "$work/copies/config.json" --source consolidated --source phase4
bun run repair all --config "$work/copies/config.json" --source consolidated --output-dir "$work/candidates"
```

Review unresolved cases, history and live citation impacts before adopting any edits. Citation IDs require manual review. The shared plan leaves titles, audiences and stored relationship and term lists alone. Validate candidates separately. See the [disposable proof](../TEST-FRAMEWORK.md#phase-5-evidence).

### Stage 2 rollback only

The previous runner remains at [test.ts](test.ts) and can contact external sites. Its [in-place fixer](rollback-fix.ts) can overwrite both datasets. Both are outside the supported commands. To restore the former scripts and job together use the [rollback procedure](../TEST-INTEGRATION.md#retirement-and-rollback).

## Git Hooks And CI

The maintainer deleted the tracked pre-commit hook in `dc577ea`. The old installer still sets `core.hooksPath` to `.githooks`. Do not run it. Inspect `git config --show-origin --get core.hooksPath` for a previous installation. Leave local settings to the checkout owner.

**Rules validation** runs one read-only job, **Shared rules, tools and outputs** (`shared`), on a shallow checkout. Summary links lead to the complete job log and the `checks-shared-<attempt>` artifact. It contains `status`, `check.log` and `result.json`, including child logs. Any required-check migration from **Basic Integration Check** needs [maintainer review](../TEST-INTEGRATION.md#retirement-and-rollback).

## Troubleshooting

- **Warnings or data failures during tooling work:** Report the affected IDs
  and paths. Keep existing rules issues separate from tooling regressions;
  do not edit the dataset merely to clear a warning or make a new test pass.
- **Skipped ID collisions or remaining fix issues:** Review the report and
  source entries before deciding on a manual correction. A fixer is not
  authorization to rename or merge rules.
- **Documentation-only changes:** Check links, command references, and
  `git diff --check`. Do not use fix commands to validate documentation.
