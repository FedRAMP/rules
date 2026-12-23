# Instructions for maintenance agents

These instructions cover changes to rules, schema, tools, tests, documentation, and branch changelogs. Use the Bun version in [mise.toml](../mise.toml) for parity with GitHub Actions. Follow [setup](README.md#setup) and prefix Bun commands with `mise exec --` if mise is inactive in your shell. Run Bun maintenance commands from `tools/` unless the command specifies the repository root.

The [shared framework](../TEST-FRAMEWORK.md) implements the [audit decisions](../TEST-AUDIT.md). Keep the package independently installable. For Phase 7B verification use `gpt-6.3-astra` subagents with `medium` reasoning for [independent review](../TEST-FRAMEWORK.md#independent-review). Keep both source files and the schema read-only for this work, including during review. See the [integration evidence and remaining gates](../TEST-INTEGRATION.md).

## Editing and validation

- Keep Phase 4 content scoped to pilot participants in reports, profile exports, and other tooling. Consolidated lookups must resolve against the consolidated file alone. A pilot lookup may inherit consolidated entries and use the overlay entry when both define the same ID. Running checks or fixes on both files does not extend pilot applicability to other offerings.
- Edit the canonical rules JSON only when the user specifically requests it. If a tooling or test task reveals a data issue, report the ID, path, and effect. If resolving the task requires a rules edit outside the request, describe the proposed rule or metadata change and obtain approval first.
- Keep rule IDs stable unless correcting or changing an ID is part of the task. Preserve schema-driven property order. Update entry history when changing meaning. Use the file’s current `info.version` and combine changes for the same version in one comment. See [update history](README.md#update-history). A maintainer increments the version.
- Test validators with in-memory fixtures or cloned documents. A requested check may reveal existing errors or warnings. Keep those findings visible and distinguish them from regressions.
- Run `bun run setup:validation` to install both frozen Bun projects. Use the [Python environment](README.md#setup) for full and release builds. Run `bun run check` for source feedback and `bun run test:all` for integrated checks. Use `--format both` to capture JSON on stdout and text on stderr. Status `2` means some work could not complete. Keep independent errors, warnings and unavailable checks visible.
- The [push workflow](../.github/workflows/check.yml) runs the same `test:all` command on every push, including documentation changes. Check links, examples, command references and `git diff --check` for guide edits. The [hosted checklist](../TEST-HOSTED.md) covers a separate fork session. Keep required-check settings and release dispatch outside local testing.
- Add a validator once to the [source](validation/src/suites/rules.ts) or [output](validation/src/suites/outputs.ts) registry. Use the shared loader, record indexes, class resolver and rendering. Add positive and controlled examples to the [explicit tools suite](validation/tests/suite.test.ts) and source cases to the [failure catalog](validation/test-failures.json). Report the file, record, pointer, expected and observed values, and correction. Review [schema refreshes](README.md#catalog-and-schema-review) separately. Never approve a schema during validation.
- When restructuring authorized data, compare applicability and effective values for every affected class, including Rev5 forces and annual flags against both source rules. Keep bulk ordering changes separate. Test [repairs](README.md#fixes) on independent copies. `bun run repair` asks before writing in place. Use `--preview` for a read-only plan. The [hook and installer](README.md#git-hooks-and-ci) were removed. Leave local Git settings alone.
- For release changes follow the [offline checks](release/README.md#local-checks). Use `test:outputs --build` on the actual prepared candidate. Keep production eligibility, remote preview and publication outside validation. Never invoke the service client as a test.

## Reports and exports

Keep reports read-only. Register new reports in `src/reports/index.ts`, use the shared profile selector and class resolver, and add a command example. Keep independent JSON export coverage under [decisions 20 and 21](../TEST-AUDIT.md#21-text-reports-and-command-behavior). The profile report filters by type, class, and provider audience. A determination about a particular offering also requires its certification path and the relevant dates. [Report contracts](README.md#reports)

Use `bun tools/export-profile.ts` from the repository root with `definitions`, `20x A` through `20x C`, or `rev5 B` through `rev5 D`. The exporter validates the source and emits one formatted JSON document to stdout. Preserve split release metadata, resolved rule content, and profile scope. Verify each projection against the same source revision. Callers own the filenames, minification, and publication. [Provider and definitions output](README.md#provider-profile-and-definitions-json)

## Changelog generation

By default, return a branch changelog in chat as separate Markdown and YAML blocks. An explicit request to edit `CHANGELOG.yml` authorizes updating the file. When editing it, review the existing entries, combine duplicates or superseded changes, and preserve existing release boundaries unless the request changes them.

1. Capture the full tip with `git rev-parse HEAD`. Look up each version separately in `CHANGELOG.yml`. Use `fedramp-consolidated-rules` for the consolidated JSON (`info.meta.baseline` + `.v` + `info.version`) and `20x-phase4-pilot-rules` for the pilot JSON (`info.meta.overlay_name` + `.v` + `info.version`). Use that version's `commit` as the last reviewed revision. Check it with `git merge-base --is-ancestor "$commit" "$tip"`, then review `git diff "$commit" "$tip"` and `git log "$commit..$tip"`. If the checkpoint equals the tip, there are no new commits. Keep working-tree changes separate unless requested.
   - For a first entry without a checkpoint, compare `git diff main...HEAD` and inspect `git log main..HEAD`. Refresh a missing or stale base when possible. State which ref you used if a refresh is unavailable. If a saved checkpoint becomes unavailable or is no longer an ancestor after a rebase, explain the issue and reconcile the existing entry against the branch diff before replacing it.
   - Merge new findings into that version's existing summaries and credits. Revise superseded bullets and remove reverted changes. Keep pilot requirements and credits out of consolidated notes. Record the full reviewed tip in each updated entry's `commit`, even when the last change to that file was earlier. Leave historical releases unchanged. The checkpoint marks review progress. It does not establish when a record first appeared.
2. Parse both revisions of the JSON and schema. Summarize the final effect of the branch. For an individual record, begin with its ID and name and use the latest relevant `updated` comment. For the working version use that file's `info.last_updated`. For older two-digit versions match the full release name in the same dataset's changelog section and use its `last_updated`. For historical identifiers consult the original dataset at the matching revision. A date in a legacy ID gives chronology only. Leave the update date unknown if it cannot be verified. If the history is over a week old or misses the change, summarize from the diff and append “(the `updated` array was not updated for this change)” when that is accurate.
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
