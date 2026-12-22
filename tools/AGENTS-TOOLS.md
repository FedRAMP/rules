# Instructions for maintenance agents

These instructions cover changes to rules, schema, tools, tests, documentation, and branch changelogs. Run Bun maintenance commands from `tools/` unless the command specifies the repository root.

## Editing and validation

- Keep Phase 4 content scoped to pilot participants in reports, profile exports, and other tooling. Consolidated lookups must resolve against the consolidated file alone. A pilot lookup may inherit consolidated entries and use the overlay entry when both define the same ID. Running checks or fixes on both files does not extend pilot applicability to other offerings.
- Edit the canonical rules JSON only when the user specifically requests it. If a tooling or test task reveals a data issue, report the ID, path, and effect. If resolving the task requires a rules edit outside the request, describe the proposed rule or metadata change and obtain approval first.
- Keep rule IDs stable unless correcting or changing an ID is part of the task. Preserve schema-driven property order. Update entry history when changing meaning. Use the file’s current `info.version` and combine changes for the same version in one comment. See [update history](README.md#update-history). A maintainer increments the version.
- Test validators with in-memory fixtures or cloned documents. A requested check may reveal existing errors or warnings. Keep those findings visible and distinguish them from regressions.
- Use the shared configuration, traversal, class resolver, schema validation, and consistency helpers. When restructuring data, compare effective values and applicability for every affected class before and after. Moving supporting text can change derived terms. For Rev5 controls, verify baseline forces and annual flags against their two FRR source rules. [Implementation reference](README.md#configuration-and-implementation)
- For changes to rules, schema, tools, or tests, run focused checks during development and `bun run check` for integrated validation. For documentation alone, verify links, command references, examples, and `git diff --check`. For release helper or workflow changes, use the [release checks](release/README.md#local-checks).
- Keep errors and warnings in the human-readable summary at the end of `bun run check`. Give the affected file, location, and corrective action. For rules checks, use `rulesTest`, `RulesFailure`, and `warn` from [tests/rules-test.ts](tests/rules-test.ts). Verify the summary with fixtures when adding checks.
- All `fix` commands, including aliases, can rewrite and format both rules files. Use a separate `--output` path to produce a consolidated candidate or add `--target overlay` for a Phase 4 candidate. Installing Git hooks changes repo configuration. The pre-commit hook formats and stages **both** canonical JSON files before running checks, including on documentation commits. [Fix flags](README.md#fixes) and [hook behavior](README.md#git-hooks-and-ci)

## Reports and exports

Keep reports read-only. Register new reports in `src/reports/index.ts`, use the shared profile selector and class resolver, and add fixture tests and a command example. The profile report filters by type, class, and provider audience. A determination about a particular offering also requires path, status, and date. [Report contracts](README.md#reports)

Use `bun tools/export-profile.ts` from the repository root with `definitions`, `20x A` through `20x C`, or `rev5 B` through `rev5 D`. The exporter validates the source and emits one formatted JSON document to stdout. Preserve split release metadata, resolved rule content, and profile scope. Verify each projection against the same source revision. Callers own the filenames, minification, and publication. [Provider and definitions output](README.md#provider-profile-and-definitions-json)

## Changelog generation

By default, return a branch changelog in chat as separate Markdown and YAML blocks. An explicit request to edit `CHANGELOG.yml` authorizes updating the file. When editing it, review the existing entries, combine duplicates or superseded changes, and preserve existing release boundaries unless the request changes them.

1. Capture the full tip with `git rev-parse HEAD`. Look up each version separately in `CHANGELOG.yml`. Use `fedramp-consolidated-rules` for the consolidated JSON (`info.meta.baseline` + `.v` + `info.version`) and `20x-phase4-pilot-rules` for the pilot JSON (`info.meta.overlay_name` + `.v` + `info.version`). Use that version's `commit` as the last reviewed revision. Check it with `git merge-base --is-ancestor "$commit" "$tip"`, then review `git diff "$commit" "$tip"` and `git log "$commit..$tip"`. If the checkpoint equals the tip, there are no new commits. Keep working-tree changes separate unless requested.
   - For a first entry without a checkpoint, compare `git diff main...HEAD` and inspect `git log main..HEAD`. Refresh a missing or stale base when possible. State which ref you used if a refresh is unavailable. If a saved checkpoint becomes unavailable or is no longer an ancestor after a rebase, explain the issue and reconcile the existing entry against the branch diff before replacing it.
   - Merge new findings into that version's existing summaries and credits. Revise superseded bullets and remove reverted changes. Keep pilot requirements and credits out of consolidated notes. Record the full reviewed tip in each updated entry's `commit`, even when the last change to that file was earlier. Leave historical versions and the first-appearance commits in `tools/version-history.json` alone.
2. Parse both revisions of the JSON and schema. Summarize the final effect of the branch. For an individual record, begin with its ID and name and use the latest relevant `updated` comment. Find the update’s date by matching its exact version in the appropriate list in [version-history.json](version-history.json). Use the dataset’s `info.last_updated` for a new working version and the stored `date` for older revisions with dated entries. If the history is over a week old or misses the change, summarize from the diff and append “(the `updated` array was not updated for this change)” when that is accurate.
3. Read issues referenced in commits and follow source or credit links to the originating discussion. Link the issue and credit the identifiable reporter with their handle and a link to their comment. Omit uncertain attribution.
4. Group shared wording, schema-wide changes, and minor corrections. If more than five records change their `controls` arrays, give the number of records and summarize the mapping changes. Omit mechanical term additions, related-ID additions, reference changes, and routine version/date bumps.

### Markdown output

Use a fenced `markdown` block with exactly these sections, in order: `Rules Changes`, `Schema And Structure Changes`, and `Tooling And Test Changes`. Use short bullets and portable repository paths. Report elapsed time separately.

### YAML output

Use a separate fenced `yaml` block with one entry per affected dataset under its own key. Use the combined release name and the dataset's `info.last_updated`. A new interim entry has `release: false`. Use the same rules and schema bullets as the Markdown, without bullet markers, and deduplicate handles credited in those summaries. The paste-ready entry omits tooling. Example layout:

```yaml
fedramp-consolidated-rules:
  - version: "CR26.v33"
    last_updated: "2026-12-03"
    commit: "43e916b3ad2c2a82b1bc682df894ec10de25f195"
    release: false
    rules: []
    schema: []
    contributors: []
```

Double-quote all strings. Keep each summary on one physical line, with list dashes indented six spaces. Use empty arrays for empty categories. Parse the block under the dataset key and verify string version/date, boolean release, and string arrays. When editing the actual file, parse the full document and follow the [release entry contract](release/README.md#prepare-a-version), which also permits tooling entries.
