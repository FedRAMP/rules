# TypeScript test framework implementation handoff

**[Phase 7B complete locally](TEST-INTEGRATION.md#stage-3-retirement) · Shared framework authoritative · Hosted verification deferred · 2026-12-22**

**Keep both rules files and the schema read-only throughout framework verification.** The maintainer will fix source findings separately. Run mutations, formatting, reordering and repairs only in memory or on independent disposable copies. Give reviewers the same constraint and compare SHA-256 before and after each trial.

Build one portable TypeScript package that runs the same checks on the same inputs in this repository, in another project and in GitHub Actions. Keep [TEST-AUDIT.md](TEST-AUDIT.md) as the requirements and decision record. Use the existing implementation to understand data, consumers and known failure modes. A test's existence does not justify rebuilding it.

The maintainer accepted independent local verification for switching authority and retiring superseded components. Existing validation and export failures still fail the commands. [Stage 2](TEST-INTEGRATION.md#stage-2-authority) supersedes earlier gate conditions. Follow the [fork checklist](TEST-HOSTED.md) separately. The [7A reconciliation](TEST-RECONCILIATION.md) and [case matrix](TEST-TRACEABILITY.md) preserve historical decisions and coverage. Earlier phase counts, commands and handoff conditions describe their own revisions.

[Operating model](#operating-model) · [Portable package](#portable-package) · [Execution contract](#execution-contract) · [Independent review](#independent-review) · [Seven phases](#seven-delivery-phases) · [Transition checklist](#transition-checklist) · [First agent assignment](#first-agent-assignment)

## Operating model

The [audit](TEST-AUDIT.md#findings-at-a-glance) covered 205 cases across 27 files at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. Its decisions replace several old assumptions. For example, the audited class loop could miss 22 class-independent rules, a wrapper read the two sources 42 times for 14 checks, and both an exporter and its test can agree on an incorrect profile. Treat those observations as evidence from that revision. Never encode those counts as required outcomes.

### One implementation per check

For a given package version, suite, configured policy, input bytes and seed, every caller must run the same registered checks with the same severities, findings and pass/fail result. A project can choose the relevant suites and supply its own paths. The environment can change presentation, such as color or a GitHub job summary. It cannot change the meaning of a check.

| Caller | Responsibility | How to reproduce it |
| --- | --- | --- |
| Editor | Choose a fast source check or any complete suite locally. | Run the same named command on the same checkout. |
| GitHub push | Install locked dependencies, run the full suite on every push, preserve its exit status and display its report. | Run the full command locally with the same pins and seed. |
| Other project | Install the same package, point it at explicit inputs and use the shared suite names. | Run from a clean consumer directory with its own configuration. |
| Export or release task | Supply actual build outputs to the same verifiers used by the full command. | Run the export or release suite against those outputs locally. |

The fast local command intentionally selects fewer suites. Its source checks must be identical to the source checks inside the full command. A validator must never branch on CI, the working directory, the repository name, Git history or network availability.

### Target commands

Use these [package commands](tools/README.md#checks) from `tools/`. Historical commands below describe each phase at its own revision.

| Target script | Explicit selection | Inputs and side effects |
| --- | --- | --- |
| `bun run check` | `rules` | Read configured sources, schema and policy only. No writes or network calls. |
| `bun run test:tools` | `tools` | Typecheck, exercise validators, diagnostics and repairs on copies, run the known failure catalog and a short seeded fuzz pass. |
| `bun run test:exports` | `exports` | Verify real generated definitions and provider profiles. Use supplied outputs or generate once in a temporary directory. |
| `bun run test:release` | `release` | Check the real consolidated changelog and generated pairs. No credentials or publication. |
| `bun run test:all` | `rules`, `tools`, `exports`, `release` | Shared full run on every push, including documentation changes. Reuse the same source snapshot and isolated build. |
| `bun run test:fuzz` | Extended `tools` generation | Explicit exploratory run with a recorded seed, budget and replay instructions. |

Use one dispatcher with an explicit suite list. The full command expands the same suite definitions in one process wherever practical. It must not shell out to four independent copies of the source loader. A compiler or build may need its own process. Account for that work separately. Keep all repair commands outside the validation path.

## Portable package

Start inside this repository so the implementation can be developed against real data. Give the package its own public entry point, declared dependencies and version. Keep modules small. The original design follows. See the [current package](tools/validation/) and [setup](tools/README.md#setup) for the installed layout.

```text
tools/
  validation/
    package.json
    order-config.json    Packaged alphabetical ordering policy
    src/
      index.ts           Public TypeScript API
      cli.ts             Arguments, paths, rendering and exit status
      core/              Input snapshots, JSON positions, Ajv, findings, runner
      fedramp/           Record traversal, indexes, inheritance and policy
      checks/            Named, independently callable validators
      suites/            Explicit rules, tools, exports and release lists
      testing/           Failure catalog, in-memory edits, seeds and replay
      outputs/           Independent checks of generated files
      repairs/           Explicit repair plans and application
  validation.config.json
```

| Boundary | What belongs there |
| --- | --- |
| Reusable core | Strict JSON loading, duplicate-key diagnostics, schema compilation, execution, aggregation and stable results. Keep the core independent of FedRAMP IDs, file layouts, Git, Bun's test API and GitHub output. |
| FedRAMP checks | FRD, FRR, KSI and CTL semantics, allowed scope, lookup precedence, policy exceptions and check definitions. Use the same module wherever that policy applies. |
| Project configuration | Paths, stable input IDs, document roles, base relationships, schema, ordering policy and requested outputs. Supply build paths or callable build adapters at the application boundary. |
| Entry points | The CLI and imported API call the same runner. GitHub Actions invokes the CLI through the same package scripts. It can render results and upload logs. Keep validation logic out of workflow YAML. |

Keep the existing Draft 2020-12 JSON Schema authoritative. Use TypeScript, Bun, Ajv and ajv-formats. Reuse Prettier for the agreed rules-file warning. Evaluate fast-check for seeded mutations in Phase 4. Avoid adding a second data schema or a general plugin system. Derive supported profiles, field patterns and allowed values from the supplied sources and schema. Isolate intentional policy constants such as IAS and the two Rev5 source IDs with the relevant audit decision.

### Reuse by another project

1. Package the CLI, importable API, suite definitions and required runtime resources together. Test a locally packed artifact before choosing a distribution channel. No external publication is required to demonstrate reuse.
2. A consumer pins that artifact or an immutable release of it and locks dependencies. It supplies its own data and matching schema. It does not copy validators, import private paths under this checkout, or require a sibling clone of this repository.
3. A project holding the consolidated document can run the complete FedRAMP source suite. A project holding only generated profiles can run the shared export verifier when it also supplies the matching source revision. A project with unrelated JSON can reuse the core parse and schema checks without inheriting FedRAMP policy.
4. A consumer that needs extra policy adds separately named checks through an explicit project list. Preserve the published suite unchanged. Record the additional check IDs in the result. Never silently replace an existing check, change its severity or infer a suite from filenames.

The first portability target is a Bun-based consumer on another filesystem layout. Keep the validation functions importable without starting a CLI. Support for other runtimes can be demonstrated later.

For example, expose an installed executable called `rules-check` from the package. A consumer that holds the source documents could use this proposed script in its own `package.json` after installing the pinned artifact.

```json
{
  "scripts": {
    "check": "rules-check rules --config ./validation.config.json"
  }
}
```

The consumer runs `bun run check` both locally and in its workflow. The executable and the repository's development CLI must resolve to the same entry point. A new check joins the suite in one place. Consumers pick it up when they intentionally upgrade the pinned package. Include a short change record listing added, removed or reclassified checks so maintainers can review an upgrade.

For each new validator, implement the behavior once, assign a stable ID, register it in the owning suite and add its evidence to the tools catalog. Include a scoped diagnostic with the correction an editor should make. Run it through the shared dispatcher. Adding a check should require no edits to consumer workflows, per-project test copies or a second list in CI.

### Proposed source configuration

Resolve all relative paths against the configuration file. This example matches the [shared configuration](tools/validation.config.json). Consumers can omit `ordering` to use the packaged policy. The optional `toolsProject` adds a host TypeScript project to the tools and combined suites. Here [the host project](tools/validation.host.json) covers the rest of `tools/` while the package compiles separately. Consumers without that project can omit it. The exporter and reports retain their [production configuration](tools/fedramp-rules.config.json).

```json
{
  "schema": "../schemas/fedramp-consolidated-rules.schema.json",
  "ordering": "./validation/order-config.json",
  "toolsProject": "./validation.host.json",
  "sources": [
    {
      "id": "consolidated",
      "role": "consolidated",
      "path": "../fedramp-consolidated-rules.json"
    },
    {
      "id": "phase4",
      "role": "overlay",
      "base": "consolidated",
      "path": "../20x-phase4-pilot-rules.json"
    }
  ]
}
```

A second project can use different relative paths and omit the overlay when it has none. Register every source and every check explicitly. Reject duplicate IDs, invalid base relationships, unavailable required inputs and unknown checks with actionable diagnostics. Never discover sources or tests by globbing the checkout. Keep generated downloads out of the source list.

## Execution contract

### Data flow

1. Load configuration, ordering policy and schema once per run. Parse JSON with source positions so a repeated key cannot silently overwrite an earlier value. Report the object path and both locations. Compile Ajv once per distinct schema and reusable validation target with strict checking and all errors enabled. Avoid coercion, defaults and property removal.
2. Read each selected source once. Keep the original text, parsed value, location map and any read or syntax errors. Use the text for formatting checks. Never treat a lossy duplicate-key parse as valid data.
3. Finish the consolidated run first. Build immutable per-file indexes for IDs, names, declarations, membership, content, references, terms and control lists during one shared traversal. Run local checks while visiting records when useful. Resolve cross-record relationships from the completed indexes. Additional in-memory comparisons are appropriate.
4. Check each overlay independently. Local uniqueness, declarations and placement stay local. Resolve permitted citations and glossary references by overlay ID first, then by consolidated ID. A replaced definition replaces its aliases too. The consolidated run must never import pilot-specific content.
5. Continue independent checks when a file, validator or tool fails. If the base is unavailable, identify inherited lookups as unverified. Do not manufacture missing-reference errors. A missing dependency must never be reported as a successful check.
6. Collect findings, sort deterministically and render once. Protect the original snapshot from repairs and test mutations. Reuse it across suites for the same run.

### Check and result interfaces

The following proposed minimum contract keeps each check independent of file I/O, console output and test registration. A typed context supplies only the data needed by that check. The runner owns execution and translates unexpected exceptions into tool failures.

```ts
export type Location = {
  sourceId: string
  pointer: string
  line?: number
  column?: number
}

export type Finding = {
  checkId: string
  code: string
  severity: "error" | "warning"
  at: Location
  related?: readonly Location[]
  recordId?: string
  message: string
  correction: string
  expected?: unknown
  actual?: unknown
}

export interface Check<Context> {
  readonly id: string
  readonly decisions: readonly string[]
  run(context: Readonly<Context>): readonly Finding[]
}
```

Give each check a stable ID, scope, prerequisites and audit references in its registration. A single check can emit several distinct defect codes. Record selected and completed IDs in the run result, along with failures and the reasons for unavailable checks. Preserve the JSON Pointer internally. Show the file, readable field path, record ID, original phrase or value, expected result and correction when relevant.

Group by severity and source. Count a shared defect once at the stored field, with all affected locations. Report genuinely missing class content once per affected class. Deduplicate by the actual defect and location, never by message text alone. Keep separate files separate. Warnings stay visible on successful runs. Quiet human output is appropriate when clean.

Proposed CLI statuses are `0` for completed checks with no errors, `1` for data or test failures, and `2` for an incomplete run or tooling failure. Incomplete execution takes precedence. Preserve all available findings in either failure case. Emit a structured result on request containing the package version, suite and check IDs, logical source IDs, applicable schema and policy fingerprints, seed when used, findings and outcome. Keep timings, color and absolute paths outside the semantic comparison.

### Portability acceptance test

Run this proof in Phase 1 and retain it in the tools suite. It compares delivery paths for one implementation. It does not introduce an alternative validator.

| Run | Setup | Required evidence |
| --- | --- | --- |
| Repository | Invoke the package API and CLI on the same actual inputs. | Matching check IDs, findings and status. |
| Independent consumer | Install the packed artifact in an isolated temporary directory, use a different directory layout and run from an unrelated working directory. | No imports from the original checkout. Equivalent results for identical source bytes, IDs, schema and policy. |
| Controlled failure | In the tools suite only, change the middle segment of a real rule key in a disposable copy to a valid unused segment. Keep its parent unchanged. | Both callers identify the same misplaced key, expected subset, actual subset and location. The baseline source is unchanged. |
| GitHub Actions | Run the same package command and the same portability proof on every push after cutover. | Identical normalized results for the same revision, inputs and seed. Keep the complete log and expose the same local reproduction command. |

Sort comparisons by logical input, pointer, check ID and defect code using a fixed ordering independent of the machine locale. Compare severities, expected and actual values, related paths, replay information and success status. Exclude machine-specific paths, elapsed time and terminal escape codes. Compare failures as well as clean runs. If the real source already has findings, compare the baseline and the precise change in findings. A matching green exit alone proves very little.

## Independent review

For every phase of this rewrite, use **Astra 6.3 subagents at medium reasoning** (`model: "gpt-6.3-astra"`, `reasoning_effort: "medium"`). The lead agent owns implementation, verification and the final report. Give reviewers read-only assignments with the relevant audit decisions, phase criteria, changed files including new files, and reproduction commands. Reviewers may test on disposable copies.

1. **During implementation**, have a reviewer check the first working change against the audit before extending the pattern. Repeat for substantial new groups of checks. Ask for concrete cases the implementation misses or diagnoses incorrectly.
2. **Before handing off the phase**, have a fresh reviewer independently reproduce the acceptance evidence and look for regressions, unnecessary hardcoding, repeated work and differences between callers. In Phase 1, compare both a valid run and the same misplaced rule through the API, CLI and installed package. Verify the read and compile counts.
3. **Resolve findings** by checking the evidence, fixing confirmed issues within scope and rerunning the affected checks. Have the reviewer recheck substantive fixes. Record the scope reviewed, findings, resolutions, commands and any remaining risks with the phase evidence. Explain any disagreement against the requirements.

If the requested model, reasoning setting or subagent support is unavailable, disclose the gap and record which review remains outstanding. Keep independent review distinct from the lead agent's own test results.

## Seven delivery phases

The phase records below describe the original work alongside the previous runner. Each phase inherits the previous acceptance criteria. Keep a small mapping from the [audit decisions](TEST-AUDIT.md#decision-record) to registered check IDs and their verification cases. Use the [test inventory](TEST-AUDIT.md#test-by-test-review) to identify what can be removed at cutover. Some old tests split into retained and retired behaviors.

| Phase | Deliverable | Primary audit decisions | Status |
| --- | --- | --- | --- |
| [1](#phase-1--prove-the-portable-runner) | Package, loader, schema validation, diagnostics and one placement check | 1A, 2E, 6A, 6D, 22–24 | [Verified locally](#phase-1-evidence) |
| [2](#phase-2--establish-record-integrity) | Identity, declarations, applicability and inheritance | 1B, 2B–2E, 6–9, 20C | [Verified locally](#phase-2-evidence) |
| [3](#phase-3--validate-meaning-and-consistency) | Wording, timeframes, citations, controls, history and ordering | 2A, 3–5, 10–17, 19 | [Verified locally](#phase-3-evidence) |
| [4](#phase-4--verify-the-validators) | Catalog, schema acceptance, reproducible fuzzing and tool failures | 5H–5L, 22, 23 | [Verified locally](#phase-4-evidence) |
| [5](#phase-5--isolate-authorized-repairs) | Explicit repair plans, application and preservation tests | 8E, 11C, 12C, 16E, 18 | [Verified locally](#phase-5-evidence) |
| [6](#phase-6--verify-real-outputs) | Independent export and consolidated release checks | 9A, 20–21, 24C, 25–27 | [Verified locally](#phase-6-evidence) |
| [7A](TEST-RECONCILIATION.md) | [Legacy and decision reconciliation](TEST-TRACEABILITY.md), independent verification and framework corrections | 1–27 | Verified locally with open findings |
| [7B](#phase-7--switch-entry-points-and-retire-legacy-code) | Shared commands, Actions, documentation and removal of superseded code | 14–15, 19, 21, 23–24 | [Authority switched and superseded tooling retired](TEST-INTEGRATION.md#stage-3-retirement). [Fork verification pending](TEST-HOSTED.md) |

### Phase 1 — Prove the portable runner

**First change.** Establish the package boundary and a working check from input to editor-facing error. Do this before implementing the remaining validators.

1. Read [repository instructions](AGENTS.md), [maintenance instructions](tools/AGENTS-TOOLS.md) and the [audit baseline](TEST-AUDIT.md#baseline-and-evidence). Record the actual revision, source and schema fingerprints, Bun version and existing findings. Preserve the maintainer's working changes.
2. Set up an importable package and parallel CLI. Reuse the project's [Bun pin](mise.toml) and locked dependencies. [Local setup](tools/README.md#setup) and the [shared setup action](.github/actions/setup-tools/action.yml) already use that pin for checks and releases. Keep the existing check command in CI until Phase 7.
3. Implement explicit configuration, duplicate-aware parsing, source locations, reusable schema validation, structured output, a plain-text summary and counters. Use the current schema unchanged. Replace assumptions in [the old loader](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/config.ts), [two-file wrapper](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/rules-test.ts) and [per-call schema setup](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/schema-validation.ts) within the new path.
4. Register only the initial checks. Proposed IDs are `json.parse`, `json.duplicate-key`, `schema.validate` and `fedramp.id-placement`. For placement, derive the expected process and subset from the containing keys. Identify both incorrect segments together. A misplaced rule might need to be moved. A collision requires evidence of another record.
5. Add the first replayable failure case now. Select a real record by shape, copy it, change its middle segment, verify the precise finding and show where to fix it. Do not modify or rename a real record. A full catalog comes in Phase 4.

**Read-only commands** from `tools/` after installing the package dependencies below. The new configuration is separate while the old runner depends on its current format.

```sh
bun run ./validation/src/cli.ts rules --config ./validation.config.json
bun run ./validation/src/cli.ts rules --config ./validation.config.json --format json
```

**Done when** the [portability proof](#portability-acceptance-test) passes locally through the API, CLI and independent packed consumer. Show identical results from the same inputs, including failure evidence. Demonstrate that a repeated key reports both locations, a broken overlay leaves consolidated results available, and an unreadable base leaves independent overlay checks available. Show one read and parse per input and one compile per distinct validation target in a source run. Provide a reproducible command for the later Actions run. Leave canonical files, existing entry points and workflows unchanged.

#### Phase 1 evidence

Verified on 2026-12-22 on `pwx-1206` at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01` with Bun 1.4.4 from [mise.toml](mise.toml). The implementation and this handoff are uncommitted. The working tree already contained setup, workflow and documentation edits, the removal of `tools/.tool-versions`, the setup action, the Bun pin and both planning documents. The tracked diff was identical before and after this work. The only additions are [tools/validation/](tools/validation/) and [tools/validation.config.json](tools/validation.config.json), alongside the update to this handoff.

| Input | Release and stored date | SHA-256 of original bytes |
| --- | --- | --- |
| [Consolidated](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json) | CR26.v34 · 2027-01-05 | `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` |
| [Pilot-specific overlay](20x-phase4-pilot-rules.json) | 20xP4.v01 · 2026-12-08 | `32ae620c8b4e22bd26a9a936ce7140d1ef02ef470ffd120f994302095ef06ca6` |
| [Schema](schemas/fedramp-consolidated-rules.schema.json) | Draft 2020-12 | `d2d405f8ac407cb977a633d041f337d5925c5b52dc96dde4bddd1305b329d9ff` |
| [Ordering policy](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/order-config.json) | Loaded and fingerprinted only | `7ad68262411dccd87f9330f5edb1b796eeacb345f07c5a3836ab3983a109c330` |

**Reproduce locally or in a later Actions job.** Start at the repository root with the pinned Bun active. Otherwise prefix each Bun command with `mise exec --`. Installation and the disposable consumer install need a writable Bun cache and may need registry access. The source command itself only reads local inputs. No workflow uses the new command yet.

```sh
cd tools/validation
bun install --frozen-lockfile
bun run typecheck
bun run test
cd ..
bun run ./validation/src/cli.ts rules --config ./validation.config.json --format json
bun run ./validation/src/cli.ts rules --config ./validation.config.json
bun run check
```

Run `bun test ./tests/runner.test.ts` or `bun test ./tests/portability.test.ts` from `tools/validation/` for focused checks. The latter replays the controlled edit. The [current test entry point](tools/validation/tests/suite.test.ts) explicitly imports both modules. The [package](tools/validation/package.json) ships the [API](tools/validation/src/index.ts) and the [rules-check executable](tools/validation/src/cli.ts) together. In an installed consumer use `rules-check rules --config ./validation.config.json` or call the API from Bun.

```ts
import { runRules, renderText } from "fedramp-rules-validation";
const report = await runRules("./validation.config.json");
const summary = renderText(report);
if (summary) console.error(summary);
process.exitCode = report.result.status;
```

**Initial check inventory for 0.1.0.** The [runner](tools/validation/src/core/runner.ts) prepares the [rules suite](tools/validation/src/suites/rules.ts) once per call. Relative paths resolve beside the configuration. Assign each input a distinct file and use a unique ID per source, reserving `config`, `schema` and `ordering` for support files. Each overlay names a configured consolidated base. A consolidated source can stand alone. Each source receives its own local checks, with consolidated inputs processed first.

| Added check | Audit | Verification in [runner tests](tools/validation/tests/runner.test.ts) and [portability proof](tools/validation/tests/portability.test.ts) |
| --- | --- | --- |
| [`json.parse`](tools/validation/src/core/json.ts) | 1A, 6A, 23C | Strict JSON and UTF-8, immutable values, locations, malformed overlay, unreadable base, invalid configuration |
| [`json.duplicate-key`](tools/validation/src/core/json.ts) | 6A | Escaped names, arrays, repeated parents and schema keys. Both key locations survive. Ambiguous documents never reach Ajv. |
| [`schema.validate`](tools/validation/src/core/schema.ts) | 1A, 4C, 22A–B | Strict Ajv 2020 with all errors and formats. Both real files, missing and extra fields, invalid date, alternative constraints and broken schema. |
| [`fedramp.id-placement`](tools/validation/src/checks/placement.ts) | 6D, 2E | FRR only. Compare both parent segments together, retain the stored key location and show an occupied target only with another local record as evidence. |

The [input loader](tools/validation/src/core/inputs.ts), [configuration](tools/validation/src/core/config.ts) and [summary](tools/validation/src/core/render.ts) also cover the Phase 1 portions of 2E and 22–24. The API's `report.result` is the CLI JSON. The separate `report.files` map supplies local filenames for display. JSON Pointers identify fields. Lines and columns are one-based, with columns measured in UTF-16 code units. Status `0` permits visible warnings, `1` indicates completed checks with data errors and `2` takes precedence whenever a required check cannot complete. A syntax or duplicate-key error blocks dependent checks and returns `2`. A readable overlay still receives all four checks when its base is missing. The report flags inherited lookups as unverified. No citation or inheritance policy runs in this phase.

**Lead verification**

- Frozen installation and typechecking passed. The package suite passed 15 tests and 205 assertions in 1.08 s. A clean temporary copy with only the new package, configuration and inputs also passed with `CI=true` and no legacy dependencies. This was a local exercise. No remote Actions job ran.
- The actual source run returned `0` with no findings, failures or unavailable checks. Plain output was empty. The five inputs each had one read and one parse, and both documents shared one full-document schema compile. A sample CLI run took 0.09 s wall time. The full legacy and Phase 1 workloads differ, so these timings do not establish a speedup.
- The proof packed the local artifact, installed it in a separate project, checked its resolved modules and locked dependency versions, and ran from an unrelated directory. The repository API and CLI and the installed API and executable agreed on the complete structured results for both runs. No paths or timings enter the comparison. No random seed is used.
- The deterministic selector chose `AFC-FRP-VRE` on this revision. Changing just its key to `AFC-AAA-VRE` in disposable copies added one `fedramp.id-placement` error with code `misplaced-rule` and status `1`. All callers reported `/FRR/AFC/data/all/FRP/AFC-AAA-VRE` at line 1247, column 13, expected subset `FRP`, actual `AAA`, process `AFC`. The text report offered a move or an ID correction. Original hashes stayed unchanged.
- The authoritative legacy check passed before and after implementation with 172 passes, one cached URL skip, zero failures and four pre-existing warnings. Both files' `info.last_updated` dates differ from the 2026-12-22 tip date and both have version reminders at `info.version`. The legacy pilot reminder displays `CR26.v01` for `20xP4.v01`. These reminders are outside this suite. The audit's [two existing display-name conflicts](TEST-AUDIT.md#existing-collisions-under-6c-and-6g) remain for Phase 2.

**Independent review** used read-only `gpt-6.3-astra` subagents with medium reasoning. Reviewers used the commands above and disposable copies.

| Review | Findings and resolution |
| --- | --- |
| First working API and CLI | The reviewer reproduced misleading schema alternatives, an interrupted duplicate scan marked complete, numeric overflow becoming JSON null, unchecked source options, a schema-invalid ID suggestion and a premature compile count. Fixed all six and added regression coverage. Rechecking also revealed a missing observed scalar in grouped diagnostics. Restored the value. The reviewer verified each fix, including the invalid history version, and reran the focused tests. |
| Packed consumer and replay | Independent instrumentation observed five reads, five decodes and one Ajv compile. A missing test file could pass silently, and an absolute import back to this checkout could evade the proof. Added explicit test imports and checked the installed module graph. Pinned consumer dependency versions against the package lock. The reviewer reproduced failures for both missing modules and the checkout import on copies, then confirmed the intact suite passed. |
| Fresh handoff review | The reviewer reproduced statuses 0, 1 and 2 across all four callers, including an independent pilot-specific edit from `APO-AGP-ATO` to `APO-ZZZ-ATO` at line 134, column 13. They found that a second ID could silently reuse the base file. Configuration now rejects repeated paths and file aliases. The reviewer verified normalized paths, hard links, symlinks and missing inputs, measured five reads, five parses and one compile, and confirmed all 15 tests passed. No open Phase 1 findings. |

**Phase 1 boundary.** The existing schema, rules, order policy, audit, hooks, legacy tests, entry points and workflows remained as found. No fixes ran on source files. The results above describe 0.1.0 before the Phase 2 extension.

### Phase 2 — Establish record integrity

Build one traversal of stored records and one set of indexes per document. Preserve the origin of every inherited value so errors can identify the actual field to fix. Use the [routine validation list](TEST-AUDIT.md#routine-rules-validation) to track coverage.

- Check full ID uniqueness across locations, exact display-name uniqueness across FRD, FRR and KSI, and correct process, subset, theme and control-family placement. Show all collisions. Reusing a final three-letter segment is legal.
- Require local declarations in the correct scope. Check subset identity, the IAS description exception, X-suffix policy, a single stakeholder and agreement with each member. Warn about unused declarations. Keep rule-level `affects` during the transition.
- Resolve type and class together within one applicable declaration. Respect explicit membership additions and exclusions. Reject redundant inclusion. Providers and Agency Providers require a type, path and class after resolution. Other audiences can have empty lists.
- Check every rule once and every actual variant. Omitted fields inherit. Supplied lists or objects replace the whole field. Check exclusion-only metadata without inventing obligations. Verify applicable FRR and A–D KSI completeness and evidence scope. Report one missing-content error per affected class while attributing a shared mistake once.

**Done when** class-independent records receive full construction checks, variants cannot borrow from sibling classes, cross-file overrides remain independent, and declaration mismatches cannot produce an eligible profile. Show a correct example and a controlled defect for each retained behavior. Record existing [display-name collisions](TEST-AUDIT.md#existing-collisions-under-6c-and-6g) separately from introduced defects.

#### Phase 2 evidence

Verified locally on 2026-12-22 with Bun 1.4.4 on `pwx-1206` at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. The [Phase 1 input fingerprints](#phase-1-evidence) still match. Before the extension, the four checks in 0.1.0 passed on these inputs. The [0.2.0 package](tools/validation/package.json) retains them, expands placement and adds nine checks to the [rules suite](tools/validation/src/suites/rules.ts). All 13 completed for each document.

**Existing data findings.** The new source command exits `1`. The only errors are the [two ambiguous names identified in the audit](TEST-AUDIT.md#existing-collisions-under-6c-and-6g). Both files pass full schema validation. The pilot-specific file has no findings. There are no warnings, unavailable checks or tool failures in this run.

| Consolidated display name | Definition and position | Rule and position |
| --- | --- | --- |
| Vulnerability Detection | [`FRD.data.all.FRD-VLD.term`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L1160) · 1160:19 | [`FRR.VDR.data.all.CSO.VDR-CSO-DET.name`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L9313) · 9313:23 |
| Vulnerability Response | [`FRD.data.all.FRD-VLR.term`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L1179) · 1179:19 | [`FRR.VDR.data.all.CSO.VDR-CSO-RES.name`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L9363) · 9363:23 |

These are blocking `fedramp.unique-names` errors under 6C and 6G. An editor needs to resolve both pairs before a clean cutover. No exception or rename was applied. Use the complete unmodified result as the comparison point for further tests.

**Implementation and coverage.** The [shared index](tools/validation/src/fedramp/records.ts) visits the stored records once per immutable [snapshot](tools/validation/src/core/json.ts). Each file owns its indexes. [Schema values](tools/validation/src/fedramp/vocabulary.ts) supply allowed dimensions, audiences, variant keys and evidence scopes. [Membership](tools/validation/src/fedramp/applicability.ts) retains compatible declarations separately. A combined class list is used for completeness only. [Effective content](tools/validation/src/fedramp/content.ts) retains the pointer to each supplied or inherited field. The [schema compiler](tools/validation/src/core/schema.ts) serves the full document and the separate effective-content target.

| Registered checks | Audit | Positive and controlled cases |
| --- | --- | --- |
| [`fedramp.id-placement`](tools/validation/src/checks/placement.ts), [`fedramp.unique-ids`, `fedramp.unique-names`](tools/validation/src/checks/identity.ts) | 2E, 6B–G, 13G | [Identity](tools/validation/tests/identity.test.ts) and [runner](tools/validation/tests/runner.test.ts) cover independent overrides, legal repeated suffixes and distinct control enhancements. They show every duplicate location, container mismatches, wrong families and occupied targets. |
| [`fedramp.subset-identity`, `fedramp.declarations`](tools/validation/src/checks/subsets.ts), `schema.validate` | 7A–D, 8A–B, 8F, 20C, 22C | [Declaration cases](tools/validation/tests/applicability.test.ts) exercise both identity directions, competing values, counts and ties, IAS descriptions, valid and invalid X-suffix declarations, local coverage and unused warnings. The supplied schema owns the 20x Program restriction. |
| [`fedramp.audience`, `fedramp.applicability`](tools/validation/src/checks/applicability.ts) | 8C–D, 8G, 9B, 20C | [Applicability cases](tools/validation/tests/applicability.test.ts) cover each stakeholder, member disagreement, mixed audiences, empty dimensions, compatible and incompatible declarations, additions, redundancy and exclusions that eliminate the last profile. |
| [`fedramp.completeness`, `fedramp.evidence-scope`](tools/validation/src/checks/content.ts), [`fedramp.content-dependencies`](tools/validation/src/checks/dependencies.ts) | 1B, 2B–D, 3B, 9B–D, 22A–B | [Content cases](tools/validation/tests/content.test.ts) cover whole-field replacement, inheritance, clearing a list, absent and partial variants, exclusions, class-independent FRR, KSI A–D, restricted evidence and structural timeframe dependencies. Shared defects point once to the stored origin. Missing content is grouped by affected class. |

**Reproduce from the repository root.** Use the pinned Bun and a writable cache for installation. The [test entry point](tools/validation/tests/suite.test.ts) imports the five test modules explicitly. [Fixtures](tools/validation/tests/fixtures.ts) use temporary inputs and the accepted schema. Run the two source commands separately to see their expected exit status of `1`.

```sh
cd tools/validation
bun install --frozen-lockfile
bun run typecheck
bun run test
bun test ./tests/identity.test.ts ./tests/applicability.test.ts ./tests/content.test.ts
cd ..
bun run check
bun run ./validation/src/cli.ts rules --config ./validation.config.json --format json
bun run ./validation/src/cli.ts rules --config ./validation.config.json
```

**Lead verification**

- Frozen installation and typechecking passed. The package suite passed 47 tests with 432 assertions. Repeating the frozen install, typecheck and tests in a clean temporary tree with only the package, configuration and four inputs, `CI=true` and an empty `NODE_PATH` also passed. No remote Actions job ran.
- Both CLI renderings agreed with the API. Each invocation read and parsed five inputs once each. Ajv compiled the root and `#/$defs/effective_rule_content` once each. The consolidated index held 245 FRR including 22 class-independent rules, 136 stored FRR variants including 14 bare exclusions, 46 KSI and 409 controls. The pilot-specific index held 27 FRR and 10 KSI. These counts describe this revision.
- The [portability proof](tools/validation/tests/portability.test.ts) compared repository API and CLI with the installed API and executable in a different project and directory layout. All four returned identical structured results for clean fixtures (status `0`), original files (status `1`, two errors) and an edited copy (status `1`, three errors). Changing only `AFC-FRP-VRE` to `AFC-AAA-VRE` added one `misplaced-rule` at `/FRR/AFC/data/all/FRP/AFC-AAA-VRE`, 1247:13, expected `FRP`, actual `AAA`. The original findings and source hashes were unchanged. Selection is deterministic without a random seed.
- Additional checks on copies reproduced the audit examples. Removing `name` and `varies_by_class.c.force` from `FRR.CCM.data.all.QTR.CCM-QTR-MTG` added two independent errors. Removing `FRR.CCM.info.subsets.QTR` added one local declaration error. A number without a unit on `FRR.MKT.data.all.IAS.MKT-IAS-OFR` added one dependency error. Removing common force from every class-independent rule produced one new error at each of the 22 records. Class A of `FRR.CCM.data.all.OCR.CCM-OCR-AVL` used its six-item list and inherited the common force. Copying `CTL.AC.AC-02` to `CTL.AU.AC-02` exposed both duplicate ID and wrong family.
- The authoritative `bun run check` passed with 172 passes, one cached URL skip, zero failures and the four existing date and version reminders described in [Phase 1](#phase-1-evidence).

**Independent review** used read-only `gpt-6.3-astra` subagents at medium reasoning. Reviewers ran the focused tests above, the full suite for handoff and additional probes on copies.

| Review | Findings, fixes and rechecks |
| --- | --- |
| Index and identity | A misplaced KSI could omit an occupied target, and collision lists could be mutated. Added the other locations, froze the indexes and restricted map access. The reviewer confirmed the occupied and unoccupied cases and the focused tests. |
| Scope and membership | A seemingly redundant inclusion could supply a different path. A nonmatching common audience could also block a valid local declaration. Two exclusion cases misattributed or lost causal paths. Compare the actual combinations an editor would lose, filter declarations by scope and retain the responsible exclusions. The reviewer replayed all four cases and confirmed the fixes. |
| Content and inheritance | The reviewer reproduced duplicate inherited timeframe errors, secondary errors on null records and unknown evidence keys, an invalid uppercase override affecting membership and mutable cached views. Grouped dependencies by triggering fields, kept malformed values with the schema, limited overrides and froze the caches. The reviewer verified all five fixes and 13 content tests. The diagnostic now names the missing bound directly. |
| Fresh handoff | Instrumented a disposable copy for all four callers on clean, original and edited inputs plus the installed text report. Each of 13 invocations made five reads, five parses, two compiles and one traversal per document in consolidated-first order. The reviewer found overlapping KSI prefix errors, repeated stakeholders treated as different parties, unknown classes affecting eligibility and unescaped suggested paths. Coalesced the prefix error, derived valid distinct values from schema declarations and escaped each pointer segment. The reviewer replayed all four fixes, confirmed Class G coverage, reran typechecking and all 47 tests and found only the two known errors on the real inputs. |

**Handoff.** The changes are confined to [tools/validation/](tools/validation/) and this handoff. The tracked diff, existing setup work, canonical inputs, audit, schema, order policy, legacy tests, hooks and workflows remain as found. Changes are uncommitted. [Phase 3](#phase-3--validate-meaning-and-consistency) can start from this baseline. Wording, numeric and textual timeframe comparisons, citations and glossary fallback, Rev5 list agreement, history and ordering are still pending. No later phase, repair or cutover ran.

### Phase 3 — Validate meaning and consistency

Add individually registered checks in small groups. Keep structural requirements in the accepted schema. Test the relationships that require context in TypeScript.

| Group | Expected behavior |
| --- | --- |
| Force and timeframes | Match the first complete normative keyword, including negation. Compare effective amounts, units, recurrence and strictly increasing bounds with the statement. Fail clear omissions or conflicts. Warn on ambiguity with the phrase, values and path. Use the [candidate review](TEST-AUDIT.md#timeframe-candidates-for-editorial-review) as evidence, never as a list of exceptions. |
| Text and glossary | Apply decisions 10 and 12. Reject malformed spacing, doubled punctuation and wrong class mentions. Preserve ellipses. Warn on repeated words. Check title case with approved exceptions and unambiguous names and aliases. |
| Citations | Check targets and required names in current text, including notification prose. Keep external schema labels intact. Never inspect or replace IDs in `updated`. Validate address formats through the schema. No live requests. |
| Rev5 controls | In consolidated data require CTL and the B–D lists from FRC-CSF-BSL and IVV-CSF-AIA. Check family, parent versus enhancement, force, annual membership and annual containment. Group references to one missing control. |
| History and layout | Require one history entry per version. Sort two-digit versions numerically newest first, followed by dated legacy versions descending. Flag unorderable IDs. Apply schema property order and alphabetical IDs under 16–17. Preserve unconfigured arrays. Warn on rules-file formatting only. |

**Done when** the catalog demonstrates each behavior with independent expectations, including a swapped range, an inherited unit, a class-independent force mismatch, a wrong control family and a stale cited name. Show that the same shared field is never reported once per inheriting class. Review each new finding against current records before cutover.

#### Phase 3 evidence

Verified locally on 2026-12-22 with Bun 1.4.4 on `pwx-1206` at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. The [original source and schema hashes](#phase-1-evidence) still match for CR26.v34 dated 2027-01-05 and the pilot-specific 20xP4.v01 dated 2026-12-08. Before the extension, 0.2.0 reported only the [two existing name conflicts](#phase-2-evidence). The [0.3.0 package](tools/validation/package.json) adds 11 checks to the [registry](tools/validation/src/suites/rules.ts), bringing the total to 24. The package tests pass. **The parallel rules command exits `1` with 72 errors and 12 warnings in the unmodified inputs.** The authoritative command remains `bun run check` in `tools/`.

| Source | Name conflicts | Extra spaces | Missing timeframes | ID order | Total errors | Timing warnings |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Consolidated | 2 | 2 | 4 | 55 | 63 | 10 |
| Pilot-specific | 0 | 1 | 4 | 4 | 9 | 2 |

**Implementation and focused evidence.** The [parser](tools/validation/src/core/json.ts) retains written keys, container order and string locations. [Record indexes](tools/validation/src/fedramp/records.ts) retain local targets and normalized glossary claims. The [runner](tools/validation/src/core/runner.ts) passes each overlay only its configured base, awaits formatting and reports unavailable inherited lookups while preserving local findings. [Runner tests](tools/validation/tests/runner.test.ts) cover missing inputs, broken references and partial execution. The [test entry point](tools/validation/tests/suite.test.ts) explicitly imports the following cases.

| Registered checks | Audit | Verification cases |
| --- | --- | --- |
| [`fedramp.force`](tools/validation/src/checks/force.ts) | 2A–D | [Force](tools/validation/tests/force.test.ts) covers complete schema keywords, negation, conditional duties, IDs ending in MAY, class-independent records, partial overrides, common origins and the KSI exemption. |
| [`fedramp.timeframes`](tools/validation/src/checks/timeframes.ts) | 2B–D, 3A–G | [Timing cases](tools/validation/tests/timeframes.test.ts) compare independently specified amounts, business and calendar units, cadence, inherited fields, equal and swapped bounds, missing values, multiple expressions, historical windows and secondary obligations. [Phrase analysis](tools/validation/src/fedramp/time.ts) runs before comparing metadata. Structural dependencies remain with the effective schema target. |
| [`fedramp.text-quality`, `fedramp.class-mentions`](tools/validation/src/checks/text.ts), [`fedramp.definition-titles`, `fedramp.glossary`](tools/validation/src/checks/glossary.ts) | 2E, 10A–F, 12A–B, 18B, 22A | [Text cases](tools/validation/tests/text.test.ts) cover blanks, whitespace, control characters, punctuation, ellipses, repeated words, class lists and ranges, hyphens, possessives, FedRAMP, IdP, OAuth, acronym preservation and conflicts between visible aliases. Replacing an ID replaces its aliases. |
| [`fedramp.citations`](tools/validation/src/checks/citations.ts), `schema.validate` | 2E, 4C, 5C–D, 11A–G, 19 | [Citation cases](tools/validation/tests/citations.test.ts) cover local and inherited FRR and KSI targets, missing and stale parenthesized names, class and notification prose, external schema titles, URI syntax and real calendar dates. Literal addresses and schema labels need target existence only for IDs inside them. History and retired relationship lists supply no live citations. A possible second title after a correct citation warns for review. |
| [`fedramp.rev5-controls`](tools/validation/src/checks/controls.ts), `fedramp.id-placement`, `fedramp.unique-ids`, `schema.validate` | 13A–I | [Control cases](tools/validation/tests/controls.test.ts) cover simultaneous absence of CTL and both rules, each B–D list, parent versus enhancement, wrong families, exact duplicates, grouped missing controls, force, annual flags, containment and malformed dependencies. Membership comes from the consolidated FRC-CSF-BSL and IVV-CSF-AIA lists only. |
| [`fedramp.history`](tools/validation/src/checks/history.ts), [`fedramp.layout`](tools/validation/src/checks/layout.ts), [`fedramp.formatting`](tools/validation/src/checks/formatting.ts) | 14C–F, 16–17 | [Layout cases](tools/validation/tests/layout.test.ts) cover duplicates, number/date/sequence order, unranked legacy versions, schema references through maps and arrays, configured ID paths, untouched arrays and warning-only Prettier 3.8.4 on source text. No register, Git chronology, force grouping, schema formatting or repair runs. |

The [parallel configuration](tools/validation.config.json) now points to the [packaged ordering policy](tools/validation/order-config.json), SHA-256 `b68dab81af64803ace5894a0aaa377362eb6930045ea14bdc50e9bd814fb940a`. The package uses this default when a consumer omits `ordering`. The `alphabetical` array holds dotted object paths, with `*` matching one segment. Schema properties govern the other objects. History is the sole ordered array. The [legacy policy](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/order-config.json) is unchanged.

**Review of current findings.** The [Phase 2 name pairs](#phase-2-evidence) remain unresolved. The three extra spaces are in [`CTL.SI.SI-08.guidance[1]`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L19082), [`FRR.SCN.data.all.CSO.SCN-CSO-EVA.following_information[1]`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L8470) and pilot-specific [`FRR.APO.data.all.AGP.APO-AGP-POI.following_information[6]`](20x-phase4-pilot-rules.json#L157). Each needs one redundant space removed.

All [14 audit candidates](TEST-AUDIT.md#timeframe-candidates-for-editorial-review) were reviewed. Two quarterly schedules and a reference to the expiration of an annual assessment also surfaced. Each row below identifies a stored statement. The candidate list is absent from the validator.

| Source and field | Review outcome |
| --- | --- |
| [`FRR.CCM.data.all.OCR.CCM-OCR-SOR.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L2239) and [`FRR.MKT.data.all.IIP.MKT-IIP-DCP.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L7738) | Missing recurring intervals of three months. The first specifies a regular cycle and the second requires at least quarterly updates. |
| [`FRR.CDS.data.all.TRC.CDS-TRC-ACL.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L2914) and [`FRR.FRC.data.all.CCL.FRC-CCL-DNP.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L4183) | Missing minimum retention of six months and minimum notice of 120 days, respectively. |
| Pilot-specific [`FRR.APO.data.all.AGP.APO-AGP-CCR.statement`](20x-phase4-pilot-rules.json#L303) and [`FRR.APO.data.all.AGP.APO-AGP-TCN.statement`](20x-phase4-pilot-rules.json#L316) | Missing quarterly reporting interval and one-month notification deadline. |
| Pilot-specific [`FRR.VDR.data.20x.TFR.VDR-TFR-MVX.statement`](20x-phase4-pilot-rules.json#L738) and [`FRR.VER.data.20x.TFR.VER-TFR-MRH.statement`](20x-phase4-pilot-rules.json#L825) | Missing recurring intervals of three and seven days. The seven-day interval belongs to the secondary SHOULD update obligation. |
| [`FRR.AGU.data.all.USE.AGU-USE-CLA.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L1952) and [`FRR.FRC.data.all.APP.FRC-APP-USA.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L4092) | Review the 12-month exception and the nine-month age restriction on an option. |
| [`FRR.CDS.data.all.CSO.CDS-CSO-AVR.varies_by_class.{a,b,c,d}.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L2593) | Four stored statements describe 30 days of historical coverage. Each location needs review. |
| [`FRR.FRC.data.all.CLA.FRC-CLA-ASF.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L3924), [`FRR.FRC.data.all.APP.FRC-APP-FCP.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L4022) and [`FRR.SCN.data.all.CSO.SCN-CSO-HIS.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L8568) | Review prior work within 12 months, verification within seven days and 12 months of historical notifications. |
| [`FRR.FRC.data.rev5.CSF.FRC-CSF-RDY.statement`](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json#L5335) | The annual assessment is one input to a choice of dates. Review whether an ordinary interval belongs here. |
| Pilot-specific [`FRR.APO.data.all.AGP.APO-AGP-TCW.statement`](20x-phase4-pilot-rules.json#L350) and [`FRR.FRC.data.20x.CLD.FRC-CLD-PCD.statement`](20x-phase4-pilot-rules.json#L591) | Review the 31-day qualification on an optional action and the six-month alternative to an exemption. |

**Ordering review.** Independently compared each reported group’s stored keys with ascending IDs. Consolidated `FRD.data.all` would move 60 definitions. The `FRR.<process>.info.subsets` and `FRR.<process>.data.all` maps disagree with the new order for AFC, AGU, ECR, FRC, IEC, MKT, SCN and VER. The pilot-specific maps are `FRR.FRC.info.20x.subsets` and `FRR.FRC.data.20x`. Under `FRR.<process>.data.<bucket>.<subset>`, 184 consolidated rule keys move across 38 groups and 20 pilot-specific keys across two groups. The JSON report supplies each exact pointer and both sequences. Sorting those maps in disposable copies preserved parsed values and array sequences and removed just the 59 order errors. Keep a future bulk reorder separate from editorial changes.

**Reproduce from the repository root** with the pinned Bun active and a writable cache for the frozen install and packed consumer. Run the two parallel source commands separately. Both currently exit `1`.

```sh
cd tools/validation
bun install --frozen-lockfile
bun run typecheck
bun run test
bun test ./tests/force.test.ts ./tests/timeframes.test.ts ./tests/text.test.ts ./tests/citations.test.ts ./tests/controls.test.ts ./tests/layout.test.ts
bun test ./tests/runner.test.ts
bun test ./tests/portability.test.ts
cd ..
bun run check
bun run ./validation/src/cli.ts rules --config ./validation.config.json --format json
bun run ./validation/src/cli.ts rules --config ./validation.config.json
```

**Lead verification**

- Frozen installation, typechecking and all 87 package tests passed with 706 assertions. The six focused modules passed 39 tests and 254 assertions. A fresh temporary tree containing only the package, configuration, schema and sources also passed frozen installation, typechecking and the full suite with `CI=true` and an empty `NODE_PATH`. No remote Actions job ran.
- Both sources passed the supplied schema. Each of the five inputs was read and parsed once. Ajv compiled the root and effective-content targets once each. All 24 check IDs completed on both files with no failures or unavailable checks. The consolidated-only control comparison covered 409 controls. The API and CLI agreed in JSON and plain text.
- The [portability proof](tools/validation/tests/portability.test.ts) matched the repository API and CLI and the packed consumer API and executable. Clean fixtures returned `0`, original inputs returned `1` with 84 findings and the edited copy returned `1` with 85. Selecting a single-member group isolates the placement change from ID order. Replacing only `AGU-SPN-MRC` with `AGU-AAA-MRC` added one `misplaced-rule` at `/FRR/AGU/data/all/SPN/AGU-AAA-MRC`, 1965:13, expected `SPN`, actual `AAA`. Original hashes and findings were unchanged. No random seed was used.
- A combined probe on copies added exactly seven findings. Swapping `CCM-QTR-SAR` bounds, changing class-independent `MKT-IAS-OFR.force` to MAY, changing the `VDR-TFR-PCD` common unit to days and replacing the cited name in `AFC-CSO-INB.notes[1]` each added one error. The inherited unit had four statement and four amount paths. Deleting `CTL.AC.AC-02-01` grouped all four references into one error. Copying `CTL.AC.AC-02` to `CTL.AU.AC-02` exposed both a duplicate and a wrong family.
- The authoritative legacy command passed. Its first run had 173 passes and 30 warnings, including 26 failed DNS lookups from its existing URL test and the four [Phase 1 reminders](#phase-1-evidence). The final run had 172 passes, one cached URL skip, zero failures and four reminders. URL reachability remains unverified. The parallel command made no requests.

**Independent review.** Read-only `gpt-6.3-astra` reviewers at medium reasoning ran the focused commands above and probed disposable copies. They rechecked the fixes.

| Review | Findings and resolution |
| --- | --- |
| First working force check and timing | Blank statements, Unicode boundaries and repeated common-force errors needed correction. Grouped conflicts by stored force and expected keyword. The reviewer verified the fixes and all 22 class-independent force mutations. Timing probes exposed false ranges across separate actions, an earlier MAY masking a later MUST, compound quantities, ambiguous frequencies and lost variant evidence. Added targeted cases, preserved distinct review values and removed duplicate schema findings. The reviewer confirmed 15 probes and all audit candidates. |
| Text, glossary and citations | Coalesced blank and exact duplicate-title errors, added class ranges, distinguished repeated occurrences and stopped repeated-word matches across addresses. Preserved prose qualifications after valid names. A stale primary name fails and an ambiguous second title warns. The reviewer replayed the defects and confirmed immutable glossary claims, alias replacement, address handling and history exclusion. |
| Rev5 agreement | Malformed ancestors or control keys could cause spurious mismatches, while one bad list family could hide another family’s errors. Isolated incomplete evidence by family and left malformed fields to Ajv. The reviewer confirmed the fixes and all four C/D references to the deleted enhancement on a real copy. |
| History, layout and formatting | An unranked version hid an independent inversion. A broken schema reference could leave a partial cache and incorrectly mark the second source complete. Compare known versions separately, cache successful expansions only and attribute bad references, URI escapes and patterns to the schema. The reviewer verified all fixes, pattern reuse and the independent order counts. |
| Fresh handoff | The reviewer independently measured five reads, five decodes and two Ajv compilations and reproduced all four callers. Half an hour could be read as one hour, twice-daily or alternating schedules could pass silently, an ID ending in MAY could alter the primary obligation, and possessives acquired an uppercase S. Fixed each case. The reviewer repeated the probes, typechecking, all 87 tests, runner failures and both CLI formats. The structured baseline remained identical. No open review findings. |

**Handoff to Phase 4.** Use the current findings as comparison evidence when building the controlled failure catalog. Existing errors still block a clean cutover. Time interpretation is heuristic and the warnings require editorial review. The accepted schema still requires a single amount or paired bounds and lacks method-specific notification target formats. Retain current single-amount storage for one-sided wording until [3D](TEST-AUDIT.md#3-timeframe-fields-and-ranges) is authorized. Track [19B](TEST-AUDIT.md#19-reference-links-and-notification-destinations) with the separate schema migration. No replacement schema or live link validation was added.

Only [tools/validation/](tools/validation/), [tools/validation.config.json](tools/validation.config.json) and this handoff changed in Phase 3. The tracked diff, existing setup work, canonical data, schema, audit, legacy policy, legacy tests, hooks and workflows remain as found. All work is uncommitted. Phase 4, repairs, export and release verification, and cutover have not started.

### Phase 4 — Verify the validators

Complete the [failure catalog and fuzzing design](TEST-AUDIT.md#separate-framework-for-testing-the-validators). Keep `test-failures.json` with the package. A recipe records a stable case ID, check ID, record selection criteria, edit, expected code, severity and relative path. Start with a clean copy of the relevant record from the current input for every edit. Check what changed relative to the unmodified result. An unrelated failure cannot satisfy a case.

Run all known cases plus a short seeded generation pass on tooling changes and in the full suite. Offer longer exploration explicitly. Record the seed, minimized edit, input and schema fingerprints, package version and exact replay command. Include valid boundaries and a few independent combined defects. Report missing selectors as coverage gaps.

Preview schema-derived changes before explicit golden-schema acceptance. Regenerate only schema-derived expectations. Flag obsolete wording and consistency cases for review. Never approve a new baseline during normal testing. Typecheck the tools and exercise actual error summaries, plain text, partial failures and unexpected exits.

**Done when** a missed expected defect fails the suite, the same seed reproduces a failure locally, and accepting a schema change in an isolated test leaves independent expectations intact. The source suite does none of this work.

#### Phase 4 evidence

Verified locally on 2026-12-22 with Bun 1.4.4 on `pwx-1206` at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. The [0.4.0 package](tools/validation/package.json) adds a tools suite and a combined command alongside the existing runner. All 24 source checks retain their previous behavior. Comparing the full Phase 3 and Phase 4 JSON results after changing only the package version gave identical results.

**Integrity and existing findings.** The SHA-256 of [CR26.v34](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json), dated 2027-01-05, was `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` before implementation and `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` after verification. The original stayed read-only. The pilot-specific 20xP4.v01 dated 2026-12-08 and the schema still match the [Phase 1 fingerprints](#phase-1-evidence). The packaged ordering policy still matches Phase 3.

Both documents pass the supplied schema. The [Phase 3 finding inventory](#phase-3-evidence) still applies in full. Consolidated data has 63 errors and 10 warnings. The pilot-specific overlay has nine errors and two warnings. The 72 errors comprise two name collisions, three spacing defects, eight missing timeframes and 59 ordering defects. The 12 timing warnings still need editorial review. No validator exceptions, source fixes or data migrations were made.

**Implementation and verification map**

| Audit | Implementation | Evidence |
| --- | --- | --- |
| 5H–J, 22A, 23C–D | The [source runner](tools/validation/src/core/runner.ts) retains the immutable inputs and prepared checks for [scoped trials](tools/validation/src/testing/cases.ts). The [rules suite](tools/validation/src/suites/rules.ts) applies the same diagnostic grouping to both sides. | [Case tests](tools/validation/tests/cases.test.ts) reject a wrong check, code, severity, source, related location or pointer. Each trial starts over. The original report stays available even when tools fail. |
| 1–17, 19, 20C, 5J | [Independent recipes](tools/validation/test-failures.json) use [shape selectors](tools/validation/src/testing/select.ts) and relative edits. The [catalog](tools/validation/src/testing/catalog.ts) checks the named validators, JSON parsing and schema validation for semantic cases. Raw byte cases exercise the reader or formatting separately. | [Coverage tests](tools/validation/tests/catalog.test.ts) require successful and adverse examples for every registered source check. The two catalogs cover 66 distinct check and defect-code pairs. Missing selectors, unavailable checks, unexpected findings and false positives are separate outcomes. |
| 5K, 7A, 7D, 9B–C, 13E–F, 19 | The [schema generator](tools/validation/src/testing/schema.ts) compares constraints and derives cases from the contract. The [golden file](tools/validation/schema-golden.json) records the approved schema fingerprint, constraints and generated recipes. | [Isolated tests](tools/validation/tests/integration.test.ts) exercise additions, removals, changes, stale expectations, incorrect approval hashes, incomplete execution, repeat acceptance and unchanged independent recipe bytes. |
| 5L, 22D, 23A–D | The [tools dispatcher](tools/validation/src/suites/tools.ts) runs the catalog and [seeded generation](tools/validation/src/testing/fuzz.ts). The [compiler and test jobs](tools/validation/src/testing/jobs.ts) have separate statuses and complete logs. The [test entry point](tools/validation/tests/suite.test.ts) imports the modules explicitly. | [Job tests](tools/validation/tests/jobs.test.ts) exercise real Bun assertions, imports, thrown exceptions, skipped tests, TypeScript diagnostics and unexplained exits. The integration tests remove a selector module on a copy and preserve both job results and the original source report. |
| 22A–C, 23A | The [CLI](tools/validation/src/cli.ts) and [API](tools/validation/src/index.ts) share the dispatcher. The source-only path loads no catalogs or generation modules. | [Runner](tools/validation/tests/runner.test.ts) and [applicability](tools/validation/tests/applicability.test.ts) tests retain plain output, warning-only success, missing fields, ties, counts, related paths and partial results. The [packed consumer](tools/validation/tests/portability.test.ts) now also compares a seeded replay across all four callers. |

**Reproduce from the repository root.** Use the pinned Bun and a writable cache for the frozen install and disposable consumer. Run each command separately. Package scripts below run in `tools/validation/`. The parent package keeps its original entry points.

```sh
cd tools/validation
bun install --frozen-lockfile
bun run typecheck
bun test ./tests/cases.test.ts ./tests/catalog.test.ts ./tests/jobs.test.ts
bun test ./tests/integration.test.ts
bun run test:tools --format json
bun run test:catalog
bun run test:fuzz --seed 314159 --budget 256 --format json
bun run test:catalog --seed 17 --budget 16 --case fuzz-2 --format json
bun run schema:preview --format json
bun run test:all --format json
cd ..
bun run ./validation/src/cli.ts rules --config ./validation.config.json --format json
bun run ./validation/src/cli.ts rules --config ./validation.config.json
bun run check
```

`bun run test` and `bun run test:tools` both run the compiler, explicit test modules, known cases and short pass. The tools status describes validator verification. The report includes the entire original `baseline` and its own status. `test:all` currently combines rules and tools, so source errors also fail that command. Incomplete execution takes precedence with status `2`. Full compiler and test output is in `jobs[].log` with `--format json`. The development jobs need the package checkout and its dev dependencies. Installed consumers can use `rules-check rules`, `catalog` or `fuzz` with their own `--config` path. The packed artifact includes both catalogs.

**Replay and maintenance.** The default seed is `20261222` with 16 generated trials. `test:fuzz` defaults to 256. Use an unsigned 32-bit seed and a budget up to 10,000. A budget of zero runs the known cases alone in `catalog` or `fuzz`. Use `--case` there for a single stable ID. Each generated case changes one field, so its edit is already minimal by field count. A deterministic hash of the seed and trial index selects values and records. This bounded design avoids adding fast-check and a shrinking dependency. It covers the selected families and cannot establish exhaustive correctness.

For a failure, retain the package version, `baseline.inputs` fingerprints, seed, budget, case ID, selected pointer and edit. Run the printed replay command from the same working directory on the matching inputs. Promote a newly confirmed defect to a small independent recipe with its own expected outcome. A selector without a clean target is a coverage gap. Review the source shape and the selector before changing any expectation.

For a future authorized schema change, first run `bun run schema:preview --format json` and review `schema.changes`, `schema.recipes`, `schema.affected`, `review` and any gaps. The preview tests the candidate recipes. Ordinary runs retain the approved recipes and fail on drift. To explicitly approve a reviewed candidate in a development copy, run `bun run schema:accept <reviewed-sha256>` using the exact `schema.current` value. Inspect the golden file diff, repeat the command to verify no write, then rerun the tools suite. Only the generated file can be replaced. Independent mismatches continue to fail after approval. Coordinate schema migrations separately. Never use these commands to change canonical rules.

**Lead verification**

| Run | Observed result |
| --- | --- |
| Package and short pass | Frozen install and typecheck passed. 96 tests passed with 1,629 assertions. The tools command returned `0`. Its 150 cases comprise 74 independent recipes, 60 schema-derived recipes and 16 generated trials. They detected 136 defects and verified 18 valid cases. Multiple defects can share one case. Zero misses, unexpected findings, false positives, gaps or tool failures. |
| Extended pass | Seed `314159`, 256 generated trials plus both catalogs. The 390 cases detected 316 defects and verified 78 valid cases with all five failure counts zero. |
| Clean combined run | A fresh temporary tree containing only the package, configuration, schema and source copies passed a frozen install and both tooling jobs with `CI=true` and empty `NODE_PATH`. The combined command returned `1` solely for the existing source errors. Its complete baseline and case results matched the repository tools run. No remote Actions job ran. |
| Input reuse and output | In each shared baseline the five configured inputs had one read and one parse each. Ajv compiled the root and effective-content targets once each. Trials parsed their independent edits and reused the prepared validators. Separate child processes for regression tests, compiler and packaging are outside those counters. The original plain report exactly matched the source portion of the catalog report. |
| Controlled failures | Lowering `FRR.CCM.data.all.QTR.CCM-QTR-SAR.timeframe_num_min` from 3 to 2 produced the expected wording mismatch. A wrong common unit at `FRR.VDR.data.all.TFR.VDR-TFR-PCD.timeframe_type` produced one error with eight related paths. Removing `name` and `varies_by_class.b.force` at `FRR.CCM.data.all.QTR.CCM-QTR-MTG` preserved both errors. In pilot-specific `FRR.APO.data.all.AGP.APO-AGP-PFR.note` an inherited citation passed and a stale title failed. |
| Miss and replay | Disabling the force validator only in a disposable package caused status `1`. Seed `17`, `fuzz-2` selected `FRR.MKT.data.all.IAS.MKT-IAS-OFR.force` and set it to MAY. Executing the emitted command reproduced the same missed `force-mismatch`, one-field edit and baseline. The intact validator detects it. |
| Schema refresh | The checkout preview had no drift. On a copy, removing the date format and rule name requirement, adding a length constraint and extending an enum changed only the derived baseline on explicit approval. A second approval made no change. The independent `name-and-force` expectation continued to fail and the manual file remained byte-identical. Wrong hashes and tool failures prevented writes. |
| Legacy | The authoritative `bun run check` passed with 172 passes, one cached URL skip and the four pre-existing date and version reminders. Reachability remains unverified. |

**Independent review.** Read-only `gpt-6.3-astra` subagents at medium reasoning used the focused commands above and probes in memory or on independent copies. Each reviewer rechecked substantive fixes.

| Review | Findings and resolution |
| --- | --- |
| First working comparison | Reconciled the same check scope on both sides, preserved unchanged text, cloned inserted and copied values, matched related source IDs and rejected dirty targets. The reviewer confirmed all five fixes, including an existing double space that initially counted as newly introduced. |
| Catalog, generation and jobs | Fixed whole-document clean selection, alias selection and inherited citation coverage. Added an explicit missing KSI class force. Preserved the first useful failure location, classified skipped and missing tests as incomplete and isolated catalog imports so an unavailable selector cannot hide other results. The reviewer confirmed each probe, including standalone consolidated lookup and missing overlay coverage. |
| Schema approval | Replayed previews against candidate cases, protected literal schema values, blocked approval after tool failures, covered invalid subset keys in data and declarations and tied generation to active constraints. The reviewer confirmed literal `$future`, date-format removal, failed approval, idempotence and identical preview replay on copies. |
| Fresh handoff | A thrown tool exception could look like a failed assertion and a narrowed version pattern could reject a generated success. Require assertion evidence for status `1` and select valid working versions from the accepted pattern. The reviewer confirmed exception, assertion and mixed statuses `2/1/2`, a narrowed pattern excluding 35, API and CLI replay agreement, both integration proofs and all 96 tests. No open review findings. |

**Handoff to Phase 5.** Changes are confined to [tools/validation/](tools/validation/) and this handoff. The tracked diff, earlier setup work, audit, canonical data, schema, legacy tests, hooks and workflows remain as found. All work is uncommitted. Keep the consolidated source strictly read-only. Test future repair planning and application only on copies. Source findings still block a clean cutover. Repairs, real output verification and entry-point changes remain pending.

### Phase 5 — Isolate authorized repairs

Maintain three explicit repairs and a combined operation under [decision 18](TEST-AUDIT.md#18-explicit-repair-commands). Preview edits without mutation. Rename IDs only with collision protection, preserve existing history and issue links, append the rename event once and list affected current citations for manual ID edits. Repair display names from resolved IDs, replacing any stale parenthesized name in full. Apply the approved property, key and history ordering. Run Prettier on selected files when formatting fails. Skip unchanged writes.

**Done when** each operation and the combined operation preserve unrelated data, retain historical IDs verbatim, respect overlay precedence and produce no further edits on a second run. Verify the complete repaired phrases. A test that only calls the same faulty validator again can miss leftover text. Run repair tests on disposable copies only.

#### Phase 5 evidence

Verified locally on 2026-12-22 with Bun 1.4.4 on `pwx-1206` at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. The [0.5.0 package](tools/validation/package.json) adds explicit repairs alongside the existing suites. All repair tests, including previews and reviewer probes, used in-memory examples or independent disposable copies. Neither canonical file was edited.

**Integrity and outstanding findings.** The SHA-256 of [CR26.v34](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json), dated 2027-01-05, was `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` before implementation and `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` after verification. The pilot-specific 20xP4.v01 dated 2026-12-08 and schema match the [Phase 1 hashes](#phase-1-evidence). The packaged policy matches Phase 3.

Both sources still pass the supplied schema. Comparing the complete 0.4.0 and 0.5.0 rules results after changing only the package version gave identical results. All 24 checks completed per source. The [Phase 3 inventory](#phase-3-evidence) still accounts for 63 errors and 10 warnings in consolidated data and nine errors and two warnings in pilot-specific data. The two name conflicts, three spacing defects, eight missing timeframes, 59 ordering defects and 12 timing warnings remain for the maintainer. No exceptions were introduced. The only change to citation diagnostics on controlled examples is more precise recognition of potential second titles and class qualifications.

**Implementation and verification map**

| Audit | Implementation | Evidence |
| --- | --- | --- |
| 2E, 6B, 11A, 14C, 18A/F/G | [ID planning](tools/validation/src/repairs/ids.ts) aligns the middle segment of an FRR key to its subset. Process mismatches need editorial review. Reserve occupied and proposed targets across all local buckets. Record one event in the file’s working version, preserving earlier comments, links and historical IDs. | [ID tests](tools/validation/tests/repair-ids.test.ts) and [application tests](tools/validation/tests/repairs.test.ts) cover duplicate origins, occupied destinations, competing renames, chains, existing and new version entries, exact event recognition and repeated citations. Impact reports include unselected dependent overlays, local overrides and citations that would acquire a new target. Citation IDs remain manual edits. |
| 2E, 11B/E/F, 18C | The [citation scanner](tools/validation/src/checks/citations.ts) supplies current mentions, locations, field scope and overlay-first resolution to the [name planner](tools/validation/src/repairs/names.ts). Combined repairs resolve names against the projected keys. | [Name tests](tools/validation/tests/repair-names.test.ts) and application tests compare complete phrases for FRR and KSI targets, local and inherited names, missing parentheses, stale titles, notifications, class variants and repeated references. Preserve literal addresses, external schema labels and surrounding prose. Report ambiguous suffixes and overlapping references for manual review. |
| 14D/F, 16–17, 18D/H | [Ordering](tools/validation/src/repairs/order.ts) uses the existing layout and history checks. The [candidate writer](tools/validation/src/repairs/project.ts) preserves written keys, number tokens and unedited strings. The [formatting check](tools/validation/src/checks/formatting.ts) and repairs share one pinned Prettier rendering per selected text. | Application tests check nested schema references, different schema property orders, modern and dated versions in all four collections, stable ties, unknown positions, precision, escapes, procedural arrays, formatting-only changes and unchanged files. Duplicate and unranked histories remain visible for review. |
| 8E, 11C, 12C, 18B/E, 22–23 | The [API](tools/validation/src/index.ts) and [CLI](tools/validation/src/cli.ts) load the [repair command](tools/validation/src/repairs/run.ts) explicitly. The [runner](tools/validation/src/core/runner.ts) exposes the loaded ordering policy. The [rules module](tools/validation/src/suites/rules.ts) supplies the same schema check for inputs and candidate validation. | The [explicit test entry point](tools/validation/tests/suite.test.ts) adds three repair modules. Independent expectations cover combined edits, original locations, rejected inputs, no overwrites and no second write. Audience fields, definition titles, stored terms and related lists stay untouched. The [packed consumer](tools/validation/tests/portability.test.ts) also exercises preview and candidate output. |

**Command contract.** From `tools/validation/` use `bun run repair <operation> --config <file> --source <id>`. Installed consumers use `rules-check repair` with the same arguments. Choose `ids`, `display-names`, `order` or `all`. Repeat `--source` for each selected file. The combined repair requires the explicit `repair all` command. Routine validation never applies repairs.

Preview is read-only. Supply `--output-dir <new-directory>` to write changed candidates exclusively, with an ordinal and source label in each filename. There is no in-place mode. A clean run creates no directory. The equivalent API is `runRepairs(configPath, operation, { sources, outputDir })` with optional `outputDir`. Review `result.candidates`, `citations`, `review`, `validation` and `problems`. A successful plan can still list manual citation impacts. Status `1` indicates invalid source data or issues for manual review. Safe edits may accompany review items. Status `2` indicates incomplete execution. Invalid JSON, unavailable inputs or schema errors prevent application. The repair command checks structure and the requested operations only. Run the full rules suite separately to see all source findings.

**Reproduce from the repository root.** Use the pinned Bun with a writable cache for frozen installation and the isolated consumer. The two rules commands and `test:all` currently return `1`. Run them separately.

```sh
shasum -a 256 fedramp-consolidated-rules.json
cd tools/validation
bun install --frozen-lockfile
bun run typecheck
bun test tests/repair-ids.test.ts tests/repair-names.test.ts tests/repairs.test.ts
bun test tests/portability.test.ts
bun run test:tools --format json
bun run test:catalog --case stale-name --format json
bun run test:fuzz --seed 314159 --budget 256 --format json
bun run schema:preview --format json
bun run test:all --format json
cd ..
bun run ./validation/src/cli.ts rules --config ./validation.config.json --format json
bun run ./validation/src/cli.ts rules --config ./validation.config.json
bun run check
cd ..
shasum -a 256 fedramp-consolidated-rules.json
```

**Disposable candidate proof.** Start at the repository root. Keep the original configuration and sources outside every write path. The second configuration below uses the two candidates observed on this revision. If an input has no changes, keep its disposable input path instead.

```sh
proof=$(mktemp -d)
mkdir -p "$proof/tools/validation" "$proof/schemas"
cp fedramp-consolidated-rules.json 20x-phase4-pilot-rules.json "$proof/"
cp schemas/fedramp-consolidated-rules.schema.json "$proof/schemas/"
cp tools/validation.config.json "$proof/tools/"
cp tools/validation/order-config.json "$proof/tools/validation/"
cd tools/validation
config="$proof/tools/validation.config.json"
for op in ids display-names order all
do
  bun run repair "$op" --config "$config" --source consolidated --source phase4 --format json
  bun run repair "$op" --config "$config" --source consolidated --source phase4 --output-dir "$proof/$op"
done
jq '.sources[0].path="../all/1-consolidated.json" | .sources[1].path="../all/2-phase4.json"' "$config" > "$proof/tools/again.json"
bun run repair all --config "$proof/tools/again.json" --source consolidated --source phase4 --output-dir "$proof/second"
test ! -e "$proof/second"
```

**Lead verification**

- Frozen install, typecheck and 22 focused repair tests passed with 329 assertions. The tools run returned `0` with 118 passing tests and 1,970 assertions. The short pass used seed `20261222` and budget 16. Its 150 cases detected 136 defects and verified 18 valid cases. The extended run used seed `314159` and budget 256. Its 390 cases detected 316 defects and verified 78 valid cases. Both had zero misses, unexpected findings, false positives, coverage gaps or tool failures. Schema preview showed no drift.
- The source run took 0.29 s and the tools run 35.17 s in sample local runs. A fresh tree with only the package, configuration and copied inputs passed frozen install and typechecking with `CI=true` and empty `NODE_PATH`. Its combined run took 35.47 s and exited `1` solely for the existing source findings. The baseline and complete case results matched the repository run. Each configured input was read and parsed once per shared baseline. The rules suite compiled two targets and the repair path compiled one, reused for changed candidates. These workloads differ. No remote Actions job ran.
- Independent comparison of both disposable sources found zero ID or display-name edits. Both `order` and `all` changed exactly 55 consolidated and four pilot-specific ID maps. Every changed map had ascending keys. All other values and array sequences matched recursively. The two operations produced identical candidate bytes per file. Validating those copies removed exactly 59 ordering errors and retained 13 errors and 12 warnings. Each operation planned zero further edits on a second pass and wrote nothing.
- The existing `stale-name` recipe selected `FRR.AFC.data.all.CSO.AFC-CSO-INB.notes[1]`. Replacing only the displayed name with `(Old Name)` on a disposable copy and running `display-names` restored the entire original file byte for byte, including `AFC-CSO-NOC (Notification of Changes) rules to notify FedRAMP.` The regression test checks the full sentence independently.
- The repository and installed API and CLI agreed on previews for the controlled `AGU-AAA-MRC` key under `/FRR/AGU/data/all/SPN` on this revision. The installed command wrote an independent candidate containing `AGU-SPN-MRC` and its working-version event. The original failure and edit remained reproducible. The authoritative legacy check passed with 172 passes, one cached URL skip and the four existing date and version reminders. Reachability remains unverified.

**Independent review.** Read-only `gpt-6.3-astra` subagents at medium reasoning ran the focused commands above and additional probes on independent copies or in memory. They rechecked the substantive fixes.

| Review | Findings and resolution |
| --- | --- |
| First working name planner | A parenthesis could contain surrounding prose, an address or a second title. Embedded IDs could expand repeatedly. Isolated uncertain spans and kept independent edits beside unresolved IDs. The reviewer verified both mention orders, nested and unclosed groups, qualifications, recursive names and the focused tests. |
| ID planning and cross-file effects | Moving an occupied destination could enable a second rename. A pilot-specific override could redirect an existing citation or hide a proposed replacement. History comparison could append a complete event again after trailing whitespace. Reserved occupied keys, checked both ends of each rename and compared complete events without changing old text. The reviewer confirmed each case and zero second-pass edits. |
| Ordering and application | A symlink followed by `..` could create and use different directories. A long ID could fail after the first write. Resolve the directory once and bound each label while retaining a unique ordinal. The reviewer confirmed both fixes, stable chronology, precision, unchanged arrays and exclusive output creation. |
| Fresh handoff | Mixed class, path and stakeholder qualifications could be mistaken for obsolete titles. Some locations pointed into a projected file. Recognize combinations from the schema and map findings back to the original fields and history positions. Avoid indexing an intermediate file for ID-only repairs and unselected files for order-only repairs. The reviewer reproduced all four commands on copies, confirmed original locations including 1389:17, verified 1,161 mixed qualifications, escaped history and links, and reran all 22 focused tests. No open review blockers. |

**Handoff to Phase 6.** The changes are confined to [tools/validation/](tools/validation/) and this document. The pre-existing tracked diff, setup work, audit, canonical inputs, schema, legacy tests, hooks and workflows remain as found. All work is uncommitted. Keep the consolidated source strictly read-only. Editors still need to decide intended placement, ambiguous names and manual citation ID changes. Existing source errors block a clean cutover. Real output verification and entry-point changes remain pending.

### Phase 6 — Verify real outputs

Generate once in an isolated directory or accept an existing build tied to the same input revision. Share the build between the two verifiers. Keep the exporter and the independent verifier separate. They can share source snapshots and field definitions. The verifier must derive expected membership and effective content without calling the production selector or resolver.

**Exports.** Derive combinations from consolidated `info.meta.profiles`. Check supported and unsupported requests. Include only Providers and retain eligible paths and dates. Check every expected record, reject extras, compare scoped process and subset metadata, resolve whole-field overrides and check defaults and provenance. Verify the actual generator path. Require resolved consolidated indicators for 20x and the selected baseline controls and class metadata for Rev5. Verify the complete standalone definitions export. Keep pilot-specific data separate. See [20A–20J](TEST-AUDIT.md#20-profile-selection-and-exported-subset-information).

**Release.** Bring the [retained release checks](TEST-AUDIT.md#consolidated-release-checks-in-the-same-local-framework) into the TypeScript package. Validate the real consolidated changelog section, agreement with the dataset, pending release boundaries and JSON equivalence of actual readable and compact pairs. Use only local build functions. The existing [release helper](tools/release/release.py) also contains remote operations. Do not invoke its publication or GitHub preview path in a local test.

**Done when** the same output verifiers work against the same artifacts from both a local build and the full pipeline. Show one build per full run, no credential requirement and no service writes. No separate Python testing command remains necessary for these checks. Preserve production publication safeguards.

#### Phase 6 evidence

Verified locally on 2026-12-22 with [package 0.6.0](tools/validation/package.json), Bun 1.4.4 and Python 3.13.16 on `pwx-1206` at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. All eight output checks completed on a single local build. The same checks replayed the saved build without generation. No publication, service requests, credentials, GitHub preview or separate Python test run were involved.

**Integrity.** The SHA-256 of [CR26.v34](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/fedramp-consolidated-rules.json) dated 2027-01-05 was `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` before implementation and `80a384abc2f1e1c65561bf1f0b0b85ee8c8bdb88460fa318a64d0406da6a0b02` after verification. The pilot-specific 20xP4.v01 dated 2026-12-08 and the schema match the [Phase 1 hashes](#phase-1-evidence). All mutations, repairs, failure injection and instrumentation used memory or independent disposable copies. The original stayed read-only for the lead and every reviewer.

**Findings by owner**

| Area | Observed result |
| --- | --- |
| Source data | Both documents passed the matching Draft 2020-12 schema. All 24 source checks completed per document. The full rules report matched 0.5.0 after changing only the package version. The [Phase 3 inventory](#phase-3-evidence) remains open with 63 errors and 10 warnings in consolidated data and nine errors and two warnings in pilot-specific data. No source corrections or exceptions were applied. |
| Production exporter | The [generator](tools/export-profile.ts#L129) writes `Generated by FedRAMP/rules/profile-export.ts` to `/info/meta/source` at 10:17 in definitions and all six provider downloads. Decision 20I requires `tools/export-profile.ts`. The actual generator exists. These seven `generator-path` findings have one cause. All remaining fields and membership matched the independent projections. |
| Exporter on a controlled example | Reproduced decision 20C on a schema-valid copy with `CPO-ZZZ-AAA` under `FRR.CPO.data.20x.ZZZ`. The common declaration supplied Rev5/B, the 20x declaration supplied 20x/A and both supplied Program and Providers. The exporter included the unused common declaration in A and emitted the group and both declarations in B. The verifier reported all four unexpected paths. This combination does not occur in the current downloads. |
| Release output | [Consolidated history](CHANGELOG.yml#L1) passed. The generated list contained only `CR26.v34` and stopped before `CR26.v33`. All nine actual pairs matched, including the rules, schema and seven downloads. Both encodings carry the exporter’s incorrect provenance. Pair equality checks the two encodings of a file. |
| Framework | Typecheck, focused tests, full tools suite, schema preview, installed consumer and review probes passed following the fixes below. No unavailable checks, execution failures or unresolved review findings on the final run. |

**Implementation and verification map**

The [output registry](tools/validation/src/suites/outputs.ts) runs from the [CLI](tools/validation/src/cli.ts), [package API](tools/validation/src/index.ts) and [full suite](tools/validation/src/suites/tools.ts). The [source prerequisites](tools/validation/src/suites/rules.ts) use the consolidated snapshot alone for standalone output checks. The full suite reuses the original session and keeps pilot-specific validation separate. The [JSON reader](tools/validation/src/core/json.ts) and [input loader](tools/validation/src/core/inputs.ts) retain duplicate detection, number tokens, positions and per-input counts.

| Registered checks | Audit | Implementation and evidence |
| --- | --- | --- |
| `exports.requests`, `exports.generator` | 20A/I, 21C | [Requests](tools/validation/src/outputs/profiles.ts) combine the schema vocabulary with consolidated `info.meta.profiles`. [Build evidence](tools/validation/src/outputs/artifacts.ts) records exit status, output length and diagnostics. Check the actual generator and its saved copy. [Supplied output tests](tools/validation/tests/outputs.test.ts) exercise extra downloads, partial output, missing evidence, generator changes, failed exports and stale inputs. |
| `exports.definitions`, `exports.providers` | 9A, 20B–J | [Independent projections](tools/validation/src/outputs/profiles.ts) use the framework’s declaration and class indexes. No production selector or resolver supplies expected values. Compare release metadata, the complete standalone FRD, eligible Providers rules, used declarations, all paths and dates, whole-field replacements, defaults and resolved 20x KSI. Rev5 controls come from `FRR.FRC.data.rev5.CSF.FRC-CSF-BSL.varies_by_class.<class>.rev5_controls_list` with common guidance, the selected class and annual flags. [Projection tests](tools/validation/tests/exports.test.ts) include incompatible declarations, explicit inclusions and exclusions, cleared evidence and a baseline that disagrees with CTL forces. |
| `release.changelog`, `release.agreement`, `release.boundaries` | 24C, 25A–D, 26B | The [YAML reader and changelog schema](tools/validation/src/outputs/changelog.ts) retain positions before conversion, check repeated keys, validate fields, normalize versions and check uniqueness, order and the newest version and date. Compare the generated list against the independently selected newest entry and consecutive earlier drafts. [Release tests](tools/validation/tests/release.test.ts) exercise first and subsequent releases, dates, flags, names, commits, types and invalid input. |
| `release.pairs` | 26C, 27A–D | [Artifact loading](tools/validation/src/outputs/artifacts.ts) reuses each parsed readable download for both verifiers. The [comparison](tools/validation/src/outputs/compare.ts) checks key sets, array order and exact decimal values. It reports pair members and differing JSON paths. The release tests cover object order, array changes, escaped pointers and numbers beyond machine precision. |

**Build and replay.** The [local builder](tools/validation/src/outputs/build.ts) stages source and schema snapshots, a copy of the production exporter and its source modules in a new temporary directory. It uses installed dependencies and disables automatic installation and environment-file loading. The [packaging adapter](tools/validation/src/outputs/package.py) calls the production consolidated rollup with `publish=False` and `make_zip` locally. The [ZIP reader](tools/validation/src/outputs/archive.py) returns member data without extracting paths. TypeScript owns the checks. No production entry point or publication safeguard changed.

Use `runOutputs(configPath, "exports" | "release" | "outputs", { project, build, keepBuild })` or `runTools(configPath, "all", options)`. The CLI equivalents accept `--project` (default `..`), `--build` or `--keep-build` relative to the configuration directory. Choose at most one build flag. A fresh run cleans up its temporary directory. Keeping an artifact set creates a new destination exclusively. Export-only generation saves loose downloads. Release, outputs and full generation save the actual ZIP, rollup manifest, request evidence and generator copy. Use a release-capable build for combined replay.

Keep the evidence and outputs together from one trusted build. Replay checks the source and schema fingerprints, the generator for export checks and the selected consolidated changelog for release boundaries. The report also records the whole changelog file hash. The evidence does not authenticate an arbitrary ZIP. Decisions 25E, 26 and 27 leave publication permission, remote behavior, archive inventory and layout, historical compatibility, repeatability and byte comparison to source outside this suite.

**Reproduction and results.** Start at the repository root with the [pinned Bun](mise.toml), a populated writable Bun cache and a Python 3.13+ environment with [the seven release dependencies](tools/release/requirements.txt) on `PATH`. The local proof used an existing environment with every pin verified. ZIP replay needs only the Python standard library. Loose export generation and verification need no Python. Run the following as separate commands so the expected status `1` from findings does not interrupt replay.

```sh
shasum -a 256 fedramp-consolidated-rules.json
proof=$(mktemp -d)
cd tools
bun install --offline --frozen-lockfile --ignore-scripts
cd validation
bun install --offline --frozen-lockfile --ignore-scripts
bun run typecheck
bun test tests/exports.test.ts tests/outputs.test.ts tests/release.test.ts tests/portability.test.ts
bun ./src/cli.ts rules --config ../validation.config.json --format json
bun run test:tools --format json
bun run schema:preview --format json
bun run test:exports --format json
bun run test:release --format json
bun run test:all --keep-build "$proof/build" --format json > "$proof/all.json"
bun run test:outputs --build "$proof/build" --format json > "$proof/replay.json"
cd ../..
git diff --check
shasum -a 256 fedramp-consolidated-rules.json
```

| Final local command | Status | Wall time | Evidence |
| --- | --- | --- | --- |
| `rules` | 1 | 0.24 s | Original 72 errors and 12 warnings. |
| `test:tools` | 0 | 34.31 s | Typecheck and 133 tests passed with 2,074 assertions. Seed `20261222`, budget 16, 150 cases, 136 detections and 18 valid outcomes. Zero misses, unexpected findings, false positives, gaps or tool failures. |
| `schema:preview` | 0 | 2.60 s | No drift or cases requiring review. |
| `test:exports` | 1 | 0.97 s | Seven supported downloads. All nine unsupported requests exited nonzero with empty stdout. Seven provenance findings. |
| `test:release` | 0 | 1.12 s | All four release checks completed. Nine matching pairs. |
| `test:all --keep-build` | 1 | 35.74 s | All source and tools results preserved. One isolated build. Seven export findings. No release findings. |
| `test:outputs --build` | 1 | 0.24 s | Zero builds. The output result matched `all.outputs` after separating the standalone prerequisite report and accounting for the build count. |

These are local observations. The separate commands each requesting generation are independent runs. No timing comparison with the legacy workload is implied. The authoritative `bun run check` from `tools/` passed with 172 passes, one cached URL skip and four existing date and version warnings. The legacy command can contact live URLs once its cache expires.

**Observed coverage.** Definitions contained 81 entries. The 20x A, B and C downloads contained 71, 160 and 160 FRR records respectively, each with 46 KSI. Rev5 B, C and D each contained 168 FRR records with 155, 322 and 409 controls respectively. The rejected combinations were 20x D/G, Rev5 A/G and A-130 A/B/C/D/G. These counts describe this revision only.

**Single-build and consumer proof.** Instrumented a separate copy at the framework input reader, Ajv compilation, exporter entry and both local release functions. With `CI=true` and empty `NODE_PATH`, the full run reproduced the same baseline, cases and output findings. The main process read configuration, schema, ordering policy and each source once. It compiled the document, effective content and changelog targets once each. The producer ran 16 distinct requests in one temporary root, one rollup and one ZIP creation. Producer guards use staged copies. Child tools tests run their own isolated examples. The output report counted one read and parse each for the changelog, evidence, manifest and 18 ZIP members. Both checks used the same seven readable download snapshots.

The [portability proof](tools/validation/tests/portability.test.ts) installs a locked tarball and compares clean and deliberately incomplete supplied definitions through the API and CLI. The separate real-output proof used `bun pm pack`, an offline frozen consumer install, copied inputs in a different layout, a copied build, an unrelated working directory and empty `NODE_PATH`. Installed `rules-check outputs --config ../consumer/settings/config.json --project ../local --build ../build --format json` and the installed `runOutputs` API both returned `1`. Their entire JSON results matched repository replay.

**Independent reviews.** Four read-only `gpt-6.3-astra` reviewers at medium reasoning checked the first working groups and the final handoff. Reviewers used the focused tests and commands above plus probes on disposable inputs. The lead applied the fixes and reran the affected commands.

| Review | Findings, fixes and rechecks |
| --- | --- |
| Export projection | Reject an overlay supplied as consolidated input. Test real structured dates including cleared fields. Preserve exact decimal differences in JSON pairs. Rechecked focused tests and the actual seven downloads. |
| Consolidated release | Handle bad UTF-8 as a finding, reject year zero, prevent YAML timestamp, boolean and tag misinterpretation even with a version directive, and remove assumptions about the current number of releases. The reviewer reran seven tests and targeted YAML probes. |
| Build isolation and reuse | A failed exporter could leave enough core pairs for apparent success. Check successful supported calls, validate the build marker and generator, keep source and output IDs separate, guard unsafe request names, respect schema failures and preserve archive failures on replay. The reviewer reproduced failed commands, missing dependencies and stale builds. The final recheck also confirmed that release-only replay needs no unsupported request records. |
| Fresh handoff | Independently reproduced the full run, release and replay. A changed `timeframe_num` of `1.00000000000000001` could round to `1`. Compare source number tokens at common and class-specific origins. The reviewer confirmed the exact field now fails and equivalent `1000.000e-3` passes. Rechecked request reuse and scoped metadata. A final replay probe confirmed that an unrelated changelog edit remains usable and a changed consolidated note blocks `release.boundaries` while all nine pairs still run. |

**Handoff to Phase 7.** Ready to reconcile outcomes. The existing data findings and the production generator path still prevent a clean full run. Keep them visible and leave data correction to the maintainer. Integrating the production workflow with the build evidence, comparing Actions results and switching entry points remain pending. Work is uncommitted and confined to [tools/validation/](tools/validation/) and this handoff. The pre-existing tracked changes, audit, source files, schema, exporter, release helper, legacy tests, hooks and workflows remain as found. Keep the consolidated file strictly read-only.

### Phase 7 — Switch entry points and retire legacy code

**7A and 7B are complete locally.** The [reconciliation](TEST-RECONCILIATION.md) and [case matrix](TEST-TRACEABILITY.md) map the audited cases to retained checks, corrections, explicit retirements and deferred changes. [Stage 2](TEST-INTEGRATION.md#stage-2-authority) switched the commands and push workflow. [Stage 3](TEST-INTEGRATION.md#stage-3-retirement) removed superseded code and verified production behavior, diagnostics, the packed consumer and local Actions capture again.

[Rules validation](.github/workflows/check.yml) invokes `bun run test:all` through the [capture action](.github/actions/run-check/action.yml) on every push. The [release workflow](.github/workflows/release.yml) invokes `test:outputs` against the actual candidate before preview or publication. Retain Python discovery and release controls through [hosted candidate verification](TEST-HOSTED.md#3-verify-release-preparation-and-handoff-separately). The [local evidence](TEST-INTEGRATION.md#stage-3-verification) includes the pins, failures, timings, counters and independent reviews. The [rollback procedure](TEST-INTEGRATION.md#retirement-and-rollback) keeps the two stages reversible.

## Transition checklist

### Independent work that needs coordination

- [ ] Validate the schema in the checkout until the maintainer authorizes a schema migration. Track changes to effective blocks, optional dates, one-sided timeframes, notifications and the [schema findings](TEST-AUDIT.md#schema-improvement-notes-requested-in-5d) separately. Mark dependent expectations explicitly. Never silently relax Ajv to make a future format pass.
- [x] Remove duplicate short names and theme IDs, document and theme status, `effective.is`, `effective.current_status`, `optional_adoption`, FRR `related` and FRR/KSI `terms`. See the [current schema contract](README.md#compatibility-and-validation) and [regression tests](tools/validation/tests/content.test.ts).
- [x] Replace the two legacy FRD flags with the optional `common` boolean. [Definition tests](tools/validation/tests/text.test.ts) cover the flag and alias lookup.
- [x] Replace `note` with optional, nonempty [`notes` arrays](README.md#notes) in the data, schema and types. [Content tests](tools/validation/tests/content.test.ts) check stored and effective values. [Export tests](tools/validation/tests/exports.test.ts) check inheritance and notification notes.
- [ ] Coordinate retired URL spellings with the schema, consumers, types and exports. Continue to require per-rule audience agreement while `affects` is present.
- [x] Keep bulk ordering separate. The maintainer reordered consolidated IDs in `dc577ea`. Four pilot-specific maps still fail the [shared policy](tools/validation/order-config.json). Candidate-only proofs used copies.
- [x] Detach migration, history, ordering, repair and guide consumers from the version register. Preserve existing versions and rename events. See [history lookup](tools/README.md#update-history).
- [x] Keep the proposed version and merge-date safeguard [deferred](TEST-AUDIT.md#15-file-dates-and-version-reminders).

### Retirement after verification

- [x] Retire Bun discovery, timing rankings, obsolete aliases, the pre-commit hook and its installer. Document [supported commands](tools/README.md#checks) and [maintenance](tools/AGENTS-TOOLS.md).
- [x] Retire live checks, cache, mocks, obsolete field and migration tests, schema permutations, invented type examples and assertions, force ordering, schema formatting and text-report tests. Keep [reports](tools/README.md#reports).
- [x] Retire automatic audience, title, relationship and term edits. Keep the approved errors, suggestions and [candidate-only repairs](tools/README.md#fixes).
- [ ] After the separate fork trial demonstrates candidate handoff, reassess Python discovery and its 32 cases. [Replacing the Python release implementation with TypeScript and Bun](TEST-INTEGRATION.md#coverage-and-consumers) is separate from Phase 7B. Preserve eligibility, archive safeguards, retries and publication controls across that change.

### Evidence to leave after each phase

Record the implemented checks and audit decisions, files changed, exact reproduction commands, observed results, existing data findings, intentionally deferred work and next phase. Update the phase table with actual evidence. Keep the audit as the historical record. During parallel development document both commands and which one is authoritative. The maintainer accepted independent local evidence for the switch. Preserve separate rollback commits and track outstanding hosted verification.

## First agent assignment

The original Phase 1 assignment is retained here for reference. Its evidence appears [above](#phase-1-evidence).

> Implement and verify Phase 1 only of TEST-FRAMEWORK.md in this checkout. Read AGENTS.md, tools/AGENTS-TOOLS.md and the relevant decisions in TEST-AUDIT.md first. Use gpt-6.3-astra subagents with medium reasoning for independent review during implementation and before handoff. Follow the Phase 1 acceptance criteria, including the isolated package test. Fix confirmed issues, rerun checks and record the evidence and review outcomes in TEST-FRAMEWORK.md. Preserve existing work, rules, schema, legacy runner, hooks and workflows. Leave changes uncommitted and stop before Phase 2.
