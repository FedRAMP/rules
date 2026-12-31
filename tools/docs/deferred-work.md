# Deferred work for review

**Assignment for the next reviewer** — Evaluate the proposals below against the current checkout. Return a prioritized recommendation, compatibility risks, specific files and affected consumers, examples, and an acceptance test for each proposed change. Identify decisions that need maintainer input. This brief authorizes review only.

Start with the [maintenance instructions](../AGENTS-TOOLS.md), [current data contract](../../README.md#compatibility-and-validation) and [validation guide](validation.md). Record the commit, release name and `info.last_updated`. Run `bun run check --format json` in `tools/` after setup. Keep canonical data and schema unchanged. Use independent copies to demonstrate behavior. Do not dispatch a workflow or write to a remote during this review.

## Text reports

**Audit 21A–C.** The [text command](../reports/index.ts) accepts type and class values separately from schema enums. At CR26.v34, `bun report profile 20x D` prints rules even though `info.meta.profiles` only declares 20x A–C and Rev5 B–D. The [JSON exporter](../export-profile.ts) already refuses 20x D.

- Review a case-insensitive pair check against the consolidated document's declared profiles. For unsupported pairs such as 20x D, Rev5 A and A-130 G, return a nonzero exit with available choices on stderr. Keep help available without opening the data.
- Preserve counts and primary-force groups. Evaluate sorting IDs within each group. Investigate whether a missing effective force can still reach the fallback in [selection](../rules/profile.ts) or [rendering](../reports/profile.ts). Incomplete profiles must not appear complete.
- Compare supported reports before and after on copies, verify failure output for invalid inputs and check that the JSON profile exports remain unchanged. Keep this work separate from schema edits and the retired general text-report suite.

## Schema and consumer changes

These require coordinated changes to the [Draft 2020-12 schema](../../schemas/fedramp-consolidated-rules.schema.json), [host types](../rules/types.ts), validator, affected data, documentation and downstream consumers. Identify which consumers actually depend on each field. Evaluate each migration independently.

| Topic | Request for review | Evidence to return |
| --- | --- | --- |
| Timeframes 3D | Allow a lower or upper bound alone. Preserve fixed amounts, recurring intervals and genuine two-bound ranges. | Compare a minimum delay with a recurring minimum frequency. Inspect `FRR.AFC.data.all.FRP.AFC-FRP-PNT`, [timeframe checks](../validation/src/checks/timeframes.ts) and [repair proposals](../validation/src/repairs/timeframes.ts). Cover class overrides. |
| Effective blocks 4C, 5A, 5F | Consider a common `effective` block with one framework override. Without a common block, require both framework blocks. Reject all three together. Decide which date components may be omitted. | Exercise all eight presence combinations for FRD and FRR under `$defs.document_info_effective_rules`. Verify inheritance, empty blocks and calendar validity for entry and class overrides. Leave chronology rules and fixed cutoffs retired. |
| Workflow data 5D | Decide which flow objects and steps are valid and whether null items are permitted. | Inspect `$defs.info_flows` and `FRR.IEC.info.flows` before proposing an item schema. Compare missing, empty and malformed flows. |
| Obsolete URL fields 11G, 19A | Assess retirement of `referenceurl` in favor of `reference_url` and removal of `reference_url_web_name`. Preserve distinct process and theme `web_name` fields. | Inventory stored and generated occurrences, optional properties in host types, site readers and migration costs. Test both old and new examples on copies. |
| Types and audience 8C | Compare the schema enums `certification_type` and `affected_party` with host types, including A-130 and Agency Providers. Decide where narrower consolidated types are intentional. | Verify that `applicability.stakeholder` agrees with each rule's audience and that `applicability.profiles` covers only valid combinations for each certification type. |

Keep the current schema authoritative pending an approved change. For any later implementation, follow the [schema review steps](validation.md#catalog-and-schema-review), run all checks and compare all supported JSON exports. Adding a type to the schema or host must never authorize another dataset for release.

## Production transfer

Review this separately when a transfer is requested. The fork currently enforces a repository name, numeric ID and test label in [fork.ts](../release/fork.ts) and the [manual workflow](../../.github/workflows/release.yml). Compare publisher permissions, target identity, tags and required checks before proposing a transfer through the working branch. Check for references to **Basic Integration Check** before adopting **Shared rules, tools and outputs**. Never disable the safeguards in the test fork.

## Closed work

The notification portion of Audits 5D and 19B is covered by the [schema contract](../../README.md#notifications) and [offline destination checks](../validation/src/checks/destinations.ts). The workflow portion of 5D remains separate.

Audit 15E–H is covered by [consolidated integration warnings](validation.md#full-validation) and the [publication sequence](releases.md#publication-sequence). The planned date can differ from the Eastern comparison date. The pilot remains outside publication and version-increment checks. Review any future baseline rollover separately.

The [migration](verification.md) already retired Python, discovery, the hook, the version register and old repair scripts. Class casing and cross-declaration membership are fixed in exports. Ordered notes, the optional `common` definition flag, obsolete status removal and removal of stored relationship and term lists are part of the current data contract. Keep those decisions intact. Historical release downloads and additional datasets remain outside the publication pipeline.
