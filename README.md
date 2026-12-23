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

## Notes

FRD definitions, FRR rules, individual FRR notifications, and KSI indicators
use an optional `notes` array of strings. Omit the field when there are no
notes. The schema rejects the old `note` field, empty arrays, and scalar values.
The same format applies to the Phase 4 overlay and JSON exports.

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

## Class-Specific Metadata

The meaning of `varies_by_class` depends on the section:

| Section | Class keys | Contract |
| --- | --- | --- |
| FRD | None | Definitions have no structured class overrides. |
| FRR | `a`, `b`, `c`, `d` | Optional partial content overrides; optional `applicable` boolean adjusts subset class membership. |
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

Resolve subset applicability first, then read
`varies_by_class.<class>.applicable`:

| Value | Meaning |
| --- | --- |
| `true` | Include the class even if the subset does not include it. |
| `false` | Exclude the class even if the subset includes it. |
| Omitted | Inherit the subset's class membership. |

Omit the property to leave it unspecified; null and empty strings are invalid.
A class entry may contain only `applicable`. This changes class membership,
not framework, certification path, or actor applicability. Subset-level
`applicability` and the requirement's `affects` remain relevant.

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
Consolidated rules use the baseline, as in `CR26.v34`. The pilot-specific
overlay uses its own name, as in `20xP4.v01`. A dataset date can be later
than an individual change. [History validation](tools/README.md#update-history)
orders numeric versions first, then dated history by date and sequence.

### Compatibility And Validation

Read short names from object keys, such as `FRD`, `AFC` in `FRR.AFC` and
`IAM` in `KSI.IAM`. The schema rejects `short_name`, document and theme
`status`, and theme `id`. Indicator IDs remain the keys under `indicators`.
FRR rules and KSI indicators no longer store `terms` arrays. FRR rules also
omit `related` arrays. Consult FRD for definitions and the text for citations.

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
Subset-level `applicability` is unchanged. Historical `updated` comments may
still mention former field names; those comments are not the current contract.
Use the schema shipped with the dataset version you consume.

JSON Schema checks the stored shapes and KSI statement/force coverage. Full
validation also requires resolving FRR applicability, checking effective
content and timeframe dependencies after inheritance, and comparing CTL
metadata with its source rules. The maintenance tools perform these additional
checks; schema validity alone does not prove source agreement or compliance.

For local [setup](tools/README.md#setup) and [validation](tools/README.md#checks),
run `bun run check` in `tools/` for fast source feedback. Every push runs
`bun run test:all`, which adds the tooling, export and consolidated release
checks. [Existing findings](TEST-INTEGRATION.md) still fail validation.
[Hosted verification](TEST-HOSTED.md) is pending on a fork.

## Related resources

The [2026 website source](https://github.com/FedRAMP/2026/tree/main/content) contains the accompanying narrative guidance. For a branch review, read `content/` at that revision. On site versions with narrative exports, use the [LLM index](https://www.fedramp.gov/2026/llms.txt) to find a page and the [full narrative text](https://www.fedramp.gov/2026/llms-full.txt) to search across pages. The [site’s Sources page](https://www.fedramp.gov/2026/sources/) provides its published rules downloads.

[FedRAMP Help](https://help.fedramp.gov), [community discussions](https://github.com/FedRAMP/community/discussions/), and [2026 project discussions](https://github.com/FedRAMP/2026/discussions/) provide support and context. Check the revision and date when comparing them with this dataset.

## Maintenance

Use the [tools README](tools/README.md) for setup, commands, and their side effects. For a branch changelog, follow the [changelog instructions](tools/AGENTS-TOOLS.md#changelog-generation).

## Releases and versioned downloads

For release names, join `info.meta.baseline` and the two-digit `info.version` with `.v`.
For example, `"CR26"` and `"33"` identify release `CR26.v33`.

Formal releases are published manually through the **Release FedRAMP Consolidated Rules** workflow.
The release ZIP includes the consolidated rules and schema, definitions, and provider profiles in formatted and minified JSON. The `2026` tag follows the newest published release.

See [the release guide](tools/release/README.md) for previewing, publishing,
consumer URL patterns, setup, and recovery. Commits alone do not publish releases.
