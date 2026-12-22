# FedRAMP Rules Maintenance Tools

Use these tools for validation, reporting, exports, and authorized changes to the dataset. For edit boundaries and branch changelogs, see the [maintenance instructions](AGENTS-TOOLS.md).

## Setup

Run commands from `tools/` except where the repository root is specified. Use the Bun version pinned in the [check workflow](../.github/workflows/check.yml) to reproduce CI. The [local tool-version file](.tool-versions) currently pins an older version.

```bash
bun install --frozen-lockfile
```

Installation writes local dependencies and may require network access. The
unit tests use local files and mocked HTTP responses. `bun run check` and
`bun run test` also check live reference URLs; unavailable network access produces warnings.
They do not fetch rule-schema URLs.

## Configuration And Implementation

[fedramp-rules.config.json](fedramp-rules.config.json) centralizes the canonical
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
| Fix CLI and shared planning/application    | [fix.ts](fix.ts), [src/fix.ts](src/fix.ts)                                                                   |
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

Command definitions are in [package.json](package.json); tests are in
[tests/](tests/).

## Class Content

Use [the shared resolver](src/class-content.ts) for FRR/KSI field inheritance and FRR class membership. The schema defines which fields can vary. Validation checks effective statements, forces, and timeframe dependencies after inheritance. Term extraction reads common supporting text and class-specific statements. When moving text, check the resulting term lists as well as effective rule content. [Class semantics and examples](../README.md#class-specific-metadata)

### Rev5 Control Metadata

The [control metadata checker](src/control-metadata.ts) verifies each class B–D force against FRC-CSF-BSL and each annual assessment flag against IVV-CSF-AIA. It also checks enhancements, missing controls and source lists, and annual-list membership in the class baseline. Preserve common and class-specific guidance and parameters. Run `bun test tests/control-metadata.test.ts` for the focused check or `bun run check` for full diagnostics. [Source fields and control notation](../README.md#rev5-control-metadata)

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

These commands inspect the project without rewriting the canonical files:

| Command             | Behavior                                                                       |
| ------------------- | ------------------------------------------------------------------------------ |
| `bun run check`     | Runs typechecking, then the full test runner if typechecking passes.           |
| `bun run typecheck` | Runs `tsc --noEmit`.                                                           |
| `bun run test`      | Runs the Bun test suite and reports findings by file. |

Run `bun run check` for changes to rules, schema, tooling, or tests. Coverage
includes schema validation, formatting, ID/container alignment, subset
applicability, effective dates, normative force, terms, property and array
ordering, artifact applicability, update history, text hygiene, class variants,
controlled vocabulary, cross-references, CTL/source agreement, and fix behavior.

After Bun prints the totals, `bun run check` and `bun run test` group findings
by file under **Errors to fix** and **Warnings to review**. One failed test
can report several findings. Warnings alone leave the exit code at zero.
If typechecking fails, `bun run check` lists the compiler diagnostics by file
and stops before the tests. A clean run ends with Bun's totals.

Each data check reports one result across both rules files. The consolidated rules resolve references against their own entries. Phase 4 references and terms also resolve against consolidated entries, with Phase 4 taking precedence for the same ID. Schema, formatting, and ordering checks inspect the entries stored in each file. Each finding starts with the filename. Both files use the consolidated schema. CTL/source mismatches fail the check. Metadata freshness, unused subsets, subset force ordering, and URL reachability produce advisory warnings.

Within each rules file, the consistency check indexes common and framework-specific
FRR subset declarations by ID, name, and description. Reusing any one of these
values requires an exact match on the other two, with one exception. The check
ignores `IAS` descriptions so each ruleset can describe its own scope. The
`IAS` name must still match across rulesets. Applicability can vary by ruleset.
A data bucket still needs a declaration in the same ruleset and scope.

To add a subset, choose a new three-letter uppercase ID, name, and description.
IDs ending in `X` retain the 20x Program restriction. No schema or ordering
configuration edit is needed. In declarations and data buckets, [ordering](order-config.json)
places `FRP` first and `CSO` next when present. All other subsets keep their
relative order in the source.

Rule ID checks and fixes skip `updated` history so comments can cite renamed or retired FRR and KSI IDs. Schema and history checks still apply.

The live check follows links in `reference_url`, legacy `referenceurl`, and HTTP(S) notification targets. It skips email addresses, schema URLs, and links embedded in prose. It deduplicates URLs, follows redirects, and tries GET after an unsuccessful HEAD response. A failed connection leaves reachability unverified.

The full suite reuses a completed check for one hour when the URL set is unchanged, including runs with warnings. Run `bun run test:reference-urls` for a fresh check. Unit tests in `tests/reference-urls.test.ts` use mocked responses.

Use focused aliases while working:

| Command                          | Focus                                                       |
| -------------------------------- | ----------------------------------------------------------- |
| `bun run test:schema`            | Dataset/schema validation and schema contract cases.        |
| `bun run test:schema-validation` | Schema error messages and locations.                        |
| `bun run test:formatting`        | Prettier formatting of both rules files and the schema.           |
| `bun run test:ids`               | Requirement ID alignment.                                   |
| `bun run test:effective-dates`   | Certification-specific timing rules.                        |
| `bun run test:force`             | Statement/force consistency.                                |
| `bun run test:terms`             | Definition casing and term synchronization.                 |
| `bun run test:order`             | Schema-driven and configured ordering.                      |
| `bun run test:consistency`       | Cross-entry consistency and related reporting.              |
| `bun run test:reference-urls`    | Live reference URL checks with a standalone warning report. |
| `bun run test:fix`               | Fix planning and application.                               |

Focused aliases run the selected tests directly.
Artifact-applicability and metadata-warning tests are included in the full suite and can also be run directly with `bun test` and their test paths.

## Update history

Use the current file's `info.version` for each new `updated` entry. Keep one entry
per version, newest first. Append additional changes to the existing comment
and preserve any issue link. ID fixes and term synchronization with `--comment`
follow this convention.

[version-history.json](version-history.json) records the first appearance of each
version in the current branch's full ancestry, including merged commits. Entries
are grouped by dataset and listed in first-appearance order. After committing a
new version, append its exact `version`, `last_updated` and first full commit hash
to the corresponding list. Use the metadata in that snapshot. Git commit dates
can differ. Checks also accept a new working version from `info.version` before
its first commit is available.

To look up a release date, match the entry's version in the appropriate list.
For the original migration, `versionForDate` selected the earliest `last_updated`
on or after each change date. For ties, it used the first snapshot containing
that item's update. History checks and fixes order entries by `last_updated`,
then by position in the list for same-day versions. Sorting version strings
alphabetically can put legacy versions in the wrong order.

## Fixes

**Fix commands process the consolidated rules first, then the Phase 4 overlay.**
Overlay term and display-name fixes use the updated consolidated entries and give
overlay entries precedence for the same ID. Each pass edits only its own records.
In-place runs also check Prettier formatting on each selected file. There is no CLI
dry-run mode. Maintenance agents must follow the rules-edit guardrail in
[AGENTS-TOOLS.md](AGENTS-TOOLS.md) before any direct or indirect rules edit.

`bun run fix` selects the `auto` scope, which applies the supported
normalizations. Focused aliases select individual scopes:

| Command                      | Normalization                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `bun run fix:terms`          | Definition title casing and `terms` synchronization.                            |
| `bun run fix:ids`            | Renames requirement keys to match their parent subsets; collisions are skipped. |
| `bun run fix:order`          | Schema property order and configured dynamic key/array order.                   |
| `bun run fix:related`        | Adds missing related-rule references found in text.                             |
| `bun run fix:display-names`  | Repairs inline rule IDs and their parenthesized display names.                  |
| `bun run fix:subset-affects` | Aligns FRR subset applicability `affects` with its requirements.                |

Term synchronization excludes definitions with `ignore_in_terms: true`,
including their aliases, from FRR and KSI `terms` arrays. The term check reports
existing entries for these definitions, and the fixer removes them. An absent
or `false` flag keeps normal matching behavior.

Pass flags after `--`:

| Flag                      | Behavior                                                                                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--target <target>`       | Selects `both`, `consolidated`, or `overlay`. The default is `both` for in-place fixes and `consolidated` when a single `--output` or `--report` path is supplied. |
| `--scope <scope>`         | Selects `auto`, `terms`, `ids`, `order`, `related`, `display-names`, or `subset-affects`; aliases set this automatically.                                              |
| `--output <path>`         | Writes changed rules to that path and skips in-place formatting. Use a separate path to leave the source untouched. If no fixes are needed, no output file is created. |
| `--report <path>`         | Writes the ID fix report when ID fixes are needed; supported only with the `ids` scope. It does not prevent rules edits.                                               |
| `-comment` or `--comment` | Adds the standard term-sync history comment when term synchronization changes are written; supported only with `auto` or `terms`.                                      |
| `--date <YYYY-MM-DD>`     | Overrides `info.last_updated` when an ID fix renames a key. History entries always use `info.version`.                                                                  |

For example, generate a separate candidate and an ID report:

```bash
bun run fix:ids -- --output ./fedramp-consolidated-rules.fixed.json --report ./id-report.json
```

For an authorized in-place term update with history comments:

```bash
bun run fix:terms -- -comment
```

Review the output and diff. Fixers normalize supported issues; they do not
resolve every consistency finding or decide substantive rule changes. After
applying authorized changes to the canonical files, run `bun run check` again.
Checks still read the canonical paths in the configuration, even when a fixer
has written a separate candidate.

When the ID fixer renames one or more keys, it records each rename in entry history
using the current version. It preserves `info.last_updated` unless you pass `--date`.
The fixer does not rewrite references to renamed IDs; inspect references when reviewing
an ID change.

Only a maintainer increments the two-digit string `info.version` within a baseline.
Reports and releases display `info.meta.baseline` and the version together, for example `CR26.v33`. The check warns when the working
rules have changed since the last committed rules snapshot without a higher minor
version. It also checks the latest committed rules update when the working copy
matches it. Formatting and changes to `info.last_updated` alone do not require
a version bump.

## Git Hooks And CI

Install the repository hook configuration with:

```bash
bun run hooks:install
```

This sets `core.hooksPath` to `.githooks`. On every commit, the
[pre-commit hook](../.githooks/pre-commit):

1. Runs Prettier in write mode on both the rules JSON and schema.
2. Stages both files with `git add`.
3. Runs `bun run check` from `tools/`.

These writes and staging changes occur even for documentation or tooling
commits. The hook can include existing edits to the canonical files in the
commit, and a failed check does not undo its earlier formatting or staging.
Inspect the working tree and staged diff before committing. The hook's
`bunx prettier` invocation may need network access if Prettier is not available
locally; this is separate from the check suite.

The [CI workflow](../.github/workflows/check.yml) runs on pushes,
installs dependencies using `bun install --frozen-lockfile`, and runs
`bun run check` from `tools/`.

## Troubleshooting

- **Stale URL-test alias:** `package.json` still defines `test:schema-urls`,
  but its target `tests/schema-urls.test.ts` is absent. It is not a supported
  focused check, and the full suite does not test live schema URL reachability.
- **Warnings or data failures during tooling work:** Report the affected IDs
  and paths. Keep existing rules issues separate from tooling regressions;
  do not edit the dataset merely to clear a warning or make a new test pass.
- **Skipped ID collisions or remaining fix issues:** Review the report and
  source entries before deciding on a manual correction. A fixer is not
  authorization to rename or merge rules.
- **Documentation-only changes:** Check links, command references, and
  `git diff --check`. Do not use fix commands to validate documentation.
