import { expect, test } from "bun:test";
import { renderText } from "../src";
import { compileTarget } from "../src/core/schema";
import { contentFor } from "../src/fedramp/content";
import { membership } from "../src/fedramp/applicability";
import { completeness, evidenceScope } from "../src/checks/content";
import { check, content, document, index, schema } from "./fixtures";

const parent = "/FRR/ABC/data/all/DEF/ABC-DEF-ONE";
const member = (data: ReturnType<typeof document>) => data.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
const indicator = (data: ReturnType<typeof document>) => data.KSI.ABC.indicators["KSI-ABC-ONE"];

test("all evidence scopes work in shared rules, only matching scopes in restricted buckets", () => {
  const scopes = ["all", "20x", "rev5"];
  for (const bucket of scopes)
    for (const scope of scopes) {
      const artifacts = { [scope]: ["Evidence"] };
      const entry = { artifacts, varies_by_class: { a: { artifacts } } };
      const data = { [bucket]: { DEF: { "ABC-DEF-ONE": entry } } };
      const issues = evidenceScope(index({ FRR: { ABC: { data } } }));
      const p = parent.replace("/all/", "/" + bucket + "/");
      expect(issues.map((i) => i.at.pointer)).toEqual(
        bucket === "all" || bucket === scope
          ? []
          : [p + "/artifacts/" + scope, p + "/varies_by_class/a/artifacts/" + scope],
      );
    }
});

test("the schema rejects retired metadata even when identifiers match their keys", async () => {
  const d = document();
  Object.assign(d.FRD.info, { short_name: "FRD", status: "stable" });
  Object.assign(d.FRR.ABC.info, { short_name: "ABC", status: "stable" });
  Object.assign(d.KSI.ABC, { id: "KSI-ABC", short_name: "ABC", status: "pilot" });
  Object.assign(member(d), { terms: ["Term"], related: ["KSI-ABC-ONE"] });
  Object.assign(indicator(d), { terms: ["Term"] });
  const { result } = await check(d);
  expect(result.findings.every((f) => f.code === "additionalProperties")).toBe(true);
  expect(result.findings.map((f) => f.at.pointer).sort()).toEqual([
    "/FRD/info/short_name",
    "/FRD/info/status",
    parent + "/related",
    parent + "/terms",
    "/FRR/ABC/info/short_name",
    "/FRR/ABC/info/status",
    "/KSI/ABC/id",
    "/KSI/ABC/indicators/KSI-ABC-ONE/terms",
    "/KSI/ABC/short_name",
    "/KSI/ABC/status",
  ]);
});

test("notes are optional nonempty string arrays in stored and effective content", async () => {
  const effective = compileTarget(
    { $defs: schema.$defs, $ref: "#/$defs/effective_rule_content" },
    () => {},
  );
  const ksi = "/KSI/ABC/indicators/KSI-ABC-ONE";
  const paths = [
    "/FRD/data/all/FRD-ONE",
    parent,
    parent + "/notification/0",
    parent + "/varies_by_class/a",
    ksi,
    ksi + "/varies_by_class/b",
  ];
  for (const [fields, code, suffix] of [
    [{}],
    [{ notes: ["One."] }],
    [{ notes: ["One.", "Two."] }],
    [{ note: "Old." }, "additionalProperties", "/note"],
    [{ note: "Old.", notes: ["One."] }, "additionalProperties", "/note"],
    [{ notes: [] }, "minItems", "/notes"],
    [{ notes: "One." }, "type", "/notes"],
    [{ notes: ["One.", 2] }, "type", "/notes/1"],
  ] as const) {
    const d = document();
    const variant = { force: "MUST", ...fields };
    const contact = { party: "FedRAMP", method: "update", target: "Portal", name: "Report" };
    Object.assign(d.FRD.data.all["FRD-ONE"], fields);
    Object.assign(member(d), fields, {
      varies_by_class: { a: variant },
      notification: [{ ...contact, ...fields }],
    });
    Object.assign(indicator(d), fields, { varies_by_class: { b: variant } });
    const { result } = await check(d);
    if (!code) expect(result.findings).toEqual([]);
    const errors = result.findings.filter((f) => f.checkId === "schema.validate");
    expect(errors.map((f) => [f.at.pointer, f.code]).sort()).toEqual(
      code ? paths.map((path) => [path + suffix, code]).sort() : [],
    );
    expect(effective({ ...content, ...fields })).toBe(!code);
  }
});

test("rules and indicators use ordered name and description pairs for categories", async () => {
  const effective = compileTarget(
    { $defs: schema.$defs, $ref: "#/$defs/effective_rule_content" },
    () => {},
  );
  const category = { name: "Urgent", description: "Respond immediately." };
  const ksi = "/KSI/ABC/indicators/KSI-ABC-ONE";
  const paths = [parent, parent + "/varies_by_class/a", ksi, ksi + "/varies_by_class/b"];
  for (const [fields, code, suffix] of [
    [{ following_categories: [category] }],
    [{ following_categories: [] }, "minItems", ""],
    [{ following_categories: [category, category] }, "uniqueItems", ""],
    [{ following_categories: ["Urgent"] }, "type", "/0"],
    [{ following_categories: [{ name: "Urgent" }] }, "required", "/0"],
    [{ following_categories: [{ description: "Now." }] }, "required", "/0"],
    [{ following_categories: [{ ...category, name: " " }] }, "pattern", "/0/name"],
    [{ following_categories: [{ ...category, description: "" }] }, "pattern", "/0/description"],
    [{ following_categories: [{ ...category, id: 1 }] }, "additionalProperties", "/0/id"],
    [{ following_information_bullets: ["Old."] }, "additionalProperties", ""],
  ] as const) {
    const d = document();
    Object.assign(member(d), fields, { varies_by_class: { a: fields } });
    Object.assign(indicator(d), fields, { varies_by_class: { b: fields } });
    const { result } = await check(d);
    if (!code) expect(result.findings).toEqual([]);
    const errors = result.findings.flatMap((f) =>
      f.checkId === "schema.validate" ? [f] : (f.schemaErrors ?? []),
    );
    const field = Object.keys(fields)[0];
    expect(errors.map((f) => [f.at.pointer, f.code]).sort()).toEqual(
      code ? paths.map((path) => [path + "/" + field + suffix, code]).sort() : [],
    );
    expect(effective({ ...content, ...fields })).toBe(!code);
  }
});

test("empty effective objects keep the shared or paired framework structure", async () => {
  const d = document();
  const info = d.FRR.ABC.info;
  const effective = {};
  const frameworks = ["20x", "rev5", "A-130"];
  const errors = async () =>
    (await check(d)).result.findings.filter((f) => f.checkId === "schema.validate");
  expect(await errors()).toEqual([]);
  Reflect.deleteProperty(info, "effective");
  expect((await errors()).map((f) => f.code)).toContain("anyOf");
  Object.assign(info, { "20x": { effective } });
  expect((await errors()).map((f) => f.expected)).toContain("rev5");
  Object.assign(info, { rev5: { effective }, "A-130": { effective } });
  expect(await errors()).toEqual([]);
  Object.assign(info, { effective });
  expect((await errors()).map((f) => f.at.pointer).sort()).toEqual([
    "/FRR/ABC/info/20x",
    "/FRR/ABC/info/A-130/effective",
    "/FRR/ABC/info/rev5",
  ]);
  Reflect.deleteProperty(info, "effective");
  const retired = { is: "pilot", current_status: "Pilot" };
  Object.assign(d.FRD.info.effective, retired);
  Object.assign(effective, retired);
  const paths = ["/FRD/info", ...frameworks.map((key) => "/FRR/ABC/info/" + key)];
  expect((await errors()).map((f) => f.at.pointer).sort()).toEqual(
    paths.flatMap((p) => [p + "/effective/is", p + "/effective/current_status"]).sort(),
  );
});

test("shared, framework, entry and class dates retain calendar checks and reject optional adoption", async () => {
  const d = document();
  const date = {
    obtain: "2032-01-01",
    maintain: "2028-02-29",
    grace: { default: "2026-01-01", until_next_assessment: false, expires: "2025-01-01" },
  };
  const effective = { date };
  Object.assign(d.FRD.info, { effective });
  Reflect.deleteProperty(d.FRR.ABC.info, "effective");
  Object.assign(d.FRR.ABC.info, {
    "20x": { effective },
    rev5: { effective },
    "A-130": { effective },
  });
  const variant = { effective_date: date };
  Object.assign(member(d), { effective_date: date, varies_by_class: { a: variant } });
  Object.assign(indicator(d), { effective_date: date, varies_by_class: { b: variant } });
  const errors = async () =>
    (await check(d)).result.findings.filter((f) => f.checkId === "schema.validate");
  expect(await errors()).toEqual([]);
  Object.assign(date, { optional_adoption: "2034-01-01" });
  date.grace.expires = "2027-02-29";
  const paths = [
    "/FRD/info/effective/date",
    "/FRR/ABC/info/20x/effective/date",
    "/FRR/ABC/info/rev5/effective/date",
    "/FRR/ABC/info/A-130/effective/date",
    parent + "/effective_date",
    parent + "/varies_by_class/a/effective_date",
    "/KSI/ABC/indicators/KSI-ABC-ONE/effective_date",
    "/KSI/ABC/indicators/KSI-ABC-ONE/varies_by_class/b/effective_date",
  ];
  expect((await errors()).map((f) => f.at.pointer).sort()).toEqual(
    paths.flatMap((path) => [path + "/optional_adoption", path + "/grace/expires"]).sort(),
  );
  Object.assign(d.FRD.info, { effective: { date: {} } });
  const missing = (await errors()).filter((f) => f.at.pointer === "/FRD/info/effective/date");
  expect(missing.map((f) => f.expected).sort()).toEqual(["grace", "maintain", "obtain"]);
});

test("whole-field inheritance keeps each origin and never merges lists, objects or siblings", () => {
  const d = document();
  Object.assign(member(d), {
    following_information: ["common"],
    notes: ["First", "Second"],
    artifacts: { all: ["all"], rev5: ["old"] },
    varies_by_class: {
      a: { following_information: [], artifacts: { "20x": ["new"] }, applicable: true },
      b: { statement: "B only", notes: ["Private"] },
    },
  });
  const record = index(d).rules[0]!;
  const resolved = contentFor(record);
  const a = resolved.forClass("A"),
    b = resolved.forClass("B");
  expect(resolved.forClass("C")).toBe(resolved.common);
  expect(a.fields.following_information).toEqual([]);
  expect(a.fields.artifacts).toEqual({ "20x": ["new"] });
  expect(a.fields.statement).toBe(content.statement);
  expect(a.fields.notes).toEqual(["First", "Second"]);
  expect(a.origin("notes")).toBe(parent + "/notes");
  expect(b.fields.notes).toEqual(["Private"]);
  expect(b.origin("notes")).toBe(parent + "/varies_by_class/b/notes");
  expect(a.origin("force")).toBe(parent + "/force");
  expect(a.origin("artifacts")).toBe(parent + "/varies_by_class/a/artifacts");
  expect(b.origin("statement")).toBe(parent + "/varies_by_class/b/statement");
  expect(b.fields.artifacts).toEqual({ all: ["all"], rev5: ["old"] });
  expect(a.fields).not.toHaveProperty("applicable");
  expect(b.fields).not.toHaveProperty("varies_by_class");
  expect(record.fields.artifacts).toEqual(b.fields.artifacts);
});

test("only affected FRR classes lack content, grouped by class alongside unrelated schema errors", async () => {
  const d = document();
  const r = member(d);
  Reflect.deleteProperty(r, "statement");
  Reflect.deleteProperty(r, "force");
  Object.assign(r, {
    varies_by_class: {
      a: content,
      b: { ...content, notes: ["B"] },
      c: { ...content, applicable: true },
    },
  });
  expect((await check(d)).result.findings).toEqual([]);
  Reflect.deleteProperty(r, "name");
  Object.assign(r, {
    varies_by_class: {
      a: content,
      b: { notes: ["B"] },
      c: { statement: "C MUST act.", applicable: true },
    },
  });
  const report = await check(d);
  expect(report.result.status).toBe(1);
  expect(report.result.findings).toMatchObject([
    { code: "required", expected: "name", at: { pointer: parent } },
    {
      code: "missing-content",
      actual: { class: "B", missing: ["statement", "force"] },
      at: { pointer: parent + "/varies_by_class/b" },
    },
    {
      code: "missing-content",
      actual: { class: "C", missing: ["force"] },
      at: { pointer: parent + "/varies_by_class/c" },
    },
  ]);
  for (const text of ["Class B", "Class C", "No common value", "ABC-DEF-ONE", "name"])
    expect(renderText(report)).toContain(text);
});

test("absent variants point to the record, bare exclusions create no obligation", async () => {
  const d = document();
  const r = member(d);
  Reflect.deleteProperty(r, "force");
  Object.assign(r, { varies_by_class: { a: { force: "MUST" }, b: { applicable: false } } });
  expect((await check(d)).result.status).toBe(0);
  Object.assign(r, { varies_by_class: { a: { force: "MUST" } } });
  const { result } = await check(d);
  expect(result.findings).toMatchObject([
    { at: { pointer: parent }, actual: { class: "B", missing: ["force"] } },
  ]);
  Object.assign(r, { varies_by_class: { a: { applicable: false }, b: { applicable: false } } });
  const excluded = await check(d);
  expect(excluded.result.findings.map((f) => f.code)).toEqual([
    "missing-content",
    "incomplete-applicability",
  ]);
});

test("class-independent construction checks common presence and timeframe dependencies", async () => {
  const d = document();
  const r = member(d);
  const affects = ["Assessors"];
  Object.assign(d.FRR.ABC.info.subsets.DEF, {
    applicability: {
      stakeholder: "Assessors",
      profiles: {},
    },
  });
  Object.assign(r, { affects, timeframe_num: 3, timeframe_type: "days" });
  expect((await check(d)).result.status).toBe(0);
  Reflect.deleteProperty(r, "timeframe_type");
  Reflect.deleteProperty(r, "statement");
  Reflect.deleteProperty(r, "force");
  Object.assign(r, { varies_by_class: { a: { notes: ["No membership"] } } });
  const { result } = await check(d);
  expect(result.findings).toMatchObject([
    { code: "missing-content", at: { pointer: parent }, expected: ["statement", "force"] },
    { code: "content-dependency", at: { pointer: parent + "/timeframe_num" } },
    { code: "orphaned-override", at: { pointer: parent + "/varies_by_class/a" } },
  ]);
});

test("FRR and KSI missing content replaces only the redundant presence alternatives", async () => {
  const d = document();
  for (const r of [member(d), indicator(d)]) {
    Reflect.deleteProperty(r, "statement");
    Reflect.deleteProperty(r, "force");
  }
  const { result } = await check(d);
  expect(result.findings.map((f) => f.actual)).toEqual(
    ["A", "B", "A", "B", "C", "D"].map((name) => ({
      class: name,
      missing: ["statement", "force"],
    })),
  );
  expect(result.findings.every((f) => f.code === "missing-content")).toBe(true);
  const k = indicator(d);
  Object.assign(k, {
    varies_by_class: { a: content, b: content, c: { notes: ["c"] }, d: content },
  });
  d.info.meta.overlay = true;
  const pilot = await check(document(), d);
  const ksi = pilot.result.findings.filter((f) => f.at.pointer.startsWith("/KSI/"));
  expect(ksi).toMatchObject([
    {
      code: "missing-content",
      at: { sourceId: "extra", pointer: "/KSI/ABC/indicators/KSI-ABC-ONE/varies_by_class/c" },
      actual: { class: "C", missing: ["statement", "force"] },
    },
  ]);
});

test("a single bad common field stays at its stored origin, including when classes inherit", async () => {
  const d = document();
  Object.assign(member(d), {
    force: "UNKNOWN",
    timeframe_num: 4,
    varies_by_class: { a: { notes: ["Another"] } },
  });
  const { result } = await check(d);
  expect(result.findings.map((f) => [f.code, f.at.pointer])).toEqual([
    ["enum", parent + "/force"],
    ["content-dependency", parent + "/timeframe_num"],
  ]);
});

test("partial timeframe overrides can complete a common unit, never borrow a sibling unit", async () => {
  const d = document();
  const r = member(d);
  Object.assign(r, {
    timeframe_type: "days",
    varies_by_class: { a: { timeframe_num: 3 }, b: { timeframe_num: 6 } },
  });
  expect((await check(d)).result.status).toBe(0);
  Reflect.deleteProperty(r, "timeframe_type");
  Object.assign(r, {
    varies_by_class: {
      a: {
        statement: "Providers MUST act within 3 days.",
        timeframe_type: "days",
        timeframe_num: 3,
      },
      b: { timeframe_num: 6 },
    },
  });
  const { result } = await check(d);
  expect(result.findings).toMatchObject([
    { code: "content-dependency", at: { pointer: parent + "/varies_by_class/b/timeframe_num" } },
  ]);
});

test("stored partial variants outside membership still receive structural and evidence checks", async () => {
  const d = document();
  const section = d.FRR.ABC;
  const r = member(d);
  Object.assign(r, {
    artifacts: { "20x": ["local"] },
    varies_by_class: { c: { artifacts: { "20x": [] }, applicable: true } },
  });
  Object.assign(section.data, { "20x": section.data.all });
  Reflect.deleteProperty(section.data, "all");
  expect((await check(d)).result.status).toBe(0);
  Object.assign(r, {
    artifacts: { all: ["common"] },
    varies_by_class: { c: { artifacts: { rev5: [] }, timeframe_num: 5, applicable: false } },
  });
  const { result } = await check(d);
  const p = parent.replace("/all/", "/20x/");
  expect(result.findings.map((f) => [f.code, f.at.pointer])).toEqual([
    ["evidence-scope", p + "/artifacts/all"],
    ["excluded-override", p + "/varies_by_class/c"],
    ["orphaned-override", p + "/varies_by_class/c"],
    ["evidence-scope", p + "/varies_by_class/c/artifacts/rev5"],
    ["content-dependency", p + "/varies_by_class/c/timeframe_num"],
  ]);
});

test("schema remains authoritative for non-FRR membership flags", async () => {
  const d = document();
  Object.assign(indicator(d), { varies_by_class: { a: { applicable: false } } });
  expect((await check(d)).result.findings).toMatchObject([
    {
      checkId: "schema.validate",
      code: "additionalProperties",
      at: { pointer: "/KSI/ABC/indicators/KSI-ABC-ONE/varies_by_class/a/applicable" },
    },
  ]);
});

test("invalid records and evidence keys do not produce cascading semantic errors", async () => {
  const d = document();
  const section = d.FRR.ABC;
  Object.assign(member(d), { artifacts: { bogus: [] } });
  Object.assign(section.data.all.DEF, { "ABC-DEF-TWO": null });
  Object.assign(d.KSI.ABC.indicators, { "KSI-ABC-ONE": null });
  Object.assign(section.data, { "20x": section.data.all });
  Reflect.deleteProperty(section.data, "all");
  const { result } = await check(d);
  expect(result.findings.map((f) => [f.checkId, f.code])).toEqual([
    ["schema.validate", "additionalProperties"],
    ["schema.validate", "type"],
    ["schema.validate", "type"],
  ]);
});

test("a rejected uppercase variant cannot exclude an inherited class", async () => {
  const d = document();
  Reflect.deleteProperty(member(d), "force");
  Object.assign(member(d), { varies_by_class: { A: { applicable: false }, b: { force: "MUST" } } });
  const { result } = await check(d);
  expect(result.findings.map((f) => f.code)).toEqual(["missing-content", "additionalProperties"]);
  expect(result.findings[0]!.actual).toEqual({ class: "A", missing: ["force"] });
});

test("a shared missing bound stays at the trigger even with distinct unit overrides", async () => {
  const d = document();
  Object.assign(member(d), {
    timeframe_num_min: 1,
    timeframe_type: "days",
    varies_by_class: { a: { timeframe_type: "months" } },
  });
  const { result } = await check(d);
  expect(result.findings.map((f) => [f.code, f.at.pointer])).toEqual([
    ["content-dependency", parent + "/timeframe_num_min"],
  ]);
  expect(result.findings[0]!.expected).toEqual(["timeframe_num_max"]);
  expect(result.findings[0]!.related?.map((site) => site.pointer).sort()).toEqual([
    parent + "/timeframe_type",
    parent + "/varies_by_class/a/timeframe_type",
  ]);
});

test("cached dimensions, profiles and all effective values are immutable", () => {
  const d = document();
  Reflect.deleteProperty(member(d), "force");
  Object.assign(member(d), { varies_by_class: { a: { notes: ["Example"] } } });
  const data = index(d);
  const r = data.rules[0]!;
  const m = membership(r),
    c = contentFor(r),
    dim = r.group.declarations[0]!.dimensions;
  for (const value of [
    m,
    m.profiles,
    m.choices,
    m.inherited,
    m.classes,
    m.parties,
    m.redundant,
    m.profiles[0],
    m.profiles[0]!.classes,
    m.choices[0]!.profiles,
    dim,
    dim.profiles,
    dim.profileTypes,
    dim.profiles[0],
    dim.profiles[0]!.allowed,
    dim.profiles[0]!.classes,
    c,
    c.variants,
    c.variants[0],
    c.common,
    c.common.fields,
  ]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
  expect(() => Reflect.apply(Array.prototype.splice, c.classes, [1])).toThrow();
  expect(Reflect.set(c.variants, "a", {})).toBe(false);
  expect(completeness(data)).toHaveLength(2);
});
