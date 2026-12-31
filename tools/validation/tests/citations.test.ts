import { expect, test } from "bun:test";
import { citations } from "../src/checks/citations";
import { compileTarget } from "../src/core/schema";
import { check, document, index, schema } from "./fixtures";

const parent = "/FRR/ABC/data/all/DEF/ABC-DEF-ONE";
const rule = (d: ReturnType<typeof document>) => d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
const validate = citations(schema);

test("exact, nested and stale names, qualifications and repeated mentions in variant prose", () => {
  const d = document();
  const r = rule(d);
  r.name = "Delivery (New)";
  const phrase = "ABC-DEF-ONE (Delivery (New))";
  const fields = {
    notes: [phrase + " (if applicable)"],
    following_information: [phrase],
    following_categories: [{ name: "Example", description: phrase }],
  };
  Object.assign(r, { notes: [phrase, phrase], varies_by_class: { a: fields } });
  expect(validate(index(d))).toEqual([]);
  fields.notes[0] = phrase + " (Old Name)";
  fields.following_information[0] = "ABC-DEF-ONE (Old Name)";
  fields.following_categories[0]!.description = "KSI-ABC-ONE and KSI-ABC-ONE (Old)";
  const issues = validate(index(d));
  expect(issues.map((i) => i.expected)).toEqual([
    phrase,
    phrase,
    "KSI-ABC-ONE (Timeliness)",
    "KSI-ABC-ONE (Timeliness)",
  ]);
  expect(issues[0]!.at.pointer).toBe(parent + "/varies_by_class/a/notes/0");
  expect(issues[1]).toMatchObject({
    at: { pointer: parent + "/varies_by_class/a/following_information/0" },
    related: [{ pointer: parent + "/name" }],
  });
  expect(issues.slice(2).map((i) => i.at.pointer)).toEqual(
    Array(2).fill(parent + "/varies_by_class/a/following_categories/0/description"),
  );
});

test("common categories locate stale names and unknown IDs in their own fields", () => {
  const d = document();
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], {
    following_categories: [{ name: "ABC-DEF-ONE (Old)", description: "See XYZ-XYZ-OLD." }],
  });
  const path = "/KSI/ABC/indicators/KSI-ABC-ONE/following_categories/0/";
  expect(validate(index(d))).toMatchObject([
    { code: "citation-name", expected: "ABC-DEF-ONE (Delivery)", at: { pointer: path + "name" } },
    { code: "unknown-citation", actual: "XYZ-XYZ-OLD", at: { pointer: path + "description" } },
  ]);
});

test("notification names, targets and notes need names, address strings are literal", () => {
  const d = document();
  const id = "ABC-DEF-ONE",
    phrase = id + " (Delivery)";
  const notification = [
    { name: phrase, target: phrase, notes: [phrase] },
    {
      name: "Update",
      target: "https://example.org/ABC-DEF-ONE",
      notes: ["KSI-ABC-ONE@example.org"],
    },
  ];
  Object.assign(rule(d), { notification });
  expect(validate(index(d))).toEqual([]);
  notification[1]!.target = "https://example.org/XYZ-UVW-DEF";
  expect(validate(index(d))).toMatchObject([{ code: "unknown-citation", actual: "XYZ-UVW-DEF" }]);
  notification[1]!.target = "https://example.org/ABC-DEF-ONE";
  notification[0] = { name: id, target: id, notes: [id] };
  expect(validate(index(d)).map((i) => i.at.pointer)).toEqual(
    ["name", "target", "notes/0"].map((k) => parent + "/notification/0/" + k),
  );
  Object.assign(rule(d), { varies_by_class: { b: { notification } } });
  expect(validate(index(d))).toHaveLength(6);
});

test("schema titles and flow strings require existence only, history stays out", () => {
  const d = document();
  const label = { name: "External (ABC-DEF-ONE / KSI-ABC-ONE)" };
  const retired = "XYZ-XYZ-OLD";
  Object.assign(rule(d), {
    schema: label,
    updated: [{ comment: retired }],
  });
  Object.assign(d.FRR.ABC.info, { flows: [{ from: "ABC-DEF-ONE" }] });
  expect(validate(index(d))).toEqual([]);
  label.name += " " + retired;
  expect(validate(index(d))).toMatchObject([
    { code: "unknown-citation", actual: retired, at: { pointer: parent + "/schema/name" } },
  ]);
});

test("supersedes records historical rules without making retired IDs valid citations", async () => {
  const d = document();
  d.info.version = "34";
  const prior = { last_version: "33", id: "XYZ-DEF-OLD", name: "Earlier Rule" };
  const other = { ...prior, id: "XYZ-DEF-TWO", name: "Second Rule" };
  Object.assign(rule(d), { supersedes: [prior, other] });
  expect((await check(d)).result.findings).toEqual([]);
  Object.assign(rule(d), { notes: [prior.id] });
  expect(validate(index(d))).toMatchObject([
    { code: "unknown-citation", actual: prior.id, at: { pointer: parent + "/notes/0" } },
  ]);
});

test("supersedes requires complete, distinct historical rule entries", () => {
  const valid = compileTarget({ $defs: schema.$defs, $ref: "#/$defs/frr_requirement" }, () => {});
  const current = rule(document());
  const prior = { last_version: "2026.06.24.01", id: "XYZ-DEF-OLD", name: "Earlier Rule" };
  expect(valid(current)).toBe(true);
  expect(valid({ ...current, supersedes: [prior] })).toBe(true);
  for (const supersedes of [
    [],
    [prior, prior],
    [{ version: "33", id: prior.id, name: prior.name }],
    [{ ...prior, last_version: "v33" }],
    [{ ...prior, id: "KSI-DEF-OLD" }],
    [{ ...prior, name: " " }],
    [{ ...prior, extra: true }],
  ])
    expect(valid({ ...current, supersedes }), JSON.stringify(supersedes)).toBe(false);
});

test("current FRR and KSI citations resolve locally, then in the configured base only", async () => {
  const base = document(),
    overlay = document(true);
  const group = overlay.FRR.ABC.data.all.DEF;
  const extra = {
    ...rule(overlay),
    name: "Extra",
    notes: ["ABC-DEF-ONE (Delivery) and KSI-ABC-ONE (Timeliness)."],
  };
  Object.assign(group, { "ABC-DEF-TWO": extra });
  Reflect.deleteProperty(group, "ABC-DEF-ONE");
  overlay.FRR.ABC.info.subsets.DEF.display_order = ["ABC-DEF-TWO"];
  Reflect.deleteProperty(overlay.KSI.ABC.indicators, "KSI-ABC-ONE");
  expect((await check(base, overlay)).result.findings).toEqual([]);
  extra.notes[0] = "ABC-DEF-ONE (Old Name) and KSI-ABC-ONE Timeliness.";
  expect((await check(base, overlay)).result.findings).toMatchObject([
    {
      code: "citation-name",
      expected: "ABC-DEF-ONE (Delivery)",
      related: [{ sourceId: "main", pointer: parent + "/name" }],
    },
    {
      code: "citation-name",
      expected: "KSI-ABC-ONE (Timeliness)",
      related: [{ sourceId: "main" }],
    },
  ]);
  const pilot = document(true);
  rule(pilot).name = "Pilot";
  pilot.KSI.ABC.indicators["KSI-ABC-ONE"].name = "New";
  Object.assign(pilot.FRR.ABC.data.all.DEF, { "ABC-DEF-TWO": extra });
  const issues = validate(index(pilot), index(base));
  expect(issues.map((i) => i.expected)).toEqual(["ABC-DEF-ONE (Pilot)", "KSI-ABC-ONE (New)"]);
  Object.assign(rule(base), { notes: ["ABC-DEF-TWO (Extra)"] });
  expect(validate(index(base))).toMatchObject([
    { code: "unknown-citation", actual: "ABC-DEF-TWO" },
  ]);
  extra.notes[0] = "XYZ-XYZ-OLD and ABC-DEF-ONE (Wrong)";
  expect(validate(index(pilot), undefined, true)).toMatchObject([
    { code: "citation-name", expected: "ABC-DEF-ONE (Pilot)" },
  ]);
});

test("the accepted schema validates URI fields and calendar dates offline", async () => {
  const d = document();
  const resource = { name: "External (ABC-DEF-ONE)", url: "https://example.org/a" };
  Object.assign(rule(d), { schema: resource });
  expect((await check(d)).result.findings).toEqual([]);
  resource.url = "no address";
  d.info.last_updated = "2026-02-29";
  expect((await check(d)).result.findings.map((f) => [f.checkId, f.code, f.at.pointer])).toEqual([
    ["schema.validate", "format", parent + "/schema/url"],
    ["schema.validate", "format", "/info/last_updated"],
  ]);
});

test("prose qualifications survive after a name and distinct unknown mentions are located", () => {
  const d = document();
  for (const suffix of [
    "(Class A only)",
    "(See XYZ).",
    "(if applicable)",
    "(If Applicable)",
    "(Rev5 Only)",
  ]) {
    Object.assign(rule(d), { notes: ["ABC-DEF-ONE (Delivery) " + suffix] });
    expect(validate(index(d))).toEqual([]);
  }
  Object.assign(rule(d), { notes: ["ABC-DEF-ONE (Delivery) (Notification of Changes)"] });
  expect(validate(index(d))).toMatchObject([{ code: "review-citation", severity: "warning" }]);
  Object.assign(rule(d), { notes: ["XYZ-UVW-ABC and XYZ-UVW-ABC"] });
  expect(new Set(validate(index(d)).map((f) => f.message)).size).toBe(2);
});
