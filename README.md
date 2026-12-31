# FedRAMP Consolidated Rules

This repository contains the machine-readable FedRAMP Consolidated Rules for
2026. Use it to read, analyze, and integrate structured definitions, process
rules, and security indicators.

Use upstream `main` for the latest source, a branch checkout for its proposed changes, and a release ZIP for a specific published revision.

## Repository Contents

- [fedramp-consolidated-rules.json](fedramp-consolidated-rules.json) is the
  canonical rules dataset. It contains dataset metadata (`info`), FedRAMP
  Definitions (`FRD`), FedRAMP Rules (`FRR`), Key Security Indicators (`KSI`),
  and control metadata, guidance, and parameters (`CTL`, an optional schema section).
- [draft-enforcement-rules.json](draft-enforcement-rules.json) contains proposals
  for public comment. The draft has no effect on current requirements.
- [20x-phase4-pilot-rules.json](20x-phase4-pilot-rules.json) applies only to
  participants in the relevant pilot.
- [schemas/fedramp-consolidated-rules.schema.json](schemas/fedramp-consolidated-rules.schema.json)
  defines the dataset's expected structure, required fields, and allowed values.

The JSON defines the rule content; the schema defines its machine-readable
shape. Other files in this repository provide supporting documentation and
maintenance infrastructure.

## Using The Information

For a provider question, download the JSON for the certification type and class from [Latest Rules](https://www.fedramp.gov/2026/sources/rules/). The same page lists definitions and the consolidated dataset for other actors or cross-profile analysis. Use the [narrative index](https://www.fedramp.gov/2026/llms.txt) for process guidance. The [agent guide](https://www.fedramp.gov/2026/sources/#agents) explains how to read and cite the two sources together.

For consolidated-source analysis, use the dataset with its matching schema. Definitions explain
terms used in the rules. Process rules describe requirements and recommendations;
security indicators describe capabilities and evidence expectations. Account for
framework applicability, service class, certification path, and effective dates
when interpreting the information.

**AI agents:** Read [AGENTS.md](AGENTS.md) before ingesting or analyzing the
information. For maintenance tasks, also read
[tools/AGENTS-TOOLS.md](tools/AGENTS-TOOLS.md).

## FRR Subset Applicability

Each subset declaration has two required applicability fields.
`applicability.stakeholder` names the party responsible for the rules.
`applicability.profiles` groups classes by certification type and path.
For example, `FRR.AFC.info.subsets.CSO.applicability` contains these fields.

```json
{
  "stakeholder": "Providers",
  "profiles": {
    "20x": { "Program": ["A", "B", "C", "D"] },
    "Rev5": { "Program": ["B", "C", "D"], "Agency": ["B", "C", "D"] }
  }
}
```

Each rule's `affects` array must contain only its subset's stakeholder.

| Type | Permitted paths | Allowed classes per path |
| --- | --- | --- |
| `20x` | Program | A, B, C, D |
| `Rev5` | Program, Agency or both | B, C, D |
| `A-130` | Agency | G |

Each listed type has at least one path. Each path lists one or more distinct
classes. A subset ID ending in `X` requires 20x alone. An empty `profiles` map
marks a profile-independent responsibility, such as the assessor rules in
`FRR.MKT.info.subsets.IAS`. Provider and agency provider rules need a profile.
The dataset's `info.meta.profiles` identifies the available profiles. The Phase 4
overlay covers 20x D and A-130 G only for participants in the relevant pilot.

For example, `FRR.FRC.info.subsets.APS.applicability.profiles.Rev5.Agency`
lists B, C and D. That subset has no Program path. After selecting a path,
apply any [rule overrides](#frr-class-applicability).

## FRR Designations And Human Review

Rules for `Agency Providers`, `Providers`, `Advisors`, or `Assessors` may include
`designation` at the rule level. Rules for `Agencies`, `FedRAMP`, or `Everyone`
must omit it. A designation describes the assurance expected for the rule.
It does not change the rule's applicability or force.

For each applicable provider rule, use its designation to find the corresponding
Security Decision Record (SDR) requirements under `FRR.SDR.data.all.CSO`. For
example, `SDR-CSO-CAR` explains how to record CARs. Its own designation is
`DVR` because the act of recording them is directly verifiable.

| Designation | Definition in `FRD.data.all` | SDR rule | Assurance for Classes B–D |
| --- | --- | --- | --- |
| `BAR` | Basic Assurance Rule (`FRD-BAR`) | `SDR-CSO-BAR` | Provider acknowledgment and a brief explanation of implementation. |
| `DVR` | Directly Verifiable Rule (`FRD-DVR`) | `SDR-CSO-DVR` | Supporting artifacts or links, including samples for rules that have yet to be triggered. |
| `CAR` | Complex Assurance Rule (`FRD-CAR`) | `SDR-CSO-CAR` | The provider and independent assessor each verify and validate the implementation. |

`FRC-CSO-MRA` requires qualified humans to review and approve all narrative
materials before application and persistently thereafter. For all three
designations, the provider records the implementation status and explanation
in the SDR and confirms when a qualified human reviewed and approved the
information. Classes B–D also require this confirmation from the assessor.
Each confirmation includes the date and time of approval.

For BARs and DVRs in Classes B–D, the assessor also confirms whether the
provider supplied accessible, complete information without serious gaps.
See `IVV-CSO-FIA` for assessment scope and `IVV-IAS-SUM` for reporting.

Read the review requirements in the rule's `statement` and
[`following_information` for the selected class](#frr-and-ksi-overrides).
For 20x Class A, each of the three SDR rules replaces the common list with
`varies_by_class.a.following_information`, retaining provider approval and
omitting mandatory assessor approval.

## FRR Display Order

Use `display_order` to display the rules in each FRR subset. The rule keys in
`data` stay alphabetical. Each declaration under `info.subsets` or
`info.<type>.subsets` lists every rule ID it covers exactly once, in the order
an editor wants readers to follow. For example, `FRR.CCM.info.subsets.AGM`
includes this field.

```json
{
  "display_order": ["CCM-AGM-ROR", "CCM-AGM-CSC"]
}
```

A shared declaration can span multiple data buckets. For example,
`FRR.VDR.info.subsets.TFR.display_order` includes rules from `data.all.TFR`,
`data.20x.TFR` and `data.rev5.TFR`. Provider exports keep only the IDs in
the selected profile and preserve their relative order. Each overlay lists
only its own rules.

When adding, removing, moving or renaming a rule, update each affected list.
You can reorder the IDs freely. Display order has no effect on applicability
or force. Run [the source checks](tools/README.md#checks) to verify membership.

## Supporting Lists

FRR rules and KSI indicators can include two kinds of lists with the
`statement`. Preserve the order of each list in source data and exports.

- Use `following_information` for strings such as steps, required fields or
  checklist items. For example, `MKT-CSO-PMI` lists marketplace information.
- Use `following_categories` when each item has a name and an explanation.
  Supply one or more distinct objects, each with only `name` and `description`.
  Both strings must contain non-whitespace text. Put the label in `name`
  without Markdown bolding or a trailing separator.

For example, these are the first two evaluation factors in
`FRR.VER.data.all.EVA.VER-EVA-EFA.following_categories`.

```json
{
  "following_categories": [
    {
      "name": "Criticality",
      "description": "How important are the systems or information that might be impacted by the vulnerability?"
    },
    {
      "name": "Reachability",
      "description": "How might a threat actor reach the vulnerability and how likely is that?"
    }
  ]
}
```

Read the statement to determine how to use the categories. `VER-EVA-EFA`
asks providers to consider all listed factors. `VER-EVA-EPA` requires them
to assign one rating. Class names in `AFC-FRP-ERT` label timeframes and
do not change applicability.

Each list inherits independently. A [class override](#frr-and-ksi-overrides)
replaces the entire list for that field. The same rules apply to overlays.
The schema rejects the retired `following_information_bullets` field.

## Notes

FRD definitions, FRR rules, individual FRR notifications, and KSI indicators
use an optional `notes` array of strings. Omit the field when there are no
notes. The schema rejects the old `note` field, empty arrays, and scalar values.
The same format applies to overlays and JSON exports.

Read the notes in order. In FRR and KSI, a class inherits the common notes
unless it supplies its own array. In this example, Class A gets one note and
the other classes inherit both common notes.

```json
{
  "notes": ["Keep the original report.", "Include the review date."],
  "varies_by_class": {
    "a": { "notes": ["Keep the summary."] }
  }
}
```

## Notifications

Omit `notification` from an FRR rule when there are no notifications. If present,
the array must contain at least one item. Each item requires `party`, `method`,
`target` and `name`. Both `name` and `target` must contain non-whitespace text.

| Method | Required target |
| --- | --- |
| `web`, `form` | Absolute HTTP or HTTPS URL without credentials |
| `email` | Email address without a `mailto:` prefix |
| `update`, `varies` | Instructions or a reference identifying where to act |

The same URL requirement applies to `effective.signup_url` when present.
Enable `uri` and `email` format validation when using the [schema](schemas/fedramp-consolidated-rules.schema.json)
independently. The [offline checks](tools/docs/validation.md#offline-source-checks)
also validate destinations without contacting them.

## Class-Specific Metadata

The meaning of `varies_by_class` depends on the section:

| Section | Class keys | Contract |
| --- | --- | --- |
| FRD | None | Definitions have no structured class overrides. |
| FRR | `a`, `b`, `c`, `d`, `g` | Optional partial content overrides. The optional `applicable` boolean adjusts subset class membership. |
| KSI | `a`, `b`, `c`, `d` | Optional partial content overrides, including `force`; effective statements and forces are required for all four classes. |
| CTL | `b`, `c`, `d` | All three class entries and their `force` values are required. Each control also requires `assess_yearly_by_class` booleans for all three classes. |

### FRR And KSI Overrides

Top-level content supplies defaults. A class entry replaces only the fields it
contains; missing fields inherit the top-level value. A missing class entry
inherits all common content. It does not mean that the rule is inapplicable.
When a value is absent both at the top level and in that class, it remains
absent; never copy another class's value. Class-only content is allowed if
required effective statements and forces are available for the applicable
classes.

Each override replaces the entire field. Arrays are not concatenated, and
objects such as `artifacts`, `schema`, `rev5_controls_list`, and `pain_timeframes`
are not recursively merged. Empty arrays replace inherited arrays where the
schema permits them; null is not an instruction to remove a field.

This illustrative fragment gives Class A a different force and timeframe while
other classes inherit the defaults:

```json
{
  "statement": "Shared capability statement.",
  "force": "MUST",
  "timeframe_type": "days",
  "timeframe_num": 30,
  "varies_by_class": {
    "a": { "force": "MAY", "timeframe_num": 60 }
  }
}
```

This is a content fragment, not a complete rule or indicator. Identity, history,
and other required fields still follow the schema. The schema defines the allowed override fields.

### FRR Class Applicability

Check the [common subset declaration](#frr-subset-applicability) and any
declaration for the rule's framework bucket. A rule in `data.rev5` uses only
the `Rev5` paths, even when the common declaration also covers 20x. Apply
`varies_by_class.<class>.applicable` to each covered path.

| Value | Meaning |
| --- | --- |
| `true` | Add the class to each declared path that permits it. |
| `false` | Remove the class from every covered path. Drop paths left empty. |
| Omitted | Inherit the class list for that type and path. |

For example, `FRR.CCM.data.all.OCR.CCM-OCR-AVL` adds Class A to the 20x
Program path. Both Rev5 paths still cover only B–D. An override cannot create
a type or path or change the stakeholder. Omit `applicable` to inherit membership.
Null and empty strings are invalid. An exclusion must contain only `applicable: false`.

`applicable` is supported only in FRR. KSI and CTL do not accept this flag.
A `MAY` force does not mean `applicable: false`.

### Rev5 Control Metadata

CTL stores explicit `varies_by_class.<class>.force` for B, C, and D: `MUST`
when the control is listed in
`FRR.FRC.data.rev5.CSF.FRC-CSF-BSL.varies_by_class.<class>.rev5_controls_list`,
and `MAY` otherwise. Do not substitute a top-level force or omit a class because
all three forces happen to match.

Each control also stores `assess_yearly_by_class.b`, `.c`, and `.d` at the
control's top level, outside `varies_by_class`. Each boolean is true when the
control is listed in
`FRR.IVV.data.rev5.CSF.IVV-CSF-AIA.varies_by_class.<class>.rev5_controls_list`,
and false otherwise. False means absence from that annual-assessment list;
it does not establish an exemption from other assessment requirements.

These two rules are the sources of truth. Source IDs such as `AC-02 (01)` map
to CTL keys such as `CTL.AC.AC-02-01`; base controls and enhancements have
separate membership. CTL includes metadata-only entries for source-listed
controls without guidance or parameters. Common `guidance` and `parameters`
remain valid alongside class-specific guidance and parameters. The FRR/KSI
whole-field replacement contract does not define how to combine CTL guidance
and parameters.

### Update history

Each `updated` entry records a `version`, a `comment`, and an optional `issue` URL.
Entries appear newest first. Historical versions retain their original spelling,
such as `"2026.06.24.01"`. Current entries use the dataset's two-digit
`info.version`, such as `"34"`.

For the working version, read the dataset's `info.last_updated`. For an older
release, match its full name in the correct section of the
[changelog](CHANGELOG.yml) or read the original dataset at that revision.
Consolidated rules use the baseline, as in `CR26.v34`. Overlays use their
own names, as in `20xP4.v01` and `ECR.v01`. A dataset date can be later
than an individual change. [History validation](tools/README.md#update-history)
orders numeric versions first, then dated history by date and sequence.

### Compatibility And Validation

Read short names from object keys, such as `FRD`, `AFC` in `FRR.AFC` and
`IAM` in `KSI.IAM`. The schema rejects `short_name`, document and theme
`status`, and theme `id`. Indicator IDs remain the keys under `indicators`.
The [enriched exports](tools/README.md#enriched-json) provide counts, a record
index and a control crosswalk under `info.enriched`. Each index path is a JSON
Pointer into the same file. FRR rules and KSI indicators can also have an
`enriched` object with `related` and `terms` arrays derived from statements
and notes. The source and standard exports omit all generated enrichment.
Use the matching consolidated file to look up
referenced rules outside a provider profile and the matching definitions file
to look up FRD IDs. A citation alone does not establish applicability.

FRD definitions accept an optional boolean `common` in place of `do_not_link`
and `ignore_in_terms`. Set `common` to `true` for a term so common that it
needs no special treatment. Its definition and aliases still participate in lookup.

Read FRD and FRR effective dates from `info.effective.date` or
`info.<type>.effective.date`. When present, a date object requires `obtain`,
`maintain` and `grace`. The schema rejects `effective.is` and
`effective.current_status`. All date objects exclude `optional_adoption`,
including entry and class `effective_date` overrides.

An empty `effective` object supplies no dates. Identify the pilot overlay
and its scope using `overlay`, `overlay_name` and `profiles` under `info.meta`.
Apply it only to confirmed participants.

The current schema rejects `force_by_class`, rule-level `applicability`, and
class-level `applies` or `applicability.add`/`applicability.exclude`. Their
replacements are class `force` overrides and FRR's optional `applicable` flag.
Historical `updated` comments may still mention former field names.
Use the schema shipped with the dataset version you consume.

JSON Schema checks the stored shapes and KSI statement/force coverage. Full
validation also requires resolving FRR applicability, checking effective
content and timeframe dependencies after inheritance, and comparing CTL
metadata with its source rules. The maintenance tools perform these additional
checks; schema validity alone does not prove source agreement or compliance.

For local [setup](tools/README.md#setup) and [validation](tools/README.md#checks),
run `bun run check` in `tools/` for fast source feedback. Use `bun test` or
`bun run test` for all offline checks with per-test timings. Use
`bun run test:all` for the combined validation report. The
[validation workflow](.github/workflows/check.yml) runs these on every branch push.
For pushes and PRs to main and manual validation, it runs `bun run test:full`
to add [integration, workflow and live link checks](tools/docs/validation.md#full-validation). See [fork verification](tools/docs/verification.md) for local and hosted results.

## Related resources

The [2026 website source](https://github.com/FedRAMP/2026/tree/main/content) contains the accompanying narrative guidance. For a branch review, read `content/` at that revision. On site versions with narrative exports, use the [LLM index](https://www.fedramp.gov/2026/llms.txt) to find a page and the [full narrative text](https://www.fedramp.gov/2026/llms-full.txt) to search across pages. The [site’s Sources page](https://www.fedramp.gov/2026/sources/) provides its published rules downloads.

[FedRAMP Help](https://help.fedramp.gov), [community discussions](https://github.com/FedRAMP/community/discussions/), and [2026 project discussions](https://github.com/FedRAMP/2026/discussions/) provide support and context. Check the revision and date when comparing them with this dataset.

## Maintenance

Use the [tools README](tools/README.md) for setup, commands, and their side effects. For a branch changelog, follow the [changelog instructions](tools/AGENTS-TOOLS.md#changelog-generation).

## Releases and versioned downloads

For release names, join `info.meta.baseline` and the two-digit `info.version` with `.v`.
For example, `"CR26"` and `"33"` identify release `CR26.v33`.

Build offline from `tools/` with `bun run release:build --out "$(mktemp -d)/release"` or choose a fresh destination. The manual **Release FedRAMP Consolidated Rules** workflow on this branch is locked to the rules-tmp test fork. Use only the consolidated source for releases and exports. Other datasets are available separately by direct commit link.
The release ZIP includes the consolidated rules and schema, definitions, and provider profiles in formatted and minified JSON. The `enriched/` directory contains additional formatted and minified copies of the consolidated rules and each provider profile. The `2026` tag follows the newest published release.

See [the release guide](tools/docs/releases.md) for previewing, publishing,
consumer URL patterns, setup, and recovery. Commits alone do not publish releases.
