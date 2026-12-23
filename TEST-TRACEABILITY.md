# Phase 7A traceability matrix

**Historical case dispositions.** Original Bun files link to the audit revision `c1f08b9`. The documentation and prerequisites below reflect Phase 7A. See [Phase 7B retirement](TEST-INTEGRATION.md#stage-3-retirement) for the final disposition of the execution gates and retained Python discovery.

[Reconciliation, evidence and disposition gates](TEST-RECONCILIATION.md) · [Decision text and numbered inventory](TEST-AUDIT.md) · [Framework](TEST-FRAMEWORK.md)

Each heading links the original implementation. Ordinals follow registration or Python definition order. The 173 Bun rows include one live check reviewed offline. The 32 Python rows use method names. Two additional tables expand the consistency aggregator and the nine compiler assertions. All 172 offline Bun cases and 32 isolated Python tests passed on copies. A pass on the left never establishes parity on the right.

**R** retained · **C** corrected or narrowed · **T** intentionally retired · **N** newly introduced · **B** blocked or deferred. A mixed row identifies the surviving portion. For T rows the evidence records the scope decision or surviving guard. There is no replacement obligation for the retired part. All switch and deletion decisions await [integration](TEST-RECONCILIATION.md#retirement-and-integration). A dash in the last column means no further dependency specific to that row.

Each check links directly to its implementation. The evidence column names the corresponding passing test modules or the independent probes described in the reconciliation. The [source registry](tools/validation/src/suites/rules.ts), [output registry](tools/validation/src/suites/outputs.ts) and [tools dispatcher](tools/validation/src/suites/tools.ts) supply the invocation context. The summary, runner, catalog, schema preview, fuzz and repair links are operations or modules without independent validator IDs. The repair links identify the planner for each mode.

## Legacy cases

### [schema](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/schema.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · the dataset requires a baseline and an exactly two-digit version string | 1A 5D 15D | R | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] Remove baseline and corrupt version. No parallel version warning. | — |
| 2 · updated entries require a current or historical version and reject dates | 1A 14B 5D | C | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] Required history fields. [AFC clone](TEST-RECONCILIATION.md#independent-review) rejected a bad version and extra date. No register lookup. | — |
| 3 · each rules document matches the configured schema | 1A 1B 22A | R | [`json.parse`][impl-P] [`json.duplicate-key`][impl-D] [`schema.validate`][impl-S] [`fedramp.completeness`][impl-C] | [content][test-content] [runner][test-runner] Both real inputs complete. Missing name and class force survive together. | — |
| 4 · the schema does not contain custom extension keywords | 5E | T | — | No prefix prohibition. Strict schema compilation still applies. | — |
| 5 · the schema accepts common FRR info with certification-specific subsets and flows | 5H | T | — | Temporary layout example retired. Actual blocks still undergo schema validation. | — |
| 6 · FRR accepts new three-letter subset IDs in declarations and data | 7A 8A | C | [`schema.validate`][impl-S] [`fedramp.declarations`][impl-G] [`schema:preview`][impl-derived] | [applicability][test-applicability] [integration][test-integration] [runner][test-runner] Pattern failures and declared new IDs replace spelling examples. | — |
| 7 · the schema requires FRR subset applicability fields | 5D 8G | R | [`schema.validate`][impl-S] [`fedramp.applicability`][impl-M] [`schema:preview`][impl-derived] | [applicability][test-applicability] [integration][test-integration] [runner][test-runner] Missing dimensions and required audiences with empty dimensions are separate cases. | — |
| 8 · the schema requires notification names | 5C 5D | C | [`schema.validate`][impl-S] [`fedramp.text-quality`][impl-Q] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] [text][test-text] Missing label and blank text have separate owners. | 19B target syntax |
| 9 · FRR timeframe fields (type=false, num=false, min=false, max=false) validate as true | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 10 · FRR timeframe fields (type=false, num=false, min=false, max=true) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 11 · FRR timeframe fields (type=false, num=false, min=true, max=false) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 12 · FRR timeframe fields (type=false, num=false, min=true, max=true) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 13 · FRR timeframe fields (type=false, num=true, min=false, max=false) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 14 · FRR timeframe fields (type=false, num=true, min=false, max=true) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 15 · FRR timeframe fields (type=false, num=true, min=true, max=false) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 16 · FRR timeframe fields (type=false, num=true, min=true, max=true) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 17 · FRR timeframe fields (type=true, num=false, min=false, max=false) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 18 · FRR timeframe fields (type=true, num=false, min=false, max=true) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 19 · FRR timeframe fields (type=true, num=false, min=true, max=false) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 20 · FRR timeframe fields (type=true, num=false, min=true, max=true) validate as true | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 21 · FRR timeframe fields (type=true, num=true, min=false, max=false) validate as true | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 22 · FRR timeframe fields (type=true, num=true, min=false, max=true) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 23 · FRR timeframe fields (type=true, num=true, min=true, max=false) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 24 · FRR timeframe fields (type=true, num=true, min=true, max=true) validate as false | 3G 3A 3B 3C 3E 3F | T | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Retire this permutation. Check effective dependencies, bounds and wording instead. | 3D schema |
| 25 · the schema owns requirement vocabularies and scalar constraints | 5D | C | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] Generated vocabulary and scalar failures replace the mixed example. | Schema review |
| 26 · the schema constrains X-suffix subsets to 20x Program applicability | 7D | R | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] 20x and Program limits for X suffixes. | — |
| 27 · the schema permits empty type, path, and class applicability arrays | 8F 8G | C | [`schema.validate`][impl-S] [`fedramp.declarations`][impl-G] [`fedramp.applicability`][impl-M] | [applicability][test-applicability] [runner][test-runner] Independent audience valid. Empty required dimensions fail. | — |
| 28 · the schema rejects unsupported FRR subset applicability values | 5D 8G | R | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] Unsupported enum values rejected. | — |
| 29 · the schema requires FRR subset applicability affects to be populated | 8C | R | [`schema.validate`][impl-S] [`fedramp.audience`][impl-A] | [applicability][test-applicability] [runner][test-runner] Empty and absent audience retain affected rule locations. | — |
| 30 · grace.expires is optional and must be a valid date when present | 4C | R | [`schema.validate`][impl-S] | [content][test-content] [runner][test-runner] Absent expiry passes. Non-leap dates fail in all six test scopes. | — |
| 31 · the schema requires certification-specific effective entries to be paired | 5A 5F | R | [`schema.validate`][impl-S] | [runner][test-runner] [AFC clone](TEST-RECONCILIATION.md#independent-review) confirmed common alone or both framework blocks. | Pair still required without common |
| 32 · the schema rejects mixed common and certification-specific effective entries | 5A 5F | B | [`schema.validate`][impl-S] | [runner][test-runner] [AFC clone](TEST-RECONCILIATION.md#independent-review) confirmed common alone or both framework blocks. | Common plus one awaits migration |
| 33 · the schema keeps common-only info properties out of certification blocks | 5B 5G | T | [`schema.validate`][impl-S] | [runner][test-runner] Retire status-specific assertions. Enforce current schema until migration. | Status migration |
| 34 · FRR allows partial class overrides alongside common content | 1B 2D 3B | R | [`fedramp.completeness`][impl-C] [`fedramp.content-dependencies`][impl-H] | [content][test-content] Partial content inherits, excluded content still checked. | — |
| 35 · stored KSI indicators validate and reject legacy forces | 1C 9C | T | [`schema.validate`][impl-S] | [runner][test-runner] Retire obsolete-field example. Extra keys still rejected. | — |
| 36 · KSI requires effective statements and forces for A-D | 9C 1B | C | [`fedramp.completeness`][impl-C] [`schema:preview`][impl-derived] | [content][test-content] [integration][test-integration] Missing effective KSI content isolated by class A–D. | — |
| 37 · class overrides replace entire fields and inherit missing fields | 9A 20B | C | [`exports.providers`][impl-exp] | [exports][test-exports] Compare whole resolved fields in real downloads including cleared values. | — |
| 38 · timeframe dependencies are validated after class inheritance | 3B | R | [`fedramp.content-dependencies`][impl-H] [`fedramp.timeframes`][impl-T] | [content][test-content] [timeframes][test-timeframes] Common unit completes a variant. Sibling unit cannot. | — |

### [schema-validation](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/schema-validation.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · schema failure summary includes missing KSI force and all other schema errors | 1B 22A 22B | C | [`schema.validate`][impl-S] [`fedramp.completeness`][impl-C] [`summary`][impl-render] | [content][test-content] [runner][test-runner] Missing effective content replaces equivalent schema alternatives. Unrelated errors remain. | — |
| 2 · valid schema results produce no failure summary | 22B | R | [`summary`][impl-render] | [runner][test-runner] Clean CLI emits no text. | — |
| 3 · schema errors include the full document location | 22B | R | [`schema.validate`][impl-S] [`summary`][impl-render] | [runner][test-runner] Escaped child pointer, source file and root diagnostics. | — |
| 4 · root schema errors still identify the full document | 22B | R | [`schema.validate`][impl-S] [`summary`][impl-render] | [runner][test-runner] Escaped child pointer, source file and root diagnostics. | — |
| 5 · property name errors identify the invalid keys and allowed names | 22B | R | [`schema.validate`][impl-S] [`summary`][impl-render] | [runner][test-runner] Two rejected names in both inputs with both allowed alternatives. | — |
| 6 · notes array with fewer than 2 entries in FRD definition fails validation | 10D | T | [`schema.validate`][impl-S] | [Content tests][test-content] accept one or more strings and reject empty arrays and the retired `note` field. | — |
| 7 · notes array with fewer than 2 entries in FRR requirement fails validation | 10D | T | [`schema.validate`][impl-S] | [Content tests][test-content] cover the same contract for FRR, notifications, KSI and class overrides. [Export tests][test-exports] check resolved notes. | — |

### [effective-dates](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/effective-dates.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · certification-specific effective dates follow the timing rules | 4A 4B 4C 4D | C | [`schema.validate`][impl-S] | [content][test-content] [runner][test-runner] Keep calendar checks only. Reversed chronology and future dates pass. | — |

### [force](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/force.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · all force values match the first normative keyword in each statement | 2A 2B 2C 2D | C | [`fedramp.force`][impl-F] [`fedramp.completeness`][impl-C] | [content][test-content] [force][test-force] 22 class-free mutations and one inherited conditional failure. | — |

### [id-alignment](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/id-alignment.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · all requirement IDs align with their parent containers | 6D 18A | C | [`fedramp.id-placement`][impl-I] [`repair ids`][impl-id] | [repair-ids][test-repair-ids] [runner][test-runner] Free and occupied destinations distinguished. Full container checks shared. | — |

### [artifact-applicability](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/artifact-applicability.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · current artifact applicability keys match their containing data scope | 9D | R | [`fedramp.evidence-scope`][impl-E] | [content][test-content] Real scopes and three by three scope matrix on common and variant fields. | — |
| 2 · artifact applicability permits keys based on every FRR data scope in the rules | 9D | R | [`fedramp.evidence-scope`][impl-E] | [content][test-content] Real scopes and three by three scope matrix on common and variant fields. | — |
| 3 · artifact applicability reports mismatches based on every restricted FRR data scope | 9D | R | [`fedramp.evidence-scope`][impl-E] | [content][test-content] Real scopes and three by three scope matrix on common and variant fields. | — |

### [additional-applicability](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/additional-applicability.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · additional applicability reports overlapping values even alongside new values | 8D | R | [`fedramp.applicability`][impl-M] | [applicability][test-applicability] Inherited true fails, new and absent overrides pass. | — |
| 2 · class additions permit new values or no override | 8D | R | [`fedramp.applicability`][impl-M] | [applicability][test-applicability] Inherited true fails, new and absent overrides pass. | — |
| 3 · additional applicability uses common and matching framework subsets only | 8A 8D | R | [`fedramp.applicability`][impl-M] [`fedramp.declarations`][impl-G] | [applicability][test-applicability] Common and matching scope only. | — |
| 4 · redundant additional applicability reaches the standard consistency report | 8D 22A | R | [`fedramp.applicability`][impl-M] [`summary`][impl-render] | [applicability][test-applicability] [runner][test-runner] Redundant addition reaches the source result. | — |

### [class-variant-applicability](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/class-variant-applicability.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · partial and absent variants inherit common statement and force | 1B 9A | R | [`fedramp.completeness`][impl-C] [`exports.providers`][impl-exp] | [content][test-content] [exports][test-exports] Partial inheritance and whole-field projections. | — |
| 2 · missing effective content is reported for every applicable class | 1B 2C | R | [`fedramp.completeness`][impl-C] | [content][test-content] Per-class missing fields grouped by class. | — |
| 3 · common and matching framework subsets determine required effective content | 8A 1B | R | [`fedramp.applicability`][impl-M] [`fedramp.completeness`][impl-C] | [applicability][test-applicability] [content][test-content] Unrelated framework cannot supply membership. | — |
| 4 · excluded and inapplicable content is retained without requiring a complete variant | 2D | R | [`fedramp.applicability`][impl-M] [`fedramp.completeness`][impl-C] [`fedramp.content-dependencies`][impl-H] | [applicability][test-applicability] [content][test-content] Exclusion-only and stored partial dependencies. | — |
| 5 · effective content failures reach the consistency report | 1B 22A | R | [`fedramp.completeness`][impl-C] [`summary`][impl-render] | [content][test-content] [runner][test-runner] Missing fields reach the final summary alongside schema defects. | — |

### [excluded-applicability](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/excluded-applicability.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · exclusion-only variants require no effective statement or force | 2D | R | [`fedramp.completeness`][impl-C] | [content][test-content] Bare exclusion creates no content obligation. | — |

### [rule-applicability](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/rule-applicability.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · FRR class applicability accepts optional booleans and rejects malformed or legacy metadata | 9B 5D | C | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] Optional FRR boolean. Legacy spelling examples retired. | — |
| 2 · KSI and CTL do not yet permit class applicability | 9B | R | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] | [integration][test-integration] [runner][test-runner] KSI and CTL class objects reject extra membership flags. | — |

### [control-metadata](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/control-metadata.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · every CTL class force and annual assessment flag matches the source rules | 13A 13B 13D 13I | C | [`fedramp.rev5-controls`][impl-V] | [controls][test-controls] Both named rules and CTL required even if all three disappear. | — |
| 2 · control ID normalization distinguishes base controls and enhancements | 13E | C | [`fedramp.rev5-controls`][impl-V] [`schema:preview`][impl-derived] | [controls][test-controls] [integration][test-integration] Parent and enhancement remain distinct. Invalid spellings from schema. | — |
| 3 · Class b: force and annual mismatches fail in both directions | 13A 13B | R | [`fedramp.rev5-controls`][impl-V] | [controls][test-controls] Per-class force and flag changes and reverse list changes. | — |
| 4 · Class c: force and annual mismatches fail in both directions | 13A 13B | R | [`fedramp.rev5-controls`][impl-V] | [controls][test-controls] Per-class force and flag changes and reverse list changes. | — |
| 5 · Class d: force and annual mismatches fail in both directions | 13A 13B | R | [`fedramp.rev5-controls`][impl-V] | [controls][test-controls] Per-class force and flag changes and reverse list changes. | — |
| 6 · deleted controls, missing source lists, and changed source membership fail | 13D 13H 13I | C | [`fedramp.rev5-controls`][impl-V] | [controls][test-controls] Missing enhancement groups four citations. Each absent class list fails separately. | — |
| 7 · source edits invalidate metadata without relying on frozen fixture counts | 13A 13B | R | [`fedramp.rev5-controls`][impl-V] | [controls][test-controls] Remove enhancement from both lists. Both stale fields fail. | — |
| 8 · an annual control outside its class baseline fails even when CTL matches both lists | 13C | R | [`fedramp.rev5-controls`][impl-V] | [controls][test-controls] Annual outside baseline despite matching stored fields. | — |
| 9 · CTL schema requires all three forces and annual booleans while retaining guidance | 13A 13B 13E 20G | C | [`schema.validate`][impl-S] [`schema:preview`][impl-derived] [`exports.providers`][impl-exp] | [exports][test-exports] [integration][test-integration] [runner][test-runner] Required B–D fields, invalid force, guidance and flags in actual controls. | — |

### [zz-consistency-report](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/zz-consistency-report.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · consistency validation report | 6A 22A | C | [`runner`][impl-core] | [runner][test-runner] See the 17 checks below. Each defect has its own location. | — |
| 2 · duplicate rule IDs fail consistency validation | 6B 6E 6F | R | [`fedramp.unique-ids`][impl-U] | [identity][test-identity] Full ID across buckets. Report all paths. | — |
| 3 · duplicate rule names fail consistency validation | 6C 6G | C | [`fedramp.unique-names`][impl-N] | [identity][test-identity] FRD terms, FRR and KSI names collide per file. | — |
| 4 · updated histories use the order defined outside the schema | 14D 14F | C | [`fedramp.history`][impl-Y] | [layout][test-layout] Numeric and dated history replaces register order. | — |
| 5 · FRR subset identities allow new triples and reuse with different applicability | 7A 7B | R | [`fedramp.subset-identity`][impl-B] | [applicability][test-applicability] Reused identity allows different applicability. | — |
| 6 · FRR subset IAS allows different descriptions but still requires a consistent name | 7C | R | [`fedramp.subset-identity`][impl-B] | [applicability][test-applicability] IAS exempts descriptions only. | — |
| 7 · FRR subset IAS can share a description with another ID but cannot share its name | 7C | R | [`fedramp.subset-identity`][impl-B] | [applicability][test-applicability] IAS exempts descriptions only. | — |
| 8 · FRR subset conflicts identify both declarations and the shared field | 7B 22C | R | [`fedramp.subset-identity`][impl-B] | [applicability][test-applicability] Conflicts group all declarations by shared field. | — |
| 9 · FRR subset summaries rank names and descriptions independently by frequency | 22C | R | [`fedramp.subset-identity`][impl-B] [`summary`][impl-render] | [applicability][test-applicability] [runner][test-runner] Independent counts, minority and ties. | — |
| 10 · FRR subset lookups include all declarations and respect local data scope | 8A 8F | R | [`fedramp.declarations`][impl-G] | [applicability][test-applicability] All declarations indexed. Local bucket coverage required. | — |
| 11 · FRR subset declarations include certification-specific info subsets | 8A 8F | R | [`fedramp.declarations`][impl-G] | [applicability][test-applicability] All declarations indexed. Local bucket coverage required. | — |
| 12 · FRR subset applicability affects match corresponding requirement affects | 8C | C | [`fedramp.audience`][impl-A] | [applicability][test-applicability] Single stakeholder. A union can no longer legitimize divergent members. | — |
| 13 · FRR subset applicability affects require a populated affects array when rules exist | 8C 22B | C | [`schema.validate`][impl-S] [`fedramp.audience`][impl-A] | [applicability][test-applicability] [runner][test-runner] One schema error links all nine affected QTR members. | — |
| 14 · FRR unused subset warnings detect subset declarations without rules | 8B | R | [`fedramp.declarations`][impl-G] | [applicability][test-applicability] Missing member groups warn for shared and scoped declarations. | — |
| 15 · FRR unused subset warnings detect missing all subsets | 8B | R | [`fedramp.declarations`][impl-G] | [applicability][test-applicability] Missing member groups warn for shared and scoped declarations. | — |
| 16 · FRR unused subset warnings detect missing 20x subsets | 8B | R | [`fedramp.declarations`][impl-G] | [applicability][test-applicability] Missing member groups warn for shared and scoped declarations. | — |
| 17 · FRR unused subset warnings detect missing rev5 subsets | 8B | R | [`fedramp.declarations`][impl-G] | [applicability][test-applicability] Missing member groups warn for shared and scoped declarations. | — |
| 18 · FRR subset force order warnings detect out-of-order groups | 17A 17B | T | [`fedramp.layout`][impl-O] | [layout][test-layout] Full ID order replaces force grouping even for mixed classes. | Bulk reorder |
| 19 · FRR subset force order warnings use class-specific force values | 17A 17B | T | [`fedramp.layout`][impl-O] | [layout][test-layout] Full ID order replaces force grouping even for mixed classes. | Bulk reorder |
| 20 · related rule references cover inline FRR IDs in requirement text fields | 11C 11D | T | [`fedramp.citations`][impl-R] | [citations][test-citations] No stored list comparison. Live citations still checked. | Field removal |
| 21 · related rule references cover class-specific statements and following information | 11C 11D | T | [`fedramp.citations`][impl-R] | [citations][test-citations] No stored list comparison. Live citations still checked. | Field removal |
| 22 · related rule references cover inline KSI IDs in requirement text fields | 11C 11D | T | [`fedramp.citations`][impl-R] | [citations][test-citations] No stored list comparison. Live citations still checked. | Field removal |
| 23 · related rule references reject IDs that are not mentioned anywhere | 11C 11D | T | [`fedramp.citations`][impl-R] | [citations][test-citations] No stored list comparison. Live citations still checked. | Field removal |
| 24 · inline rule IDs are followed by their rule names in parentheses | 11A 11B | R | [`fedramp.citations`][impl-R] | [citations][test-citations] Exact current name after each FRR or KSI mention. | — |
| 25 · inline KSI IDs are followed by their indicator names in parentheses | 11A 11B | R | [`fedramp.citations`][impl-R] | [citations][test-citations] Exact current name after each FRR or KSI mention. | — |

### [consistency](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/src/consistency.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1.01 · Subset identities | 7B 7C 22C | R | [`fedramp.subset-identity`][impl-B] | [applicability][test-applicability] IAS exception and grouped conflicts. | — |
| 1.02 · Rev5 control metadata | 13A 13B 13C 13D 13E 13F 13G 13H 13I | C | [`fedramp.rev5-controls`][impl-V] [`schema.validate`][impl-S] [`fedramp.id-placement`][impl-I] | [controls][test-controls] [runner][test-runner] List family, duplicates, missing sources, coverage and flags. | — |
| 1.03 · Unique IDs | 6A 6B 6E 6F | C | [`json.duplicate-key`][impl-D] [`fedramp.unique-ids`][impl-U] | [identity][test-identity] [runner][test-runner] Repeated literal keys and separate ID collisions including CTL. | — |
| 1.04 · Unique names | 6C 6G | C | [`fedramp.unique-names`][impl-N] | [identity][test-identity] Two actual cross-collection pairs. | — |
| 1.05 · Full ID alignment | 6D 13G | C | [`fedramp.id-placement`][impl-I] | [runner][test-runner] Parent segments, short names and CTL family. | — |
| 1.06 · Subset declarations | 8A 8F | R | [`fedramp.declarations`][impl-G] | [applicability][test-applicability] Local group declaration in each scope. | — |
| 1.07 · Affected parties | 8C | C | [`fedramp.audience`][impl-A] | [applicability][test-applicability] Exact single audience per declaration and rule. | — |
| 1.08 · Redundant inclusion | 8D | R | [`fedramp.applicability`][impl-M] | [applicability][test-applicability] Redundant true fails. | — |
| 1.09 · Class completeness | 1B 2B 2C 2D | C | [`fedramp.completeness`][impl-C] [`fedramp.content-dependencies`][impl-H] | [content][test-content] Include class-free content and stored partial variants. | — |
| 1.10 · Update histories | 14A 14B 14C 14D 14F | C | [`fedramp.history`][impl-Y] | [layout][test-layout] Duplicate events and one order error. No register. | — |
| 1.11 · Text hygiene | 10A 10B 10E 10F | C | [`fedramp.text-quality`][impl-Q] | [text][test-text] Basic hygiene, three real space errors, punctuation and word warnings. | — |
| 1.12 · Class mentions | 10C | C | [`fedramp.class-mentions`][impl-X] | [text][test-text] Uppercase lists and mixed-case names. Ambiguous lowercase article a excluded. | — |
| 1.13 · Artifact scope | 9D | R | [`fedramp.evidence-scope`][impl-E] | [content][test-content] Shared and restricted combinations on both levels. | — |
| 1.14 · Unambiguous definitions | 2E 12B | R | [`fedramp.glossary`][impl-W] | [text][test-text] Visible terms and aliases report conflicting IDs. | — |
| 1.15 · ID and web-name references | 11A 11F 11G | C | [`fedramp.citations`][impl-R] | [citations][test-citations] Live IDs and schema titles, skip history. Web-name lookup retired. | Field removal |
| 1.16 · Display names | 11B 11E | C | [`fedramp.citations`][impl-R] | [citations][test-citations] Exact prose and notification names. | — |
| 1.17 · Related IDs | 11C 11D | T | — | Stale list accepted without link diagnostics. | Field removal |

### [overlay-references](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/overlay-references.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · overlay KSI references inherit base IDs and use the overlay name on override | 2E 11A 11B | R | [`fedramp.citations`][impl-R] | [citations][test-citations] Local KSI shadows base. Unresolved inheritance remains unverified without base. | — |
| 2 · overlay term lookup inherits definitions and replaces aliases by definition ID | 2E 12B 12C | C | [`fedramp.glossary`][impl-W] | [text][test-text] Replace aliases by ID for lookup only. | Stored terms |
| 3 · automatic overlay fixes resolve inherited names before synchronizing terms | 2E 12C 18C | C | [`repair display-names`][impl-name] | [repair-names][test-repair-names] Repair inherited names only. No term synchronization. | Stored terms |

### [terms](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/terms.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · term sync honors ignore_in_terms=absent for terms and aliases | 12C 12D 12E | T | — | Retire ignore and extraction behavior in every bucket. | Terms and flags |
| 2 · term sync honors ignore_in_terms=false for terms and aliases | 12C 12D 12E | T | — | Retire ignore and extraction behavior in every bucket. | Terms and flags |
| 3 · term sync honors ignore_in_terms=true for terms and aliases | 12C 12D 12E | T | — | Retire ignore and extraction behavior in every bucket. | Terms and flags |
| 4 · term sync removes ignored definitions from all even when their text still matches | 12C 12D 12E | T | — | Retire ignore and extraction behavior in every bucket. | Terms and flags |
| 5 · term sync removes ignored definitions from 20x even when their text still matches | 12C 12D 12E | T | — | Retire ignore and extraction behavior in every bucket. | Terms and flags |
| 6 · term sync removes ignored definitions from rev5 even when their text still matches | 12C 12D 12E | T | — | Retire ignore and extraction behavior in every bucket. | Terms and flags |
| 7 · all FRD terms use the default title casing | 12A | R | [`fedramp.definition-titles`][impl-L] | [text][test-text] Check actual titles and suggest a correction. | — |
| 8 · all terms arrays match the structured term extraction rules | 12C 12D | T | — | No stored term equality expectation. | Separate generator |
| 9 · default title casing capitalizes title words while preserving intentional mixed case | 12A | R | [`fedramp.definition-titles`][impl-L] | [text][test-text] Mixed case preserved in title advice. | — |
| 10 · definition title fixes update the term without appending to updated history | 18B | T | [`fedramp.definition-titles`][impl-L] | [text][test-text] Suggestion only. No title rewrite. | — |
| 11 · term sync updates terms without appending to updated history by default | 12C 12D 18G | T | — | No term edits or associated history updates. | Terms migration |
| 12 · term sync prepends an updated entry when comment mode is enabled | 12C 12D 18G | T | — | No term edits or associated history updates. | Terms migration |
| 13 · term sync appends to an existing comment when comment mode is enabled and the same version is already present | 12C 12D 18G | T | — | No term edits or associated history updates. | Terms migration |

### [fix](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/fix.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · the auto-fix planner reflects each rules document | 18A 18C 18D 18E | C | [`repair`][impl-plan] | [repairs][test-repairs] Explicit sources, preview and separate candidate directories. | — |
| 2 · auto-fix applies ID, term, related, subset-affects, and property-order fixes in one pass | 8E 11C 12C 18B 18E 18H | C | [`repair`][impl-plan] | [repairs][test-repairs] Only approved ID, display and order plans. Formatting conditional. | — |
| 3 · rule ID checks and fixes preserve historical references in updated | 18A 18F 18G | R | [`repair ids`][impl-id] | [repair-ids][test-repair-ids] Report live impact, preserve old text and issue links. | — |
| 4 · subset-affects fix synchronizes FRR subset applicability affects | 8C 8E | T | [`fedramp.audience`][impl-A] | [applicability][test-applicability] Do not infer an audience correction from members. | — |
| 5 · related fix adds detected rules without deleting existing related entries | 11C 11D | T | — | No relationship insertion. | Field removal |
| 6 · related fix adds detected KSI IDs without deleting existing related entries | 11C 11D | T | — | No relationship insertion. | Field removal |
| 7 · display names fix adds parenthesized rule names and repairs unparenthesized names | 18C 11B 11E | C | [`repair display-names`][impl-name] | [repair-names][test-repair-names] Missing and conflicting names. Keep qualifiers and ambiguous prose. | — |
| 8 · display names fix adds parenthesized KSI indicator names and repairs unparenthesized names | 18C 11B 11E | C | [`repair display-names`][impl-name] | [repair-names][test-repair-names] Missing and conflicting names. Keep qualifiers and ambiguous prose. | — |

### [property-order](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/property-order.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · each rules document follows the configured property order | 16A 16B 16C 16D 17A | C | [`fedramp.layout`][impl-O] | [layout][test-layout] Schema properties plus alphabetical maps. Real differences retained. | Bulk reorder |
| 2 · order fixes detect and repair histories across FRD, FRR, KSI, and CTL without mutating the source | 14D 18D | R | [`fedramp.history`][impl-Y] [`repair order`][impl-order] | [layout][test-layout] [repairs][test-repairs] Candidate sorts histories across record kinds without source writes. | — |
| 3 · history sorting preserves equal-version entries and leaves unconfigured arrays in place | 14C 14F 16E | R | [`fedramp.history`][impl-Y] [`repair order`][impl-order] | [layout][test-layout] [repairs][test-repairs] Stable ties, duplicate error, unrelated arrays unchanged. | — |
| 4 · property order fixes use schema property order as the source of truth | 16A 18D | R | [`fedramp.layout`][impl-O] [`repair order`][impl-order] | [layout][test-layout] [repairs][test-repairs] Schema order survives references. | — |
| 5 · property order fixes sort FRD shared definitions by term instead of ID | 16B | C | [`fedramp.layout`][impl-O] [`repair order`][impl-order] | [layout][test-layout] [repairs][test-repairs] ID replaces term order. | Bulk reorder |
| 6 · property order fixes alphabetize FRR and KSI primary objects | 16C | R | [`fedramp.layout`][impl-O] [`repair order`][impl-order] | [layout][test-layout] [repairs][test-repairs] Process and theme IDs sort lexically. | — |
| 7 · only FRP and CSO take priority over source order in FRR subsets | 16D | C | [`fedramp.layout`][impl-O] [`repair order`][impl-order] | [layout][test-layout] [repairs][test-repairs] Subset IDs alphabetical, no FRP or CSO priority. | Bulk reorder |
| 8 · property order fixes follow schema order for referenced data containers | 16A 16E | R | [`fedramp.layout`][impl-O] [`repair order`][impl-order] | [layout][test-layout] [repairs][test-repairs] Resolve referenced containers without reordering unconfigured arrays. | — |

### [formatting](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/formatting.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · rules files are formatted with Prettier | 17C 18H | C | [`fedramp.formatting`][impl-Z] [`repair`][impl-plan] | [layout][test-layout] [repairs][test-repairs] Warning only. Candidate formatting only after formatting failure. | — |
| 2 · fedramp-consolidated-rules.schema.json is formatted with Prettier | 17D | T | — | No schema style check. | — |

### [version-history](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/version-history.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · each dataset records unique versions with dates and full commit hashes | 14A 14B | T | — | No Git register or membership check. | Remove consumers first |
| 2 · migration uses the first date on or after an update within its own dataset | 14E | T | — | No date conversion or tie search. | Legacy helper dependency |
| 3 · same-day ties use the first snapshot containing the update or fail | 14E | T | — | No date conversion or tie search. | Legacy helper dependency |
| 4 · history order uses release dates, Git order for ties and the working version | 14D 14F | C | [`fedramp.history`][impl-Y] | [layout][test-layout] Numeric versions, then dated legacy versions and sequences. Unranked values flagged and left unsorted. | — |
| 5 · CTL histories detect duplicate versions and reject pilot-only versions | 14B 14C | C | [`fedramp.history`][impl-Y] | [layout][test-layout] Duplicate within record fails. Cross-series membership retired. | — |
| 6 · adding the same fix twice preserves existing text and issue links | 18A 18G | C | [`repair ids`][impl-id] | [repair-ids][test-repair-ids] Exact event once. Prior text and links preserved. | — |

### [metadata-update](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/metadata-update.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · metadata freshness warnings detect a stale info.last_updated with a valid version | 15A | T | — | Git commit dates no longer gate or warn on the file. | — |
| 2 · metadata freshness warnings accept matching date metadata | 15A | T | — | Git commit dates no longer gate or warn on the file. | — |
| 3 · a dated version warns even when its prefix matches the commit date | 15D | T | [`schema.validate`][impl-S] | [runner][test-runner] Working-version shape remains a schema error. | — |
| 4 · rules updates warn until a maintainer increments the version | 15B 15C 15E 15F 15G 15H | B | — | Retire local reminder and rollover. No inferred increment or merge day. | Safeguard deferred |

### [rules-warnings](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/rules-warnings.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · report metadata and subset warnings | 8B 15A 15B 17B 22B | C | [`fedramp.declarations`][impl-G] [`summary`][impl-render] | [applicability][test-applicability] [runner][test-runner] Unused declarations remain warnings. Retire Git and force grouping reminders. | — |

### [reference-urls](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/reference-urls.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · reference URL discovery includes legacy fields and preserves entry paths | 19A 19B 19C 19I | T | [`schema.validate`][impl-S] | [runner][test-runner] Schema URL format remains offline. Retire legacy discovery. | Method syntax and field migration |
| 2 · references to the same page share a request and retain every failing location | 19F 19I | T | — | No requests, fragment coalescing or location fanout. | — |
| 3 · successful HEAD requests avoid GET; rejected HEAD requests fall back to GET | 19G 19I | T | — | No method fallback. | — |
| 4 · blocked access, server failures, and network errors are explicit verification failures | 19D 19E 19I | T | — | No availability claim. | — |
| 5 · invalid and non-HTTP references are reported without requesting them | 19B 19C 19I | T | [`schema.validate`][impl-S] | [runner][test-runner] Only schema-declared syntax remains. No HTTP transport policy. | Method syntax |
| 6 · a stalled request is bounded by its timeout | 19G 19I | T | — | Timeout and concurrency have no local owner. | — |
| 7 · reference checks bound concurrency to four requests | 19G 19I | T | — | Timeout and concurrency have no local owner. | — |

### [reference-url-cache](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/reference-url-cache.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · URL hash ignores order and duplicate locations but detects added, removed, and changed URLs | 19H 19I | T | — | Hash, age and retry policy removed from the new workload. | — |
| 2 · cache skips only matching URLs checked less than one hour ago | 19H 19I | T | — | Hash, age and retry policy removed from the new workload. | — |

### [reference-url-reachability](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/reference-url-reachability.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · Combined real URL check, cache skip and refresh, per-location warnings and read errors | 19D 19E 19F 19G 19H 19I | T | — | Source inspection only. Excluded before Bun discovery. | Availability deliberately unknown |

### [types](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/types.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · typed definitions, class variants, artifacts, metadata, and controls satisfy the local schema | 23B | T | [`schema.validate`][impl-S] [`tools.project-typecheck`][impl-host] | [integration][test-integration] [runner][test-runner] Retire invented object. Validate real inputs and compile real consumers. | Type maintenance |

### [types-contracts](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/types.test.ts#L13)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · Indicator has force | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 2 · Theme lacks theme | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 3 · Theme requires status | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 4 · Indicators are a map | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 5 · CTL excludes class A | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 6 · Indicator has varies_by_class | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 7 · Indicator lacks force_by_class | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 8 · Rule lacks applicability | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |
| 9 · Rule variants exclude class G | 23B | T | [`tools.project-typecheck`][impl-host] | [integration][test-integration] No new hand-maintained schema mirror. Legacy assertions still compile until removal. | Type maintenance |

### [check-summary](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/check-summary.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · the final report groups actionable findings by severity and file exactly once | 22A 22B | R | [`runner`][impl-core] [`summary`][impl-render] | [runner][test-runner] One defect per cause and site, related evidence retained. | — |
| 2 · subset colors distinguish uncommon values and their rulesets while preserving ties | 22C | C | [`fedramp.subset-identity`][impl-B] [`summary`][impl-render] | [applicability][test-applicability] [runner][test-runner] Counts, ties and minority sites independent of color. | — |
| 3 · a clean run is quiet and warnings survive a successful run | 22A 22B | R | [`summary`][impl-render] | [runner][test-runner] Quiet success and visible nonblocking warnings. | — |
| 4 · ordinary failures retain their test and expected values without JavaScript traces | 22D | R | [`tools.tests`][impl-job] | [jobs][test-jobs] Assertion diagnostics and full logs. | — |
| 5 · typecheck errors retain file and line, including continuation text | 22D 23A | C | [`tools.typecheck`][impl-ts] [`tools.project-typecheck`][impl-host] | [integration][test-integration] [jobs][test-jobs] Compiler file and line plus multiline output. Independent jobs continue. | — |
| 6 · failure before a test starts still gives a diagnostic | 22D | R | [`tools.tests`][impl-job] | [jobs][test-jobs] Broken import and unexplained exit both fail. | — |

### [reports](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/tests/reports.test.ts)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · profile combines shared and matching buckets, without crossing framework boundaries | 21E 9A 20B | T | [`exports.providers`][impl-exp] | [exports][test-exports] Drop text test. JSON selection and class overrides checked separately. | — |
| 2 · class additions preserve inherited types and common force | 21E 9A 20B | T | [`exports.providers`][impl-exp] | [exports][test-exports] Drop text test. JSON selection and class overrides checked separately. | — |
| 3 · class exclusions remove only the selected class | 21E 9A 20B | T | [`exports.providers`][impl-exp] | [exports][test-exports] Drop text test. JSON selection and class overrides checked separately. | — |
| 4 · common and framework subset declarations combine for framework rules | 21E 20C | T | [`exports.providers`][impl-exp] | [exports][test-exports] Old pooling expectation is wrong. Dual declaration probe detects four extra paths. | Exporter |
| 5 · class force is selected and missing variants remain counted as unspecified | 21C 21E | T | [`fedramp.completeness`][impl-C] | [content][test-content] No unspecified fallback in checks. Incomplete profiles remain errors. | Report behavior |
| 6 · profiles require Providers in rule affects and count only primary force | 21B 21E | T | — | Force counts and headers are display policy. | Retain report |
| 7 · force headers include counts in the specified order | 21B 21E | T | — | Force counts and headers are display policy. | Retain report |
| 8 · unresolved subsets and duplicate IDs produce diagnostic errors | 21C 21E | T | [`fedramp.declarations`][impl-G] [`fedramp.unique-ids`][impl-U] | [applicability][test-applicability] [identity][test-identity] Source guards persist. Retire report assertion. | Report behavior |
| 9 · overall counts populated buckets and entries, including empty rulesets | 21D 21E | T | — | Overall counts remain a report only. | — |
| 10 · help and argument arity errors do not load documents | 21E | T | — | No report help, arity or file-loading assertion. | — |
| 11 · report runner rejects invalid schema data before rendering | 21C 21E | T | [`schema.validate`][impl-S] | [runner][test-runner] Validate inputs independently of report rendering. | — |
| 12 · CLI runs requested commands and accepts case-insensitive profile values | 21A 21E | T | — | Text CLI cases retired. Unsupported selections still possible. | Report behavior |
| 13 · definitions CLI emits the full canonical FRD collection and release metadata | 20H 20I | C | [`exports.definitions`][impl-def] [`exports.generator`][impl-gen] | [exports][test-exports] [outputs][test-outputs] Whole FRD and metadata. Actual generator string fails. | Exporter |
| 14 · provider JSON exports select and resolve records from the canonical source | 9A 20A 20B 20C 20D 20E 20F 20G 20I 20J | C | [`exports.requests`][impl-req] [`exports.providers`][impl-exp] [`exports.generator`][impl-gen] | [exports][test-exports] [outputs][test-outputs] Six profiles, all declarations and contents, defaults, unsupported requests and actual path. | Exporter |

### [release](tools/release/test_release.py)

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| 1 · `test_pilot_and_checkpoints_are_separate_from_consolidated_release` | 25A | C | [`release.changelog`][impl-log] | [release][test-release] Consolidated section only. Pilot and checkpoint assertions retired. | — |
| 2 · `test_invalid_dataset_sections` | 25A 25C | C | [`release.changelog`][impl-log] | [release][test-release] Real consolidated fields only. No other-section policy. | — |
| 3 · `test_rollup_boundary_and_contributors` | 25B | C | [`release.agreement`][impl-agree] [`release.boundaries`][impl-bounds] | [release][test-release] Pending versions up to but excluding the preceding release. Retire credits, links and rendering. | — |
| 4 · `test_release_name_uses_dataset_baseline_and_preserves_leading_zero` | 26A | T | — | No output-name or zero-padding simulation. | — |
| 5 · `test_current_and_historical_version_formats` | 26B 25C | C | [`schema.validate`][impl-S] [`release.agreement`][impl-agree] | [release][test-release] [runner][test-runner] Current metadata and newest entry only. Retire historical format examples. | — |
| 6 · `test_first_release_includes_all_pending_entries` | 25B | R | [`release.agreement`][impl-agree] [`release.boundaries`][impl-bounds] | [release][test-release] All entries pending if no earlier release. Compare actual manifest. | — |
| 7 · `test_release_and_branch_eligibility` | 25E | T | — | No local publication simulation. | Workflow |
| 8 · `test_invalid_changelogs` | 25C | R | [`release.changelog`][impl-log] [`release.agreement`][impl-agree] | [release][test-release] Dates, release flags, contributor fields, version order, uniqueness and agreement. | — |
| 9 · `test_duplicate_yaml_and_json_keys` | 25D 6A | C | [`json.duplicate-key`][impl-D] [`release.changelog`][impl-log] | [release][test-release] [runner][test-runner] Real JSON and consolidated YAML before conversion. Actual changelog copy with aliases. | — |
| 10 · `test_numeric_version_order` | 26B 25C | C | [`release.agreement`][impl-agree] | [release][test-release] Real numeric changelog ordering only. No archive version boundary test. | — |
| 11 · `test_zip_is_deterministic_and_preserves_original_bytes` | 26C 27A 27B 27C | C | [`release.pairs`][impl-pairs] | [release][test-release] Nine real pairs. Retire byte equality, repeatability and inventory. | — |
| 12 · `test_schema_validation_and_uri_formats` | 26C 1A 19C | T | [`schema.validate`][impl-S] | [runner][test-runner] Prior source validation owns required fields and URI syntax. | — |
| 13 · `test_malformed_zip_and_minified_mismatch` | 27C 27D | C | [`release.pairs`][impl-pairs] | [release][test-release] Real pair changes detected. Retire malformed archive and path expectations. | — |
| 14 · `test_profile_zip_requires_complete_and_matching_pairs` | 20A 27B 27C | C | [`release.pairs`][impl-pairs] [`exports.providers`][impl-exp] | [exports][test-exports] [release][test-release] Existing pair equality and separate export coverage. | No archive completeness guarantee |
| 15 · `test_legacy_root_archives_and_wrong_version_directory` | 26B 27D | T | — | No legacy layout or root directory expectations. | — |
| 16 · `test_dry_run_does_not_mutate_github` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 17 · `test_publish_and_idempotent_retry` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 18 · `test_resume_after_upload_failure` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 19 · `test_resume_after_alias_failure` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 20 · `test_tag_notes_and_asset_conflicts` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 21 · `test_newer_release_and_missing_history_block_before_writes` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 22 · `test_ignore_drafts_prereleases_and_unrelated_tags` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 23 · `test_force_replaces_current_version_and_preserves_history` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 24 · `test_force_dry_run_previews_conflicts_without_writes` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 25 · `test_force_repairs_orphan_alias_without_existing_release` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 26 · `test_force_recovers_after_failed_upload_and_alias_update` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 27 · `test_force_does_not_override_newer_or_immutable_releases` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 28 · `test_force_can_retry_an_unfinished_asset_upload` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 29 · `test_upload_replacement_uses_explicit_clobber_flag` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 30 · `test_api_permission_error_identifies_operation_and_response` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 31 · `test_release_pagination` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |
| 32 · `test_annotated_tag_resolution` | 26D | T | — | Mock passed. No replacement simulation or service call. | Production publisher retained |

## Additional decisions and checks outside the runner

These rows complete the decision map. B marks a pending dependency even where the current contract is fully checked. The operational inventory and retirement conditions are in the [integration sequence](TEST-RECONCILIATION.md#retirement-and-integration).

### Data and output obligations

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| Unambiguous quantity and unit with no metadata | 3A 3B 3E | N | [`fedramp.timeframes`][impl-T] | [timeframes][test-timeframes] Eight source omissions, common and inherited values. | Editorial review |
| Range inversion or equality | 3C | N | [`fedramp.timeframes`][impl-T] | [timeframes][test-timeframes] Swapped real bounds and equal bounds fail. | — |
| Single lower or upper limit | 3D | B | [`fedramp.content-dependencies`][impl-H] [`schema.validate`][impl-S] | [content][test-content] [runner][test-runner] Current two-bound contract remains active. | Schema and consumers |
| Uncertain timing | 3F | N | [`fedramp.timeframes`][impl-T] | [timeframes][test-timeframes] Twelve review warnings. Compound and unfamiliar forms exercised. | Human interpretation |
| Adoption shape and statuses | 5A 5B 5F 5G | B | [`schema.validate`][impl-S] | [runner][test-runner] Preserve effective.is, reject all three blocks. Common plus one still rejected. | Schema, types and data |
| Flow nulls and empty notification arrays | 5D | B | [`schema.validate`][impl-S] | [runner][test-runner] No extra policy added to the existing contract. | Schema decision |
| One exact audience with usable dimensions | 8C 8G | N | [`fedramp.audience`][impl-A] [`fedramp.applicability`][impl-M] | [applicability][test-applicability] No pooling and no inference from the member union. | Keep per-rule agreement |
| String quality and explicit class lists | 10A 10B 10C 10E 10F | N | [`fedramp.text-quality`][impl-Q] [`fedramp.class-mentions`][impl-X] | [text][test-text] Locations, doubled punctuation, exclusions, repeated words and plurals. | — |
| Spelling | 10G | T | — | Editorial review only. | — |
| References and definitions | 11E 11F 12B | N | [`fedramp.citations`][impl-R] [`fedramp.glossary`][impl-W] | [citations][test-citations] [text][test-text] Notification names, schema title existence, alias collisions with inherited terms. | — |
| Stored terms, links, web names and obsolete flags | 11C 11D 11G 12C 12D 12E 19A | B | [`schema.validate`][impl-S] | [runner][test-runner] Retired behavioral checks. Stored shapes still follow the contract. | Migration and separate generator |
| Structured notification targets | 19B | B | [`schema.validate`][impl-S] | [runner][test-runner] A web target of arbitrary text passes the current contract. | Conditional web, form, email schema |
| Mandatory consolidated control sources | 13D 13F 13G 13H 13I | N | [`fedramp.rev5-controls`][impl-V] [`fedramp.id-placement`][impl-I] [`fedramp.unique-ids`][impl-U] | [controls][test-controls] [identity][test-identity] [runner][test-runner] Absent CTL and both named rules fail. Misplaced family and missing enhancement distinguished. | — |
| Preservation during repair | 18A 18C 18D 18E 18F 18G 18H | C | [`repair`][impl-plan] [`repair display-names`][impl-name] [`repair ids`][impl-id] [`repair order`][impl-order] | [repair-ids][test-repair-ids] [repair-names][test-repair-names] [repairs][test-repairs] Separate outputs, impacted overlays, qualifier preservation and rerun checks. | — |
| Real profile data and producer evidence | 20A 20C 20D 20E 20I 20J | N | [`exports.requests`][impl-req] [`exports.providers`][impl-exp] [`exports.generator`][impl-gen] | [exports][test-exports] [outputs][test-outputs] Requests, exact scoped declarations, dates, paths, defaults and generator file. | Exporter fixes |
| Text report command contract | 21A 21B 21C 21D 21E | B | — | Keep report commands. Unsupported inputs accepted by legacy report. No text suite requested. | Separate production work |
| Changelog selection and real outputs | 25A 25B 25C 25D 26C 27C | N | [`release.changelog`][impl-log] [`release.agreement`][impl-agree] [`release.boundaries`][impl-bounds] [`release.pairs`][impl-pairs] | [release][test-release] One real build, replayed manifest, pair equality and edited copies. | Production build handoff |

### Execution and integrations

| Original case or behavior | Audit | Decision | Replacement | Verification | Dependency or gap |
| --- | --- | --- | --- | --- | --- |
| tools/package.json aliases and test.ts discovery with speed ranks | 5I 23A 23D | C | [`runner`][impl-core] [`tools.typecheck`][impl-ts] [`tools.project-typecheck`][impl-host] [`tools.tests`][impl-job] | [integration][test-integration] [jobs][test-jobs] [runner][test-runner] Explicit suites, compiler coverage and focused-test rejection. No live URL tail. | Switch and alias inventory |
| tools/tests/rules-test.ts loop and tools/src/rules.ts loader | 1A 2E 6A 23C | C | [`json.parse`][impl-P] [`json.duplicate-key`][impl-D] [`runner`][impl-core] | [runner][test-runner] One snapshot per input. Unavailable base leaves local overlay checks running. | — |
| tools/src/config.ts paths and hardcoded pilot | 23C | C | [`runner`][impl-core] | [runner][test-runner] Explicit config, identity and base checks. No folder scan. | — |
| tools/src/check-summary.ts and tests/check-preload.ts | 22A 22B 22C 22D | C | [`summary`][impl-render] [`tools.tests`][impl-job] | [jobs][test-jobs] [runner][test-runner] Structured counts, related locations, failed import and compiler output. | CI presentation |
| Controlled edits and comparator | 5I 5J | N | [`catalog`][impl-catalog] | [catalog][test-catalog] Baseline, targeted changes and positive controls with original findings intact. | — |
| Schema changes and explicit approval | 5D 5K | N | [`schema:preview`][impl-derived] | [integration][test-integration] No contract drift. Seven additional generated cases on a copy. | — |
| Repeatable bounded generation | 5L | N | [`test:fuzz`][impl-fuzz] | [cases][test-cases] 16 default and 256 extended cases with recorded seeds. | — |
| Package API, CLI and independent consumer | 23A 23C 23D | N | [`runner`][impl-core] [`tools.tests`][impl-job] | [jobs][test-jobs] [runner][test-runner] [Packed consumer](tools/validation/tests/portability.test.ts) covers clean, failure, replay and caller parity. | Actions comparison |
| Git warnings, migration and register consumers | 14A 14E 15A 15B 15C 15D 15E 15F 15G 15H | B | — | Four legacy warnings explained separately. No replacement merge safeguard. | Maintainer decision |
| Hook and installer | 24A | T | — | Read scripts only. Formatting and staging must not run. | Retire at cutover |
| Shared setup action, pin and frozen installs | 23A 24B 24C | B | [`tools.project-typecheck`][impl-host] [`tools.tests`][impl-job] | [integration][test-integration] [jobs][test-jobs] Local pinned tools work. Existing action installs parent dependencies. | Nested install and Actions proof |
| Every push, full history, final 10 KB and status | 24B 24D | B | [`summary`][impl-render] | [runner][test-runner] Legacy command and summary still active. | Actions comparison |
| Dispatch preparation and separate Python test discovery | 24C 25A 25E | B | [`release.changelog`][impl-log] [`release.agreement`][impl-agree] [`release.boundaries`][impl-bounds] [`release.pairs`][impl-pairs] | [release][test-release] Python mock baseline and offline real build verified. | Wire actual release outputs |
| Eligibility, publish, retry and remote checks | 25E 26D | T | — | Production-only behavior. Local simulations intentionally retired. | Workflow and publisher |

[impl-P]: tools/validation/src/core/json.ts
[impl-D]: tools/validation/src/core/json.ts
[impl-S]: tools/validation/src/core/schema.ts
[impl-I]: tools/validation/src/checks/placement.ts
[impl-U]: tools/validation/src/checks/identity.ts
[impl-N]: tools/validation/src/checks/identity.ts
[impl-B]: tools/validation/src/checks/subsets.ts
[impl-G]: tools/validation/src/checks/subsets.ts
[impl-A]: tools/validation/src/checks/applicability.ts
[impl-M]: tools/validation/src/checks/applicability.ts
[impl-C]: tools/validation/src/checks/content.ts
[impl-E]: tools/validation/src/checks/content.ts
[impl-H]: tools/validation/src/checks/dependencies.ts
[impl-F]: tools/validation/src/checks/force.ts
[impl-T]: tools/validation/src/checks/timeframes.ts
[impl-Q]: tools/validation/src/checks/text.ts
[impl-X]: tools/validation/src/checks/text.ts
[impl-L]: tools/validation/src/checks/glossary.ts
[impl-W]: tools/validation/src/checks/glossary.ts
[impl-R]: tools/validation/src/checks/citations.ts
[impl-V]: tools/validation/src/checks/controls.ts
[impl-Y]: tools/validation/src/checks/history.ts
[impl-O]: tools/validation/src/checks/layout.ts
[impl-Z]: tools/validation/src/checks/formatting.ts
[impl-req]: tools/validation/src/outputs/profiles.ts
[impl-gen]: tools/validation/src/outputs/artifacts.ts
[impl-def]: tools/validation/src/outputs/profiles.ts
[impl-exp]: tools/validation/src/outputs/profiles.ts
[impl-log]: tools/validation/src/outputs/changelog.ts
[impl-agree]: tools/validation/src/outputs/changelog.ts
[impl-bounds]: tools/validation/src/outputs/changelog.ts
[impl-pairs]: tools/validation/src/outputs/compare.ts
[impl-ts]: tools/validation/src/testing/jobs.ts
[impl-host]: tools/validation/src/testing/jobs.ts
[impl-job]: tools/validation/src/testing/jobs.ts
[impl-render]: tools/validation/src/core/render.ts
[impl-core]: tools/validation/src/core/runner.ts
[impl-catalog]: tools/validation/src/testing/catalog.ts
[impl-derived]: tools/validation/src/testing/schema.ts
[impl-fuzz]: tools/validation/src/testing/fuzz.ts
[impl-id]: tools/validation/src/repairs/ids.ts
[impl-name]: tools/validation/src/repairs/names.ts
[impl-order]: tools/validation/src/repairs/order.ts
[impl-plan]: tools/validation/src/repairs/run.ts
[test-applicability]: tools/validation/tests/applicability.test.ts
[test-cases]: tools/validation/tests/cases.test.ts
[test-catalog]: tools/validation/tests/catalog.test.ts
[test-citations]: tools/validation/tests/citations.test.ts
[test-content]: tools/validation/tests/content.test.ts
[test-controls]: tools/validation/tests/controls.test.ts
[test-exports]: tools/validation/tests/exports.test.ts
[test-force]: tools/validation/tests/force.test.ts
[test-identity]: tools/validation/tests/identity.test.ts
[test-integration]: tools/validation/tests/integration.test.ts
[test-jobs]: tools/validation/tests/jobs.test.ts
[test-layout]: tools/validation/tests/layout.test.ts
[test-outputs]: tools/validation/tests/outputs.test.ts
[test-release]: tools/validation/tests/release.test.ts
[test-repair-ids]: tools/validation/tests/repair-ids.test.ts
[test-repair-names]: tools/validation/tests/repair-names.test.ts
[test-repairs]: tools/validation/tests/repairs.test.ts
[test-runner]: tools/validation/tests/runner.test.ts
[test-text]: tools/validation/tests/text.test.ts
[test-timeframes]: tools/validation/tests/timeframes.test.ts
