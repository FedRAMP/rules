# Validation and portable use

Run commands from `tools/` after [setup](../README.md#setup). The [command list](../README.md#checks) covers routine work. This guide explains how to investigate failures and extend the package.

## Reading results

For individual test names and timings, run `bun test` or `bun run test`. The [host suite](../ci/tests/suite.test.ts) registers [five additional offline tests](../ci/tests/offline.ts) during native discovery. They share one source snapshot across source validation, validator cases and output verification. The structured runner sets `RULES_TEST_CONFIG` on its child suites and runs these checks itself, so each runs once. Use `test:all` for CI's explicit suite membership, skipped-test checks and detailed exit codes.

```sh
work=$(mktemp -d)
bun run --silent check --format both > "$work/rules.json"
bun run --silent test:all --keep-build "$work/build" --format both > "$work/all.json"
bun run --silent test:outputs --build "$work/build" --format both > "$work/outputs.json"
```

A clean `bun check` run prints a summary on stderr with elapsed validation time, the checks completed per source and the areas covered. Use `--format json` for just the structured report on stdout or `--format both` to keep the human-readable output on stderr as well.

Inspect each exit status. Warnings can coexist with success and appear in place of the clean summary. Exit 1 indicates defects, and 2 means some work could not complete. Preserve both diagnostics and the JSON result on failures.

- **Sources** — Compare each input's SHA-256, selected and completed checks and unavailable work. Inspect direct `schema.validate` errors and nested `schemaErrors` even when validation completed. The report includes JSON Pointers and locations. Two dots (`··`) in a spacing excerpt mark two spaces.
- **Tools** — Inspect `baseline` separately, each compiler and test job, and the catalog's missed, unexpected, false-positive, gap and failure counts. A clean tools run alone does not establish source validity.
- **Outputs** — The output suite generates once. A separate host test exercises release preparation in isolation. Supplied builds replay with zero generation. Confirm all selected checks completed. A matching readable and minified pair can share an error. Run `test:outputs` to compare actual exports with the independent projection. The [`exports.enriched` check](../validation/src/outputs/enrichment.ts) derives `enriched.terms` and `enriched.related` from the consolidated record indexes and the text in each expected export. It also [rebuilds the dataset summary, record index and control crosswalk](../validation/src/outputs/dataset-enrichment.ts) under `info.enriched`, deriving baseline and annual membership from the FRC-CSF-BSL and IVV-CSF-AIA lists. It checks that the remaining projection is preserved.
- **Releases** — Use [release:build](releases.md#local-checks) to obtain versioned downloads. The test build is for diagnosis and replay. The service client runs only in the manual workflow.

## Offline source checks

In addition to the schema, `bun run check` applies these rules separately to each file.

- Configured sources must have `info.meta.generated` set to false. Set `info.meta.overlay` to true for overlays and omit it or set it to false for the consolidated source. FRD, FRR processes and KSI themes share one namespace for lowercase, hyphen-separated `web_name` slugs.
- Two-digit history versions cannot exceed the file version. Indicator IDs sort alphabetically within each KSI theme.
- Each FRR subset requires a [display order](../../README.md#frr-display-order). The schema checks the array, ID format and uniqueness. `fedramp.display-order` reports missing or unexpected IDs against the rules covered by that declaration in the same process and file. Use `[]` for an unused declaration. The unused-subset warning still applies. Editors choose the sequence, and ordering repairs preserve it.
- `fedramp.audience` checks that every rule addresses the stakeholder named in `applicability.stakeholder`. `fedramp.applicability` resolves the [type, path and class combinations](../../README.md#frr-subset-applicability) in `applicability.profiles` and checks rule-level overrides.
- Resolve each rule within its bucket and each declared type and path. An inclusion can add only a class permitted on that path. A redundant inclusion adds no new combination. An override for a class the rule neither inherits nor validly adds is orphaned. An exclusion must contain only `applicable: false`. Class mentions are checked in override statements, notes and [supporting lists](../../README.md#supporting-lists), including category names and descriptions.
- In FRD definitions and notes, FRR rule text and KSI statements, notes and supporting lists, citations must use the current display name of the cited rule or indicator. Citation checks and display-name repairs cover both `name` and `description` in `following_categories`. Use [repair previews](../README.md#fixes) for names and order. Resolve applicability and other semantic findings manually.
- FRR and KSI control references use [NIST SP 800-53 Rev. 5 families, Table 1](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-53r5.pdf#page=35) and unpadded numbers. References may fall outside the file’s CTL list. Each control or class `parameters` array must have unique `parameterId` values.
- The [notification contract](../../README.md#notifications) applies to each list item. The schema and the independent destination check both validate addresses offline. For a malformed destination, inspect `schemaErrors` on the destination or blank-string finding for the underlying pattern and format errors.

## Full validation

Run `bun run test:full` from `tools/` with Git, curl, mise and the [locked dependencies](../README.md#setup). It runs the shared offline workload once, increasing the generated budget from 16 to 48. The temporary ZIP must have exactly the expected readable and compact entries under the correct version and profile paths. Its source and schema must match the input bytes. Mise runs actionlint 1.7.12 with the narrow Ubuntu 26.04 label exception. ShellCheck 0.11.0 checks embedded shell scripts. The optional pyflakes integration stays disabled.

| Trigger | Base for consolidated comparison | Eastern date |
| --- | --- | --- |
| PR opened, updated, reopened, marked ready or retargeted to main | Event base SHA against the tested merge result | PR update timestamp |
| Push to main | Event `before` against `after`, including multi-commit pushes | Repository push timestamp, falling back to the head commit timestamp |
| Manual validation | First parent on main, otherwise merge base with `origin/main` | Dispatched commit timestamp |
| Local full or integration command | Merge base of HEAD and local `origin/main` against the working tree | Today |

Use `--base <ref>` and `--as-of YYYY-MM-DD` for local replay. The comparison reads Git objects without changing the checkout or fetching refs. Missing history gives exit 2. Read `extra.evidence["integration.metadata"]` for the SHAs, input hashes, date source and release metadata.

The comparison validates the base consolidated JSON with its own schema. A new branch with an all-zero `before` SHA produces a `new-branch` warning. A base document that fails its schema produces an `invalid-base` warning with `baseErrors` in the evidence. Both skip the comparison so a repair can proceed. Object order and whitespace do not count as changes. Array order and edits to content do. A content change calls for a one-step increment. Changing only the planned date requires no increment. Changing the version alone still checks its sequence. Unchanged data produces no timing warning, even on a later rerun. Increment and timing findings are advisory. Current source and changelog defects still fail. The manual [publication gate](releases.md#publication-sequence) uses published release history.

`bun run test:links` visits the configured JSON datasets only. Structured URLs including `signup_url`, web and form notifications, issue history, prose and Markdown destinations are included. For local links check the target file and any Markdown heading, line range or JSON Pointer. Remote fragments are omitted from requests. The report keeps each originating pointer, even when multiple records use the same URL.

The checker resolves public HTTP(S) targets without credentials or proxies, pins their addresses and rechecks redirects. It uses four workers, up to five redirects and a ten-second budget per target. An unsuccessful HEAD gets a GET fallback, with one further GET for transient failures if time remains. Malformed destinations and broken local links fail. HTTP errors, timeouts and blocked destinations are warnings. Missing tooling or incomplete checks return 2. Inspect `extra.evidence["links.targets"].requests` for individual results. No live results are cached.

## How the code fits together

| Component | Contract |
| --- | --- |
| [Inputs](../validation/src/core/runner.ts) | Parse each configured input once per session. Detect duplicate keys and keep the original locations. Share compiled validators and preserve independent checks when a dependency is missing. |
| [Source checks](../validation/src/suites/rules.ts) | Check each dataset independently. Consolidated lookups stay within the consolidated dataset. Each overlay checks local entries first, then its consolidated base. |
| [Production code](../rules/) | Reports and exports share traversal, class resolution and selection. Match type, class and audience within a single compatible declaration. A class override replaces the whole field, including lists. |
| [Output checks](../validation/src/suites/outputs.ts) | Run the actual exporter in a temporary project. Compare its outputs using independent [record indexes](../validation/src/fedramp/) and [profile expectations](../validation/src/outputs/profiles.ts). Scope exports and release history to the consolidated dataset. |
| [Tools suite](../validation/src/suites/tools.ts) | Combine explicit test entry points, compiler results, controlled edits and seeded cases. The shared `all` run adds the output workload. |
| [Full suite](../ci/full.ts) | Reuse the shared run, source session, ZIP and diagnostic format. Keep repository events and network access outside the portable validator. |
| [Repairs](../validation/src/repairs/) | Keep mutations separate from checks. Test changes on disposable copies and inspect the [review prompts](../README.md#fixes). |

For Rev5, compare each B–D control against `FRC-CSF-BSL` and each annual flag against `IVV-CSF-AIA`. Keep the production [control checker](../rules/control-metadata.ts) and the [validator](../validation/src/checks/controls.ts) independent. Historical IDs do not establish current applicability or an update date.

## Adding a check

1. Implement the check in the package. Register one stable ID in its owning suite. Declare prerequisites and use the existing loader, indexes, class resolver and diagnostic renderer.
2. Exercise a valid example, a controlled defect and any missing prerequisite. Report source, ID, pointer, expected and observed values, and a correction. Preserve grouped schema evidence and independent findings.
3. Import test modules directly in the [validator suite](../validation/tests/suite.test.ts) or [host suite](../ci/tests/suite.test.ts). Both check for unregistered tests. Add source mutations to [test-failures.json](../validation/data/test-failures.json). Keep expected results independent of the code under test.
4. For repository-only work, register a check in the [full suite](../ci/full.ts). Every entry runs in full. Prefixes `links.` and `integration.` also select the corresponding focused commands. Exercise failures offline using fixtures and injected transports. The Actions report verifies the registry against the selected and completed checks.
5. Run the focused test, `bun run test:tools` and `bun run test:all`. For full-suite changes also run `bun run test:full`. Review the package installation proof for path changes. Workflow YAML does not need a list of tests.

## Catalog and schema review

`bun run test:catalog` includes a short seeded pass with seed 20261222 and budget 16. Save the package version, input hashes, seed, budget, edits and replay command. If a selector cannot find a clean target, investigate the gap.

```sh
bun run test:fuzz --seed 314159 --budget 48
bun run test:catalog --seed 17 --budget 16 --case fuzz-2
bun run schema:preview --format json
```

The original inputs always receive schema validation. For mutations, include `schema.validate` in `expect` or `pass` when schema interaction is part of the case.

`schema:preview` reports the current file SHA-256 in `schema.current` and cases derived from the active schema in `schema.cases`. Changing annotations such as `description`, `title` or `$comment` can change the hash without changing the cases. There is no stored golden file or acceptance command. Review the schema diff directly for unintended constraint changes. Check the independent [failure catalog](../validation/data/test-failures.json), preview affected cases and rerun the tools suite.

## Configuration and packaging

The optional `toolsTests` setting names an explicit host Bun test entry point relative to the configuration. Only the tools and combined passes run it. Omit it for standalone consumers. Use trusted configurations for these passes because host tests execute code.

[configs/validation.json](../configs/validation.json) names the schema, sources, optional ordering policy and host compiler project. These paths resolve beside the config. `outputBase` sets the base for relative `--project`, `--build` and `--keep-build` values. This checkout sets it to `..` so builds resolve from `tools/`. Without it, installed consumers retain config-relative paths. The default project is the parent of that base. Pass an absolute project path for a different layout.

The optional `discoverOverlays` setting names a configured consolidated source ID. This checkout uses `"discoverOverlays": "consolidated"` to scan the directory containing that source. Each additional regular `.json` file becomes an independent overlay, in filename order, with its full filename as its ID. Explicit sources keep their IDs and remain required, including `phase4`. The scan skips the configuration, schema, ordering policy, subdirectories and symbolic links. Omit the setting to validate only explicitly listed sources.

Discovery runs before parsing, so invalid JSON and missing overlay flags produce diagnostics. CI verifies the same source inventory when checking combined reports. Consolidated-only checks and release preparation skip discovery.

[configs/rules.json](../configs/rules.json) points the production commands at the consolidated file and schema. Release preparation verifies both configurations against those inputs. Only the selected consolidated history contributes to candidate identity. Keep the YAML file parseable.

```sh
work=$(mktemp -d)
bun run pack:validation "$work/package"
tar -tzf "$work/package/validator.tgz"
```

Pin the tarball in the consuming project and install its runtime dependencies. Use `rules-check rules --config ./settings.json` or the [Bun API](../validation/src/index.ts). Omit `ordering` to select the bundled policy. A consumer can verify an existing candidate with `rules-check outputs --config ./settings.json --project /path/to/checkout --build /path/to/candidate`. Generation additionally needs the host exporter and installed host dependencies.

For an isolated development install, unpack the tarball, copy the accompanying `bun.lock` into the extracted `package/` directory, then run `bun install --frozen-lockfile --ignore-scripts` there. Use the extracted `src/cli.ts` with explicit configuration. [Portability tests](../validation/tests/portability.test.ts) exercise installation from the lock, a different input layout and a working directory outside the checkout.

**Validator 0.9.0** adds the optional `outputBase` setting and groups the order policy and failure catalog under `data/`. See [verification](verification.md) for the introduction of the shared distribution API in 0.8.0.
