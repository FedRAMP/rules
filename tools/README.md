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

The shared checks run in TypeScript on Bun. The current builder runs isolated Python via `PATH` and ZIP replay uses Python's standard library. Loose exports and routine source validation need only Bun. [Replacing the Python release tools](../TEST-INTEGRATION.md#coverage-and-consumers) is separate work. The [Phase 7B findings](../TEST-INTEGRATION.md) currently make both source and full checks exit `1`.

## Configuration And Implementation

[validation.config.json](validation.config.json) registers each input with an ID, role, path and explicit overlay base. Resolve paths relative to the config. The [shared policy](validation/order-config.json) applies ascending IDs to configured maps. Other fields follow the schema. The package typechecks itself and the [host project](validation.host.json) independently. Keep the [source](validation/src/suites/rules.ts), [output](validation/src/suites/outputs.ts) and [tool](validation/src/suites/tools.ts) registrations explicit. Import new test modules in [suite.test.ts](validation/tests/suite.test.ts).

### Production helpers

The [exporter](export-profile.ts) and [reports](src/reports/index.ts) read `rulesFile` and `schemaFile` relative to [fedramp-rules.config.json](fedramp-rules.config.json). The [loader](src/rules.ts) reads the consolidated document and schema. Both commands use [schema and effective content validation](src/schema-validation.ts) and [FRR and KSI traversal](src/traversal.ts). The [profile selector](src/reports/profile.ts) supplies both the report and the exporter. The [release candidate](release/candidate.py) binds the host sources, configuration and locks to the build. Keep the [output checks](validation/src/suites/outputs.ts) independent of the producer.

## Class Content

For production commands use [the host resolver](src/class-content.ts) for FRR/KSI field inheritance and FRR class membership. The schema defines which fields can vary. Validation checks effective statements, forces, and timeframe dependencies after inheritance. Review citations and effective content when moving text. Term generation is separate from validation and repair. [Class semantics and examples](../README.md#class-specific-metadata)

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

Use `bun run check` for fast, read-only source validation. The [push workflow](../.github/workflows/check.yml) runs `bun run test:all` on every push. Both use the same source checks without network access. Run package scripts with `bun run`. Bare `bun test` uses Bun discovery and skips parts of the integrated workload. See [current findings and verification](../TEST-INTEGRATION.md).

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

The [history check](validation/src/checks/history.ts) checks duplicate versions and ordering. The schema governs accepted identifiers. For dates, use the [dataset and release lookup](../README.md#update-history). A legacy identifier can establish ordering without establishing the date a particular change was made. Use the [changelog instructions](AGENTS-TOOLS.md#changelog-generation) when comparing revisions.

## Fixes

Run `bun run repair` from `tools/` to check the consolidated rules and Phase 4 overlay. Only `y` or `yes` approves a change. Enter defaults to no.

1. Review the proposed ID, citation, ordering and formatting fixes. Answer `Apply these changes in place? [y/N]` to apply them together or cancel. This step is skipped when those fixes are unnecessary.
2. If timeframe errors or warnings remain, choose whether to review them. Each finding uses the same display as `bun run check`. Review the statement, the affected record or class and the proposed fields. Answer `y` to save that fix immediately or `n` to skip it and continue. Declining the review leaves earlier fixes in place.

Timeframe fixes can set `timeframe_type` with `timeframe_num` or both `timeframe_num_min` and `timeframe_num_max`. The prompt lists any fields to remove when switching between an amount and a range. Check whether a warning describes a requirement, an exception or a historical window. The command preserves the statement and flags ambiguous or conflicting changes for manual review.

Use `--preview` to inspect the initial plan without a prompt. Repeat `--source <id>` to select specific files for both steps. Selecting `ids`, `display-names` or `order` runs just that operation and skips timeframe review.

```bash
bun run repair
bun run repair --preview
bun run repair order --source phase4
```

To export changed files separately without a prompt, specify the operation, each source and a new output directory. For example, with a configuration pointing to independent copies, run

```bash
bun run repair all --config "$work/copies/config.json" --source consolidated --output-dir "$work/candidates"
```

The standalone `rules-check repair` command previews by default. Add `--interactive` to ask before writing. The TypeScript `runRepairs` API and `--format json` preview changes unless you request a separate output directory.

Review unresolved cases, history and live citation impacts before adopting any edits. Citation IDs require manual review. The shared plan leaves titles, audiences and stored relationship and term lists alone. Run `bun run check` after applying repairs. See the [disposable proof](../TEST-FRAMEWORK.md#phase-5-evidence).

## Git Hooks And CI

The pre-commit hook and its installer were removed. Existing local Git settings are unchanged. Use `git config --show-origin --get core.hooksPath` to inspect a previous installation. Leave any adjustment to the checkout owner. See the [rollback procedure](../TEST-INTEGRATION.md#retirement-and-rollback) for the two local commits.

**Rules validation** runs one read-only job, **Shared rules, tools and outputs** (`shared`), on a shallow checkout. Summary links lead to the complete job log and the `checks-shared-<attempt>` artifact. It contains `status`, `check.log` and `result.json`, including child logs. Any required-check migration from **Basic Integration Check** needs [maintainer review](../TEST-INTEGRATION.md#retirement-and-rollback).

## Troubleshooting

- **Warnings or data failures during tooling work** — Report affected IDs and paths separately from tooling regressions. Keep data corrections with the maintainer.
- **Skipped ID collisions or unresolved repairs** — Review the report and source entries before deciding on a manual correction. A repair preview does not authorize a rename or merge.
- **Documentation-only changes** — Check links, command references, and
  `git diff --check`. Keep repairs separate from documentation checks.
