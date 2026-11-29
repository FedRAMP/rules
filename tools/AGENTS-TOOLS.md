# Instructions For Maintenance Agents

This guide is for AI agents supporting FedRAMP developers during maintenance of
the dataset, schema, tooling, tests, documentation, and branch changelogs.
For information analysis, use the root [AGENTS.md](../AGENTS.md); most consumers
can ignore this directory.

Read this guide before maintenance work, including work on files outside
`tools/`. It is explicitly linked from the root guide; do not assume the custom
filename `AGENTS-TOOLS.md` is automatically loaded by your agent environment.
See [README.md](README.md) for setup, command syntax, flags, and troubleshooting.

## Rules JSON Edit Guardrail

Do not modify
[fedramp-consolidated-rules.json](../fedramp-consolidated-rules.json) unless the
user specifically instructs you to edit that file.

If a task appears to require changing
[fedramp-consolidated-rules.json](../fedramp-consolidated-rules.json), stop before
editing it. Propose a concise plan that identifies the specific rule,
definition, indicator, metadata, or structural paths you intend to change, then
wait for the user's explicit confirmation before making those edits.

Analysis, validation, structured reads, and reports may use
[fedramp-consolidated-rules.json](../fedramp-consolidated-rules.json) without
additional permission. The guardrail applies to file modifications.

## Test Creation Guardrail

When the user asks to add or update tests for the tooling, test harness, or
validation behavior, assume the requested test may expose existing rules data
issues, warnings, or intentionally failing cases. That is often the reason the
test is being added.

Do not fix test failures or warnings by editing
[fedramp-consolidated-rules.json](../fedramp-consolidated-rules.json) unless the
user explicitly asks for rule-content changes. If a newly added test reports
errors or warnings against the current rules file, report the result and keep
the change scoped to test or tooling support.

If a test cannot be made meaningful without changing the rules JSON, stop before
editing it. Explain the specific rule, definition, indicator, metadata, or
structural path that would need to change and wait for explicit confirmation.

## Editing Guidance

If asked to edit the rules:

- Edit [fedramp-consolidated-rules.json](../fedramp-consolidated-rules.json) and,
  only when necessary, the schema.
- Keep IDs stable unless the requested change requires a new or corrected ID.
- Preserve schema-driven property order.
- Update `updated` history when changing rule, definition, or indicator
  meaning.
- Run the tooling checks when available.

## Implementation Boundaries

- The [rules JSON](../fedramp-consolidated-rules.json) defines rule content.
  The [schema](../schemas/fedramp-consolidated-rules.schema.json) defines the
  data contract, including required fields, object shapes, scalar constraints,
  and controlled vocabularies. Tooling and test expectations are not rule content.
- Reuse [src/schema-metadata.ts](src/schema-metadata.ts) to read schema-owned
  constraints. Standard object property order follows the schema's `properties`
  order; repository-specific dynamic key and array ordering belongs in
  [order-config.json](order-config.json).
- Resolve canonical file paths through [src/config.ts](src/config.ts) and
  [fedramp-rules.config.json](fedramp-rules.config.json). Use
  [src/rules.ts](src/rules.ts) for loading and cloning documents and
  [src/traversal.ts](src/traversal.ts) for FRD, FRR, and KSI traversal.
- Keep validation read-only. Reuse [src/schema-validation.ts](src/schema-validation.ts)
  and [src/consistency.ts](src/consistency.ts); keep fix planning and application
  in [src/fix.ts](src/fix.ts), with CLI orchestration in [fix.ts](fix.ts).
- Use in-memory fixtures or cloned documents for tooling tests. A failing test
  can be the requested result when it exposes a data issue; report the issue
  with stable IDs and paths without changing the canonical rules to make it pass.

## Class Metadata Maintenance

Use the [class contract](../README.md#class-specific-metadata) and the
[implementation guide](README.md#class-content) when changing class-dependent
content or its consumers.

- FRR and KSI permit partial `varies_by_class.a/b/c/d` entries alongside
  top-level defaults. Resolve each field independently: replace whole arrays
  and objects, and inherit only omitted fields. Missing class entries inherit
  common content. Validate required effective statements and forces, rather
  than requiring every variant to repeat them. Keep identity and history
  outside overrides.
- FRR alone permits `varies_by_class.<class>.applicable`. Compare explicitly
  with true or false; omission inherits subset membership. Do not conflate
  `MAY` with exclusion. KSI and CTL reject this flag. Do not restore
  `force_by_class`, rule-level `applicability`, or class-level `applies` or
  `applicability.add`/`applicability.exclude`. Subset applicability is unchanged.
- Reuse [src/class-content.ts](src/class-content.ts) for FRR/KSI resolution.
  Schema validation checks stored fields; [src/schema-validation.ts](src/schema-validation.ts)
  also checks required effective content and timeframe dependencies after
  inheritance. Raw JSON Schema validation does not perform all cross-entry checks.
- Every CTL entry requires `varies_by_class.b/c/d.force` (`MUST` or `MAY`) and
  top-level `assess_yearly_by_class.b/c/d` booleans. Derive force from
  `FRR.FRC.data.rev5.CSF.FRC-CSF-BSL.varies_by_class.<class>.rev5_controls_list`:
  listed means MUST, unlisted means MAY. Derive annual flags from
  `FRR.IVV.data.rev5.CSF.IVV-CSF-AIA.varies_by_class.<class>.rev5_controls_list`:
  listed means true, unlisted means false. Keep all three entries even when
  values match; CTL does not use a top-level force default.
- Normalize source enhancement notation (`AC-02 (01)` to `AC-02-01`) without
  conflating enhancements with base controls. Source-listed controls must have
  CTL entries; metadata-only entries are valid. Preserve existing common and
  class-specific guidance, parameters, and histories. Do not impose FRR/KSI
  whole-field replacement semantics on CTL guidance or parameters.
- Keep [src/control-metadata.ts](src/control-metadata.ts) registered in the
  consistency checks and [tests/control-metadata.test.ts](tests/control-metadata.test.ts)
  in the integrated suite. Both force and annual-flag mismatches, missing CTL
  entries, and missing source lists must fail. Report mismatches with
  source-linked diagnostics in the consistency failure report.
- Treat the two FRR source rules as authoritative. Never edit them merely to
  make CTL metadata pass validation. An authorized source change requires
  corresponding derived metadata updates and checks; a metadata-only change
  must preserve source rules. There is no automatic CTL synchronization fixer.
- When reorganizing content, compare effective values and applicability before
  and after, and account for every existing variant field. Term extraction
  reads top-level supporting text but only statements inside class variants;
  moving supporting text can change derived terms. Do not silently alter terms
  or other metadata while deduplicating content.

## Commands And Side Effects

Run maintenance commands from `tools/`; consult [README.md](README.md) for the
full reference.

- `bun run check` runs typechecking and the test runner without rewriting the
  canonical files. Use focused tests while developing and the full check for
  changes to rules, schema, tooling, or tests.
- `bun run fix` and every `fix:*` alias write to the configured rules JSON by
  default. They also format that file even when no normalization is needed.
  There is no CLI dry-run mode. An alternate `--output` path can produce a
  separate candidate when fixes are needed; it does not authorize replacing the
  canonical file. Apply the Rules JSON Edit Guardrail to direct and indirect edits.
- `bun run export` writes a spreadsheet. `bun run hooks:install` changes the
  repository's Git hook configuration.
- The [pre-commit hook](../.githooks/pre-commit) formats and stages **both** the
  rules JSON and schema before running checks, even for a documentation or
  tooling commit. Inspect its potential changes before committing; the hook
  does not grant permission to change the rules JSON.

For documentation-only work, verify links, command references, and the diff;
do not run fixers or add tests solely to check prose. For other maintenance,
run checks appropriate to the change and report commands, failures, and warnings.
Keep existing data findings separate from regressions introduced by the change.
Metadata freshness, subset force order, and unused subset warnings are advisory;
they do not authorize rules edits. Review the final diff for unintended data
changes, generated files, and staging changes.

## Reporting Framework

`bun report` lists available reports; `bun report profile 20x a` and
`bun report profile rev5 c` list matching FRR rules, and `bun report overall`
prints dataset totals. Run from `tools/`; see [README.md](README.md#reports)
for the full counting and applicability contract.

- Keep [report.ts](report.ts) as the thin CLI: stdout for completed reports,
  stderr and a nonzero exit for errors. Reports are read-only and must not
  invoke fixers, write canonical files, or require network access.
- Register each report explicitly in [src/reports/index.ts](src/reports/index.ts)
  with its name, usage, description, argument count, and runner. The shared
  runner handles help, loading through existing configuration helpers, schema
  validation, and dataset metadata. Read schema-owned argument vocabularies
  through `src/schema-metadata.ts`.
- Add small report modules under `src/reports/`; separate calculations from
  text rendering. Reuse `src/traversal.ts` for requirement/indicator traversal.
  Add fixture tests and command examples when introducing reports. Extend
  `overall` by adding calculated fields and rendering labels with documented
  counting semantics rather than embedding calculations in the CLI.
- Profile matching considers shared and matching-framework data only. Combine
  common and bucket-specific subset declarations, then apply per-class
  `varies_by_class.<class>.applicable: true` or `applicable: false`.
  Omitting `applicable` inherits subset applicability. Other dimensions stay inherited.
  Require explicit type and class membership;
  empty lists match nothing. Include only rules whose own `affects` contains
  `Providers`; `Everyone` alone does not match. Do not add path, status, or date
  filters. Unresolved subsets and duplicate rule IDs are errors.
- Force totals use only primary force, resolving the requested class override
  against the top-level force.
  List rules by force: MUST, MUST NOT, SHOULD, SHOULD NOT, MAY, then unspecified,
  preserving dataset order within each group. Add a force header above each
  nonempty group with its count, such as `MUST (41):`, then a blank line; omit empty groups.
  Missing effective forces remain in collector totals as `unspecified`, with
  a visible diagnostic; report validation rejects incomplete effective content.
  Do not append party or force summaries. Print `0 rules` when no rules match.
- Overall counts FRR rulesets (including empty ones), populated subset buckets
  per ruleset/data scope, FRR rule entries, KSI indicator entries, and CTL
  control entries. Class variants do not multiply entries; absent CTL is zero.
- Test helpers with in-memory fixtures or cloned documents. Test CLI behavior
  and schema failure without modifying configured files. Run focused report
  tests, then `bun run check`, and separate existing findings from regressions.

## Changelog Generation

When asked to generate a changelog for the active branch, produce two separate,
screen-only outputs of the branch delta against `main`: the Markdown changelog
and a YAML entry as specified below. Do not create or modify a changelog file!

- Output the changelog as copy/pasteable Markdown. When responding in chat,
  place the changelog itself inside a fenced `markdown` code block; keep any
  explanatory notes outside the block.
- Use plain repository paths inside the changelog instead of clickable Markdown
  file links so the copied text remains portable.
- Use the branch merge base with `main` as the starting point and the current
  branch tip as the ending point. Prefer `git diff main...HEAD`,
  `git diff --name-status main...HEAD`, and
  `git log --reverse --format='%h %s' main..HEAD`.
- If `main` is missing or stale and network access is available, fetch it first;
  otherwise state which local ref was used.
- Treat committed branch changes as the changelog scope by default. Mention
  uncommitted workspace changes separately only when they affect the requested
  analysis or the user asks to include them.
- Parse JSON with a real JSON parser when comparing
  [fedramp-consolidated-rules.json](../fedramp-consolidated-rules.json) and
  [schemas/fedramp-consolidated-rules.schema.json](../schemas/fedramp-consolidated-rules.schema.json);
  avoid text-only diff analysis for rule content whenever structured access is
  practical.
- Compare the initial branch state to the final branch state, not commit by
  commit, unless a commit-level explanation is specifically requested.
- When commit messages mention an issue #, investigate that issue to see if the
  main comment contains a link to a FedRAMP discussion or comment such as "source"
  or "credit" or "src" etc., then analyze that
  discussion link and determine the users involved in the discussion and the link
  to the most important comment that generated the issue. Then at the end of the
  update summary add a message acknowledging the github user and their comment,
  using "(flagged by @github-user in [2026/##](comment))" or similar. If it can't
  be identified then skip this.
- For object items changed inside the `fedramp-consolidated-rules.json`
  such as FRR FRD KSI CTL etc.:
    - Start with the ID followed by the name in parentheses, i.e. "MKT-FRP-SOF (Scope of FedRAMP):"
    - Use the most recent `updated` `comment` from the current most recent commit and do
    - not generate your own summary. If the `updated` date is more than a week in the past
      then instead generate a summary and at the end add "(the `updated` array was not updated
      for this change)"
    - add a link to the `issue` if exists.
    - add acknowledgements and thread link if it exists
- Generally, large-scale mechanical changes to the JSON data itself are unexpected
  and should not happen, but if you notice a situation where a significant number
  of large-scale changes occur (such as the addition of a new metadata field within
  the JSON data) then summarize those changes in logical groups instead of listing
  them item by item. For example, a new object key named `example `being added to
  every FRD might be summarized as "Every FRD item had a new key added named `example`
  that [describe the changes]."
    - This should specifically include when more than 5 items have changes to the
      `controls` array - just summarize overall the number of items that were changed
      and that some number of controls were added (or explain the pattern if it is
      clear, such as the same control being added to a number of items)
- Do not mention the following specific mechanical changes that aren't important to
  humans:
  - if a term is added to `terms`
  - if something is added to `related`
  - if a `reference` or `reference_url` is added/changed/removed
  - changes to `info.version` or `info.last_updated`
- Use exactly these Markdown changelog sections, in this order:
  1. `Rules Changes`
     Summarize changes inside `fedramp-consolidated-rules.json` itself. Focus
     on rule, definition, indicator, FRR document, and metadata meaning changes.
  2. `Schema And Structure Changes`
     Summarize changes to
     `schemas/fedramp-consolidated-rules.schema.json` and corresponding
     structural changes in the rules JSON, such as top-level `info` changes,
     property additions, renamed applicability buckets, required fields,
     controlled vocabularies, and object shapes.
  3. `Tooling And Test Changes`
     Summarize support-code changes, CLI behavior, validators, fixers,
     package scripts, test harnesses, and test coverage.
- Keep bullets simple and high signal. Prefer a single line per bullet unless
  the change is complex enough that a short second sentence prevents ambiguity.
- Also mention how long it took to run in a separate comment (don't include it in
  the changelog itself)

### YAML Output

After the unchanged Markdown output, print a separate fenced `yaml` code block
so each format can be copied independently. The YAML contains only the dataset
changelog: rules and schema/structure changes, without tooling/test changes,
runtime, explanatory notes, or Markdown section headings.

The destination YAML document has a top-level `fedramp-consolidated-rules` key
whose value is a sequence of release entries. Output exactly one new sequence
entry to paste beneath that existing key; **do not repeat the top-level key**.
No existing changelog file is needed to generate this output. Use this field
order and structure:

- `version`: copy `info.version` from the branch-tip rules JSON. New versions use
  `CR26.v##`. Only a human maintainer increments the minor number. Checks may warn when
  an update needs a new version. Fixers and agents must preserve `info.version`.
- `last_updated`: the string from `info.last_updated` in that same JSON, not the
  date when the changelog is generated.
- `release`: the boolean `false` for a new interim entry; maintainers set it to
  `true` when intentionally preparing a formal release.
- `rules`: a sequence of strings corresponding to the Markdown `Rules Changes`
  bullets, with the Markdown bullet markers removed.
- `schema`: a sequence of strings corresponding to the Markdown
  `Schema And Structure Changes` bullets, with the bullet markers removed.
- `contributors`: a deduplicated sequence of quoted `@handle` strings credited
  in the included summaries, or `[]` when none were identified.

Reuse the same summaries, grouping, exclusions, IDs, names, issue links,
acknowledgements, and stale-`updated` notices as the Markdown output. Preserve
Markdown links and backticks as literal text inside the YAML strings. Do not
add a `tooling` field. If a category has no changes, use `rules: []` or
`schema: []` instead of a placeholder string or a null value.

Use spaces, never tabs. Start the release-entry dash with **two leading
spaces**, align its remaining field names at four spaces, and indent the
`rules` and `schema` sequence dashes by six spaces. Double-quote all string scalar
values, including the version and date (keep `release` a YAML boolean), and
escape embedded double quotes, backslashes, and line breaks correctly for YAML. Keep each summary on one
physical line. The copy/paste block must have this indentation (the values
below are illustrative):

```yaml
  - version: "CR26.v33"
    last_updated: "2026-10-31"
    release: false
    rules:
      - "FRD-ABC (Example Definition): Summary of the rule change."
    schema:
      - "Summary of the schema or structure change."
    contributors: []
```

Before printing, parse the proposed block with a YAML parser after prepending
`fedramp-consolidated-rules:\n`. Verify that it produces one release entry with
string `version` and `last_updated` values, a boolean `release`, and string
arrays for `rules`, `schema`, and `contributors`. If parsing cannot be run, disclose that limitation outside both code
blocks.

## Formal Release Maintenance

See [release/README.md](release/README.md). `CHANGELOG.yml` stores entries newest
first, with required `version`, `last_updated`, `release`, `rules`, and `schema`
fields, and optional `tooling` and `contributors` arrays. The branch-changelog
output above remains screen-only and omits tooling; it does not edit this file.

The manual release workflow rolls up the newest entry and consecutive older
`release: false` entries, stopping before the next `release: true`. Public notes
omit tooling. Do not change existing release boundaries or published entries
as part of tooling maintenance. Real publication requires `main` and a newest
entry with `release: true`; previews allow other branches and false entries.

Run `python -m unittest discover -s tools/release -p 'test_*.py'` in the release
virtual environment after changing the helper. Validate the workflow with
actionlint. Never use a real publication to test the helper; use its dry run.

## Reproducing the FedRAMP JSON downloads

Start with the root [consolidated rules](../fedramp-consolidated-rules.json) and [schema](../schemas/fedramp-consolidated-rules.schema.json) from the same revision. Validate the source, effective FRR/KSI content, and CTL agreement with its two FRR source lists as described under Class Metadata Maintenance. Build each export independently from that document. A rule can resolve to different content in different classes, so keep the input intact as you build each output. All data needed for the JSON exports comes from the consolidated JSON. The changelog supplies release notes for the download page.

### Choose the dataset

| Dataset | Targets | Top-level output |
| --- | --- | --- |
| Complete consolidated rules | One per release | Entire input document, including all metadata and collections |
| Definitions | One per release | `info` and the entire `FRD` collection, including all type buckets |
| 20x provider rules | Classes A, B, C | `info`, `FRR`, `KSI` |
| Rev5 provider rules | Classes B, C, D | `info`, `FRR`, `CTL` |

For definitions, run `bun tools/export-profile.ts definitions` from the repository root. The CLI copies the full FRD collection and omits `default_artifacts` from the release-level `info`. When the input supplies `info.meta`, preserve its baseline, set `generated` to true, and set `source` to `Generated by FedRAMP/rules/profile-export.ts`. Set `profiles` to an empty object for definitions or to the selected type and its single lowercase class for a provider export. If the input supplies a `default_artifacts` object, include a filtered copy under its original key. Keep the `FRR` entry for either type and the `KSI` entry for 20x only. An absent map stays absent. The source schema requires both keys whenever the map exists. Preserve the selected entries' values as supplied.

Use lowercase type keys (`20x`, `rev5`) for object lookups and filenames. The corresponding strings in `applicability.types` are exactly `20x` and `Rev5`. Class keys in `varies_by_class` and `assess_yearly_by_class` are lowercase. The class label written to subset metadata is uppercase.

### FRR selection for provider rules

For each ruleset at `FRR[rulesetId]`, visit the rules in `data.all` and then `data[typeKey]`. Treat a missing bucket as empty. Each bucket maps subset IDs to objects keyed by rule ID. Apply the same checks to both buckets, including rules under `all`.

Use the [provider profile CLI](export-profile.ts) for these downloads. It uses the same selector as the [profile report](src/reports/profile.ts). For `data.all`, read the common subset declaration. For a framework bucket, combine the common and matching type declarations’ type and class lists. Require the target type and a rule-level `affects` list containing `Providers`. Apply the FRR class flag to inherited class membership. Unresolved provider subsets and duplicate rule IDs are errors.

Preserve each selected rule’s ruleset, data bucket, subset, and ID. Omit empty subsets, buckets, and rulesets. Emit `"FRR": {}` for an empty selection.

Include every matching force. Selection does not filter on status, certification path, or effective dates. Readers still need those fields to determine when a rule applies to their offering. A missing effective statement or force on a selected FRR rule or any KSI indicator is a source validation error.

#### FRR ruleset metadata

Write each retained ruleset as `{ "info": ..., "data": ... }`. Copy its common `info` fields and the selected type's metadata block when present. Drop the other type's block. Collect the subset IDs retained in **either** output bucket. If the common or selected type metadata has a `subsets` map, filter each map independently to that set of IDs. Keep each surviving subset's own fields and applicability metadata, replacing only `applicability.types` and `applicability.classes` with single-element arrays for the target. For example, a Rev5 Class B export writes `["Rev5"]` and `["B"]`. Keep an existing subset map even if filtering leaves it empty. The single class label describes this download and loses the original subset membership, including whether a rule entered through a class exception.

#### Resolve class-specific content for FRR and KSI

Copy the common record and remove `varies_by_class` from the copy. Read the selected class variant from the original record. For every content field supplied by that variant, copy its entire value, including schema-permitted empty containers. Omitted fields inherit the common value. The local [class resolver](src/class-content.ts) implements this operation and removes the FRR selector `applicable`. Preserve all other common fields. Derive the fields to copy from the selected variant in the validated JSON, including fields that appear only in that variant. The release schema validates which keys are allowed. A second field list in consumer code would require a separate update whenever the schema gains a content field. Keep this logic in the rules checkout.

This operation preserves references and artifact maps as stored. Look up names in `terms` in the same release’s definitions download. A `related` rule ID can point outside the selected file. For example, in the CR26.v33 20x Class A download, FRC-CSO-PKG references CPO-CSO-OVR, which is available in the complete download. An entry’s resolved `artifacts` can still contain buckets for another framework.

For example, suppose a provider subset lists Class A and permits 20x. A provider rule in that subset has common `force: "SHOULD"` and a Class B variant `{"applicable": true, "force": "MUST", "following_information_bullets": []}`. The 20x B export includes the rule with `force: "MUST"`, an empty bullet list, and no `varies_by_class`. The 20x A export inherits the common force and bullets if it has no A variant.

### KSI content for 20x

Copy every theme at `KSI[themeId]` and preserve its metadata. Rebuild its `indicators` map with every original indicator ID, applying the FRR/KSI field replacement procedure to each record. The exporter applies no audience, force, or class membership test to indicators. An indicator without a variant for the target class still appears with its common content. Preserve empty themes and indicator maps.

### CTL content for Rev5

For each `CTL[familyId][controlId]`, look up `control.varies_by_class[classKey]`. The current schema requires a variant with a force for every B, C, and D control. Include only controls whose selected class force is `MUST`, including baseline controls with only metadata. Every control in IVV-CSF-AIA must appear in FRC-CSF-BSL for the same class. A violation fails validation before the CLI writes output. A missing variant or force on an existing control is a source error. For every selected control, require `assess_yearly_by_class[classKey]` to be a JSON boolean. Preserve `false` as well as `true`. A missing or non-boolean flag on a selected control fails the export.

Copy the control and replace its two class maps with one-entry maps. Keep the full selected variant nested under `varies_by_class[classKey]` and the annual assessment flag under `assess_yearly_by_class[classKey]`. Preserve every other control field, including common guidance and parameters. Keep class-specific guidance and parameters nested. A false annual flag means the control is absent from the IVV-CSF-AIA list for that class. Keep the original family and control IDs, omit families with no selected controls, and emit `"CTL": {}` if none qualify or the source has no `CTL` collection.

### Filenames, serialization, and verification

Use the stems `fedramp-consolidated-rules`, `fedramp-definitions`, and `fedramp-providers-{typeKey}-class-{classKey}-rules`. Write each dataset in both forms:

| Location | Formatted | Minified |
| --- | --- | --- |
| `sources/latest/` | `{stem}.json` | `{stem}-min.json` |
| `sources/{version}/` | `{stem}-{version}.json` | `{stem}-{version}-min.json` |

Use `info.version` for the versioned path. Both locations receive identical bytes for a given form. The formatted complete export preserves the original UTF-8 file text. For other formatted exports the reference encoder uses `JSON.stringify(data, null, 2) + "\n"`. All minified exports use `JSON.stringify(data)` with no trailing newline.

These paths belong to the FedRAMP/2026 website. This repository’s [release workflow](release/README.md#consumer-urls-and-history) publishes the consolidated data and schema under different filenames. Its ZIP uses `.min.json` and its Pages URLs serve minified JSON without that suffix.

The complete download can be checked against the consolidated schema. Definitions and provider downloads are projections. They omit required collections, and a Rev5 control retains only one of the three required class keys. Verify each projection against the same source revision. Compare parsed records, IDs, array order, missing fields, empty containers, and booleans. Check filenames, newlines and byte equality separately.

Verify each provider profile against the canonical input. A downstream checkout invokes the CLI from its pinned copy of this repository. Downstream actions own filenames, serialization variants, and publication. Previously generated website files can help identify changes when migrating consumers.
