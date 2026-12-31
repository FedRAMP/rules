# Instructions for maintenance agents

**Leave changes uncommitted for user review.** Before committing on `main`, pushing to `main`, or merging into `main`, follow the [repository review requirement](../AGENTS.md). The user must review the current changes and explicitly approve the action. Approval to commit alone does not authorize a push.

These instructions cover changes to rules, schema, tools, tests, documentation, and branch changelogs. Use the Bun version in [mise.toml](../mise.toml) for parity with GitHub Actions. Follow [setup](README.md#setup) and prefix Bun commands with `mise exec --` if mise is inactive in your shell. Run Bun maintenance commands from `tools/` unless the command specifies the repository root.

Keep the [validator](docs/validation.md) independently installable. For tooling and verification work keep all source documents and the schema read-only. Use independent copies for mutations. The [fork verification record](docs/verification.md) captures the completed transition. [Deferred proposals](docs/deferred-work.md) require separate review.

On this fork, target only `FedRAMP/rules-tmp` for GitHub actions. Verify the remote and repository ID before writing. Leave the parent repository, release tags, required checks and protections alone during tooling changes.

## Editing and validation

- Keep Phase 4 content scoped to pilot participants in reports, profile exports, and other tooling. Consolidated lookups must resolve against the consolidated file alone. Each overlay resolves its own entries first and may inherit consolidated entries. Checking or repairing all sources does not change pilot applicability or make the draft effective.
- Edit the canonical rules JSON only when the user specifically requests it. If a tooling or test task reveals a data issue, report the ID, path, and effect. If resolving the task requires a rules edit outside the request, describe the proposed rule or metadata change and obtain approval first.
- Keep rule IDs stable unless correcting or changing an ID is part of the task. Preserve schema-driven property order. Update entry history when changing meaning. Use the file’s current `info.version` and combine changes for the same version in one comment. See [update history](README.md#update-history). A maintainer increments the version.
- Test validators with in-memory fixtures or cloned documents. A requested check may reveal existing errors or warnings. Keep those findings visible and distinguish them from regressions.
- Run `bun run setup:validation` to install both frozen Bun projects. Run `bun run check` for source feedback and `bun run test:all` for integrated checks. Use `--format both` to capture JSON on stdout and text on stderr. Status `2` means some work could not complete. Keep independent errors, warnings and unavailable checks visible.
- The [validation workflow](../.github/workflows/check.yml) runs `test:all` on ordinary pushes. On PRs and pushes to main and on manual validation, [`test:full`](docs/validation.md#full-validation) adds live links, consolidated version and timing advice, workflow lint and complete ZIP verification. No path filters apply. Check links, examples, command references and `git diff --check` for guide edits. Keep required-check settings and release dispatch outside local testing.
- Add a validator once to the [source](validation/src/suites/rules.ts) or [output](validation/src/suites/outputs.ts) registry. Use the shared loader, record indexes, class resolver and rendering. Add positive and controlled examples to the [explicit tools suite](validation/tests/suite.test.ts) and source cases to the [failure catalog](validation/data/test-failures.json). Report the file, record, pointer, expected and observed values, and correction. Register repository-only checks in the [full suite](ci/full.ts) and import their offline tests in the [host suite](ci/tests/suite.test.ts). Review [schema refreshes](docs/validation.md#catalog-and-schema-review) separately. Never approve a schema during validation.
- When restructuring authorized data, compare applicability and effective values for every affected class, including Rev5 forces and annual flags against both source rules. Keep bulk ordering changes separate. Test [repairs](README.md#fixes) on independent copies. `bun run repair` asks before writing in place. Use `--preview` for a read-only plan. The [hook and installer](README.md#git-hooks-and-ci) were removed. Leave local Git settings alone.
- For release changes follow the [offline checks](docs/releases.md#local-checks). Use only the consolidated dataset for releases, exports and release notes. Leave other datasets on direct links. Use `test:outputs --build` on the actual prepared candidate. Keep production eligibility, remote preview and publication outside validation. Never invoke the service client as a test.

## Reports and exports

Keep reports read-only. Register new reports in [reports/index.ts](reports/index.ts), use the shared profile selector and class resolver, and add a command example. Keep independent JSON export coverage in the [output suite](validation/src/suites/outputs.ts). The profile report filters by type, class, and provider audience. A determination about a particular offering also requires its certification path and the relevant dates. [Report contracts](README.md#reports)

Use `bun tools/export-profile.ts` from the repository root with `definitions`, `20x A` through `20x C`, or `rev5 B` through `rev5 D`. Append `--enriched` to a provider request or use `consolidated --enriched` for [generated references and terms](README.md#enriched-json). Keep these fields out of the sources and schema. The exporter validates the source and emits one formatted JSON document to stdout. Preserve split release metadata, resolved rule content, and profile scope. Verify each projection against the same source revision. Callers own the filenames, minification, and publication. [Provider and definitions output](README.md#provider-profile-and-definitions-json)

## Changelog generation

**Use FULL by default.** Describe what changed for someone upgrading from the previous release to the reviewed tip. Return separate Markdown and YAML blocks in chat. Edit `CHANGELOG.yml` only on explicit request. The review mode and permission to edit are independent.

Capture `tip=$(git rev-parse HEAD)` once. Keep uncommitted changes separate unless requested. Review each dataset independently, using its filename without `.json` as the changelog key. Read the version at the captured tip. Combine `info.meta.baseline` for consolidated rules or `info.meta.overlay_name` for overlays with `.v` and `info.version`.

### FULL review

Rebuild the current version's summaries and credits from scratch, even if its `commit` equals the tip. Choose the starting point separately for each dataset.

- **Previous release available.** Set `previous` to the preceding release name in the same dataset's history. Resolve `base=$(git rev-parse --verify "refs/tags/$previous^{commit}")` or use an equivalent verified release revision. Check the dataset identity and version there. Compare `git diff "$base" "$tip"` and inspect `git log "$base..$tip"`. Include work before the version bump and the bump commit itself. For example, comparing CR26.v33 to the v34 tip captures the introduction of MKT-CSO-PMI. Starting at the first v34 snapshot would miss it.
- **Confirmed first version.** Treat the dataset as absent at the start. Summarize its complete final contents and scope. Trace its history from creation, including the opening commit. Review shared schema and tooling only for changes relevant to that dataset.
- **Unverified history.** Missing history alone does not establish a first version. A review checkpoint, moving tag or branch point cannot establish a release boundary. If the previous release cannot be verified, report the gap and leave that entry unchanged. Never silently switch to INCREMENTAL.

Use existing bullets to check for omissions and attribution. Retain only claims supported by the comparison. Remove stale bullets and credits even when a whole category becomes empty.

### INCREMENTAL review

Use only on explicit request. Read `commit` from the matching dataset and version. Verify it with `git merge-base --is-ancestor "$commit" "$tip"`. If the checkpoint is missing, unavailable or no longer an ancestor, explain why and use FULL for that dataset. If it equals the tip, report no new commits.

Otherwise review `git diff "$commit" "$tip"` and `git log "$commit..$tip"`. Reconcile the changes with the existing summaries and credits. Check affected items against the FULL starting point to remove reversions and combine repeated edits. Preserve unaffected findings.

### What to include

- Parse the JSON and validate each available endpoint against the schema from that revision. Record release names, `info.last_updated` dates and full commit IDs separately from the changelog bullets. Report unavailable or failed validation and leave an incomplete entry's checkpoint unchanged.
- Use the endpoint comparison to decide what belongs for rules, definitions, indicators, controls, schema, tooling and tests. Omit experiments that disappeared, fully reverted changes and intermediate designs, even if an `updated` comment or existing bullet still mentions them. For a chain of renames, report only the original and final names. For mergers or splits, check `supersedes` against both snapshots and identify all final successors.
- Assign each change and its credits to the dataset where it survives. Label pilot-specific content and draft proposals clearly. A proposal introduced in consolidated rules and moved to the enforcement draft during the same version belongs only in the draft entry.
- Use commit history to trace issues and contributors, including work before a move into a new dataset. Read relevant issues and follow credit links to the original discussion. Link the issue and credit identifiable reporters by handle and comment link. Omit uncertain attribution and credits tied solely to discarded changes.
- Begin an individual record summary with its ID and name. Use its latest relevant `updated` comment when it agrees with the diff. For older two-digit versions, match the full release name in that dataset's changelog to obtain `last_updated`. For legacy identifiers, consult the original dataset. Leave unverified dates unknown. If the history is over a week old or misses the change, summarize from the diff. Append “(the `updated` array was not updated for this change)” only for a substantive record change missing from its history.
- Group shared wording and minor corrections. Report schema-only changes once in `schema`, including field renames across records. Neither schema-only changes nor mechanical restructuring require individual `updated` entries or missing-history warnings. If more than five records change their `controls` arrays, give the count and summarize the mapping changes. Omit mechanical term additions, related-ID additions, reference changes and routine version/date bumps.

In both modes, set each completed entry's `commit` to the full reviewed tip, even when its dataset last changed earlier. Preserve previous versions, unrelated entries and existing release flags unless explicitly asked to change them. When editing the file, include applicable tooling summaries in `tooling`.

### Markdown output

Use a fenced `markdown` block with exactly these sections, in order: `Rules Changes`, `Schema And Structure Changes`, and `Tooling And Test Changes`. Use short bullets and portable repository paths. Report elapsed time separately.

### YAML output

Use a separate fenced `yaml` block with one entry per affected dataset under its own key. Use the combined release name and the dataset's `info.last_updated`. A draft has `release: false`. Keep the same version while preparing it. Publication advances exactly one number from the latest published consolidated version. Use the same rules and schema bullets as the Markdown, without bullet markers, and deduplicate handles credited in those summaries. The paste-ready entry omits tooling. Example layout:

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

Double-quote all strings. Keep each summary on one physical line, with list dashes indented six spaces. Use empty arrays for empty categories. Parse the block under the dataset key and verify string version/date, boolean release, and string arrays. When editing the actual file, parse the full document and follow the [release entry contract](docs/releases.md#prepare-a-version), which also permits tooling entries.
