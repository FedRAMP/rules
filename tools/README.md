# Rules maintenance tools

Start here for local commands. Read the [maintenance instructions](AGENTS-TOOLS.md) before changing rules or writing changelog entries.

| Task | Guide |
| --- | --- |
| Understand or extend checks, test a packed validator | [Validation](docs/validation.md) |
| Build a ZIP and loose JSON, verify a candidate, operate the fork | [Releases](docs/releases.md) |
| Review the completed migration, test runs and release hashes | [Verification record](docs/verification.md) |
| Assess remaining policy and compatibility questions | [Deferred work for review](docs/deferred-work.md) |

## Setup

Use a Git clone for the full suite. The tools and validator require Bun 1.5.0 or later. Source archives exclude separately distributed datasets. From the repository root use the Bun version in [mise.toml](../mise.toml).

```sh
mise install
cd tools
mise exec -- bun run setup:validation
mise exec -- bun run check
```

Run the commands below from `tools/` with the pin active. Prefix them with `mise exec --` if needed. Setup installs both locked projects with lifecycle scripts disabled. With a populated writable Bun cache, use `bun run setup:validation --offline`. The full suite also uses this cache to exercise a separate installation.

## Directory map

| Path | Responsibility |
| --- | --- |
| [configs/](configs/) | Repository input paths for [reports and exports](configs/rules.json) and [validation](configs/validation.json) |
| [rules/](rules/) | Load and validate production data, traverse rules and resolve class content for both commands |
| [explore/](explore/) | Build the [Rules Explorer](#rules-explorer) for the current checkout |
| [reports/](reports/) | Text report commands and formatting. [report.ts](report.ts) is the command entry point. |
| [export-profile.ts](export-profile.ts) | Public JSON exporter. Its path is recorded in the generated metadata. |
| [validation/](validation/) | Independently installable validator with its own [source](validation/src/), [test suite](validation/tests/) and [packaged data](validation/data/) |
| [release/](release/) | Local release CLI, candidate identity, fork restrictions and GitHub service client |
| [ci/](ci/) | Run repository-specific checks, verify report completeness and format Actions summaries |
| [scripts/](scripts/) | Install the two projects and pack the validator |
| [docs/](docs/) | Current guides, verification evidence and proposed work |

Each Bun project keeps its own package manifest, lock and TypeScript configuration at its root. The host compiler checks the commands and their imports. The package compiler checks the portable validator and its tests.

## Checks

Use `bun test` or `bun run test` for offline work. Both show each test and its timing as it runs. Use `bun run test:all` for the structured offline report and `bun run test:full` to reproduce the [main and PR workload](../.github/workflows/check.yml).

Source checks discover every regular `.json` file in the repository root, including untracked files. Keep generated reports and scratch JSON in a subdirectory or outside the checkout. Each overlay can reference the consolidated rules and its own entries. The [discovery settings](docs/validation.md#configuration-and-packaging) keep overlays separate from exports and releases.

| Command | Scope |
| --- | --- |
| `bun run check` (also `check:rules`) | Check the consolidated source and each overlay. Validate schema, semantics, citations, controls, history, ID order and formatting. |
| `bun test` or `bun run test` | Run the Bun tests, both TypeScript checks, all source validations, the validator catalog and generated cases, and export and release checks. |
| `bun run test:unit` | Run local Bun tests, including `ci/tests/integration.test.ts`. Skip the validator integration and portability tests, typechecks and aggregate suite entry points. |
| `bun run test:tools` | Typecheck both projects, run the explicit tests and packed consumer, catalog and short seeded pass. The source result remains separately visible. |
| `bun run test:exports` | Check definitions, provider profiles, enriched exports and unsupported requests. |
| `bun run test:release` | Check consolidated changelog, source agreement, pending versions and readable/compact JSON pairs. |
| `bun run test:outputs` | Run every consolidated source check and both groups of output checks against one build. |
| `bun run typecheck` | Run the TypeScript compiler without emitting files. |
| `bun run test:all` | Run the same offline checks with explicit test entry points, completion checks and a combined report. Output checks share a temporary build. The host tests use a separate disposable release candidate. |
| `bun run test:full` | Include the offline workload, 48 generated cases, complete ZIP inventory, Git comparison, live links and workflow lint. |
| `bun run test:integration` | Check sources and compare consolidated content, version and planned date with a Git revision. |
| `bun run test:links` | Check sources and inspect links in all datasets. This sends unauthenticated HTTP requests to public addresses. |

For [full validation](docs/validation.md#full-validation) use a Git clone with main history, mise and curl on PATH. `mise install` provides actionlint 1.7.12 and ShellCheck 0.11.0. The two focused commands run just the indicated extra checks alongside the source checks.

```sh
bun run test:full
bun run test:integration --base origin/main --as-of 2026-12-23
bun run test:links --format json
```

Use Bun's file or name filters to focus a local run. For example, `bun test ./ci/tests/suite.test.ts -t '^offline '` runs the five additional checks. The native commands use Bun's exit status.

For validator reports, use `--format json` for machine output or `--format both` to keep diagnostics on stderr. For compatibility, `bun run test` sends `--format`, `--project`, `--build`, `--keep-build` and `--seed` to `test:all`. Validator status 0 means successful completion, 1 means defects and 2 means incomplete work. Inspect the baseline, unavailable checks, findings and nested `schemaErrors`. [Reading results and replaying builds](docs/validation.md#reading-results)

```sh
work=$(mktemp -d)
bun run --silent test:all --keep-build "$work/build" --format both > "$work/all.json"
bun run test:outputs --build "$work/build"
bun run release:build --out "$work/release"
```

The last command makes a separate, versioned distribution with loose files, notes and verification results. Use a new destination each time. [Offline release guide](docs/releases.md#local-checks)

## Rules Explorer

After [setup](#setup), run these commands from `tools/` and open
[the local explorer](http://127.0.0.1:8731/). Rebuild and refresh after edits.

```sh
bun run explore:build
python3 -m http.server 8731 --bind 127.0.0.1 --directory ../dist/explore
```

**Changes** shows current rules and definitions with an `updated` entry matching
`info.version`, plus current IDs named in that version’s consolidated `rules`
bullets in [CHANGELOG.yml](../CHANGELOG.yml). **Changelog only** marks the
second group when there is no matching record update. Open **Changelog** to
read all the bullets, including references to removed IDs. Until that entry
exists, the explorer uses record updates alone. Unrecorded edits can be absent.

**All** searches the entire current collection. Press `/` to search, or open
a record ID to share a link with the current filters. A provider profile
selects class-specific rules and wording. The change comment belongs to the
record as a whole. Audience, path, force and designation filters apply to
rules. Use the type filter to hide definitions. **Graph** connects the visible
records through citations, matching terms and rule designations. **Connections**
also lists links outside the results.

Expand **Supporting list** for `following_information` or **Categories** for
the ordered names and descriptions in `following_categories`. The explorer
shows [each list](../README.md#supporting-lists) with its statement and labels
the classes when they use different lists.

The build combines the page, CSS and browser JavaScript into a single
`index.html` in the ignored `dist/explore/` directory. It writes a manifest and
[minified enriched exports](#enriched-json) for the consolidated data and each
declared provider profile. The browser loads the consolidated file first and
fetches profiles as needed. Serve that directory over HTTP.

For one-time setup on `FedRAMP/rules-tmp`, choose **GitHub Actions** under
**Settings → Pages → Build and deployment → Source**. The
[Rules Explorer workflow](../.github/workflows/explore.yml) publishes that
directory on each push to `main`. This public working copy uses the exporter’s
schema and control checks. The separate validation and release workflows
continue to report source issues independently.

## Provider profile and definitions JSON

```sh
bun export-profile.ts definitions
bun export-profile.ts 20x A
bun export-profile.ts rev5 C
```

The exporter writes a single formatted JSON document to stdout. Invalid inputs exit nonzero and send diagnostics to stderr. From another project, call `bun /path/to/checkout/tools/export-profile.ts`. It resolves its inputs from the checkout.

Only consolidated rules supply these downloads. Definitions include FRD and release metadata without default artifacts. Provider exports support 20x A–C with resolved indicators and Rev5 B–D with baseline controls and annual flags. Arguments are case-insensitive. The [selector](rules/profile.ts) matches type, class and provider audience within a single declaration, honors class overrides and checks the rule audience. The [control checker](rules/control-metadata.ts) compares force and annual flags against FRC-CSF-BSL and IVV-CSF-AIA.

Each exported [subset](../README.md#frr-subset-applicability) retains `applicability.stakeholder`. Its `applicability.profiles` map keeps the selected type and class on each path covered by at least one selected rule. For example, `20x A` keeps only Program. In `rev5 B`, `FRC.APP` keeps both Program and Agency, while `FRC.APS` keeps only Agency.

### Enriched JSON

Use `--enriched` for a provider profile or the complete consolidated dataset. Each command still writes one formatted document to stdout. Definitions have no enriched variant.

```sh
bun export-profile.ts 20x A --enriched
bun export-profile.ts rev5 C --enriched
bun export-profile.ts consolidated --enriched
```

#### Dataset metadata

Each enriched file has three [generated fields](rules/dataset-enrichment.ts) under `info.enriched`. They describe the records in that file after profile selection and class resolution.

| Field | How to use it |
| --- | --- |
| `summary` | Read counts of definitions, rulesets, rules, themes, indicators and controls. Use `rules`, `indicators`, `by_ruleset` and `by_theme` for totals and counts by force. |
| `index` | Look up a record by ID. Each entry has a `kind` (FRD, FRR, KSI or CTL), a display `name` and a JSON Pointer `path` into this file. Search or filter by definition aliases, category, ruleset, subset, theme, family, force or normalized control IDs where available. |
| `control_mappings` | Look up a control by CTL ID. Each entry has an `oscal_id` and lists the IDs of any linked `rules` and `indicators`. Follow those IDs through `index` to read the records. |

For example, these lookups in the 20x Class B export find a rule and the records mapped to CA-07.

```js
const { summary, index, control_mappings } = data.info.enriched;
summary.rules.total;              // 160
index["IEC-CSO-EFI"].path;        // "/FRR/IEC/data/all/CSO/IEC-CSO-EFI"
control_mappings["CA-07"].rules;  // ["CCM-OCR-AVL", "CCM-QTR-ACT", "CCM-QTR-MTG"]
control_mappings["CA-07"].indicators; // ["KSI-MLA-EVC"]
```

Each rule or indicator counts once. A single effective force appears as `force`. When the force differs across applicable classes, the consolidated index gives `force_by_class` and the summary counts the record once under `varies_by_class`. A record without a force counts as `unspecified`. Missing force counts are zero. The totals describe the file inventory. An offering's progress also depends on applicability and implementation evidence.

`rules_with_artifacts`, `rules_with_notifications` and `rules_with_schemas` count rules with explicit content, including class variants in the consolidated file. Dataset defaults do not increase the counts. `distinct_schemas` counts unique schema URLs on those rules.

The index normalizes explicit `controls` arrays to sorted, unique CTL IDs. For example, `ac-17.3` maps to `AC-17-03`, separate from `AC-17`. The reverse crosswalk includes all referenced IDs and all exported CTL records. It omits empty link arrays. Only explicit mappings create links. The baseline and annual assessment lists determine membership separately.

In Rev5 profiles, `baseline` and `assess_yearly` are booleans on each mapping and counts under `summary.controls`. The consolidated file groups both values under `by_class.b`, `by_class.c` and `by_class.d`. The 20x profiles omit these flags and counts. In every file `summary.controls.total` counts exported CTL records. A linked control can be outside the selected baseline and have no entry in `index`.

#### Record metadata

The [enrichment module](rules/enrichment.ts) adds an `enriched` object to each FRR rule or KSI indicator with at least one match. Each array contains sorted, unique IDs. Empty arrays and empty `enriched` objects are omitted.

- `enriched.related` lists exact, standalone rule and KSI IDs from the consolidated source, excluding the record itself. A reference can point outside a provider profile without adding the cited record to it.
- `enriched.terms` lists FRD IDs for case-insensitive, whole-word matches of terms and aliases. A definition with `common: true` contributes no matches. Overlapping terms count independently, so “accepted vulnerabilities” matches both `FRD-ACV` and `FRD-VUL`.

Each statement and each string in the record’s own `notes` is searched separately. Notification notes, supporting lists and history are excluded. Provider exports use the resolved class text. The consolidated export combines matches from common text and every `varies_by_class` entry on the parent record, retaining the original overrides.

For example, the generated fields for `FRR.IEC.data.all.CSO.IEC-CSO-EFI` appear together on the rule.

```json
{
  "enriched": {
    "related": ["IEC-CSO-DPR"],
    "terms": ["FRD-INT", "FRD-LKY", "FRD-PAI", "FRD-PRO"]
  }
}
```

The enriched consolidated file preserves the source profiles and default artifacts. Its `info.meta.generated` is `true` and `info.meta.source` is `tools/export-profile.ts`. The source schema applies to the original input. Use `bun run test:outputs` to verify generated files. [Release layout](docs/releases.md#consumer-urls-and-history)

## Reports

```sh
bun report profile 20x a
bun report profile rev5 c
bun report overall
bun report --help
```

Reports are read-only and show the dataset version and update date. Profile reports group provider rules by primary force and include every path. Check dates and the actual certification path separately. The text command currently accepts more type and class combinations than the dataset declares. Use [declared profiles](docs/deferred-work.md#text-reports) for coverage decisions.

The overall report counts processes, populated subsets, rules, indicators and controls. A class variant does not add another record.

## Update history

Use the current file's `info.version` for each new `updated` entry. Combine changes into one comment per version, preserve links and keep the newest entries first. Modern two-digit versions sort numerically, followed by dated history by date and sequence. Review identifiers whose order cannot be determined. Only the maintainer increments the version.

The [history check](validation/src/checks/history.ts) checks duplicate versions, ordering and two-digit versions later than the file’s `info.version`. The schema governs accepted identifiers. For dates, use the [dataset and release lookup](../README.md#update-history). A legacy identifier can establish ordering without establishing the date a particular change was made. Use the [changelog instructions](AGENTS-TOOLS.md#changelog-generation) when comparing revisions.

## Changelog reviews

Ask the agent for a [changelog review](AGENTS-TOOLS.md#changelog-generation). **FULL** is the default. It rebuilds each current entry from the previous release to the latest commit, keeping only changes that survive. For a new dataset it describes the complete first version. **INCREMENTAL** starts at the saved review checkpoint and reconciles new changes with the existing entry.

| Example request | Result |
| --- | --- |
| “Generate the changelog for this branch.” | FULL review in chat, even if the checkpoint is current. |
| “Do a FULL review of CR26.v34 and update its entry in `CHANGELOG.yml`.” | Replace only that version's entry in the file. |
| “Give me an INCREMENTAL changelog review for the enforcement draft.” | Review the draft since its checkpoint and report in chat. |

Both modes return Markdown and YAML in chat by default. Ask explicitly to edit `CHANGELOG.yml`. Record schema-only changes in the changelog's `schema` section without adding per-record `updated` entries.

## Fixes

Run `bun run repair` from `tools/` to check the consolidated rules and all overlays. Only `y` or `yes` approves a change. Enter defaults to no.

1. Review the proposed ID, citation, ordering and formatting fixes. Answer `Apply these changes in place? [y/N]` to apply them together or cancel. This step is skipped when those fixes are unnecessary.
2. If timeframe errors or warnings remain, choose whether to review them. Each finding uses the same display as `bun run check`. Review the statement, the affected record or class and the proposed fields. Answer `y` to save that fix immediately or `n` to skip it and continue. Declining the review leaves earlier fixes in place.

Timeframe fixes can set `timeframe_type` with `timeframe_num` or both `timeframe_num_min` and `timeframe_num_max`. The prompt lists any fields to remove when switching between an amount and a range. Check whether a warning describes a requirement, an exception or a historical window. The command preserves the statement and flags ambiguous or conflicting changes for manual review.

Use `--preview` to inspect the initial plan without a prompt. Repeat `--source <id>` to select specific files for both steps. Selecting `ids`, `display-names` or `order` runs just that operation and skips timeframe review.

```bash
bun run repair
bun run repair --preview
bun run repair order --source phase4
bun run repair --preview --source draft-enforcement-rules.json
```

To export changed files separately without a prompt, specify the operation, each source and a new output directory. For example, with a configuration pointing to independent copies, run

```bash
bun run repair all --config "$work/copies/config.json" --source consolidated --output-dir "$work/candidates"
```

The standalone `rules-check repair` command previews by default. Add `--interactive` to ask before writing. The TypeScript `runRepairs` API and `--format json` preview changes unless you request a separate output directory.

Ordering includes KSI indicator IDs within each theme. Display-name repairs cover citations in definitions, rules and indicators. Review unresolved cases, history and live citation impacts before adopting any edits. Citation IDs require manual review. The shared plan leaves titles and audiences alone. Run `bun run check` after applying repairs.

## Git hooks and CI

There is no repository hook to install. Use `git config --show-origin --get core.hooksPath` to inspect any previous local setting. Leave changes to the checkout owner.

The **Rules validation** workflow runs one read-only job, **Shared rules, tools and outputs**. Branch pushes outside main use `test:all`. Tag pushes are ignored. Pushes to main, PRs targeting main and manual runs use `test:full`. A branch push with an open PR can produce both runs. A newer run for the same ref cancels work in progress except on main. Each summary links to the job log and the `checks-shared-<attempt>-validation-report.<suffix>` artifact with `status`, `check.log` and `result.json`. [Hosted verification](docs/verification.md)
