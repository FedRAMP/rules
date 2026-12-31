# Instructions for rules analysis

**User review is required before updating `main`.** Leave changes uncommitted in the working tree for review. Do not commit on `main`, push to `main`, or merge into `main` until the user has reviewed the current changes and explicitly approved the action. Approval to commit alone does not authorize a push.

**Use the Consolidated Rules for 2026 by default.** The [Phase 4 pilot overlay](20x-phase4-pilot-rules.json) applies only to cloud service offerings participating in the FedRAMP 20x Phase 4 pilots. If participation in the relevant pilot is unknown, use the consolidated rules alone. A matching certification type or class does not establish participation.

The [draft enforcement overlay](draft-enforcement-rules.json) is for public comment only. It does not establish current requirements.

For a confirmed participant, start with the consolidated rules and apply only the overlay entries that cover the offering’s pilot and profile. When citing a Phase 4 definition, rule, or KSI, identify it as pilot-specific. For all other offerings, use the consolidated rules and their profile exports without importing pilot definitions, requirements, or indicators.

For a provider question, download the JSON for the certification type and class from [Latest Rules](https://www.fedramp.gov/2026/sources/rules/). The same page lists definitions and the consolidated dataset for other actors or cross-profile analysis. Use the [narrative index](https://www.fedramp.gov/2026/llms.txt) for process guidance. The [agent guide](https://www.fedramp.gov/2026/sources/#agents) explains how to read and cite the two sources together.

For analysis of the consolidated source, use the [consolidated rules](fedramp-consolidated-rules.json) and [Draft 2020-12 schema](schemas/fedramp-consolidated-rules.schema.json) from the revision under review. For a branch question, use the checkout. Upstream `main` holds the latest rules source. To reproduce a published release, use the rules and schema from its release ZIP. Record the release name (`info.meta.baseline` + `.v` + `info.version`), `info.last_updated`, and the commit when comparing revisions.

Analysis is read-only by default. For consolidated data, parse the JSON and validate it against the matching consolidated schema before relying on automated results. If validation fails or cannot run, identify the limitation. For edits, tooling work, or a branch changelog, follow the [maintenance instructions](tools/AGENTS-TOOLS.md).

For [source validation](tools/README.md#checks), run `bun run check` in `tools/` after [setup](tools/README.md#setup). Add `--format json` for the selected and completed checks, unavailable work, input hashes and exact findings. The command checks every regular `.json` file in the repository root independently. Each overlay resolves references locally first, then against the consolidated rules. Verify `schema.validate` completed on the relevant input and inspect both its direct findings and any `schemaErrors` grouped under contextual findings. Completion alone does not imply schema validity. Exit `1` reports defects and `2` means verification was incomplete. Keep unrelated findings visible. The [validation workflow](.github/workflows/check.yml) runs the offline `bun run test:all` workload on every push. PRs and pushes to main and manual validation use [`bun run test:full`](tools/docs/validation.md#full-validation), which includes live checks of links in all datasets. See [hosted verification](tools/docs/verification.md) for evidence from the fork migration.

## Find a record

IDs are object keys. Read the entire entry and its enclosing metadata.

| Collection | Lookup path | Read with the entry |
| --- | --- | --- |
| Dataset | `info` | Release metadata, profiles, and any default artifacts |
| Definitions | `FRD.data.<bucket>.<id>` | `FRD.info`, term, definition, aliases (`alts`), notes, references |
| Process rules | `FRR.<process>.data.<bucket>.<subset>.<id>` | Process `info`, subset declaration, rule audience and supporting information |
| Key Security Indicators | `KSI.<theme>.indicators.<id>` | Theme key and name, capability statement and effective force |
| Rev5 controls, when present | `CTL.<family>.<id>` | Guidance, parameters, class forces and annual assessment flags |

For example, `jq -e '.FRR.AFC.data.all.FRP["AFC-FRP-VRE"]' fedramp-consolidated-rules.json` retrieves the complete rule. Use the dataset's definition where a term is defined.

Read FRR and KSI [supporting lists](README.md#supporting-lists) with the statement. Preserve the order of `following_information` strings and keep each `following_categories` name with its description. Use the statement to determine whether to choose one category or consider several. A category named for a class does not set applicability.

Read [`notes`](README.md#notes) as an ordered array of one or more strings on definitions, rules, individual notifications, and indicators. The field is optional. A class-specific `notes` array replaces the common array in full. Keep notification notes with their own notification.

## Interpret a rule

1. Identify the certification type, path, class, affected party, and date relevant to the question. For FRD and FRR, read shared `all` content and the matching `20x` or `rev5` bucket. The certification type value for Rev5 is `Rev5`.
2. For FRR, read the common declaration under `info.subsets` and any matching declaration for the rule’s framework bucket. Match `applicability.stakeholder` to the rule’s audience. Within each declaration, use `applicability.profiles[type][path]` for the class list and limit framework rules to their own type. An empty map denotes a profile-independent responsibility. A class-level `applicable` value of true adds that class only on declared paths where it is valid, false removes it from every covered path, and omission inherits membership. [Profile matrix and example](README.md#frr-subset-applicability)
3. For FRD and FRR, read `info.effective` or the applicable `info.<type>.effective`. Check obtain, maintain and grace dates, comments and warnings when present. An empty `effective` object supplies no dates. Determine applicability separately. For FRR and KSI, also check entry and class `effective_date` values.
4. For FRR and KSI, resolve each field from the selected lowercase class entry in `varies_by_class`. A supplied field replaces the entire common value, including a list or object. Omitted fields inherit common content. Read the resulting statement, force, timeframes, supporting information, and artifacts together. Use dataset default artifacts only when present. Each applicable FRR class and each KSI class A–D requires an effective statement and force. [Worked examples and class metadata](README.md#class-specific-metadata)
5. Preserve the force of the statement. MUST and MUST NOT are binding, SHOULD and SHOULD NOT allow justified exceptions, and MAY permits a choice. A secondary obligation can depend on taking that choice. For example, if a provider MAY do X and MUST do Y if it does X, Y is required only when the provider chooses X.
6. For CTL, compare each B–D force with the class control list in `FRR.FRC.data.rev5.CSF.FRC-CSF-BSL` and each annual flag with the corresponding list in `FRR.IVV.data.rev5.CSF.IVV-CSF-AIA`. Both lists are at `varies_by_class.<class>.rev5_controls_list`. A false annual flag means the control is absent from that list. Preserve common and class-specific guidance and parameters. [Control IDs, enhancements, and assessment flags](README.md#rev5-control-metadata)

Cite the stable ID and JSON path for each finding. For a system review, identify the configuration, records, tests, or other evidence supporting the finding and say what remains unknown. Schema validation checks stored data. Applicability, CTL agreement with source rules, and implementation evidence each need their own checks.

## Narrative guidance

For a site branch or an unpublished page, read the Markdown under `content/` at the revision being analyzed. For a published site version that includes the narrative exports, use the [LLM index](https://www.fedramp.gov/2026/llms.txt) to find guidance or search the [full narrative text](https://www.fedramp.gov/2026/llms-full.txt). The site builds the full text from manually maintained Markdown in source-path order. Each entry includes its source path, title, and published URL. Cite that page when using its guidance.
