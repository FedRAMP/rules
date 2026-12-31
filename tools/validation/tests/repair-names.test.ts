import { expect, test } from "bun:test";
import { citationMentions, citations } from "../src/checks/citations";
import { planNames, type Review } from "../src/repairs/names";
import { document, index, schema } from "./fixtures";

const mentions = citationMentions(schema);
function repair(note: string) {
  const data = document();
  const rule = data.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  Object.assign(rule, { notes: [note], updated: [{ version: "01", comment: note }] });
  const local = index(data);
  const review: Review[] = [];
  const changes = planNames(local, [...mentions(local)], review, schema);
  expect(local.rules[0]!.fields.notes).toEqual([note]);
  return { changes, review };
}

test("repair missing, unwrapped and stale names without losing punctuation or qualifications", () => {
  const before =
    "See ABC-DEF-ONE (Old Name) and KSI-ABC-ONE Timeliness, then ABC-DEF-ONE (if applicable).";
  const after =
    "See ABC-DEF-ONE (Delivery) and KSI-ABC-ONE (Timeliness), then ABC-DEF-ONE (Delivery) (if applicable).";
  expect(repair(before)).toMatchObject({
    changes: [{ before, after }],
    review: [],
  });
  expect(repair(after)).toEqual({ changes: [], review: [] });
});

test("ambiguous parentheses, another citation inside a suffix and unresolved targets need review", () => {
  for (const tail of [
    "(Old Name",
    "(Old) (Another)",
    "(Old (Name))",
    "(KSI-ABC-ONE (Timeliness))",
    "()",
  ]) {
    const result = repair("See ABC-DEF-ONE " + tail);
    expect(result.changes).toEqual([]);
    expect(result.review).toHaveLength(1);
  }
  expect(repair("XYZ-XYZ-OLD").review).toHaveLength(1);
});

test("do not erase prose, ambiguous adjacent titles or addresses", () => {
  for (const suffix of [
    "(before deployment)",
    "(Providers)",
    "(Agency Providers and Providers)",
    "(Program and Agency)",
    "(Class B Providers)",
    "(Rev5 Classes B and C)",
    "(Classes B and C Providers)",
    "(Class B or C Providers)",
    "(Class A to C)",
    "(Rev5 Class B or C)",
    "(Class B-D Providers)",
    "(Rev5 Providers)",
    "(Class B and Rev5)",
    "(For Rev5 Class B Agency Providers)",
    "(Rev5 Class B and Program)",
    "(Rev5 or 20x)",
    "(Rev5)",
    "(for Providers)",
    "(https://example.gov/abc)",
    "(If Applicable) (Old Name)",
    "(Delivery) (Old Name)",
    "(Old Name) (if applicable",
  ]) {
    const plan = repair("ABC-DEF-ONE " + suffix);
    expect(plan.changes).toEqual([]);
    expect(plan.review).toHaveLength(1);
  }
  expect(repair("ABC-DEF-ONE (Class Requirements) (Class A only)").changes[0]?.after).toBe(
    "ABC-DEF-ONE (Delivery) (Class A only)",
  );
  for (const label of ["Class A and Class B", "Class A or Class B", "Classes B and C"]) {
    const expected = `Use ABC-DEF-ONE (Delivery) (${label}).`;
    expect(repair(`Use ABC-DEF-ONE (${label}).`).changes[0]?.after).toBe(expected);
    expect(repair(expected)).toEqual({ changes: [], review: [] });
  }
  expect(repair("ABC-DEF-ONE (Class A Requirements)").changes[0]?.after).toBe(
    "ABC-DEF-ONE (Delivery)",
  );
  expect(repair("ABC-DEF-ONE (e.g., annually)").changes[0]?.after).toBe(
    "ABC-DEF-ONE (Delivery) (e.g., annually)",
  );
});

test("never expand a target name containing another ID recursively", () => {
  for (const name of ["Use ABC-DEF-ONE", "Use KSI-ABC-ONE"]) {
    for (const note of ["ABC-DEF-ONE", `ABC-DEF-ONE (${name})`]) {
      const d = document();
      Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], { name, notes: [note] });
      const local = index(d);
      const review: Review[] = [];
      expect(planNames(local, [...mentions(local)], review, schema)).toEqual([]);
      expect(review.length).toBeGreaterThan(0);
    }
  }
});

test("renaming a rule updates definition and indicator prose, including class arrays", () => {
  const d = document();
  const before = "See ABC-DEF-ONE (Delivery).";
  Object.assign(d.FRD.data.all["FRD-ONE"], { definition: before, notes: [before] });
  const prose = {
    statement: before,
    notes: [before],
    following_information: [before],
    following_categories: [{ name: before, description: before }],
  };
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], prose, { varies_by_class: { a: prose } });
  const validate = citations(schema);
  expect(validate(index(d))).toEqual([]);
  d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].name = "New Name";
  const local = index(d);
  const issues = validate(local);
  expect(issues).toHaveLength(12);
  expect(issues.every((i) => i.code === "citation-name")).toBe(true);
  const review: Review[] = [];
  const edits = planNames(local, [...mentions(local)], review, schema);
  expect(review).toEqual([]);
  expect(edits.map((e) => e.at.pointer)).toEqual(issues.map((i) => i.at.pointer));
  expect(edits.every((e) => e.after === "See ABC-DEF-ONE (New Name).")).toBe(true);
});
