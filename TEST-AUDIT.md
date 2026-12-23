# FedRAMP rules test audit

**Audit complete • 2026-12-22 • 27 review batches • 205 test cases in 27 files**

Only this audit document has changed. The decisions below describe a future framework. They grant no permission to change tests, schema, rules, tools, hooks or workflows.

[Review decisions](#review-progress) · [Measurements](#baseline-and-evidence) · [Every test](#test-by-test-review) · [Schema findings](#schema-improvement-notes-requested-in-5d) · [Future check list](#explicit-list-of-checks-for-a-future-runner) · [Handoff](#handoff-and-deliberate-limits)

## Findings at a glance

The biggest coverage gap is that the current checks can accept a well-formed rule whose metadata contradicts its wording. The largest source of duplicated work is the repeated setup and scanning shared by otherwise independent tests. Preserve source validation, move controlled errors into a separate tools suite, and verify generated profiles after export.

| What the audit found | Why it matters | Decision |
| --- | --- | --- |
| 22 consolidated rules have no certification classes. The class loop missed introduced force and timeframe defects. | A valid audience can have no certification profile. | Check every rule once and each stored variant where present. 1B, 2A–2D |
| Swapping bounds or changing the unit on CCM-QTR-SAR passed. Fourteen records mention durations without ordinary timeframe metadata. | A schedule in prose can disagree with structured data. Some phrases describe exceptions or historical windows. | Reject clear contradictions and omissions. Warn on ambiguity. See [candidate paths](#timeframe-candidates-for-editorial-review). 3 |
| The proposed name requirement detects two existing collisions across FRD and FRR. Three text fields contain double spaces. | The same label can resolve to two records. Small editing errors go unnoticed. | Review the [colliding records](#existing-collisions-under-6c-and-6g) and the precise paths under 10B before enabling stricter enforcement. |
| A copied control in the wrong family passed. A citation repair preserved an obsolete parenthesized name while claiming success. | Presence and prefix checks can miss a wrong parent or leftover text. | Check family placement and compare complete repaired phrases. 13G, 18C |
| The profile selector and its test both combine type and class from separate declarations. | Both can agree on an unsupported profile. | Derive expectations independently from the source. Verify complete exported content and metadata. 9A, 20 |
| Fourteen checks cause 42 source reads through one wrapper alone. Schema preparation took about 33 ms compared with 0.70 ms for reading and parsing the consolidated source. | Removing repeated setup and extra scans is likely to save more than small changes to JSON reading alone. | Prepare validators once per schema and reuse file data and indexes. Measure before and after. |

**How to use this document.** The numbered decisions are the review record. The inventory maps each existing test or parameterized set to its code, purpose and disposition. The final sections turn those decisions into explicit lists of checks for the next implementer. The date and version check on integration with main is the only proposal expressly deferred for later discussion.

## Review progress

| Batch | Subject | Status |
| --- | --- | --- |
| 1 | [Schema, completeness and the retired KSI force field](#1-schema-and-completeness) | Answered 1A–1C |
| 2 | [Wording, class-independent rules, shared errors and file contexts](#2-wording-and-shared-content) | Answered 2A–2E |
| 3 | [Timeframe fields, statement agreement and ranges](#3-timeframe-fields-and-ranges) | Answered 3A–3G |
| 4 | [Effective dates](#4-effective-dates) | Answered 4A–4D |
| 5 | [Schema examples and testing the validators](#5-schema-examples-for-process-information-and-data-fields) | Answered 5A–5L |
| 6 | [Record IDs, names and locations](#6-record-ids-names-and-locations) | Answered 6A–6G |
| 7 | [Subset IDs, names and descriptions](#7-subset-ids-names-and-descriptions) | Answered 7A–7D |
| 8 | [Subset declarations, audiences and class membership](#8-subset-declarations-audiences-and-class-membership) | Answered 8A–8G |
| 9 | [Class overrides, indicator completeness and evidence](#9-class-overrides-indicator-completeness-and-evidence) | Answered 9A–9D |
| 10 | [Text quality and class references](#10-text-quality-and-class-references) | Answered 10A–10G |
| 11 | [References between rules and indicators](#11-references-between-rules-and-indicators) | Answered 11A–11C and 11E–11G. 11D superseded |
| 12 | [Definition names, aliases and searchable text](#12-definition-names-aliases-and-searchable-text) | Answered 12A–12C and 12E. 12D superseded |
| 13 | [Rev5 control lists and metadata](#13-rev5-control-lists-and-metadata) | Answered 13A–13I |
| 14 | [Version history and record updates](#14-version-history-and-record-updates) | Answered 14A–14F |
| 15 | [File dates and version reminders](#15-file-dates-and-version-reminders) | Answered 15A–15D. Main-branch proposal 15E–15H deferred by request |
| 16 | [Property order and editorial conventions](#16-property-order-and-editorial-conventions) | Answered 16A–16E |
| 17 | [Rule grouping and file formatting](#17-rule-grouping-and-file-formatting) | Answered 17A and 17C–17D. 17B superseded |
| 18 | [Explicit repair commands](#18-explicit-repair-commands) | Answered 18A–18H |
| 19 | [Reference links and notification destinations](#19-reference-links-and-notification-destinations) | Answered 19A–19D and 19I. Availability cases 19E–19H retired |
| 20 | [Profile selection and exported subset information](#20-profile-selection-and-exported-subset-information) | Answered 20A–20J |
| 21 | [Text reports and command behavior](#21-text-reports-and-command-behavior) | Answered 21A–21E |
| 22 | [Validation errors and warning summaries](#22-validation-errors-and-warning-summaries) | Answered 22A–22D |
| 23 | [Tooling checks and source discovery](#23-tooling-checks-and-source-discovery) | Answered 23A–23D |
| 24 | [Local hook and automated checks](#24-local-hook-and-automated-checks) | Answered 24A–24D |
| 25 | [Release checks • changelog and publication eligibility](#25-release-checks--changelog-and-publication-eligibility) | Answered 25A–25E |
| 26 | [Consolidated release inputs and scope of service tests](#26-consolidated-release-inputs-and-scope-of-service-tests) | Answered 26A–26D |
| 27 | [Current release ZIP](#27-current-release-zip) | Answered 27A–27D |



All batches were reviewed by purpose. Where one answer retired a whole feature, the corresponding dependent questions are recorded as superseded. The maintainer delegated the typechecking choice in 23A. Recommendations for implementation details are identified separately from changes to the data contract.

## Decision record

### 1. Schema and completeness

**1A · Must each file conform to the schema? — Keep, required.** Check each file independently against the matching Draft 2020-12 schema. Report all errors by filename and JSON path. Continue checking unaffected files. A missing required `name` should fail. A valid rename should require no change to the test. In a copy of `FRR.CCM.data.all.QTR.CCM-QTR-MTG`, removing the name produced the expected error. Prepare the validator once per distinct schema for the run.

**1B · Must every applicable class have a statement and force? — Keep, consolidate.** Check once and report one clear error per affected class. Name the rule, class, missing fields and absence of a common value to inherit. Keep examples for inheritance and exclusions. In Quarterly Review Meeting (`FRR.CCM.data.all.QTR.CCM-QTR-MTG`), Classes B, C and D have their own forces. A missing Class C force cannot be supplied by B or D.

The same omission produced two messages in a copy of this rule. Removing the name as well made the schema helper skip its second stage. The consistency check still caught the missing force. A replacement must report both independent defects in one run wherever the necessary data is readable. Preserve KSI coverage for classes A–D.

**1C · Should tests still name the retired KSI field `force_by_class`? — Retire the dedicated checks.** The maintainer considers a migration-specific check obsolete once the field is gone. There are zero active keys in either dataset and no schema property. The 41 historical comments are legitimate. Ordinary full-document validation rejected the field in all 46 consolidated and 10 pilot-specific indicators in memory. Retire the per-indicator injection and the matching type assertion. Preserve general unknown-property validation, KSI coverage and type assertions that are still relevant. See also 5G.

### 2. Wording and shared content

**2A · Should a process rule’s force match its first obligation? — Keep, required.** The check reads the allowed keywords from the schema. It treats MUST NOT and SHOULD NOT as whole phrases. In Supplemental Information (`FRR.MAS.data.all.CSO.MAS-CSO-SUP`), providers MAY include extra materials and MUST mark them if they do. The primary choice is optional. Recording MUST would misrepresent it. Require the first complete normative keyword to agree with the stored force. Keep KSI capability statements outside this FRR wording check.

**2B · Should rules independent of certification classes receive the same completeness checks? — Expand to every rule.** In separate copies of `FRR.MKT.data.all.IAS.MKT-IAS-OFR`, changing MUST to MAY in the force field alone, adding a timeframe number without a unit, or replacing the statement and force with a note-only variant passed the schema, force and consistency checks. The class loop runs zero times. The maintainer requires construction, completeness and accuracy checks on every rule regardless of class. Never drop an entire rule because its applicable class set is empty. Check common content once for class-independent rules. See 2D for exclusion-only entries.

| Consolidated rule group | Audience | Rules with no certification classes |
| --- | --- | ---: |
| `FRR.MKT.data.all.IAS` | Assessors | 3 |
| `FRR.MKT.data.all.CAS` | Advisors | 3 |
| `FRR.REC.data.all.FRP` | FedRAMP | 3 |
| `FRR.REC.data.all.IAS` | Assessors | 13 |

All 22 stored rules had common statements and matching forces in a separate check. Seven have timeframes. These are gaps in test coverage. The stored examples were not defective.

**2C · How should one incorrect common field be reported? — Check common content once.** Within the consolidated file alone, in a copy of `FRR.MAS.data.all.CSO.MAS-CSO-SUP`, changing the common force to MUST produced three errors pointing at nonexistent class entries. Run class-specific checks only for stored variants. Report the common error once at its stored path. Never manufacture a class path for an inherited value. Check that the set of common and class-specific values covers applicable classes under 1B without rechecking identical content.

**File processing order — Confirmed.** Run the entire applicable suite against the consolidated file first, then against the overlay. Each has its own context and findings. Reuse inputs without mutating them. Avoid reporting consolidated failures again as pilot-specific errors.

**2D · Does a class exclusion need rule content of its own? — Check what is present.** The maintainer wants one check of the rule plus checks of its actual variants, without repeating the entire rule per class. Validate each stored variant and its interaction with common fields. An exclusion-only entry carries membership metadata. Do not demand its own statement or force. Fourteen consolidated entries are bare exclusions. Maintain coverage of the underlying rule even when the class list is empty.

**2E · Which references may an overlay resolve? — Overlay first, then consolidated.** Checking the pilot-specific file without base definitions changed 29 expected term lists, covering 20 requirements and 9 indicators. With inherited definitions, zero differed. In the pilot-specific `FRR.APO.data.all.AGP.APO-AGP-POI`, “Impact Level” maps to Security Category through `FRD.data.all.FRD-SCT.alts` in the consolidated file. Resolve overlay references and terms by ID locally, then fall back to consolidated entries. Never look up pilot content for a consolidated rule. No data has been changed. Decision 12C retires stored arrays and their checks. Keep the lookup direction for references and any future definition lookup.

### 3. Timeframe fields and ranges

**3A · Does the timeframe metadata agree with the statement? — Require agreement.** Under the existing schema, a timeframe can be absent, a unit with one positive amount, or a unit with both positive bounds. The current table enumerates all presence patterns. These structural cases cannot compare the statement with the data. The four fields are `timeframe_type` (unit), `timeframe_num` (single amount), `timeframe_num_min` and `timeframe_num_max`. Every field may be present or absent in the test inputs, giving 2 × 2 × 2 × 2 combinations. The 16 artificial examples exercise the field-presence rules. The 13 cases rejected by the current schema include an amount without a unit, a unit without an amount, one bound alone and mixed single and range values. The proposed comparison of numeric bounds is covered separately by 3C.

The maintainer’s primary objective is that the timeframe metadata match the wording. An explicit “at least 3 business days” requires the correct quantity and `bizdays` unit. In separate copies of `FRR.CCM.data.all.QTR.CCM-QTR-SAR`, replacing the minimum 3 with 2 or replacing `bizdays` with `months` passed schema and consistency validation. Both must produce errors. Use the common statement and supplied class statements with inheritance. Report the original phrase and the expected and actual fields at their real paths. Avoid per-rule ID exceptions. See 3D–3G for scope and storage.

**3B · Should partial overrides be checked with inherited values? — Inherit omitted fields.** A rule giving 10 days may have a variant changing just the number to 20. The class need only supply 20. Never require duplication of an inherited value. Verify the resulting timeframe using the permitted shapes agreed in 3D.

**3C · Should inverted ranges fail? — Add a required check.** Schedule Around Reports, `FRR.CCM.data.all.QTR.CCM-QTR-SAR`, uses 3 to 10 business days. Swapping only the bounds in memory still passed schema and consistency checks. Reject a minimum greater than or equal to the maximum. Use the single amount for equal bounds.

**3D · How should a single lower or upper bound be stored? — Allow one-sided limits.** The existing schema requires a pair for a range. `FRR.AFC.data.all.FRP.AFC-FRP-PNT` says “at least 10 business days” and stores `timeframe_num: 10`. Do not confuse a recurring “at least once every 3 months” with a minimum delay of 3 months. Use `timeframe_num_min` for a lower bound alone and `timeframe_num_max` for an upper bound alone. Reserve `timeframe_num` for a fixed or recurring amount. Preserve both fields for a genuine range. Changes to the schema and existing records would require separate approval, including a review of current single amounts before enforcement.

**3E · What if a statement gives a time but no metadata? — Fail on clear omissions.** `FRR.CCM.data.all.OCR.CCM-OCR-SOR` gives a “3 month cycle” without structured timeframe fields. A limited scan of common statements identified eight consolidated and five pilot-specific candidates. Including class statements identified another consolidated rule, for 14 distinct candidates. See the field-level review below. The current files contain 36 consolidated records and zero pilot-specific records with ordinary timeframe metadata. An explicit obligation or recurring schedule requires matching metadata. Warn where the role of the time expression is uncertain.

**3F · How should uncertain matches be treated? — Warn for human review.** Distinguish explicit conflicts, which must fail, from unfamiliar phrasing and multiple time expressions. Recognize spelled-out amounts, implicit one, annual and monthly wording, and business versus calendar days. Use maintained examples with expected numbers and units independent of the metadata being checked. Show the phrase, stored values, rule ID and actual file path. Fail clear contradictions. Do not infer an amount from an unrelated count in the sentence.

**3G · Does the field-combination test still add value? — Retire the 16-case test.** Even with statement comparisons, a record can have both a single amount and a range or a missing unit. Prioritize statement-to-metadata examples. Keep ordinary schema validation and the inheritance check. Do not reproduce the old table in another form.

#### Timeframe candidates for editorial review

These are observations about the audited files. They are not 14 confirmed errors. A narrow search of process statements looked for a numeric or commonly spelled-out amount followed by a unit, including business or calendar days, with no matching timeframe unit at the rule or variant. Four matching class variants on one record count once. The search can miss wording such as “annually” and cannot on its own distinguish a duration, recurrence, exception or age of evidence. The phrases below summarize the relevant wording.

| Consolidated source path | Wording and proposed treatment under 3A–3F |
| --- | --- |
| `FRR.AGU.data.all.USE.AGU-USE-CLA.statement` | More than 12 months unless pursuing another certification. Review the exception before applying an upper bound. |
| `FRR.CCM.data.all.OCR.CCM-OCR-SOR.statement` | A regular 3 month cycle is an explicit recurring schedule. |
| `FRR.CDS.data.all.CSO.CDS-CSO-AVR.varies_by_class.{a,b,c,d}.statement` | At least the past 30 days describes the coverage of availability reporting. Review as a historical window. The four actual paths differ only by class. |
| `FRR.CDS.data.all.TRC.CDS-TRC-ACL.statement` | Store summaries for at least six months. A clear minimum retention period. |
| `FRR.FRC.data.all.CLA.FRC-CLA-ASF.statement` | Within the past 12 months describes eligibility based on prior work. Review this lookback period. |
| `FRR.FRC.data.all.APP.FRC-APP-FCP.statement` | Within the previous 7 days concerns the age of verification. Review before treating it as a deadline. |
| `FRR.FRC.data.all.APP.FRC-APP-USA.statement` | More than 9 months old is an exception to an option. Review before requiring metadata. |
| `FRR.FRC.data.all.CCL.FRC-CCL-DNP.statement` | At least 120 days in advance is a minimum notice period. |
| `FRR.SCN.data.all.CSO.SCN-CSO-HIS.statement` | Keep 12 months of historical notifications available. Review how to distinguish coverage from cadence. |

| Pilot-specific overlay path | Wording and proposed treatment under 3A–3F |
| --- | --- |
| `FRR.APO.data.all.AGP.APO-AGP-TCN.statement` | Within 1 month identifies an upper bound. |
| `FRR.APO.data.all.AGP.APO-AGP-TCW.statement` | At least 31 days before a change qualifies a permitted action. Review how the optional action affects the requirement. |
| `FRR.FRC.data.20x.CLD.FRC-CLD-PCD.statement` | At least 6 months or a special exemption. Review the alternative. |
| `FRR.VDR.data.20x.TFR.VDR-TFR-MVX.statement` | At least once every 3 days expresses recurrence. |
| `FRR.VER.data.20x.TFR.VER-TFR-MRH.statement` | At least once every 7 days applies to the secondary update obligation. Preserve that distinction in the diagnostic. |

### 4. Effective dates

**4A · Should maintenance ever precede obtain? — Retire the comparison.** The existing check rejects an earlier maintenance date on certification-specific blocks. Same-day adoption passes. The 30 dated document blocks in this checkout have no such reversal. Check date format only. Do not enforce maintenance relative to obtain.

**4B · Can default grace precede obtain? — Retire the comparison.** The same check rejects an earlier grace date only for certification-specific blocks. In the consolidated definitions, `FRD.info.effective.date.grace.default` is 2026-05-04 and `FRD.info.effective.date.obtain` is 2026-07-04. This common block is currently skipped. The dates can be independent. No change to the definitions follows from that ordering.

**4C · Which date blocks should be checked? — Check every date block present.** The chronology test visits the 22 dated 20x and Rev5 blocks but misses eight common blocks and does not inspect entry-level `effective_date` values. The pilot-specific file currently has no dated blocks. The date checks should not invent dates for undated statuses. Apply date format and calendar validity wherever present, including shared dates and actual overrides. Keep optional dates optional. This extends coverage without reinstating the retired chronology rules.

**4D · Is the 2027-01-01 maximum obtain date still policy? — Retire the cutoff.** The hardcoded cutoff entered the timing test in commit `a96b29d`. It would reject a future obtain date even if chronology and date syntax are perfect. No matching maximum is specified in the current schema. Remove this policy from the future test suite. The standalone timing test has no remaining date comparisons. Keep calendar validation through the schema.

### 5. Schema examples for process information and data fields

**5A · How should common and framework-specific adoption instructions combine? — Change the schema in a future authorized edit.** The rule belongs in `#/$defs/document_info_effective_rules`, used by both FRD and FRR. If `info.effective` is absent, require both `info.20x.effective` and `info.rev5.effective`. Allow a shared block by itself or with one framework-specific override. That framework uses its own block and the other inherits the common one. In eight in-memory combinations using `FRR.MKT.info`, the current schema accepted only common alone or both frameworks without common. The existing negative case for a missing counterpart still describes invalid data. See 5F for the simultaneous use of all three blocks. Do not infer new pilot-specific A-130 requirements from this decision.

**5B · What does the temporary process test do? — Retire checks tied to `info.status` and `current_status`.** [The helper](tools/tests/schema.test.ts#L52) creates `FRR.ABC` in memory. [The positive case](tools/tests/schema.test.ts#L222) adds common and local subsets and flow lists. [The status case](tools/tests/schema.test.ts#L581) asks the schema to reject a second status under `info.20x`. The maintainer considers `info.status` and `current_status` obsolete and will track their removal. Update the corresponding examples when the schema and data change together. There are 19 and 8 `info.status` fields and 30 and 7 `current_status` fields in the consolidated and pilot-specific inputs respectively. Preserve `effective.is`. See 5G for KSI theme status.

**5C · Do notification requirements need a dedicated example? — Retire dedicated examples.** Schema case 8 ensures a notification includes a name. Case 25 also checks allowed parties and methods. A generic schema run catches invalid data, while an example catches the schema accidentally dropping a requirement. The example has party FedRAMP, method form, target a URL and name Notification Form. It removes the name and asks the schema to reject it. A different example tries invented values for party and method. Validate actual notifications against the schema. Preserve the four required fields and the method and recipient constraints.

**5D · How much vocabulary and scalar testing is useful? — Retire the individual malformed examples.** Schema case 25 exercises incorrect audience, control notation, nonpositive duration and empty edit history. Cases 7 and 28–29 check required applicability fields and allowed values. Validate actual inputs against the schema. Identify places where the schema should be tightened so malformed data is rejected directly, independently from changes to the test code. Keep checks of relationships that the schema cannot express.

**5E · Should a special test forbid schema keys starting with `x-`? — Retire the prefix ban.** Schema case 4 scans all keys, including ordinary property names. Strict schema compilation already catches unsupported validation keywords. No current need to reserve the prefix was identified.

**5F · Can both frameworks override a common effective block? — Reject all three.** In [schema case 32](tools/tests/schema.test.ts#L566), the temporary `FRR.ABC.info` has all three blocks. Neither framework would use the shared value. Rely on the schema. Permit common alone, common with exactly one override or both frameworks without common. Retire the redundant layout examples and use 5A for future schema work.

**5G · Does retirement of status also apply to KSI themes? — Retire theme status too.** [The type assertion](tools/tests/types.test.ts#L16) requires `KSI.<theme>.status`. This is separate from `info.status`. The current schema requires the field in all ten consolidated and five pilot-specific themes. Retire the assertion and reflect removal in the schema, data, types and examples as a coordinated, separately authorized change.

**5H · Keep the temporary subset and flow layout example? — Retire this example.** [Schema case 5](tools/tests/schema.test.ts#L222) only tests whether the schema accepts shared and framework-specific subsets and flow lists together. It never tries to resolve an actual rule. The separate validator-testing framework below will provide independently maintained coverage.

**5I · What belongs in normal rules validation? — Separate actual-file validation from tool tests.** [The current runner](tools/test.ts) sends every discovered test file to one command. Tests of the validator itself can reveal silent defects by providing inputs with known outcomes. Run normal checks only against actual sources and supporting metadata. Run the tool suite when validators, tests, tooling or schemas change. Preserve one command that runs both.

**5J · How should we test the validators? — Adopt a catalog of controlled edits.** The maintainer requested a separate fuzzing framework and suggested a regenerable `test-failures.json`. A single document with all defects could prevent later checks from running. Generate variations and a few deliberate combinations from isolated copies. Leave real data untouched.

**5K · How should a new schema become the accepted baseline? — Preview and explicitly accept schema updates.** The maintainer requested an explicit way to designate the current schema as golden without preserving invalid assumptions from an earlier version. Regenerate derived examples. Keep independently expected outcomes and flag obsolete cases for review.

**5L · When should the fuzzing suite run? — Run all known failures plus a short repeatable pass.** Keep ordinary checks focused on the actual files. Run on tooling, test or schema changes. Make a longer exploratory run available on demand.

### Separate framework for testing the validators

These are design notes for a later implementation. No commands or catalog have been added.

1. **Catalog of failures.** Store small recipes in `test-failures.json`. For each, name the constraint, the kind of valid input needed, the precise edit, expected severity and finding, and the path relative to the selected record. Keep independently agreed expectations separate from values generated from the schema. Avoid a second permanent copy of the rules.
2. **Start from a known result.** Read the current sources and schema once. Select by properties, such as a statement with a clear two-sided range. Compare the original result with the edited copy’s result. Ordinary errors already present in the checkout must remain visible and cannot satisfy a test of a new defect.
3. **Create a controlled defect.** For example, keep “at least 3 business days” but change only the stored lower bound to 2. Expect a wording mismatch on the lower bound, even though the record still meets the schema. Separately change just the unit. Use an unchanged example to verify that correct data passes. A test must fail if the expected error goes missing or only an unrelated error appears.
4. **Vary inputs reproducibly.** Use bounded, seeded generation for missing fields, malformed values, inconsistent references, inheritance and conflicting dates or quantities where comparisons are actually required. Include valid boundary cases. Add small combinations to check independent errors survive together. Give each failed run a replayable seed, edit, source revision and schema fingerprint. Preserve a minimal case for newly discovered defects.
5. **Refresh after a deliberate schema change.** Preview differences from the last approved schema. Show constraints added, removed and changed, cases affected, and cases that no longer have matching input. On explicit acceptance, regenerate schema-derived inputs and record the new fingerprint. Never copy a validator’s current output into the expected outcomes. Preserve independent decisions on wording, membership, references and severity. If a target disappears, report the gap for review instead of silently passing.
6. **Regeneration instructions.** The future tools guide should describe how to run the catalog, request a longer randomized run, replay a seed, preview and accept a schema refresh and review changes. Verify a second refresh with unchanged inputs produces no diff. Keep all generated invalid records away from canonical files, published artifacts, live services and automatic repairs.
7. **Evidence of coverage.** Map each retained validator to a passing case and each distinct failure condition to at least one expected finding. Keep separate counts of detected defects, missed defects, unexpected errors, false positives and cases without suitable input. Fuzzing extends the catalog. It cannot prove that every possible defect has been covered.

### 6. Record IDs, names and locations

**6A · Should a repeated object key fail when a source is read? — Reject at read time.** The regular loader uses `JSON.parse`, which retains the last occurrence of an identical key. The release helper rejects duplicate keys. Duplicate-key protection must work before the first value disappears, including in overlays. Report both occurrences and the containing object path for every repeated key in rules or schema. Continue checking other readable inputs. Never silently validate a last-value-wins interpretation.

**6B · Should IDs be unique across locations? — Unique per file across all buckets.** Consistency 1.03 and case 2 detect the same ID in multiple buckets within a collection. Flag repeated IDs anywhere in the same file. Intentional reuse across the consolidated and overlay files is allowed. Fail and show all conflicting paths under 6E.

**6C · Should rule and indicator names be unique? — Fail on identical display names across FRD, FRR and KSI.** Consistency 1.04 and case 3 look for identical names within each kind. Different kinds may share a name. Current comparisons also include inherited names in the pilot context. Use `FRD.term`, `FRR.name` and `KSI.name` for entries. Readers use these labels in place of IDs. Compare within each file under 2E. See the two existing collisions below.

**6D · Should IDs and short names agree with their containers? — Keep and consolidate as a placement check.** The dedicated ID test and consistency 1.05 overlap. An ID can have the right syntax but be filed under the wrong process, subset or theme. Distinguish a simple mismatch from an occupied target and never report a collision without evidence. A copied `AFC-CSO-EXA` under `FRR.IEC.data.20x.CSX` has two conflicts, AFC versus IEC and CSO versus CSX. Show the actual record path and both mismatches together. For KSI, verify the KSI prefix and theme segment. An editor may need to move the rule or change its ID. Do not rename anything during validation.

**6E · Should a repeated ID block validation? — Fail and show all conflicting paths.** A warning is visible but exits successfully. An error prevents a successful run. Full ID duplication is a blocking error.

**6F · Which portion of the ID must be unique? — Compare the full trigram only.** No duplicate complete FRR or KSI IDs appeared within either file. In consolidated data 24 distinct final three-letter segments recur, five across FRR and KSI. For example, `FRR.AGU.data.all.AGC.AGU-AGC-SIN` and `KSI.SVC.indicators.KSI-SVC-SIN` both end in SIN. A FedRAMP trigram is the complete `XXX-XXX-XXX` ID. Repeated final segments are valid on their own.

**6G · Do human-readable names need their own uniqueness rule? — Yes, include definition terms.** `name` in the preceding two records is “Shared FedRAMP Inbox” and “Securing Information”. The existing check compares the actual fields independently from the IDs. No identical FRR or KSI names were found within either file, even when compared together. This extends the name check to all three collections. Subset names have separate identity rules.

#### Existing collisions under 6C and 6G

The new display-name policy would produce these two errors in the consolidated file at the audited revision. The pilot-specific file has none. The existing check omits definition terms. These findings would make a name-only lookup ambiguous and require editorial review. No renames were made.

| Shared display name | Definition path | Process rule path |
| --- | --- | --- |
| Vulnerability Detection | `FRD.data.all.FRD-VLD.term` | `FRR.VDR.data.all.CSO.VDR-CSO-DET.name` |
| Vulnerability Response | `FRD.data.all.FRD-VLR.term` | `FRR.VDR.data.all.CSO.VDR-CSO-RES.name` |

### 7. Subset IDs, names and descriptions

**7A · Should subset IDs continue to be open-ended? — Keep the three-letter schema pattern.** Schema case 6 accepts any three uppercase letters. A new ID has to be declared in the appropriate process and scope. Retire the hand-written spelling examples. Generate invalid values from the pattern in the failure catalog.

**7B · What should identify one subset across processes? — Require exact agreement of all three fields.** Consistency 1.01 and cases 5 and 8–10 check ID, name and description for exact correspondence within a file. Applicability can vary independently. Report conflicting declarations together within each file. Allow different applicability.

**7C · Should IAS remain a specific exception? — Keep the documented IAS description exception.** Cases 6–7 allow different descriptions for IAS and let another ID share its description. The name still has to agree and cannot be reused by another ID. The IAS name must remain consistent. This is a specific policy that justifies an explicit ID.

**7D · Which paths are permitted for an X suffix? — Keep 20x and Program only.** The existing [schema](schemas/fedramp-consolidated-rules.schema.json#L321) requires exactly `["Program"]`. All six current CSX declarations use that value under `FRR.<process>.info.20x.subsets.CSX.applicability.paths`. The consolidated processes are CPO, FRC, IVV and SDR. The pilot-specific ones are CDS and SDR. The maintainer confirmed the existing schema is correct. Enforce this through the schema and generate the corresponding failure cases. No CSX data changes are indicated.

### 8. Subset declarations, audiences and class membership

**8A · Does every data group need a declaration in the same process? — Separate declaration existence from usable applicability.** The [declaration check](tools/src/consistency.ts#L533) finds a missing local definition even when another process uses the same group. A common declaration can cover all buckets. A framework-specific one only covers its own bucket. Removing only `FRR.CCM.info.subsets.QTR` from an in-memory copy left nine records under `FRR.CCM.data.all.QTR`. The file passed schema validation. The dedicated check reported the missing declaration, which supplied coverage of 20x and Rev5, Program and Agency paths, classes B–D and Providers. The maintainer requires every Providers rule to resolve a nonempty type, path and class after legitimate inheritance and overrides. Empty dimensions can be valid for FedRAMP, Assessors and Advisors. See 8F–8G.

**8B · Should unused declarations be flagged? — Keep the warning.** [Unused subset warnings](tools/src/consistency.ts#L1049) highlight declarations without rules. They may be intentional during drafting. Common declarations can be used in framework buckets. There is no separate A-130 data bucket. An unused declaration can indicate a confusing or incomplete edit.

**8C · Must a subset’s audience exactly match its rules? — Require one stakeholder per subset and exact agreement on every rule.** [The audience check](tools/src/consistency.ts#L1006) compares the distinct parties appearing on member rules to the declaration. Both missing and extra parties fail today. The related fix uses rule audiences as the source of truth. Replace the existing union comparison. A mixed audience must fail even if the declaration lists the whole union. Identify each conflicting rule and tell the editor to correct its placement or create a separate subset. Keep the individual `affects` field for compatibility. Removing it later is outside this audit. All 57 consolidated and 9 pilot-specific declarations and all 245 consolidated and 27 pilot-specific rules currently meet the one-stakeholder policy.

**8D · Should redundant class inclusions fail? — Keep the error.** [The inclusion check](tools/src/consistency.ts#L760) rejects a variant explicitly including a class its subset already covers. This is valid boolean data but can become misleading if the subset later changes. Use explicit true only to add a class not inherited from the matching subset declarations.

**8E · What should the subset audience repair do? — Retire automatic audience repair.** [The current repair](tools/src/consistency.ts#L971) combines stakeholders from every rule, which can conceal misplaced records. The existing [repair example](tools/tests/fix.test.ts#L328) assumes the combined audiences of member rules are authoritative. Do not broaden a declaration or rewrite individual rule audiences. Flag the conflicting path and ask the editor to correct the rule, move it or create a different subset. Retire the mixed-audience repair expectation and remove that step from the future automatic plan.

**8F · Must even class-independent groups have a declaration? — Require a local declaration for every group.** The declaration carries the name, description and authoritative stakeholder. This is different from requiring nonempty type, path and class lists. For example, `FRR.MKT.info.subsets.IAS` declares Assessors with three empty lists. All 272 rules in the two files currently have a matching declaration. Keep empty dimensions distinct from an absent group. Report undeclared data at its location and identify which local scope needs a declaration.

**8G · Which additional audiences need all three applicability dimensions? — Require type, path and class for Providers and Agency Providers.** In separate in-memory copies, emptying each of `FRR.CCM.info.subsets.QTR.applicability.types`, `paths` and `classes` passed the schema and consistency report. All 179 consolidated and 9 pilot-specific Providers rules currently resolve all three. So do all 24 consolidated Agencies rules and 17 pilot-specific Agency Providers rules. No current rule lists Everyone. The 22 class-independent rules in 2B have empty type and path lists as well. Do not skip checking the construction of any of them. After inheritance and class membership changes, at least one value in each dimension must remain. Allow empty lists for Agencies, Everyone, FedRAMP, Assessors and Advisors.

### 9. Class overrides, indicator completeness and evidence

**9A · What belongs in a class-specific change? — Move to a separate suite after profile export.** The [resolver](tools/src/class-content.ts#L13) replaces each supplied field as a whole, inheriting omitted fields. For example, `FRR.CCM.data.all.OCR.CCM-OCR-AVL.varies_by_class.a.following_information` replaces the default list. Appending would restore items omitted on purpose. A read-only 20x Class A export included exactly the six override items from CCM-OCR-AVL and inherited the force. The shared list has eight items. The separate test also exercises explicit empty lists that clear inherited content, which can be missed by checking only available exports. After exporting a profile, verify its actual contents against the complete expected selection for that profile, including all eligible rules, exclusions and exact effective class content. Cover every exported class and profile. Check omission versus explicit replacement of lists and objects, including clearing inherited content. Derive expected membership and field values independently of the export code. Move related export tests to this suite and keep them out of routine rules editing.

**9B · Where is the membership flag permitted? — Keep FRR-only boolean membership in the schema.** The [applicability tests](tools/tests/rule-applicability.test.ts#L5) accept a boolean `applicable` in FRR class entries, reject obsolete forms and reject it for KSI and CTL. The CTL negative example can fail on unrelated missing fields. Retire hand-written malformed inputs. Generate one defect at a time. Test real inclusion, exclusion and inherited membership semantics separately.

**9C · Should every indicator have complete content for A–D? — Retire the hand-written example.** The [KSI test](tools/tests/schema.test.ts#L632) checks that statement and force can come from shared values or the matching class. Indicator text describes a capability and often has no normative keyword. This differs from the process-rule wording check. This test prepares a KSI-only schema validator for temporary indicators and does not call the tools’ class resolver. Ordinary full-document validation already enforces the current requirement. Keep full schema validation on actual indicators. Generate missing-field cases from the accepted schema in the failure catalog.

**9D · Can a restricted rule refer to evidence for another framework? — Keep the existing scope restriction once.** The [dedicated test](tools/tests/artifact-applicability.test.ts#L151) and [consistency check](tools/src/consistency.ts#L1270) both reject mismatched evidence keys. All 59 current explicit artifact objects in the consolidated source are outside restricted 20x and Rev5 buckets. Three belong to variants. Reject other scopes, including `all`, inside restricted buckets. Generate valid and invalid scope combinations in the separate tools suite.

### 10. Text quality and class references

**10A · Keep basic string hygiene? — Keep all three as errors.** [Text hygiene](tools/src/consistency.ts#L1183) rejects empty strings, leading or trailing whitespace, and control characters such as tabs and line breaks across the document. The current schema accepts some empty required strings. Report each defect once, including when the schema also catches it. Investigate other frequent editing mistakes such as two periods in a row.

**10B · Should repeated spaces inside text be flagged? — Add an error.** The pilot-specific `FRR.APO.data.all.AGP.APO-AGP-POI.following_information[6]` includes “Point of  Contact”. Two other internal double spaces in consolidated text follow punctuation. The current checker catches none of these. Report unnecessary repeated spaces, including in prose after punctuation.

**10C · What if a variant mentions another class? — Keep the error.** [The current check](tools/src/consistency.ts#L1210) fails when a statement stored for one class explicitly names another, a possible copy-paste mistake. Legitimate comparisons could also trigger it. Each class-specific statement must describe its own class without cross-class comparisons.

**10D · Where should singular and plural notes be checked? — Retire the count-specific tests.** [Two diagnostic examples](tools/tests/schema-validation.test.ts#L116) supply simulated error messages instead of testing data. The schema requires two or more items in a `notes` array. A single note uses `note`. The maintainer plans to replace standalone `note` fields with `notes` arrays separately. Allow a single note in the resulting array and retire the simulated two-item diagnostic tests. Check against the currently accepted schema until it changes. Include class variants, extraction of terms and references, and exports in the migration review.

**Additional evidence for 10B.** In consolidated text, `FRR.SCN.data.all.CSO.SCN-CSO-EVA.following_information[1]` has an extra space before the arrow compared with the adjacent questions. `CTL.SI.SI-08.guidance[1]` has two spaces before “DMARC compliance”. The pilot-specific example above is the third occurrence across the two inputs. No text has been edited.

**10E · Which repeated punctuation is a typo? — Fail on doubled punctuation.** Both inputs together contain four three-period runs and no two-period runs. `FRD.data.all.FRD-VUL.definition` intentionally uses `[...]` inside a quotation. Check human-readable prose separately from machine values such as URLs. Preserve ellipses and quoted omissions. Include the exact phrase and path.

**10F · Should adjacent repeated words be flagged? — Warn in prose.** No adjacent identical words appeared in a simple case-insensitive scan of these sources. Legitimate phrasing such as “had had” can appear in prose. Include the repeated words and location for review.

**10G · Should spelling mistakes be flagged? — Leave spelling to editors.** `FRR.SCN.data.all.CSO.SCN-CSO-EVA.artifacts.all[0]` includes “a description fo the change”. Spelling tools can also flag technical terms, acronyms and proper names. Record the apparent transposition in SCN-CSO-EVA for a separate editorial correction. No spelling checker requested.

### 11. References between rules and indicators

**11A · Does every current trigram have to resolve? — Keep as an error.** [Cross-reference validation](tools/src/consistency.ts#L1363) looks through current strings for complete FRR and KSI IDs. Historical `updated` comments may cite old IDs. Resolve references in the file’s agreed context. Check current text, with historical comments allowed to mention retired IDs. Apply the lookup direction in 2E.

**11B · Should references include the exact display name? — Keep the exact name and parentheses.** [Display-name checking](tools/src/consistency.ts#L1576) checks process rule statements, notes and supporting lists, including class variants. `FRR.AFC.data.all.CSO.AFC-CSO-INB.notes[1]` cites `AFC-CSO-NOC (Notification of Changes)`. Require `ID (Current Name)` and show the expected wording from the resolved target.

**11C · Must each citation be listed? — Retire all checks and repairs for the `related` property.** [Related ID checking](tools/src/consistency.ts#L1863) requires every non-self rule and indicator mention from those fields to appear in `related` and rejects extras. The current repair only adds missing entries. The maintainer plans separate removal of the field from the schema. Include both rules documents, exports, type declarations, ordering configuration, repair commands, reporting, documentation and any tooling that reads or generates that property in the removal review. Retain the independent citation checks. In `tools/tests/fix.test.ts` this removes assertions in cases 1–3 and the entirety of cases 5–6. The `fix:related` alias and associated scope become obsolete.

**11D · Can an editor list additional links? — Superseded by removal in 11C.** [The surplus-entry test](tools/tests/zz-consistency-report.test.ts#L893) treats a valid target with no mention in the relevant text as stale. The implementation also removes mentions of the current rule from the expected set. Retire the extra-link check as well. There will be no list to compare.

**11E · Do notification citations require exact display names? — Require the current name.** `FRR.AFC.data.all.CSO.AFC-CSO-NOC.notification[0].target` names `MKT-CSO-PMI`. The ID is checked for existence, but notification fields do not currently require an exact display name. Five mentions of that one target occur in the notification names, targets and notes of AFC-CSO-NOC. Include notification prose in names, targets and notes, also for variants where present. Skip literal URLs and email addresses for name formatting.

**11F · Should schema titles behave like citations? — Keep existence checks only.** The consolidated file has 24 trigram mentions in `schema.name` labels, such as `FRR.CCM.data.all.OCR.CCM-OCR-AVL.schema.name`. These labels name an external resource and can include the calling rule itself. Preserve published schema titles as written.

**11G · What about web-name references? — Retire the lookup and mark the field for removal.** The [web-name check](tools/src/consistency.ts#L1380) requires `reference_url_web_name` to identify a known process or theme. The current schema permits this field, but neither current data file uses it. Remove the optional `reference_url_web_name` property in a separate schema change. This decision concerns that field specifically. Process and theme `web_name` fields are distinct.

### 12. Definition names, aliases and searchable text

**12A · Which definition titles should be corrected? — Keep title case as an error.** [The title check](tools/tests/terms.test.ts#L171) currently fails on differences from the capitalization generated by [the title converter](tools/src/terms.ts#L57). It preserves FedRAMP but turns sample spellings IdP and OAuth into Idp and Oauth. The title-case example at line 185 does not cover these spellings. Support approved mixed-case names explicitly. Maintain these spellings as editorial policy and cover them independently of generated term lists.

**12B · May the same term or alias point to two definitions? — Keep as an error.** [Ambiguity](tools/src/consistency.ts#L1311) compares names and aliases across the visible definitions after trimming and lowercasing. Even definitions excluded from automatic term lists count. Report both source paths to avoid accidental order-dependent matches. For example, `FRD.data.all.FRD-SCT.alts` contains “impact level”. A different ID claiming the same phrase creates a lookup ambiguity independent of any stored list. Compare trimmed, case-insensitive titles and aliases across visible definitions. Show both locations when different IDs claim one phrase. Repeated spellings on one ID are valid.

**12C · Should the ignore flag still suppress term links? — Retire the tests of stored term lists.** [Six cases](tools/tests/terms.test.ts#L109) exercise omitted, false and true `ignore_in_terms` plus bucket coverage. Ignoring a definition such as `FRD.data.all.FRD-AGY` suppresses both “Agency” and “agencies” in automatic term lists. The maintainer will remove `terms` from FRR and KSI records and generate links separately. Retire all checks, fixes, history comments and test expectations that depend on stored arrays. This supersedes decisions about the scope of stored lists. Do not infer that definition titles or aliases are being removed. Review `fix:terms` and the combined fixer for both title changes and list changes. Retire only the latter under this decision.

**12D · Which class content contributes terms? — Superseded by the removal in 12C.** [Current extraction](tools/src/traversal.ts#L89) includes common text, notes, supporting lists and class statements. Supporting text on variants is skipped. Every class note on `FRR.CDS.data.all.CSO.CDS-CSO-AVR` mentions “trust center” (`FRD.data.all.FRD-TRC`). Including 29 such supporting fields in memory changed six consolidated rule lists and no pilot-specific lists. For the future generator, the other five differences were at `FRR.IEC.data.all.CSO.IEC-CSO-IIR`, `FRR.IEC.data.all.CSO.IEC-CSO-OIR`, `FRR.MKT.data.all.CSO.MKT-CSO-PMI`, `FRR.SDR.data.all.CSO.SDR-CSO-FRR` and `FRR.SDR.data.20x.CSX.SDR-CSX-KMT`. The audit makes no decision about future generation scope.

**12E · Does a definition still need `ignore_in_terms`? — Replace both legacy flags in a later schema and data change.** [The schema](schemas/fedramp-consolidated-rules.schema.json#L532) defines the switch separately from `do_not_link`. The maintainer will generate terms separately, so metadata about which words to suppress may still have a use. The maintainer will remove `ignore_in_terms` and `do_not_link` in favor of an optional boolean `common`. It denotes a term so common it should receive no special treatment. Check its type through the schema. No stored-list tests or automatic migration formula are implied.

### 13. Rev5 control lists and metadata

**13A · What determines the class force of a Rev5 control? — Keep as an error.** [The dedicated test](tools/tests/control-metadata.test.ts#L16) and [the consistency report](tools/src/control-metadata.ts#L17) compare each control with the `FRC-CSF-BSL` baseline in each of B–D. For instance `CTL.AC.AC-02-01` is optional for B and mandatory for C and D. The two source IDs identify distinct authoritative lists and are justified policy constants. Read actual membership dynamically. Require MUST inside the same class’s baseline and MAY outside it.

**13B · Must annual flags match the assessment lists? — Keep as an error.** `CTL.AC.AC-01` is in the baseline but absent from all three annual lists in `IVV-CSF-AIA`. `assess_yearly_by_class` is false for all three classes. `CTL.AC.AC-02` has all three set to true. Matching just the baseline would conflate these obligations. Require true precisely when the control is listed for that class.

**13C · Must the annual list be contained in the baseline? — Keep as an error.** [Case 8](tools/tests/control-metadata.test.ts#L136) ensures each listed annual control belongs to the same class’s baseline even if both control metadata fields agree with their respective lists. Every annual entry must be in the corresponding baseline.

**13D · Which documents must have complete Rev5 control data? — Scope Rev5 checks to the consolidated source.** [The control checker](tools/src/control-metadata.ts#L22) runs if it finds `CTL` or either source rule. It then requires the two local source rules, their B–D lists and entries for all referenced controls. It cannot detect all three being removed together. The pilot-specific file includes none. The maintainer does not plan any Rev5 overlay. No Rev5 overlay fallback or overlay completeness policy is needed. The all-absent case for the consolidated document is addressed separately below.

**13E · How should list IDs map to stored controls? — Keep the translation and retire the manual malformed examples.** [Normalization](tools/tests/control-metadata.test.ts#L44) converts `AC-02 (01)` to the key `AC-02-01` and leaves `AC-02` separate. The schema handles legal spelling in [source lists](schemas/fedramp-consolidated-rules.schema.json#L1063) and [CTL](schemas/fedramp-consolidated-rules.schema.json#L93). The mapping between them still needs a check. The schema already checks spelling. Use valid parent and enhancement pairs to verify that the translation preserves the identifier. Derive negative cases from the schema in the separate suite.

**13F · Can a source list contain a repeated or misplaced control? — Fail once per misplaced or duplicate entry.** [Source checks](tools/src/control-metadata.ts#L50) reject entries filed under a different family and duplicates in one class list. The [schema](schemas/fedramp-consolidated-rules.schema.json#L700) already rejects exact repeats within one family array. A control may legitimately be listed in multiple classes and in both source rules. Let the schema handle exact duplicates. Check family placement and normalized membership against indexed controls.

**13G · Does the CTL family have to match the key? — Require the correct family on every control.** In a separate in-memory copy, duplicating `CTL.AC.AC-02` at `CTL.AU.AC-02` passed schema validation and the control metadata check. A hypothetical unlisted AC control filed under AU with MAY and false for every class also passed. The current family check focuses on source list entries. An ID whose prefix does not match its containing family must fail regardless of list membership. Include any second location under 6E.

**13H · What if the list identifies a missing control? — Fail once per missing control.** [The deletion example](tools/tests/control-metadata.test.ts#L83) removes `CTL.AC.AC-02-01`. Today each class and source list that cites it can produce another missing-control finding. Preserve all citation paths together for the same missing key. List all referencing paths. Do not present the editor with four independent errors for a single missing control.

**13I · Must the consolidated file always contain Rev5 controls? — Require the complete Rev5 set in the consolidated file.** The current early return in [the collector](tools/src/control-metadata.ts#L22) skips the comparison if `CTL`, `FRC-CSF-BSL` and `IVV-CSF-AIA` are all missing. This would leave no Rev5 control data for consolidated exports. Require `CTL`, both named source rules and all their B–D lists, including when all three sources are absent. Avoid cascading field mismatches when the source of comparison is missing.

### 14. Version history and record updates

**14A · What does the version register guarantee? — Retire the register, its checks and its generation code.** [The history test](tools/tests/version-history.test.ts#L13) checks nonempty lists, unique version IDs within each list, acceptable version syntax, valid dates and 40 lowercase hexadecimal characters per commit in [the register](tools/version-history.json). Syntax alone cannot prove an entry identifies the first commit. The register was a one-time migration aid. Remove references from [agent instructions](tools/AGENTS-TOOLS.md#L28) and review [the main guide](README.md#L130), [tools guide](tools/README.md#L163) and [changelog](CHANGELOG.yml#L16) for stale instructions. No independent register generator was found in the checkout. Handle the dependencies in the consistency checker and ordering and repair code before removing the file.

**14B · Which versions may appear in an update? — Retire membership checks.** [History validation](tools/src/consistency.ts#L1116) checks every `updated` entry against its own dataset and accepts a new working version before it reaches the register. `01` is currently pilot-specific in the register. Avoid assuming a fixed version will always be exclusive to one file. The schema alone determines which version IDs are valid. No additional version ceiling or changelog membership check.

**14C · Should a record have multiple entries for a single version? — Keep the error.** [The duplicate check](tools/src/consistency.ts#L1134) rejects two entries for the same version on one record. The repository guide describes keeping one entry per release and preserving comments and issue links. Require one entry per version per record.

**14D · How should update history be ordered? — Keep newest first with one error.** [The ordering test](tools/tests/version-history.test.ts#L57) uses release dates and first appearance for same-day ties. The consistency report and property-order check both compare the resulting order. Compute that order once per document. The initial preference for dates and first appearance was refined in 14F. Apply that decision for the replacement ordering rule.

**14E · Is date-to-version migration still supported? — Retire conversion tests and flag the unused helper for removal.** [Two tests](tools/tests/version-history.test.ts#L32) target a one-time conversion of dated updates to version IDs. They embed historical releases, dates and a commit prefix. The helper `versionForDate` has no non-test caller in this checkout. Reading existing historical identifiers and sorting them are separate responsibilities. Keep support for already-converted history. Separate surviving history functions from the obsolete register import.

**14F · Where will chronology come from after retiring the register? — Use numeric order, then dated legacy IDs.** [The changelog](CHANGELOG.yml#L2) contains the three modern versions. Within existing `updated` arrays, the consolidated document uses 11 older date-based versions plus `33` and `34`. The pilot-specific document uses only `01`. The schema also allows several historical identifiers that do not encode dates. Never silently assume lexical ordering will cover every accepted legacy value. Newest two-digit version first by numeric value. Put dated identifiers after these in descending date and sequence order. Flag any legacy ID whose order cannot be determined. Do not guess, consult a register or scan Git history on routine edits. This supersedes the source of chronology in 14D.

### 15. File dates and version reminders

**15A · Should the last-updated date match a Git commit? — Retire the routine Git date comparison.** [Date freshness](tools/src/metadata-freshness.ts#L42) compares the source date with the repository tip, including unrelated commits. The guide states that version dates may differ from Git dates. Both files currently produce warnings. Keep schema validation. The maintainer selects the release date. A targeted check on main is a separate question.

**15B · What should cause a version reminder? — Reserve for a later release-safeguard review.** [The version check](tools/src/metadata-freshness.ts#L77) compares each file with up to two recent committed snapshots. It warns on a content change without a higher version even if several commits are preparing a single release. It disregards formatting and edits only to `last_updated`. The aim is to prevent publication after a merge with an unchanged version or incorrect date. The maintainer suggested a GitHub Actions check on merges to main. The suggested replacement for the everyday comparison is deferred under 15E.

**15C · How should a version reset be handled? — Retire the special rollover scenario.** [An integration example](tools/tests/metadata-update.test.ts#L58) in a temporary repository warns on a change from `99` to `01` within the same baseline and allows the change for a new baseline. The current display uses the consolidated baseline for both files, so the pilot-specific warning prints `CR26.v01`. The maintainer expects neither 99 nor a higher version. There is no need to handle a move from 99 to 01 specially. Still distinguish release series and show the correct pilot-specific name.

**15D · Should the warning for an old version format stay? — Retire the duplicate warning.** [The metadata example](tools/tests/metadata-update.test.ts#L50) checks a warning for a date-based working version. The schema already fails an `info.version` that is not two digits. Historical values remain accepted under the history schema. Rely on the schema for the working version.

**15E · Where should release metadata be enforced? — Deferred by the maintainer.** [Push checks](.github/workflows/check.yml#L4) run on every push. [Publication](.github/workflows/release.yml#L5) is separately dispatched. A check that runs after integration cannot prevent the merge. Link the result to the correct changed revision, including later documentation-only commits. Revisit the GitHub Actions idea separately. No new workflow or publication requirement is approved.

**15F · What counts as a release change? — Deferred with 15E.** Compare each changed file with the version previously on main. Ignore cosmetic JSON formatting, date-only edits and unrelated changes. Consolidated and pilot-specific version series differ. These are possible boundaries, pending a future release-policy review.

**15G · How large should a version increment be? — Deferred with 15E.** Moving from `34` to `36` counts as an increase but omits `35`. Check a numeric increment within each series.

**15H · Which calendar day applies? — Deferred with 15E.** If release date must match integration, use a defined time zone and the actual integration timestamp. Reruns and later manual publication must not silently change the date expected by the check.

### 16. Property order and editorial conventions

**16A · Should property order follow the schema? — Keep as an error.** [Property-order tests](tools/tests/property-order.test.ts#L14) compare the written order with schema order, following references and applying [configured exceptions](tools/order-config.json). JSON itself ignores object property order. Changing it can cause large diffs. Derive the expected order from the schema and configuration, including referenced nested objects.

**16B · Should definitions stay alphabetical by title? — Change to alphabetical order by definition ID.** [Case 5](tools/tests/property-order.test.ts#L170) checks that the order of definitions in each bucket follows `term`, even when ID order differs. Update configuration and the opposing title/ID order example. Renames need not move records. At this revision, 60 entries in consolidated `FRD.data.all` would change position. Other definition buckets already have the proposed order.

**16C · Should processes and themes sort by ID? — Keep alphabetical process and theme IDs.** [Case 6](tools/tests/property-order.test.ts#L217) requires `FRR` processes and `KSI` themes to be in key order. Apply separately within each document.

**16D · Do FRP and CSO need to come first? — Replace priorities with alphabetical subset IDs.** [Case 7](tools/tests/property-order.test.ts#L273) enforces the explicit configured preference for FRP then CSO, preserving relative order of the remaining subsets in declarations and data. Change the configuration on both declaration and data paths. Retire the priority-specific example and verify ordering independent of which IDs occur. The new order would affect both `info.subsets` and `data.all` under each of `FRR.AFC`, `FRR.AGU`, `FRR.ECR`, `FRR.FRC`, `FRR.IEC`, `FRR.MKT`, `FRR.SCN` and `FRR.VER`. The pilot-specific paths are `FRR.FRC.info.20x.subsets` and `FRR.FRC.data.20x`. Keep this future reordering separate from substantive edits for easier review.

**16E · Should unconfigured arrays remain untouched? — Keep this protection in the tools suite.** [Case 3](tools/tests/property-order.test.ts#L78) verifies stable order for ties and leaves arrays such as aliases untouched. Reordering procedural steps could change meaning. Apply only configured array sorting. Preserve ties and all unconfigured array sequences.

### 17. Rule grouping and file formatting

**17A · Should the file group rules by force? — Replace force groups with alphabetical rule IDs.** [The force-order warning](tools/src/consistency.ts#L932) looks for runs in schema order within each subset. Current order is MUST, MUST NOT, SHOULD, SHOULD NOT, MAY. This is separate from whether the statement uses the right keyword. Sort the keys in every rule subset by full trigram. Retire the force-order warning. Keep force-versus-wording checks separate. In a read-only position comparison, alphabetical sorting within each group would move 184 of 245 consolidated rule keys across 38 of 59 groups and 20 of 27 pilot-specific keys across two of nine groups. Counts describe the likely diff, never a fixed expectation for a test.

**17B · Which force determines placement when classes differ? — Superseded by 17A.** [The mixed-force example](tools/tests/zz-consistency-report.test.ts#L592) expects the first force in schema order across common and class values. `FRR.CDS.data.all.CSO.CDS-CSO-AVR` says SHOULD for A and MUST for B–D, so the checker groups it with MUST. Retire this example. Mixed forces play no role in source ordering.

**17C · Should formatting gate rules edits? — Change from an error to a warning.** [Formatting case 1](tools/tests/formatting.test.ts#L14) compares both raw rules files with Prettier. Whitespace outside JSON strings is cosmetic. Currently the check reads each raw file again even though the wrapper already loaded it. Reuse the original text for each rules file, with no writes.

**17D · Should the schema follow the same formatting rule? — Retire the schema formatting check.** [Formatting case 2](tools/tests/formatting.test.ts#L19) runs Prettier on the schema separately. The check can use the exact bytes read for schema validation. Continue validating the schema and the rules files.

### 18. Explicit repair commands

**18A · Should the repair command rename misplaced IDs? — Keep explicit renaming.** [The ID fixer](tools/src/id-alignment.ts#L73) rewrites a rule’s middle segment to fit its containing subset and records the change. It cannot determine whether the record belongs in a different group. References may still use the old ID. Guard against collisions and add a history entry. Validation must report the mismatch without editing. Show affected references when an editor requests a rename.

**18B · Should the repair command change definition capitalization? — Retire title repair.** [The title example](tools/tests/terms.test.ts#L194) tests correction without a history entry. Any repair must honor the approved mixed-case spellings in 12A. The stored term-list repairs have separately been retired. Include a spelling suggestion with the error and leave title edits to the editor. With 12C this also leaves no purpose for `fix:terms`.

**18C · Should citations receive automatic name corrections? — Keep explicit repair of both missing and conflicting names.** [Two examples](tools/tests/fix.test.ts#L505) repair missing or stale display names for rules and indicators by ID. The overlay case uses an inherited target. A wrong but valid ID may also explain a mismatch. In an isolated copy of `FRR.AFC.data.all.CSO.AFC-CSO-INB.notes[1]`, replacing the cited name with `(Old Name)` triggered a single error. [The repair](tools/src/consistency.ts#L1626) produced `AFC-CSO-NOC (Notification of Changes) (Old Name)`. The subsequent name check returned zero findings because only the beginning of the suffix is checked. If retained, verify the complete output against an independently specified phrase. Preserve surrounding prose and fail safely on ambiguous parentheses. Use the current name for the resolved ID. Correct a stale parenthesized name in place, replacing the entire outdated name exactly once. Check rule and KSI references including pilot-specific precedence. Add the above case to the failure catalog.

**18D · Should an explicit command repair property and history order? — Keep explicit order repair.** [The property-order tools](tools/tests/property-order.test.ts#L27) test reordering without changing the input during planning, preserve arrays without an ordering rule and require a repeated run to make no change. Verify all data values and unconfigured arrays are preserved. A second run must perform no work.

**18E · Should there still be a combined repair command? — Keep the combined command with all three repairs.** [Combined tests](tools/tests/fix.test.ts#L19) currently compare the combined repair plan with its own component functions, then exercise several repairs together. Only ordering, display names and ID repairs remain under consideration. Include order, display names and ID alignment. Require collision protection and rename history. Verify the preview, expected results and unchanged second run independently of the component planners.

**18F · What happens to references when a rule is renamed? — Report affected current citations for manual correction.** [The current guidance](tools/README.md#L235) calls for manual citation review. Renaming one key can leave other current references invalid. Old IDs in history are legitimate under 11A. Show every affected citation including cross-file dependencies after resolving overlay overrides. Leave IDs in references and historical text untouched. A display-name fix under 18C does not authorize substituting a new ID in a citation.

**18G · How should repeated repair comments behave? — Never check or edit rule IDs inside `updated`.** [The update helper](tools/src/version-history.ts#L62) adds a comment to the working-version entry and preserves an existing issue URL. [Its example](tools/tests/version-history.test.ts#L95) repeats the identical fix without duplicating text. The helper currently suppresses any comment contained within a longer one. This applies to validation, repair and reference-impact searches. Preserve all previous text and links verbatim, including retired IDs. In conjunction with 14C and 18A, record the new rename event once in the working version and leave previously recorded IDs alone. The audit recommends verifying preservation on a copy as part of rename testing and retiring the standalone example. Do not treat the history as live citations.

**18H · Should formatting be an implicit repair? — Format on failure of the formatting check.** [The repair command](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/tools/fix.ts#L348) re-reads the original text and formats even when the selected repair found no defect. A request to fix only a citation can therefore rewrite unrelated formatting. On an explicit repair request, test the selected output against Prettier. Format when it fails, even if there was no other repair. If already formatted, avoid a second formatting pass and never rewrite unchanged output. Routine checks only warn.

### 19. Reference links and notification destinations

**19A · Keep the legacy reference field? — Retire `referenceurl`.** [URL discovery](tools/tests/reference-urls.test.ts#L8) accepts `reference_url` and `referenceurl`. The schema allows the latter for definitions. In this checkout 15 references use `reference_url` and none uses `referenceurl`. The separate `reference_url_web_name` retirement is covered by 11G. Keep only `reference_url`. Remove the legacy field and test expectation in a future change.

**19B · How should web, form and email targets be validated? — Require method-appropriate targets.** [Notification discovery](tools/src/reference-urls.ts#L19) checks only target strings already beginning with HTTP(S). One web and ten form targets currently use web addresses. Replacing `FRR.AFC.data.all.FRP.AFC-FRP-PNT.notification[0].target` with arbitrary text bypassed the check. Six email targets and instructions for `update` or `varies` have different requirements. Require HTTP(S) addresses for web and form and valid email addresses for email. Allow delivery instructions for update and varies. Enforce these offline, preferably through conditional schema constraints.

**19C · Which URLs should be covered? — Keep schema URL syntax only. See 19I for other links.** [The current collector](tools/src/reference-urls.ts#L11) finds reference links and notification addresses, skipping 23 published schema links such as `FRR.CCM.data.all.OCR.CCM-OCR-AVL.schema.url`. These are addresses in the data, separate from validating the local JSON schema. The 23 links represent ten distinct additional URLs, bringing this checkout to 32 distinct destinations if all three fields are included. These counts describe coverage only. Check `schema.url` for syntax only. No requests for external schema URLs.

**19D · When should network checks run? — Remove link checking from local tests.** [The live test](tools/tests/reference-url-reachability.test.ts#L45) checks both source files together, deduplicates destinations and may contact external sites during routine editing. The current 26 reference and notification locations yield 22 distinct raw URLs. Format checks can run offline. The later direction removes link checking entirely from local tests, including the local on-demand check. Keep schema validation of stored field formats under 19B–19C. Release-only coverage is considered below.

**19E · What should a failed request mean? — Retire with all availability checks under 19I.** [HTTP behavior](tools/tests/reference-urls.test.ts#L108) differentiates access denial, rate limiting, server faults and network errors. The live test reports all as warnings. A 404 or 410 gives stronger evidence of a missing page.

**19F · Should fragments share requests? — Retire with all availability checks under 19I.** [A mock redirect test](tools/tests/reference-urls.test.ts#L56) treats links differing only after `#` as the same network destination. A successful response establishes page availability, leaving the named section unverified.

**19G · How should the request limit and fallback work? — Retire with all availability checks under 19I.** [Mocked requests](tools/tests/reference-urls.test.ts#L86) try HEAD, then GET for unsuccessful status codes. [Timeout](tools/tests/reference-urls.test.ts#L148) and [concurrency](tools/tests/reference-urls.test.ts#L167) examples bound waiting and parallel requests. The current limit is four and the live deadline is ten seconds per target.

**19H · Should the cache remember failures? — Retire with all availability checks under 19I.** [Cache tests](tools/tests/reference-url-cache.test.ts#L11) cover order-independent raw URL sets, an hour of reuse and corrupt or unavailable cache data. Caching completion after a warning can hide findings on subsequent runs. The current cache also invalidates all URLs for one change.

**19I · Is link availability still checked during release preparation? — Retire availability checking everywhere.** The maintainer removed link checks from local tests after initially requesting on-demand and release checks. This supersedes the original live scope and scheduling preferences. Retire all ten current URL cases as a dedicated suite, including HTTP mocks, network tasks, local commands, cache code and release availability checks. Keep approved field formats in the schema. The failure catalog can derive malformed values from it.

### 20. Profile selection and exported subset information

**20A · Which profiles should a consolidated export accept? — Derive supported profiles from consolidated metadata.** [The output case](tools/tests/reports.test.ts#L331) hardcodes 20x A–C and Rev5 B–D, exactly the profiles now declared in consolidated `info.meta.profiles`. It rejects 20x D and Rev5 A. The pilot-specific file has its own profile list that cannot extend consolidated downloads. Use `info.meta.profiles` to drive expected outputs, with separate handling for pilot-specific profiles. Verify unsupported requests fail without partial output. Never import pilot content into the general profiles.

**20B · Which stakeholders belong in a provider profile? — Include only Providers.** [The report case](tools/tests/reports.test.ts#L127) excludes Everyone, Agencies and FedRAMP and checks that only the primary force is counted. Today it selects rules explicitly affecting Providers. Selection is shared by the export. See 8C for the future authoritative subset audience. Use 8C to verify the subset audience and rule agreement. Keep every other audience out of the consolidated provider profiles.

**20C · Can applicability come from two declarations? — Require the same declaration to support type and class.** [A profile example](tools/tests/reports.test.ts#L97) adds Class C from a Rev5-only declaration to a 20x profile because the shared declaration supplies 20x. Neither file currently contains a framework data group with both declarations for the same subset, so the example determines behavior for a future case. Respect explicit rule class inclusion or exclusion without changing the applicable type. Flag an incorrectly scoped declaration, such as Rev5-only under 20x. Do not create a new eligibility combination by pooling unrelated types and classes. The current expected-value logic in reports.test.ts also combines independent checks, so it can duplicate the exporter’s selection mistake.

**20D · Should profiles cover all paths and dates? — Keep all eligible paths and dates.** [The report](tools/src/reports/index.ts#L61) selects a type and class across all paths and does not filter by adoption status or date. An eligible rule with a future adoption date can therefore appear. The export uses the same selection helper. Preserve the source details needed to distinguish them, including effective-date overrides.

**20E · Should exported subset metadata be compared too? — Compare the applicable metadata in full.** [The exporter](tools/export-profile.ts#L17) selects the used process and subset declarations, narrows type and class, and retains other details such as applicability paths. Current output tests cover individual rule IDs and content but do not compare the entire process metadata. Verify names, paths, stakeholder, scoped type, selected class and process information. Reject missing or unused groups. Validate actual generated output separately after export under 9A.

**20F · Which indicators accompany 20x exports? — Keep exact KSI comparison.** [The post-export comparison](tools/tests/reports.test.ts#L415) expects every consolidated KSI for the chosen class with class content resolved. No CTL or pilot-specific KSI is included in this profile. Require every consolidated theme and indicator with class resolution. Reject omissions, extras, other variants and CTL.

**20G · Which controls accompany Rev5 exports? — Keep the exact baseline-only check.** [The control comparison](tools/tests/reports.test.ts#L421) builds expected controls from the selected `FRC-CSF-BSL` list. The exporter independently uses the selected class’s MUST flags. It preserves the chosen control metadata, common guidance and annual flags and omits other classes and KSI. Include the chosen class’s metadata, force, annual flag, common guidance and class guidance. Reject unrelated controls and KSI.

**20H · What belongs in the definitions download? — Keep the full comparison after generation.** [The definitions export](tools/tests/reports.test.ts#L306) is checked against all of the consolidated FRD plus release metadata. No default evidence, selected profile, FRR, CTL or KSI is expected. Compare FRD and release metadata directly to the consolidated source.

**20I · What identifies a generated file? — Correct the filename and check that it exists.** [Generated metadata](tools/export-profile.ts#L125) records the release, generated marker and requested profile. Both test and implementation expect `Generated by FedRAMP/rules/profile-export.ts` although the command is [tools/export-profile.ts](tools/export-profile.ts). Record `tools/export-profile.ts` as the actual source path and verify it resolves in the checkout. Keep checking the generated flag, release and profile details.

**20J · Which default evidence accompanies a profile? — Keep exact applicable defaults.** [The profile metadata assertion](tools/tests/reports.test.ts#L374) expects 20x to keep default FRR and KSI artifacts when available. Rev5 keeps FRR defaults only. Class field replacement must not reintroduce cleared evidence. Verify absence when there are no source defaults.

### 21. Text reports and command behavior

**21A · May text reports show unsupported profiles? — Limit reports to declared profiles.** The [report command](tools/src/reports/index.ts#L46) accepts schema enum pairs beyond the downloadable profiles. On CR26.v34 it returned 94 MUST rules for 20x D and 38 MUST rules for Rev5 A. A-130 G returned zero rules. These are read-only text report observations, not supported consolidated downloads. No pilot-specific data was loaded. Reject other pairs and show the available choices for that file.

**21B · Should text reports group by force? — Keep the report’s groups and counts.** [Report cases 6 and 7](tools/tests/reports.test.ts#L127) check one primary force per rule and counts by force in a specified order. This display policy is independent of the alphabetical source order under 17A. Sort IDs within each group. Count each rule under the primary force only.

**21C · How should an invalid profile request be reported? — Stop the report on invalid input.** [Case 5](tools/tests/reports.test.ts#L104) counts a missing class force as unspecified. [Case 8](tools/tests/reports.test.ts#L163) stops on duplicate IDs or missing declarations. [Case 11](tools/tests/reports.test.ts#L265) refuses schema-invalid input. Ordinary exports need complete and unambiguous rules. Show source errors and retire the Unspecified example. Never present an incomplete report as a complete profile.

**21D · Which totals matter? — Retire the overall report test.** [Case 9](tools/tests/reports.test.ts#L176) verifies overall counts including empty processes, populated subsets, rules, indicators and controls. Class variants must not inflate record totals. No removal of the report itself was requested.

**21E · How much command-line testing is needed? — Retire text-report tests as a group.** [Command tests](tools/tests/reports.test.ts#L242) verify help and errors without opening data, invalid files, valid commands, case handling, metadata, exit codes and which output stream receives failures. Starting a fresh process for every input is expensive. The maintainer uses these as reports. Decisions 21A–21C describe command behavior, not a request to maintain tests of the text reports. Retire cases 1–12 as report tests, including argument and display checks. Preserve independent checks of real generated JSON after export under 9A and 20A–20J.

### 22. Validation errors and warning summaries

**22A · What should count as a finding? — Count distinct defects per file.** [Summary cases 1 and 3](tools/tests/check-summary.test.ts#L4) group file-specific errors and warnings, suppress repeated runner output and show warnings on successful runs. A whole validation report can currently count as one failure even when it describes multiple defects. Separate errors from warnings. Show warnings on success and stay quiet when clean. Include all affected paths for a single defect.

**22B · How much should the message examples specify? — Require a detailed human-readable summary at the end.** [Schema diagnostics](tools/tests/schema-validation.test.ts#L11) test missing fields at the root and inside records, combining invalid property names, success and failure output. Some use simulated messages, and two target a summary function with no non-test callers. Keep 1A’s file and path guarantees. For every defect identify the file, exact location, rule or other record, problem and corrective action. Include relevant expected and observed values. For a missing field, name the parent location and field to add. Keep clean runs quiet under 22A. Verify these details through actual end-of-run output, avoiding dependencies on exact prose or unused summary helpers.

**22C · How should conflicting subset declarations be shown? — Preserve counts, locations and ties.** [The formatting example](tools/tests/check-summary.test.ts#L51) hardcodes exact terminal colors. [The grouping example](tools/tests/zz-consistency-report.test.ts#L238) counts how often each competing name and description occurs. A majority does not prove which wording is correct. Ensure these survive plain-text display. Retire exact color tests.

**22D · Which tool failures should reach the summary? — Keep separate tools-suite examples for each failure.** [Cases 4–6](tools/tests/check-summary.test.ts#L98) simulate failed assertions, type errors, import failures and unexplained exits. They preserve expected and actual values or file, line and diagnostic details, suppressing long stack traces. Provide concise error details and keep the complete log for troubleshooting.

### 23. Tooling checks and source discovery

**23A · Should typechecking ever prevent real input findings? — Auditor decision at the maintainer’s request. Run typechecking in the tools suite.** [The runner](tools/test.ts#L10) stops before every test if TypeScript reports an error. An unrelated tool problem may hide a rule defect. Keep distinct results for independent jobs and flag checks that could not run. Keep source validation independent of unrelated compile errors. Run the tool typecheck when tools, tests, configuration or schema change and in the combined command. Fail that command on any required failure. If a validator cannot load, report it as unavailable and continue unaffected tasks. This preserves feedback without claiming a successful check for unexamined data.

**23B · How should TypeScript track the accepted schema? — Retire all nine assertions and the runtime example.** [The type test](tools/tests/types.test.ts#L11) has nine assertions including already-retired status and legacy fields. One constructed document passes the schema. The local types omit some pilot-specific values, so this successful example can miss drift. Use ordinary typechecking and validate actual files against the accepted schema. Flag the known differences between local tool types and pilot-specific data for separate maintenance. Neither approach alone proves complete equivalence.

**23C · How should new overlay files enter validation? — Use only explicit configuration.** [The path helper](tools/src/config.ts#L27) reads the consolidated path from configuration but fixes the pilot-specific filename in source. Explicit metadata can identify each overlay and its base while keeping exported JSON out of the source set. Identify each source, schema and base in configuration. No filesystem scan or unregistered-file warning. Check for a missing configured input.

**23D · Should the runner still order tests by past speed? — Use explicit lists of checks per suite.** [Test discovery](tools/test.ts#L26) finds new files automatically. A hand-ranked list covers 14 files with the live URL check separately ranked last. A [package alias](tools/package.json) also points to a missing `schema-urls.test.ts`. No automatic test discovery. Maintain the list when adding or retiring checks. Remove the stale ranking, live URL special case and obsolete command aliases. Fail clearly if a listed check is missing.

### 24. Local hook and automated checks

**24A · Which checks run before committing? — Retire the hook.** [The hook](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/.githooks/pre-commit#L6) formats and stages the consolidated rules and schema, omits the pilot-specific rules file in the formatting step and runs the full check even on documentation-only changes. This can stage additional edits outside the selected change. Keep local commands and GitHub checks. Retire hook installation instructions and the hook installer in the future change. No local hook or Git setting changed during this audit.

**24B · Which checks should pushes run? — Run the full suite on every push.** [The push workflow](.github/workflows/check.yml#L28) currently uses a single full command and fetches all Git history. Separate local validation from the tools suite under 5I. The proposed release safeguard in 15E remains deferred. Include documentation-only pushes. Preserve a separate lightweight local source check. Full pushes include source, tools, the full failure catalog and short fuzz pass, export generation and validation, and the retained consolidated release checks. The long exploratory pass remains on demand.

**24C · Should release helper tests run on relevant code changes? — Replace the separate Python tests with integrated local release coverage.** [The release workflow](.github/workflows/release.yml#L49) runs its 32 Python tests during preparation. The normal push workflow does not run them. They use mocked services and finish quickly once dependencies are available. The maintainer expects a substantial overhaul. Port retained release protections to the same locally runnable test framework with an explicit list. Do not require a separate Python test invocation. Keep release tests isolated from actual publication. No automatic decision to rewrite production release code.

**24D · How much failed output belongs in the job summary? — Show as much of the report as fits.** [The push summary](.github/workflows/check.yml#L35) truncates to the last 10 KB, so early errors can go missing from the summary. The full log is available for inspection. Point to the complete job log. Do not discard the start of the report simply to print the last 10 KB.

### 25. Release checks • changelog and publication eligibility

**25A · Keep pilot and consolidated histories separate? — Consolidated releases only.** [Cases 1–2](tools/release/test_release.py#L114) supply temporary changelogs. They hide pilot-specific notes, credits and review hashes from consolidated notes and reject unrecognized sections and versions in the wrong section. Select only the consolidated changelog section and consolidated source for release checks. Retire pilot-specific release fixtures and assertions. This does not change independent rules validation for each configured overlay.

**25B · How should release notes combine drafts? — Keep included versions and release boundaries only.** [Cases 3 and 6](tools/release/test_release.py#L143) collect pending entries back to the previous published release, or all entries for a first publication. Contributors appear once irrespective of case. Links survive and internal tooling notes are omitted. Check the correct pending version list for the first and subsequent releases. Retire rendering checks on credits, links and internal notes.

**25C · Which malformed changelogs must stop release preparation? — Keep as blocking constraints on the actual consolidated changelog.** [Case 8](tools/release/test_release.py#L191) rejects missing fields, wrong types, invalid dates, contributors or commit formats, duplicate versions and non-descending order. The newest consolidated version and date must agree with the JSON. Use a changelog schema for field types and formats. Independently check uniqueness, ordering and agreement of the newest version and date with the rules. No checks on pilot-specific release data.

**25D · Should the release reader independently reject duplicate keys? — Check actual inputs only.** [Case 9](tools/release/test_release.py#L208) rejects repeated YAML and JSON keys before a normal reader can discard an earlier value. Release preparation uses an independent Python reader. Remove invented duplicate examples. Apply duplicate detection when reading actual inputs, with the shared JSON protection under 6A. Do not create a separate release-specific failure fixture.

**25E · Where is publication allowed? — Delegate publication eligibility to the workflow.** [Case 7](tools/release/test_release.py#L183) permits previews on other branches, but publication requires main and a changelog entry explicitly marked for release. This is existing behavior, separate from the deferred version-increment check. Retire the local tests for branch and release-flag permission. Checking that a real release flag is present and boolean under 25C remains necessary.

### 26. Consolidated release inputs and scope of service tests

**26A · How should release names be built? — Retire release-name comparisons.** [Case 4](tools/release/test_release.py#L155) uses `CR27.v03` on temporary inputs. The current example expects the selected baseline and leading zero in the archive name, notes and recorded version. Keep only the real changelog-to-data agreement under 25C. No separate assertions for the release heading or archive name.

**26B · Should older identifiers remain readable? — Check the current consolidated release only.** [Cases 5 and 10](tools/release/test_release.py#L166) restrict current data to two digits and a valid baseline but allow reading archived combined or date-based identifiers. They require numeric ordering and matching releases. Case 10 includes a `100` versus `99` example, outside the planned working range in 15C. Retire invented version boundaries and historical ZIP compatibility examples. This does not remove valid history from the source records.

**26C · Should release tooling validate the data again? — Rely on earlier source checks.** [Case 12](tools/release/test_release.py#L247) exercises the release validator independently, including malformed URI syntax and missing data. Both assertions accept any exception, so a broken reader could pass. It makes no network requests. Retire the example and skip release-specific schema revalidation and byte comparisons to original rules and schema. This leaves the possibility that different source bytes could be packaged after validation.

**26D · How much publishing behavior belongs in the shared local framework? — Skip all local publication simulations.** [Cases 16–32](tools/release/test_release.py#L297) simulate GitHub state, retries, conflicts, replacement, access errors, pagination and tags. Actual output validation can work locally without credentials or service calls. The maintainer suggested skipping the entire group. Retire all 17 cases from local testing instead of porting them. This covers previews, repeated publication, conflict handling, replacements, retries and GitHub response handling. Existing production safeguards are outside this test-retirement decision. The shared suite will no longer exercise these failure paths.

### 27. Current release ZIP

**27A · Should repeated builds be byte-identical? — Retire repeated builds.** [Case 11](tools/release/test_release.py#L225) builds the same ZIP twice and compares its bytes. This tests reproducibility of packaging. It is distinct from revalidating source contents under 26C. Use a single actual build for output checks.

**27B · Must the current archive contain exactly the expected files? — Retire inventory comparison.** [Cases 11 and 14](tools/release/test_release.py#L267) expect the rules, schema, definitions and provider profiles in both readable and compact forms. The current six combinations are embedded in the test and in [the release implementation](tools/release/release.py#L26). Derive current outputs from approved profile metadata under 20A if retained. Rely on the separate export checks under 20. Do not enforce a file count or list of ZIP members.

**27C · Do compact copies need separate verification? — Compare actual readable and compact copies as JSON.** [Cases 11, 13 and 14](tools/release/test_release.py#L256) compare readable and compact copies. A compact output can parse successfully and still omit a record. This is a comparison of paired files in the actual ZIP. Retire invented damaged archives. Compare parsed values of the actual pairs, preserving array order and ignoring inconsequential formatting. Report mismatches by pair and JSON path. This is not an inventory check.

**27D · Should we check the current archive’s file layout? — Retire archive layout validation.** [Cases 13 and 15](tools/release/test_release.py#L283) check paths. A ZIP can have the right filenames in unexpected subfolders. Historical archive checks and version-name comparisons have already been retired under 26A–26B. Leave packaging layout to the release workflow.

## Baseline and evidence

The checkout is `pwx-1206` at `c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01`. The dates below are the stored metadata. Both documents passed the [matching schema](schemas/fedramp-consolidated-rules.schema.json) and the repository’s effective-content validation before the examples were tested.

| Input | Release | Last updated | Definitions | Process rules | Indicators | Controls |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| [Consolidated](fedramp-consolidated-rules.json) | CR26.v34 | 2027-01-05 | 81 | 245 | 46 | 409 |
| [Phase 4 pilot overlay](20x-phase4-pilot-rules.json) | 20xP4.v01 | 2026-12-08 | 4 | 27 | 10 | 0 |

Treat every overlay entry as pilot-specific. A consolidated reference can only see the consolidated data. An overlay can use inherited entries with its own IDs taking precedence. Check the stored structure, ordering and formatting of each file separately. Never import pilot-only data into general profiles.

### Coverage inventory

| Review area | Test files | Registered tests |
| --- | ---: | ---: |
| Schema, classes, artifacts, force and dates | 10 | 63 |
| IDs, references, terms, controls and overlays | 5 | 51 |
| Fixes, ordering, formatting and history | 6 | 29 |
| Reports, exports and summaries | 2 | 20 |
| URLs | 3 | 10 |
| Python releases | 1 | 32 |
| **Total** | **27** | **205** |

The count includes parameterized cases and one conditional live check. A test that checks both files counts once. The 17 checks inside the consistency report, the type assertions, runner, hooks and workflows are covered separately without inflating this count.

### Measurements and limitations

- Bun 1.4.4 passed typechecking. Three direct runs of the 25 local test files with the check preload passed 172 tests each. Bun reported 3.92, 3.98 and 3.93 seconds. The median was 3.93 seconds. This excludes typechecking and live requests.
- The 32 release tests passed in 0.092 seconds with Python 3.13 and the pinned dependencies from the local cache. These use temporary files, mocked exports and simulated GitHub operations. No release was published.
- The live reachability test was inspected without contacting the destinations. There were 26 reference locations for 22 distinct URLs. No live timing or reachability result is claimed.
- Four warnings appeared in the local runs. Both files’ `info.last_updated` differ from the repository tip date of 2026-12-22. Both files also triggered version-increment warnings. The pilot-specific warning used `CR26.v01` instead of `20xP4.v01`. Review the comparison and display logic before drawing a conclusion about the data.
- All deliberately malformed examples in this audit were in memory. The canonical files stayed unchanged.

### Performance observations for a future framework

| Observation | Opportunity to evaluate |
| --- | --- |
| The [shared helper](tools/tests/rules-test.ts) runs 14 checks. Each reads the base twice and overlay once, for 42 reads and parses before any independent test loads. Formatting reads the raw files again. | Read each configured input once per process. Retain original text, parsed data or a read error by file. Share immutable inputs. Give tests that deliberately edit examples their own small fixtures or copies. |
| Only 47 of 245 consolidated process rules contain class-specific entries. The 27 pilot-specific rules in this checkout have none. | Following 2C, validate each stored rule once and inspect just the variants it contains. Compute coverage from membership and available values. Avoid fabricating four complete copies. |
| The [validator](tools/src/schema-validation.ts) prepares the schema on every invocation. In separate local samples of 20 iterations, preparing both validators took about 33 ms at the median, reading and parsing the base 0.70 ms, and cloning it 1.07 ms. | Reuse validators by distinct schema. Copy errors immediately. Avoid cloning every document by default. These timings are observations, not speedup guarantees. |
| Schema tests took about 1.37 s and reports about 1.04 s per run by summed case timings. Reports and exports launch 16 child processes. | Retire report command tests under 21E. Reuse a single real export build and verify its results under 9A and 20. Use independent source comparisons to avoid duplicating the exporter’s assumptions. |
| The [consistency checks](tools/src/consistency.ts) include five whole-document walks and repeatedly rebuild rule, subset, name and reference lists. | Build shared indexes in one traversal and evaluate cross-record relationships once the indexes are complete. Keep individual checks identifiable. Preserve file and source-field locations. |

## Test-by-test review

The 26 Bun test files register 173 cases. The separate Python release file registers 32. Numbering below follows registration order within each file. Some entries combine parameterized cases that protect the same constraint.

### Schema and rule construction • 63 cases

An existing test may cover several behaviors. Apply the decisions separately to each behavior. Controlled faults belong to the separate tools suite under 5I–5L. Routine validation and consolidated release checks use actual files. Avoid requiring a live rule to keep a particular name or location solely to support a test.

#### [Schema and class content](tools/tests/schema.test.ts) • 38

| Case | Current protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/schema.test.ts#L124) | Requires baseline metadata and a two-digit string for the working version. Prevents lost leading zeros and confusion with a release name. | Keep boundary examples independent of the current release. |
| [2](tools/tests/schema.test.ts#L136) | Requires a version on updates and rejects date fields and invalid identifiers. Preserves history lookup. | Separate current and historical examples. Test an accepted historical version explicitly. Avoid assuming a particular date can never enter the history. |
| [3](tools/tests/schema.test.ts#L158) | Checks both documents against the schema and checks content after inheritance. | Decisions 1A and 1B. Preserve errors on unrelated records even when one record is malformed. |
| [4](tools/tests/schema.test.ts#L168) | Recursively forbids keys beginning with `x-` in the schema. Intended to keep the schema portable. | Retire under 5E. Strict compilation remains active. |
| [5](tools/tests/schema.test.ts#L222) | Allows common process information alongside distinct 20x and Rev5 subsets and flows. Protects legitimate combinations. | Retire this layout example under 5H. |
| [6](tools/tests/schema.test.ts#L265) | Allows a new three-uppercase-letter subset ID and rejects short, long, lowercase and numeric IDs in declarations and data. | Decision 7A keeps the schema pattern and replaces manual examples with derived failure cases. |
| [7](tools/tests/schema.test.ts#L282) | Rejects missing applicability and missing classes in a subset. Prevents incomplete selection criteria. | Derive missing required properties from the schema under 5J. Check audience-dependent completeness on real rules under 8G. |
| [8](tools/tests/schema.test.ts#L310) | Accepts a named notification, then rejects removal of its name. Prevents ambiguous notification instructions. | Retire the example under 5C. Enforce the schema on real entries. |
| [9–24](tools/tests/schema.test.ts#L368) | Exercises all 16 combinations of timeframe unit, single number, minimum and maximum. Only absent, unit plus single number, or unit plus both bounds pass. | Retire under 3G. Replace with statement comparisons including bounds and inheritance under 3A–3F. |
| [25](tools/tests/schema.test.ts#L396) | Rejects an unsupported audience, malformed control ID, unknown or incomplete timeframe, nonpositive amount, invalid notification method or party, and empty history. | Retire these malformed-input probes under 5D. Notification examples are also addressed by 5C. Review the schema for remaining gaps. |
| [26](tools/tests/schema.test.ts#L464) | Restricts subsets ending in X to 20x Program applicability. | Preserve the schema restriction under 7D. In the failure catalog, change type and path independently. |
| [27](tools/tests/schema.test.ts#L488) | Allows empty types, paths and classes for rules outside certification profiles. | Apply 8F and 8G directly. Empty lists for permitted audiences are valid. Include these as successful cases in the tools suite. |
| [28](tools/tests/schema.test.ts#L509) | Rejects an unsupported certification type. Prevents unusable profile selectors. | Let the accepted schema supply the vocabulary. Generate invalid alternatives in the failure catalog. |
| [29](tools/tests/schema.test.ts#L525) | Rejects an empty affected-party list. Every subset must still identify its audience. | Check the schema and enforce exactly one stakeholder under 8C. Use the failure catalog to isolate the empty list. |
| [30](tools/tests/schema.test.ts#L541) | Accepts absent or valid grace expiration and rejects an impossible calendar date. | Retain calendar validity without comparing the independent dates under 4A–4D. |
| [31](tools/tests/schema.test.ts#L553) | Rejects a 20x effective block without its Rev5 counterpart when common dates are absent. | Retire the example and enforce both through the schema when the common block is absent under 5A and 5F. |
| [32](tools/tests/schema.test.ts#L566) | Rejects combining a common effective block with separate 20x and Rev5 effective blocks. | Retire this extra example. Under 5A and 5F the schema should reject all three together, allowing one override. |
| [33](tools/tests/schema.test.ts#L581) | Rejects document-wide status inside a certification-specific block. | Retire with the status field under 5B. |
| [34](tools/tests/schema.test.ts#L593) | Allows a class to change only a note or force and inherit remaining common fields. | Test inheritance in the tools suite using an applicable class chosen from real data under 1B and 2D. Verify materialized results after export under 9A. |
| [35](tools/tests/schema.test.ts#L614) | Revalidates every stored KSI and inserts `force_by_class` to check rejection. | Decision 1C. Full-document coverage remains. Retire the extra pass. |
| [36](tools/tests/schema.test.ts#L632) | Checks KSI common content, a partial override, invalid classes and forces, complete A–D variants and a missing class. | Retire this example under 9C. Generate missing-field cases from the accepted schema. |
| [37](tools/tests/schema.test.ts#L668) | Confirms arrays and objects replace inherited fields wholesale, including empty lists. Other fields inherit. | Move to the post-export suite under 9A. Compare resulting lists and objects with the source for the exported class. |
| [38](tools/tests/schema.test.ts#L688) | Checks a class-specific amount can inherit a common unit and fails after the unit is removed. | Explicitly include the class. Isolate failure after inheritance from failure of an already incomplete common value. |

#### [Schema diagnostics](tools/tests/schema-validation.test.ts) • 7

| Case | Current protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/schema-validation.test.ts#L11) | Removes statement, force and variants from `KSI.MLA.indicators.KSI-MLA-EVC` and expects every schema error in a summary. | Use actual failure-catalog output under 22B. Retire the test-only summary and select records by available fields. |
| [2](tools/tests/schema-validation.test.ts#L30) | Expects no failure summary on success. | Verify the active report is quiet on clean runs under 22A. Retire the separate unused summary check. |
| [3](tools/tests/schema-validation.test.ts#L40) | Formats a nested missing-property error with the full path. | Verify the path and specific missing field in the editor-facing output under 22B. |
| [4](tools/tests/schema-validation.test.ts#L56) | Labels a missing top-level property as a document error. | Keep a root error identifying the file and missing top-level key under 22B. |
| [5](tools/tests/schema-validation.test.ts#L72) | Combines repeated invalid-key messages and lists allowed names. | Keep invalid keys, permitted values and exact location visible under 22B. Avoid matching the entire sentence. |
| [6](tools/tests/schema-validation.test.ts#L116) | Formats a fabricated two-item minimum error for definition notes. | Retire with the one-note versus multiple-notes convention under 10D. |
| [7](tools/tests/schema-validation.test.ts#L132) | Formats the same error for process-rule notes. | Retire under 10D. The sample path also omits the subset and uses an old ID shape. |

#### [Typed data example](tools/tests/types.test.ts#L29) • 1 runtime case and 9 compile-time assertions

The runtime example checks that a document covering metadata, definitions, artifacts, rules, indicators and controls can pass the local schema. It tests one direction of agreement. A valid example alone cannot show the types represent every permitted value.

The type assertions require KSI force support, no old theme field, required theme status, an indicator dictionary instead of an array, no Class A control entry, KSI class overrides, no legacy KSI force map, no rule-level applicability object and no G content override. Decision 23B retires all nine assertions and the constructed example. Keep ordinary typechecking under 23A. The schema includes pilot-specific values such as `A-130`, `Agency Providers` and `pilot` that the corresponding general TypeScript unions omit. Do not infer supported provider exports from the broader schema vocabulary.

#### Class applicability and scope • 15 cases

| Test file and case | Current protection and value | Audit assessment |
| --- | --- | --- |
| [Rule applicability](tools/tests/rule-applicability.test.ts) [1](tools/tests/rule-applicability.test.ts#L5) | Accepts true, false and omitted class membership. Rejects malformed values and former rule-level or class-level shapes. | Retire manual malformed inputs under 9B. The schema enforces an FRR-only boolean. Exercise real inclusion and exclusion semantics separately. |
| Same file [2](tools/tests/rule-applicability.test.ts#L36) | Rejects class membership flags on KSI and CTL entries. | The control example also deletes C, D and the B force. It still fails without the flag. Add only the disputed field to a valid example and require the correct error. |
| [Exclusions](tools/tests/excluded-applicability.test.ts) [1](tools/tests/excluded-applicability.test.ts#L6) | Allows B and C to be excluded with a complete A, then removes the C exclusion to expose missing content. | Keep both sides of this boundary subject to 2D. Avoid the live `MAS-CSO-IIR` dependency. |
| [Class variants](tools/tests/class-variant-applicability.test.ts) [1](tools/tests/class-variant-applicability.test.ts#L32) | A note-only class and an absent class inherit common statement and force. | Keep a compact positive example under 1B. |
| Same file [2](tools/tests/class-variant-applicability.test.ts#L36) | Identifies each included class without effective content and removes a finding when that class is excluded. | Verify the exact missing field for each class. |
| Same file [3](tools/tests/class-variant-applicability.test.ts#L55) | Combines common and matching framework subsets without borrowing another framework’s classes. | Require each eligible combination to be supported by one declaration or a legitimate class override under 20C. |
| Same file [4](tools/tests/class-variant-applicability.test.ts#L74) | Allows incomplete content when every inherited class is excluded and another class contains only a note. | Change under 2B and 8G. Excluding every class cannot hide a rule without usable content. Providers and Agency Providers require an applicable class. |
| Same file [5](tools/tests/class-variant-applicability.test.ts#L87) | Confirms a missing statement reaches the consistency report. | Replace the live `MAS-CSO-IIR` deletion with a controlled example and check the actual reporting route under 1B. |
| [Additional applicability](tools/tests/additional-applicability.test.ts) [1](tools/tests/additional-applicability.test.ts#L37) | Flags an explicit inclusion already inherited, even beside a legitimate new class. | Keep as an error under 8D. |
| Same file [2](tools/tests/additional-applicability.test.ts#L47) | Accepts a genuinely new class or no override. | Keep positive examples to protect legitimate additions. |
| Same file [3](tools/tests/additional-applicability.test.ts#L56) | Uses only common and matching framework declarations to identify redundancy. | Share scope examples with the class-variant checks. |
| Same file [4](tools/tests/additional-applicability.test.ts#L84) | Confirms a redundant inclusion reaches the report. | Replace `MAS-CSO-IIR` and full-document cloning with a minimal example. |
| [Artifact scope](tools/tests/artifact-applicability.test.ts) [1](tools/tests/artifact-applicability.test.ts#L151) | Checks evidence keys against the containing bucket, independently reconstructs expected failures and fails on mismatches. | The consistency report repeats the same production check. Keep one document pass. |
| Same file [2](tools/tests/artifact-applicability.test.ts#L161) | Adds all allowed evidence keys to every rule and class variant in a copy of the consolidated data. | Use a small matrix of scope and location to avoid depending on which buckets happen to exist. |
| Same file [3](tools/tests/artifact-applicability.test.ts#L176) | Adds conflicting evidence keys to every restricted scope and verifies every reported location. | Preserve negative cases. Avoid duplicating the production traversal and message text in test code. |

#### Wording and effective dates • 2 cases

- [Force](tools/tests/force.test.ts#L5) checks the first normative keyword for each applicable FRR class. See 2A–2C. Add independent examples for a missing keyword, negative phrases, conditional obligations and class-independent rules. Derive permitted keywords from the schema.
- [Effective dates](tools/tests/effective-dates.test.ts#L122) checks 20x and Rev5 document dates for maintenance or default grace before obtain, and for obtain later than 2027-01-01. The cutoff is a literal in the test. Common dates and item overrides are outside its traversal. Decisions 4A–4D retire the standalone comparison test. Retain calendar validity through the shared schema and review its focused command when retiring the file.

### Identity, consistency, terms, controls and overlay behavior • 51 cases

#### [ID alignment](tools/tests/id-alignment.test.ts#L5) • 1

The test compares the middle portion of each process rule ID with its parent subset. This catches a valid-looking ID stored in the wrong place. The consistency report already checks both the process and the subset. The dedicated helper clones the whole document and walks nested data, even for a read-only check. Its read-only path labels every proposed rename a collision. In memory, moving `FRR.AFC.data.all.FRP.AFC-FRP-VRE` to the key `AFC-ZZZ-VRE` and removing the original produced `skipped_collision` even though the target was free. Consolidate the comparison, distinguish a mismatch from an occupied target, and retain separate repair tests for both outcomes.

#### [Consistency report](tools/tests/zz-consistency-report.test.ts) • 25

[Case 1](tools/tests/zz-consistency-report.test.ts#L21) collects the following 17 checks and reports errors for each input. They are different data constraints even though one test invokes them. The present implementation lives in [consistency.ts](tools/src/consistency.ts) and [control-metadata.ts](tools/src/control-metadata.ts).

| Check | What it protects | Audit assessment |
| --- | --- | --- |
| [1.01](tools/src/consistency.ts#L120) Subset identities | Within one document, reusing a subset ID, name or description must agree on the other fields. IAS descriptions are exempt. | Build the index from declarations. Keep the explicit IAS exception under 7C. Group all conflicts by shared field. |
| [1.02](tools/src/consistency.ts#L124) Rev5 control metadata | Verifies class forces and yearly flags against the two source lists and checks the lists themselves. | Keep once for the consolidated file under 13A–13I. Index the two authoritative rules by class and family, then check each control once. |
| [1.03](tools/src/consistency.ts#L128) Unique IDs | Detects a definition, rule or indicator ID in more than one location within its collection. | Preserve local uniqueness and intentional overlay overrides. Repeated keys in a single JSON object disappear during ordinary parsing. A duplicate-preserving parse found no repeated object keys in either input or the schema. The pilot file uses three IDs also present in the consolidated file across definitions, rules and indicators. Check each file independently. |
| [1.04](tools/src/consistency.ts#L132) Unique names | Detects exact name collisions within rules and within indicators after applying overlay overrides. | Under 6C and 6G, build one per-file index across FRD terms, FRR names and KSI names. |
| [1.05](tools/src/consistency.ts#L136) Full ID alignment | Checks FRD and process short names, process and subset ID segments, theme IDs, theme short names and indicator theme segments. | Derive expected names and segments from the containing keys. Share the subset comparison with the dedicated ID test. |
| [1.06](tools/src/consistency.ts#L140) Subset declarations | Rejects a bucket lacking a declaration in its own process and matching scope. | A matching declaration elsewhere cannot fill the gap. Reuse the local declaration index. |
| [1.07](tools/src/consistency.ts#L144) Affected parties | The subset audience must equal the union of audiences on corresponding rules. | Decision 8C replaces union matching with one stakeholder on each declaration and matching values on each rule. |
| [1.08](tools/src/consistency.ts#L148) Redundant inclusion | Rejects explicit true when the subset already includes that class. | Retain as an error under 8D. |
| [1.09](tools/src/consistency.ts#L152) Class completeness | Finds missing statements or forces after inheritance. | Decisions 1B and 2B–2D. Preserve per-class missing-content findings without duplicating checks of shared content. |
| [1.10](tools/src/consistency.ts#L156) Update histories | Finds unknown or duplicate versions and incorrect chronology. | Retire register membership. Keep duplicate detection and share one ordering check under 14A–14F. |
| [1.11](tools/src/consistency.ts#L160) Text hygiene | Flags empty strings, surrounding whitespace and control characters in all string values. | Keep under 10A and extend to unnecessary internal spaces under 10B. Evaluate text at its stored location once. |
| [1.12](tools/src/consistency.ts#L164) Class mentions | Flags an explicit mention of another class in a class-specific statement. | Keep as an error under 10C. The current expression detects literal “Class X” with the class letter drawn from the schema. |
| [1.13](tools/src/consistency.ts#L168) Artifact scope | Prevents evidence keys in a restricted bucket from referring to another scope. | Share one check with the dedicated artifact tests. |
| [1.14](tools/src/consistency.ts#L172) Unambiguous definitions | Lowercases and trims terms and aliases, rejecting a candidate mapped to different definition IDs. | Keep across all visible glossary entries under 12B. Show every conflicting ID and source path. The optional `common` flag does not permit ambiguous definitions. |
| [1.15](tools/src/consistency.ts#L176) Cross-references | Finds unknown FRR and KSI IDs in current text and unknown web-name references. Skips history that may name retired records. | Keep ID lookup and the exception for retired IDs in history under 11A. Retire the special web-name lookup under 11G. |
| [1.16](tools/src/consistency.ts#L180) Display names | Requires a cited FRR or KSI ID in process-rule prose to be followed by its current parenthesized name. | Use the resolved name by ID under 11B. Parse each mention once for both the existence and name checks. |
| [1.17](tools/src/consistency.ts#L184) Related IDs | Requires the related list to cover cited IDs and rejects unmentioned entries. Self-mentions do not require links. | Retire this entire check with the property under 11C–11D. Keep validating citations in prose. |

| Case | Example and purpose | Audit assessment |
| --- | --- | --- |
| [2](tools/tests/zz-consistency-report.test.ts#L35) | Same rule ID appears in common and Rev5 data. Both locations must be identifiable. | Retain and extend to definition and indicator duplicates where possible. |
| [3](tools/tests/zz-consistency-report.test.ts#L81) | Two distinct IDs have the same rule name. Protects human lookup. | Mutate a copy to give two records the same display name. Include collisions between collections under 6G. |
| [4](tools/tests/zz-consistency-report.test.ts#L123) | Older update precedes a newer version. Tests external chronology. | Use the chronology under 14F. Retire reliance on the old register. |
| [5](tools/tests/zz-consistency-report.test.ts#L186) | Allows new subset identities and consistent reuse with different applicability. | Keep independent positive cases. |
| [6](tools/tests/zz-consistency-report.test.ts#L195) | IAS can have different descriptions but must keep the same name. | The current IVV, MKT and REC declarations share a name but describe different assessor responsibilities. The literal ID is intentional while this exception exists. |
| [7](tools/tests/zz-consistency-report.test.ts#L209) | IAS can share a description with a different ID but cannot share its name. | Keep both sides under the documented exception in 7C. |
| [8](tools/tests/zz-consistency-report.test.ts#L219) | Six conflict combinations identify the field and both declarations. | Keep the conflict matrix. Prefer assertions on the field and paths over exact prose. |
| [9](tools/tests/zz-consistency-report.test.ts#L238) | Counts conflicting names and descriptions independently, showing common values first. | Keep the counts and grouping if useful to editors. Frequency cannot decide correctness. |
| [10](tools/tests/zz-consistency-report.test.ts#L260) | Indexes common, 20x, Rev5 and pilot-specific A-130 declarations while rejecting a local bucket that borrows another process’s declaration. | Separate global identity matching from local applicability. |
| [11](tools/tests/zz-consistency-report.test.ts#L280) | Accepts declarations for the matching certification framework. | Keep scope coverage with case 10. |
| [12](tools/tests/zz-consistency-report.test.ts#L319) | Compares subset audience with the corresponding rules. | Replace union matching with one audience per subset and exact member agreement under 8C. |
| [13](tools/tests/zz-consistency-report.test.ts#L380) | Flags missing or empty affected-party metadata when there are rules. | Avoid duplicating a structural error while retaining the expected audience in the message. |
| [14](tools/tests/zz-consistency-report.test.ts#L424) | Warns when declarations have no rules. | Preserve the distinction between a required declaration and a potentially intentional empty one. |
| [15–17](tools/tests/zz-consistency-report.test.ts#L488) | Exercises common, 20x and Rev5 missing or empty buckets and rules in another scope. | Keep scope-specific outcomes. A common declaration can serve different data buckets. |
| [18](tools/tests/zz-consistency-report.test.ts#L539) | Warns when rule groups are out of force order and accepts the corrected order. | Retire the warning. Require alphabetical rule IDs within subsets under 17A. |
| [19](tools/tests/zz-consistency-report.test.ts#L592) | Uses the earliest force in schema order among common and class values for grouping. | Retire this grouping example under 17B. |
| [20](tools/tests/zz-consistency-report.test.ts#L640) | Requires referenced process IDs from statements, notes and supporting lists in the related array. | Retire this check under 11C–11D. Retain independent citation validation. |
| [21](tools/tests/zz-consistency-report.test.ts#L762) | Includes class statements and supporting information when finding related IDs. | Retire this check under 11C–11D. Retain independent citation validation. |
| [22](tools/tests/zz-consistency-report.test.ts#L815) | Applies the same related-list check to references to indicators. | Retire this check under 11C–11D. Retain independent citation validation. |
| [23](tools/tests/zz-consistency-report.test.ts#L893) | Rejects a related ID never mentioned in current prose. | Retire this check under 11C–11D. Retain independent citation validation. |
| [24](tools/tests/zz-consistency-report.test.ts#L930) | Checks exact process-rule names and parentheses following inline IDs. | Include a rename example that derives the expected name from the target. |
| [25](tools/tests/zz-consistency-report.test.ts#L986) | Checks exact indicator names and parentheses following inline KSI IDs. | Share the process-rule examples while retaining target-specific diagnostics. |

#### [Control metadata](tools/tests/control-metadata.test.ts) • 9

The authoritative inputs are `FRR.FRC.data.rev5.CSF.FRC-CSF-BSL` and `FRR.IVV.data.rev5.CSF.IVV-CSF-AIA`, each at `varies_by_class.<class>.rev5_controls_list`. Keeping these IDs explicit identifies the intended independent sources. Do not freeze the controls in those lists, the number of controls, or membership of a convenient example.

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/control-metadata.test.ts#L16) | For B–D, verifies MUST inside the baseline and MAY outside it, then checks yearly booleans against annual lists. It independently reconstructs the source notation. | Keep one real comparison of each control’s force and annual flag under 13A–13D and 13I. Require the complete sources in consolidated data. No Rev5 overlay support is planned. |
| [2](tools/tests/control-metadata.test.ts#L44) | Distinguishes base IDs from enhancements and rejects malformed notation. | Preserve translation. Retire hand-written malformed examples under 13E. |
| [3–5](tools/tests/control-metadata.test.ts#L52) | For B, C and D, reverse both flags on listed and unlisted controls and expect four specific findings. | Use a controlled pair. The current case assumes AC-02 is always listed and AC-99 is always free. |
| [6](tools/tests/control-metadata.test.ts#L83) | Deletes an enhancement and removes or alters source lists. | Use separate defects in the failure catalog under 13F–13I. Test both the wrong family in the list and the wrong family under CTL. Group citations by missing ID. |
| [7](tools/tests/control-metadata.test.ts#L114) | Removing a control from both lists invalidates its two metadata fields. | Choose a member of the intersection or construct one. Do not assume AC-02 remains a member. |
| [8](tools/tests/control-metadata.test.ts#L136) | Flags an annual control missing from its baseline even when individual metadata fields agree. | Keep this distinct cross-list invariant. Reuse indexed membership. |
| [9](tools/tests/control-metadata.test.ts#L155) | Requires three forces and three booleans, permits guidance, and rejects missing or invalid values. | Retire hand-written schema mutations under 5D, 5J and 13E. Generate individual failures for required fields and wrong types. Keep metadata agreement independent. |

#### [Definition titles and term lists](tools/tests/terms.test.ts) • 13

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1–3](tools/tests/terms.test.ts#L109) | Missing, false and true `ignore_in_terms` cover canonical terms and aliases. Planning must leave input unchanged and a second repair must do nothing. | Retire tests of stored lists, repair plans and idempotence for those lists under 12C. |
| [4–6](tools/tests/terms.test.ts#L147) | Remove ignored matches from common, 20x and Rev5 definitions in both rules and indicators. | Retire all three bucket examples under 12C. |
| [7](tools/tests/terms.test.ts#L171) | Enforces title casing on stored definitions. | Keep on actual definition titles with approved mixed-case exceptions under 12A. |
| [8](tools/tests/terms.test.ts#L178) | Verifies ordered, deduplicated term arrays for rules and indicators, including aliases and inherited definitions. | Retire validation of stored term arrays under 12C. The six examples in 12D can inform the separate generator. |
| [9](tools/tests/terms.test.ts#L185) | Tests capitalization of hyphenated words and preservation of FedRAMP. | Exercise hyphens, acronyms and approved mixed-case spellings in the tools suite under 12A. |
| [10](tools/tests/terms.test.ts#L194) | Corrects title case without adding update history. | Retire the repair under 18B. Report preferred spellings without altering the title. |
| [11](tools/tests/terms.test.ts#L246) | Synchronizes terms without adding a comment by default. | Retire the term-list repair under 12C. |
| [12](tools/tests/terms.test.ts#L309) | Prepends a working-version history entry when comments are requested. | Retire the term-list comment behavior under 12C. |
| [13](tools/tests/terms.test.ts#L375) | Adds the new comment to an existing entry for the same version. | Retire term-list updates under 12C. Preserve existing comments and issue links during ID renames under 18G. |

For the separate generator, consider precomputing escaped matchers per definition set and matching individual fields to avoid phrases formed across unrelated notes. Separate-field matching reproduced the existing lists using the old scope. In a separate in-memory comparison, taking only the longest match instead of all nested matches would have changed 32 consolidated and two pilot-specific lists. For example, `FRR.SCN.data.all.CSO.SCN-CSO-EVA.following_information[1]` contains both “Certification Class” (`FRD.data.all.FRD-CCL`) and “Certification Class Change” (`FRD.data.all.FRD-CCC`). Neither choice is an approved requirement for the new generator.

#### [Pilot-specific lookups](tools/tests/overlay-references.test.ts) • 3

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/overlay-references.test.ts#L37) | Inherits KSI IDs, prefers an overlay rename, rejects a missing ID or stale name, and prevents base references to pilot-only records. | Keep under 2E. Add the same direction-of-lookup example for process IDs. |
| [2](tools/tests/overlay-references.test.ts#L68) | A replacement definition inherits by ID and supersedes the base aliases. Base term extraction remains unchanged. | Retire the list-based assertions under 12C. The overlay-first lookup policy in 2E remains relevant to visible definitions. |
| [3](tools/tests/overlay-references.test.ts#L94) | Resolves inherited display names before term synchronization and leaves the base untouched. | Drop the term-list assertions under 12C. Preserve the ability to resolve a display name without modifying or copying inherited entries. |

### Fixes, ordering, formatting and history • 29 cases

#### [Fix planning and application](tools/tests/fix.test.ts) • 8

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/fix.test.ts#L19) | Compares the combined plan with individual plans on both current files and requires no title, term or ID issues. | The planner already calls the individual planners. Remove the `related`, `terms` and subset audience expectations under 11C, 12C and 8E. Check remaining operations against independent expected results. |
| [2](tools/tests/fix.test.ts#L46) | Repairs IDs, terms, references, subset audiences and ordering in one operation. | Remove the subset audience, `related` and `terms` steps under 8E, 11C and 12C. For remaining repairs verify a second run changes nothing and unrelated fields are preserved. |
| [3](tools/tests/fix.test.ts#L281) | Allows old IDs in update history while checking and repairing current content. | Remove the `related` assertion under 11C. Keep current reference checks and allow retired IDs in history under 11A. |
| [4](tools/tests/fix.test.ts#L328) | Aligns the subset’s audience with corresponding rules. | Retire this repair and its test under 8E. Replace the expectation of a combined audience with a validation error. |
| [5](tools/tests/fix.test.ts#L393) | Adds cited process IDs without deleting existing related entries. | Retire with the property and all corresponding repairs under 11C. |
| [6](tools/tests/fix.test.ts#L448) | Does the same for indicator IDs. | Retire under 11C. Keep the independent indicator name and ID checks. |
| [7](tools/tests/fix.test.ts#L505) | Adds or repairs a process-rule display name and parentheses. | Keep under 18C. Add an incorrect name already inside parentheses and verify the full resulting phrase. |
| [8](tools/tests/fix.test.ts#L572) | Does the same for indicator names. | Parameterize target kind while retaining separate failure locations. |

#### [Property ordering](tools/tests/property-order.test.ts) • 8

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/property-order.test.ts#L14) | Checks each file against schema property order and [configured exceptions](tools/order-config.json). | Keep one pass and report the exact location and expected order. Reuse schema resolution and configuration. |
| [2](tools/tests/property-order.test.ts#L27) | Reverses real histories, adds a control example and exercises detection, repair, nonmutation and repeated runs. | Use one compact history per collection. The current test repeatedly computes the entire automatic plan to exercise a single ordering change. |
| [3](tools/tests/property-order.test.ts#L78) | Preserves ties and leaves unconfigured arrays, such as aliases, untouched. | Replace the dependency on `FRD.data.all.FRD-ACV`. Stable sorting should not erase duplicate history that must be reported. |
| [4](tools/tests/property-order.test.ts#L97) | Follows property order from an example schema. | Keep deliberately different schema orders so hardcoded keys cannot pass. |
| [5](tools/tests/property-order.test.ts#L170) | Sorts definitions by term instead of identifier. | Change to alphabetical ID order within each definition bucket under 16B. Use opposing title and ID order to verify the change. |
| [6](tools/tests/property-order.test.ts#L217) | Alphabetizes process and theme keys. | Keep a small unsorted input. |
| [7](tools/tests/property-order.test.ts#L273) | Prioritizes FRP and CSO while preserving other subsets’ relative order. | Replace with alphabetical order for all subset keys under 16D. Current priority literals will be obsolete. |
| [8](tools/tests/property-order.test.ts#L300) | Resolves referenced schema objects before ordering nested data. | Keep as a regression case distinct from direct property order. |

#### [Formatting](tools/tests/formatting.test.ts) • 2

1. [Source](tools/tests/formatting.test.ts#L14) · Requires both rules files to match Prettier. Consistency reduces noisy diffs. Pass in already-read raw text. The wrapper currently parses both documents and reloads the base even though the formatting callback ignores parsed content. Change to a warning under 17C.
2. [Source](tools/tests/formatting.test.ts#L19) · Requires the schema to match Prettier. Retire this check under 17D.

#### [Metadata](tools/tests/metadata-update.test.ts) • 4 and [combined warnings](tools/tests/rules-warnings.test.ts) • 1

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| Metadata [1](tools/tests/metadata-update.test.ts#L26) | Warns when the stored date differs from a supplied commit date. | Retire the routine check and simulated mismatched commit under 15A. |
| Metadata [2](tools/tests/metadata-update.test.ts#L41) | Accepts matching dates. | Retire the matching-commit case under 15A. Keep calendar validity through the schema. |
| Metadata [3](tools/tests/metadata-update.test.ts#L50) | Warns on the previous date-based working version even when its date matches. | Retire under 15D. Rely on schema validation. |
| Metadata [4](tools/tests/metadata-update.test.ts#L58) | A temporary Git repository tests date-only edits, meaningful changes, committed edits, increments, resets and baseline changes. | Replace the rolling comparison with checks at integration under 15B–15H. Drop the rollover example and separate editing from release readiness. |
| Combined warnings [1](tools/tests/rules-warnings.test.ts#L14) | Reports date, version, unused declaration and force-order warnings for each file. | Keep the unused subset warning under 8B. Remove the Git date and duplicate format warnings. Retire the force group warning under 17A. The main-branch proposal is deferred. |

The [metadata helper](tools/src/metadata-freshness.ts) uses repository HEAD for date freshness and the last two revisions of each file for version comparisons. The [release name helper](tools/src/version.ts) always uses the baseline. Check the overlay’s `info.meta.overlay_name` separately. Review warnings without changing the dataset.

#### [Version history](tools/tests/version-history.test.ts) • 6

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/version-history.test.ts#L13) | Checks unique versions, calendar dates, full hash syntax and the version schema for both history lists. | Retire under 14A. Remove obsolete references to the migration register. |
| [2](tools/tests/version-history.test.ts#L32) | Resolves migrated dates to the next available version in the correct dataset and rejects a date beyond history. | Retire this migration example under 14E. |
| [3](tools/tests/version-history.test.ts#L44) | Resolves same-day migration ties using the first matching snapshot and fails when none match. | Retire with the date-based migration under 14E. |
| [4](tools/tests/version-history.test.ts#L57) | Orders working and historical versions by date, preserving Git order for ties. | Retire register-dependent assertions under 14A. Preserve current and historical ordering under 14D and 14F. |
| [5](tools/tests/version-history.test.ts#L79) | Detects duplicate and pilot-only versions in consolidated control history. | Retire pilot-only membership assertions under 14B. Preserve duplicate history detection on an independently selected record under 14C. |
| [6](tools/tests/version-history.test.ts#L95) | Repeating a fix preserves existing text and issue links without duplicating a comment. | Fold preservation into the explicit rename test under 18G. Never inspect or replace IDs in history. Keep existing text and issue links intact. |

### Reports, exports and diagnostic summaries • 20 cases

#### [Reports and exports](tools/tests/reports.test.ts) • 14

The first nine tests create examples by loading the entire consolidated file, copying `FRR.AFC.info`, then replacing most content. Under 9A and 20A–20E, use the consolidated data for actual output comparisons. Use controlled edits where an unusual case needs independent coverage. Preserve separate integration coverage against the real consolidated source for generated documents.

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/reports.test.ts#L54) | Includes common and matching certification buckets and excludes the other framework. | Retire the report example. Compare actual exported membership under 9A and 20A–20C. |
| [2](tools/tests/reports.test.ts#L74) | A class addition preserves inherited types and force and cannot create a missing type. | Retire as a report test. Cover class additions that retain type and inherited content under 9B and 20C. |
| [3](tools/tests/reports.test.ts#L85) | A class exclusion removes only that class. | Retire as a report test. Verify added and excluded classes in post-export comparison under 9A–9B. |
| [4](tools/tests/reports.test.ts#L97) | Combines common and matching framework subset declarations. | Retire this faulty report example under 20C. Never pool unrelated declarations to invent a profile. |
| [5](tools/tests/reports.test.ts#L104) | Displays a class-specific force and counts an unresolved one as unspecified. | Retire the Unspecified example. An incomplete profile should stop the report under 21C. |
| [6](tools/tests/reports.test.ts#L127) | Includes explicitly named Providers and counts the primary force only, even with a later obligation. | Retire as a report test. Keep Providers-only eligibility under 20B and one primary force per rule under 21B. |
| [7](tools/tests/reports.test.ts#L140) | Prints force group headers in the intended order with counts. | Retire the formatting example. Group and sort the displayed rules under 21B. |
| [8](tools/tests/reports.test.ts#L163) | Rejects missing subset declarations and duplicate rule IDs. | Retire the report example and rely on shared source validation under 6E, 8F and 21C. |
| [9](tools/tests/reports.test.ts#L176) | Counts empty processes, populated subsets, rules, indicators and controls. Variants must not inflate totals. | Retire under 21D. The command can remain available. |
| [10](tools/tests/reports.test.ts#L242) | Help, unknown commands and incorrect argument counts avoid file loading. | Retire the report-specific arguments and help tests under 21E. |
| [11](tools/tests/reports.test.ts#L265) | Refuses to render invalid rules data. | Retire the report-specific example under 21E. Retain real input errors in the source checks. |
| [12](tools/tests/reports.test.ts#L276) | Runs four valid and three invalid report commands, checking case handling, metadata, output and exit codes. | Retire the report process-launch matrix under 21E. Use the supported profiles from the source in the command under 21A. |
| [13](tools/tests/reports.test.ts#L306) | Definitions export reproduces consolidated definitions, release metadata and generated provenance without default artifacts. | Keep a complete post-generation comparison under 20H–20I. Correct the stale generator path and verify its existence. |
| [14](tools/tests/reports.test.ts#L331) | Eight profile requests verify six supported exports and two rejections, exact rule membership, class content, indicators, baseline controls and metadata. | Use the source profile list and check actual output after export under 9A and 20A–20J. Compare group metadata as well as rule and class content. Avoid repeating the same selection logic on both sides. |

#### [End-of-run summary](tools/tests/check-summary.test.ts) • 6

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/check-summary.test.ts#L4) | Groups errors and warnings by file without repeating the same failure from the runner. | Verify counts, sources and paths, including duplicated titles in different files. Exact spacing is secondary. |
| [2](tools/tests/check-summary.test.ts#L51) | Highlights unusual subset values while preserving ties and legibility without color. | Keep counts, ties and equivalent information in plain text under 22C. Retire exact color assertions. |
| [3](tools/tests/check-summary.test.ts#L84) | Quiet success still prints warnings when present. | Keep under 22A. Use an active warning such as an unused subset in place of the retired URL example. |
| [4](tools/tests/check-summary.test.ts#L98) | Retains the failed test and expected and actual values while removing stack traces. | Keep representative runner output. Ensure useful lines are not filtered out. |
| [5](tools/tests/check-summary.test.ts#L125) | Keeps TypeScript file, line, column, diagnostic code and continuation. | Keep the compile-failure case because tests never start after this failure. |
| [6](tools/tests/check-summary.test.ts#L135) | Handles import errors and an unexplained process exit. | Keep an actionable fallback when there are no structured findings. |

### URL validation • 10 cases

#### [Discovery and mocked HTTP checks](tools/tests/reference-urls.test.ts) • 7

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/tests/reference-urls.test.ts#L8) | Finds `reference_url`, `referenceurl` and HTTP(S) notification targets, preserving locations. Ignores email, unrelated target fields and schema URLs. | Retire the URL discovery test and legacy field under 19A–19I. Retain schema-based target formats only. |
| [2](tools/tests/reference-urls.test.ts#L56) | References differing only by fragment share requests, follow redirects and retain each failure path. | Retire under 19I. No live checker remains in the proposed framework. |
| [3](tools/tests/reference-urls.test.ts#L86) | Successful HEAD avoids a download. A rejected HEAD is retried with GET. | Retire under 19I. No live checker remains in the proposed framework. |
| [4](tools/tests/reference-urls.test.ts#L108) | Distinguishes access denial, rate limits, server faults and network failures. | Retire under 19I. No live checker remains in the proposed framework. |
| [5](tools/tests/reference-urls.test.ts#L130) | Rejects invalid URLs and unsupported protocols before attempting a request. | Retire the standalone check under 19I. Use the schema and generated catalog cases for approved field constraints. |
| [6](tools/tests/reference-urls.test.ts#L148) | Cancels a stalled request within the deadline. | Retire under 19I. No live checker remains in the proposed framework. |
| [7](tools/tests/reference-urls.test.ts#L167) | Limits concurrent requests to four. | Retire under 19I. No live checker remains in the proposed framework. |

#### [URL cache](tools/tests/reference-url-cache.test.ts) • 2 and [live reachability](tools/tests/reference-url-reachability.test.ts) • 1

1. [Source](tools/tests/reference-url-cache.test.ts#L11) · The cache key ignores duplicate locations and ordering, and changes for new URLs. Retire under 19I.
2. [Source](tools/tests/reference-url-cache.test.ts#L29) · The one-hour cache accepts recent matches and tolerates missing, malformed, future or unwritable entries. Completion caching can hide warnings. Retire under 19I.
3. [Source](tools/tests/reference-url-reachability.test.ts#L45) · Loads both files and discovers targets twice, warns on reachability failures and fails on unreadable documents. Retire under 19I along with the live command, special runner order and cache. Keep independent input errors under 1A and 6A.

### Release tests • 32 cases

[Python release tests](tools/release/test_release.py) exercise the [release helper](tools/release/release.py) separately from the Bun checks. Each example uses a temporary directory, a small synthetic schema, generated history and a simulated GitHub service. The exporter is mocked. The Bun export tests supply the independent source-to-profile comparison. Fixed example versions, hashes and names make these outcomes reproducible. Historical formats and the moving tag are explicit compatibility choices.

#### Release eligibility and history

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [1](tools/release/test_release.py#L114) | Keeps pilot-specific notes, contributors and review checkpoints out of a consolidated release. | Retire the pilot tests under 25A. Limit release checks to the consolidated dataset. |
| [2](tools/release/test_release.py#L126) | Rejects unknown dataset sections, misplaced versions, duplicates and invalid checkpoints. | Retire pilot and invented cross-section checks. Validate real consolidated entries under 25A and 25C. |
| [3](tools/release/test_release.py#L143) | Stops rollup at the preceding release, deduplicates contributors, preserves links and omits internal tooling notes. | Keep version inclusion and release boundaries only under 25B. Retire credit, link and rendering assertions. |
| [4](tools/release/test_release.py#L155) | Builds a release name from the active baseline and preserves leading zeros across notes, asset and data. | Retire the output naming comparisons and invented baseline under 26A. |
| [5](tools/release/test_release.py#L166) | Rejects bad current identifiers, accepts documented historical forms and catches baseline mismatches. | Retire historical archive and version-format examples under 26B. Keep validation of the actual current source and changelog. |
| [6](tools/release/test_release.py#L179) | Includes every pending entry on a first release. | Check actual included versions and order up to the first preceding release under 25B. Retire the invented history. |
| [7](tools/release/test_release.py#L183) | Allows previews and requires the correct branch and release flag for publication. | Retire local simulation under 25E. Leave enforcement to the release workflow. |
| [8](tools/release/test_release.py#L191) | Rejects malformed fields, dates, contributors, missing release flags, duplicate versions and bad ordering. | Validate real consolidated entries against a changelog schema. Retain order, uniqueness and version/date agreement under 25C. |
| [9](tools/release/test_release.py#L208) | Refuses duplicate YAML and JSON keys before they overwrite values. | Use duplicate-aware input parsing on actual files under 25D and 6A. Retire the fabricated examples. |
| [10](tools/release/test_release.py#L215) | Compares historical and current release names numerically, including version 100 after 99. | Retire boundary simulations under 26B. Ordering of real consolidated changelog entries remains required under 25C. |

#### Schema and distribution archive

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [11](tools/release/test_release.py#L225) | Repeated builds produce identical bytes, the expected layout and matching original and compact data. | Retire repeated builds, inventory and source-byte comparisons under 26C and 27A–27B. Compare the real readable and compact JSON values under 27C. |
| [12](tools/release/test_release.py#L247) | Rejects malformed URIs and a document missing required metadata. | Retire under 26C. Rely on earlier validation of the actual source. |
| [13](tools/release/test_release.py#L256) | Rejects unexpected archive paths and a compact file that differs from the original. | Retire malformed archives and path assertions. Preserve JSON equivalence for real pairs under 27C. |
| [14](tools/release/test_release.py#L267) | Rejects missing or different profile pairs and an incomplete current archive. | Retire intentionally broken archives and missing-member checks. Compare existing profile pairs under 27C and validate actual exported profiles separately under 20. |
| [15](tools/release/test_release.py#L283) | Reads supported historical root layouts and rejects the wrong version directory or nested paths. | Retire legacy and current layout examples under 26B and 27D. This decision concerns tests only. |

#### Publication, retries and service behavior

| Case | Protection and value | Audit assessment |
| --- | --- | --- |
| [16](tools/release/test_release.py#L297) | Preview records zero service writes. | Retire the isolated publication simulation under 26D. |
| [17](tools/release/test_release.py#L303) | Publication sets the latest release and moving tag. Repetition adds no writes. | Retire the isolated publication simulation under 26D. |
| [18](tools/release/test_release.py#L313) | Upload failure leaves a draft and allows a safe retry. | Retire the isolated publication simulation under 26D. |
| [19](tools/release/test_release.py#L324) | Alias failure after publication can be retried. | Retire the isolated publication simulation under 26D. |
| [20](tools/release/test_release.py#L334) | Conflicting version tag, notes or asset prevent further writes. | Retire the isolated publication simulation under 26D. |
| [21](tools/release/test_release.py#L351) | Newer publication or missing historical asset blocks changes before any write. | Retire the isolated publication simulation under 26D. |
| [22](tools/release/test_release.py#L362) | Drafts, prereleases and unrelated tags do not block an ordinary preview. | Retire the isolated publication simulation under 26D. |
| [23](tools/release/test_release.py#L371) | Forced replacement preserves the release ID and older assets while updating the selected release. | Retire the isolated publication simulation under 26D. |
| [24](tools/release/test_release.py#L387) | A forced preview exposes conflicts without changing tags or assets. | Retire the isolated publication simulation under 26D. |
| [25](tools/release/test_release.py#L395) | A stale moving tag can only be repaired by the intended replacement path, with or without a version tag. | Retire the isolated publication simulation under 26D. |
| [26](tools/release/test_release.py#L415) | Forced replacement can resume after upload or alias failure. | Retire the isolated publication simulation under 26D. |
| [27](tools/release/test_release.py#L431) | Replacement cannot override a newer or immutable release. | Retire the isolated publication simulation under 26D. |
| [28](tools/release/test_release.py#L444) | An unfinished upload is accepted for a recovery attempt only when explicitly permitted. | Retire the isolated publication simulation under 26D. |
| [29](tools/release/test_release.py#L452) | The upload command enables overwriting only on explicit replacement. | Retire the isolated publication simulation under 26D. |
| [30](tools/release/test_release.py#L460) | Permission failures identify the operation and response without exposing token details. | Retire the isolated publication simulation under 26D. |
| [31](tools/release/test_release.py#L471) | Listing continues past the first page of 100 releases. | Retire the isolated publication simulation under 26D. |
| [32](tools/release/test_release.py#L477) | An annotated tag resolves to the underlying commit. | Retire the isolated publication simulation under 26D. |

The isolated Python cases ran in under a tenth of a second using stand-in exports. A real build has a different cost. Reuse its verified outputs across post-export and release checks under 20 and 27. The time saved by retiring these cases cannot predict the speed of the shared framework.

## How the checks run

| Component | Current behavior | Question or improvement to preserve for review |
| --- | --- | --- |
| [Commands](tools/package.json) | `bun run check` in `tools/` runs typechecking then tests, `bun run test` omits typechecking, and focused commands call individual suites. | Remove the stale `test:schema-urls` alias flagged in the [tools guide](tools/README.md), live URL commands and aliases for retired fixes. Review focused test aliases against the explicit suite list under 23D. |
| [Runner](tools/test.ts) | Discovers every test file, orders a subset by historical speed, places unranked files after them and live checks last. A compiler failure prevents tests from running. | Replace discovery and the incomplete manual timing list with an explicit list per suite. Report unavailable checks accurately and continue independent work under 23A–23D. |
| [Rules wrapper](tools/tests/rules-test.ts) | Repeats a two-file loop for each check. A failure loading the base can also prevent a local overlay check, even if the check never needs inherited data. | Decisions 1A and 2E call for a complete run per input. Keep local checks available even if inherited lookups must be marked unverified. Never treat missing base data as proof of broken overlay references. |
| [Paths](tools/src/config.ts) and [input loader](tools/src/rules.ts) | Reads configured rules and schema paths repeatedly. The pilot filename is in source. | Require explicit source and base configuration under 23C. Do not scan folders for source additions. |
| [Summary](tools/src/check-summary.ts) and [preload](tools/tests/check-preload.ts) | Collects structured findings, forwards warnings and interprets ordinary Bun failure output. Some tests send an entire list as one error. | Count individual defects by source, location and cause under 22A–22D. Treat independent errors with similar titles as distinct. |
| [Push workflow](.github/workflows/check.yml) | At audit time the workflow installed locked dependencies, used full Git history and Bun 1.4.4, ran the complete check and showed the last 10 KB in the job summary. The local pin was 1.3.1. | Local setup and both workflows now share [mise.toml](mise.toml). Use the full suite every push under 24B. Show the report from its beginning with access to the complete log under 24D. Recheck the need for full history after retiring Git comparisons. |
| [Pre-commit hook](https://github.com/FedRAMP/rules/blob/c1f08b9afe0aa24cd5085c3b9b42a67aa3e17a01/.githooks/pre-commit) | Formats and stages the consolidated JSON and schema, then checks. This happens on documentation commits too. | Retire under 24A. The [maintenance instructions](tools/AGENTS-TOOLS.md) describe both canonical files, but the current hook omits overlay formatting. The hook was not run. |
| [Release workflow](.github/workflows/release.yml) | Runs the 32 Python tests in release preparation. Normal push checks only run Bun tests. | Move retained checks into the shared local framework under 24C. Use consolidated inputs only under 25A. Publication permission stays in the workflow under 25E. |

### Interpretation of hardcoded values

- Derive expected names, memberships, audiences and parent locations from the selected document. An ordinary rename or newly added rule should require no test edits.
- Use small, controlled examples with known expected outcomes to prove the validator catches a defect. A test that calculates its answer with the same function it is testing can reproduce the same mistake.
- Keep a literal when the literal itself defines the contract under review. Examples include the two Rev5 source IDs, accepted field shapes and special-case subset IDs if their exceptions are retained. Document the reason beside each exception.
- For every negative example, first verify the unmodified example is valid. Change one condition, then require the expected issue at the expected location. Add a separate example for multiple independent errors.

## Schema improvement notes requested in 5D

The following results use separate in-memory copies and the current schema, with each change limited to one condition. They identify constraints for later review. No source edits are authorized.

| Changed example | Current result | Candidate schema improvement |
| --- | --- | --- |
| In `FRR.AFC.data.all.FRP.AFC-FRP-PNT.notification[0]`, set a web notification target to `no destination`. | Schema and consistency passed. The URL collector skipped it because it had no HTTP(S) prefix. | Enforce web and form HTTP(S) addresses, valid email addresses for email, and allow instructions for update and varies under 19B. |
| Set that notification’s name to an empty string. | The schema accepted it, but text hygiene caught it. | Require a meaningful string where a label is required and avoid duplicate findings. |
| Supply an empty notification list. | The schema and consistency checks passed. | Decide whether omission and an explicit empty list carry different meanings before setting a minimum length. |
| Supply `FRR.AFC.info.flows` with one null element. | The schema and consistency checks passed. The existing `info_flows` definition checks only that the value is an array. | Define allowed workflow entries and steps based on the intended format. Review the current content under `FRR.IEC.info.flows` before changing compatibility. |
| Supply `related` with a malformed identifier. | The schema accepted it. The related-reference check caught the surplus item. | Superseded by 11C. The field is slated for removal. |

## Explicit list of checks for a future runner

This list translates the decisions into work for a future implementation. No command has been installed or changed. Maintain an explicit list for each suite under 23C–23D. List a check once even when several old tests exercised it. If a registered check cannot run, name it and explain why. Keep a combined command for the ordinary rules checks and the separate tools suite.

### Routine rules validation

The initial input list is [the consolidated rules](fedramp-consolidated-rules.json) followed by [the pilot-specific overlay](20x-phase4-pilot-rules.json), with [the accepted schema](schemas/fedramp-consolidated-rules.schema.json) and [ordering configuration](tools/order-config.json). Use explicit configuration for future sources. Process a full source at a time. Use the previous source’s immutable indexes for allowed fallback lookups only.

| Check to register | Result and decision references |
| --- | --- |
| Parse and duplicate keys | Preserve object paths and source positions before parsing can overwrite a key. Report both occurrences. Continue with readable inputs. 1A, 6A |
| Schema validation | Validate the accepted schema and every actual source. Report required fields, allowed shapes, calendar date validity and method-specific targets. Single-source structural constraints belong in the schema. 1, 3–5, 7, 9, 10D, 19 |
| Identity and placement | Check complete IDs and human-readable names across collections, parent IDs, containing processes, subsets and themes, plus control families. 6, 13G |
| Subset declarations and audiences | Require a scoped local declaration. Check exact identity with the IAS description exception, 20x Program suffix, one stakeholder and member agreement. Warn about unused groups. 7–8 |
| Applicability | Check required provider dimensions, compatible declarations, valid class additions and exclusions, and redundant inclusion. Require applicable type and class together under 20C. 8, 9B, 20C |
| Construction and inheritance | Check each stored rule, including those without classes, and each actual variant. Check effective fields using inherited values. Attribute errors to real paths. Avoid repeating a common failure for every class. 1B, 2B–2D, 9 |
| Wording and force | Match the first normative phrase of process rules, preserving negation. Exclude capability statements from this particular comparison. 2A |
| Timeframes | Check effective amounts, units and bounds against the relevant statement. Reject clear conflicts, omissions and non-increasing ranges. Warn with evidence when ambiguous. 3 |
| Evidence scope | Check each stored evidence object once against its containing bucket. 9D |
| Text quality | Reject blank values, surrounding whitespace, control characters, unnecessary extra spaces, doubled punctuation and explicit references to another class in class-specific statements. Preserve ellipses. Warn about repeated words. 10 |
| Citations | Resolve current rule and indicator IDs. Require current parenthesized names in the agreed fields, including notification prose. Skip name formatting inside schema titles. Never inspect or replace IDs inside `updated`. 2E, 11, 18G |
| Glossary integrity | Require title case with approved exceptions, suggest corrections and reject ambiguous normalized titles and aliases. 12A–12B, 18B |
| Rev5 control agreement | For consolidated data, require both B–D list sets and CTL. Check normalized membership, family, duplicates, missing records, force, annual flags and annual containment. Group all citations to a missing control. 13 |
| Record history | Validate allowed identifiers through the schema. Check one entry per version. Apply numeric then dated ordering once. Flag unorderable legacy entries. 14 |
| Layout | Require schema field order, ascending definition, process, theme, subset and rule IDs at the agreed paths. Preserve unspecified sequences. Warn on rules-file formatting. 16–17 |
| Human-readable summary | Count distinct defects by severity and file. Preserve meaningful paths, evidence and corrective action. Display warnings even on success. Quiet on a clean run. 22 |

### Separate tooling and output suites

| Suite | Explicit coverage |
| --- | --- |
| Tools | Ordinary typechecking. Actual editor-facing output under 22. Tool failures, grouped diagnostics, ties and plain text. Run the catalog and short reproducible fuzz pass under 5H–5L. Test representative successful inputs as well as every failure condition. |
| Repairs in the tools suite | Rename with collision protection, history preservation and a complete impact report. Correct references by resolved name without replacing cited IDs. Check ordering, unchanged arrays, formatting when needed, combined plans and a second run with zero changes. Use copies only. 16E, 18 |
| After profile export | Validate the actual generated file against the selected source and requested profile. Verify complete membership, exclusions, class additions, whole-field replacements, inherited values, scoped declarations, default evidence, release metadata, existing generator path, 20x indicators or Rev5 baseline controls. Compare definitions independently after their own export. 9A, 20 |
| Longer exploratory runs | Explicitly requested extended fuzzing with replay details and minimal reproducing cases. Never operate on the live data. 5J–5L |

Keep the standalone text reports available. Omit report tests, link checking, migration tests, the nine type assertions and example, and generated data faults from the ordinary rules run. The catalog belongs in the separate tools suite.

### Consolidated release checks in the same local framework

Run the retained checks through the same runner as the rest of the local suite. Use one actual build in an isolated output directory when checking generated artifacts. Do not require publishing credentials, execute a publishing command or contact GitHub. Do not turn release testing into a second pass over every source record.

| Register | Data and expected result |
| --- | --- |
| Changelog structure | Select only the consolidated section of [CHANGELOG.yml](CHANGELOG.yml). Validate real entries, required fields, dates, flags, credits and commit formats with a changelog schema. Catch repeated keys during reading. 25A, 25C–25D |
| Changelog agreement | Require unique versions, newest first, and agreement of the newest version and release date with the consolidated source. This remains distinct from the deferred comparison to a merge date. 15E, 25C |
| Release boundaries | Compare the included versions with the pending consolidated entries up to the prior published release. Include all pending entries when there is no preceding release. Do not assert the rendering of notes or credits. 25B |
| Generated JSON pairs | Use the same build outputs that received post-export verification. Compare the parsed values of each actual readable and compact pair, preserving array order. Report the first differing field or all differing paths within the pair. No fixed inventory, path or byte-for-byte test. 26C, 27 |

A full run on every push includes actual source validation, tooling checks, the short catalog and fuzz pass, generation and post-export verification, and the retained consolidated release checks. Keep a way to run release checks locally without a separate Python test command. The existing production publisher is outside the scope of the test audit. Its retirement or rewrite has not been requested.

### Handoff and deliberate limits

1. **Establish a read-only baseline.** Record all currently detected defects and warnings before changing enforcement. A new rule such as cross-collection name uniqueness will expose current data issues. Do not bury them in exemptions, rename records automatically or treat existing warnings as new regressions.
2. **Build a single input context per file.** Read the unmodified source bytes once, preserve duplicate-key positions and retain the parsed value. Reuse one validator per schema and one ordering configuration. Index declarations, stored content, references, definitions and Rev5 lists in memory. Search deferred references once target indexes are complete. A read error must leave independent work available. Distinguish unverified inherited references from genuinely missing targets.
3. **Coordinate data changes separately.** Review one-sided timeframes and statement agreement (3), effective block combinations and obsolete statuses (5), notification shapes and address formats (5C, 19), migration from `note` to `notes` (10D), retirement of `related`, `terms`, `reference_url_web_name` and `referenceurl` (11–12, 19), and the new optional `common` flag replacing `ignore_in_terms` and `do_not_link` (12E). Keep rule-level `affects` during the current transition under 8C. Align schema, actual records, consumer types, documentation and export comparisons in the same authorized change for each migration.
4. **Separate the large reordering diff.** Changing order by ID moves many records under 16–17. Verify that reordering changes no data values. Never combine this with semantic edits merely to make the future checks pass.
5. **Replace before removing shared dependencies.** Move ordering and history-preservation logic off the one-time register before retiring it and updating its agent instructions (14). Retain ID history recording without touching IDs in existing comments (18). Remove obsolete command aliases, the hook and its setup instructions in a later authorized implementation (23–24). Maintain explicit lists of registered checks and sources.
6. **Verify the benefits.** Use the same source revision, Bun version and command scope for before-and-after timings. Record read, parse and schema-compilation counts as well as wall time for the local source check and full run separately. Test real outputs after export. The target of one read per input is per process or shared execution context. Separate invocations cannot share an ordinary in-memory cache. No speedup has been measured for the proposed design.

**Coverage limits after the proposed changes.** A passing source check cannot establish that a remote link works, a delayed release has the intended merge date, the ZIP contains every file, or GitHub can recover from an interrupted upload. The decision to remove local publication simulations leaves these operations outside the proposed tests. Pairwise JSON comparisons catch content differences only when both outputs are supplied. Keeping routine validation independent of typechecking means the full run still needs to surface tool failures. These are deliberate coverage boundaries. No implementation or release action has been taken.
