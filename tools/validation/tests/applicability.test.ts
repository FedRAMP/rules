import { expect, test } from "bun:test";
import { compileTarget } from "../src/core/schema";
import { renderText } from "../src";
import { subsetIdentity, declarations } from "../src/checks/subsets";
import { audience, applicability } from "../src/checks/applicability";
import { membership } from "../src/fedramp/applicability";
import { contentFor } from "../src/fedramp/content";
import {
  index,
  check,
  document,
  subset,
  applicability as defaults,
  rule,
  schema,
  type Profiles,
} from "./fixtures";

function group(common: unknown, specific: unknown, member: unknown = rule) {
  return index({
    FRR: {
      ABC: {
        info: { subsets: { DEF: common }, "20x": { subsets: { DEF: specific } } },
        data: { "20x": { DEF: { "ABC-DEF-ONE": member } } },
      },
    },
  });
}

function declaration(profiles: Profiles, stakeholder = "Providers") {
  return { ...subset, applicability: { stakeholder, profiles } };
}

const program = (...classes: string[]) => declaration({ "20x": { Program: classes } });
const parent = "/FRR/ABC/info/subsets/DEF/applicability";

test("subset identity is reversible across processes and scopes with only the IAS description exception", () => {
  function compare(id: string, name: string, description: string, original = "DEF") {
    return subsetIdentity(
      index({
        FRR: {
          ABC: { info: { subsets: { [original]: subset } } },
          GHI: { info: { "A-130": { subsets: { [id]: { name, description } } } } },
        },
      }),
    );
  }
  const { name, description } = subset;
  expect(compare("DEF", name, description)).toEqual([]);
  expect(compare("GHI", "Another", "Different")).toEqual([]);
  for (const [id, label, desc] of [
    ["DEF", "Another", description],
    ["DEF", name, "Different"],
    ["DEF", "Another", "Different"],
    ["GHI", name, "Different"],
    ["GHI", "Another", description],
    ["GHI", name, description],
  ] as const) {
    const issues = compare(id, label, desc);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.related?.[0]!.pointer).toContain("/FRR/GHI/info/A-130/subsets/");
  }
  expect(compare("IAS", name, "Different", "IAS")).toEqual([]);
  expect(compare("IAS", "Another", description)).toEqual([]);
  expect(compare("IAS", "Another", description, "IAS")).toHaveLength(1);
  expect(compare("IAS", name, "Different")).toHaveLength(1);
});

test("conflicting declarations preserve competing values, counts, ties and paths on screen", async () => {
  const data = document();
  const second = structuredClone(data.FRR.ABC);
  second.info.subsets.DEF.name = "Another";
  second.info.subsets.DEF.description = "Different";
  second.info.subsets.DEF.display_order = [];
  Object.assign(data.FRR, { XYZ: { ...second, data: {} } });
  const report = await check(data);
  const conflict = report.result.findings.find((f) => f.code === "subset-identity")!;
  expect(conflict.actual).toMatchObject({
    name: [
      { value: subset.name, count: 1 },
      { value: "Another", count: 1 },
    ],
    description: [
      { value: subset.description, count: 1 },
      { value: "Different", count: 1 },
    ],
  });
  for (const text of [
    "Another",
    "Different",
    "/ABC/info/subsets/DEF",
    "/XYZ/info/subsets/DEF",
    "Warnings (1)",
  ])
    expect(renderText(report)).toContain(text);
});

test("a declaration must belong to the local process and scope, even for an empty group", async () => {
  const base = document();
  const pilot = document(true);
  const section = pilot.FRR.ABC;
  Reflect.deleteProperty(section.info, "subsets");
  const unusedRev5 = { ...declaration({ Rev5: { Program: ["B"] } }), display_order: [] };
  Object.assign(section.info, { rev5: { subsets: { DEF: unusedRev5 } } });
  const elsewhere = structuredClone(base.FRR.ABC.info);
  elsewhere.subsets.DEF.display_order = [];
  Object.assign(pilot.FRR, { XYZ: { info: { ...elsewhere, web_name: "xyz" }, data: {} } });
  const { result } = await check(base, pilot);
  expect(result.findings.map((f) => [f.at.sourceId, f.code])).toEqual([
    ["extra", "undeclared-subset"],
    ["extra", "unused-subset"],
    ["extra", "unused-subset"],
  ]);
  expect(declarations(index({ FRR: { AAA: { data: { all: { DEF: {} } } } } }))[0]!.code).toBe(
    "undeclared-subset",
  );
  expect(declarations(group(subset, undefined))).toEqual([]);
  expect(declarations(group(undefined, subset))).toEqual([]);
  const unused = document();
  unused.FRR.ABC.data.all.DEF = {} as typeof unused.FRR.ABC.data.all.DEF;
  unused.FRR.ABC.info.subsets.DEF.display_order = [];
  const warning = await check(unused);
  expect(warning.result.status).toBe(0);
  expect(warning.result.findings[0]!.severity).toBe("warning");
  expect(renderText(warning)).toContain("unused-subset");
});

test("X-suffix type and path restrictions use the supplied schema", async () => {
  const data = document();
  const section = data.FRR.ABC;
  Reflect.deleteProperty(section.info, "subsets");
  const dex = { ...subset, display_order: ["ABC-DEX-ONE"] };
  Object.assign(section.info, { "20x": { subsets: { DEX: dex } } });
  Reflect.deleteProperty(section.data, "all");
  Object.assign(section.data, { "20x": { DEX: { "ABC-DEX-ONE": rule } } });
  expect((await check(data)).result.status).toBe(0);
  for (const [profiles, code, suffix] of [
    [{}, "required", ""],
    [{ ...defaults.profiles, Rev5: { Program: ["B"] } }, "additionalProperties", "/Rev5"],
    [{ ...defaults.profiles, "A-130": { Agency: ["G"] } }, "additionalProperties", "/A-130"],
  ] as const) {
    Object.assign(section.info, {
      "20x": { subsets: { DEX: { ...dex, applicability: { ...defaults, profiles } } } },
    });
    const { result } = await check(data);
    expect(result.findings.filter((f) => f.checkId === "schema.validate")).toMatchObject([
      {
        code,
        at: { pointer: `/FRR/ABC/info/20x/subsets/DEX/applicability/profiles${suffix}` },
      },
    ]);
  }
});

test("the schema accepts exactly the available type, path and class combinations", () => {
  const valid = compileTarget(
    { $defs: schema.$defs, $ref: "#/$defs/frr_subset_profiles" },
    () => {},
  );
  expect(valid({})).toBe(true);
  expect(valid({ Unknown: { Program: ["A"] } })).toBe(false);
  for (const [type, path, allowed] of [
    ["20x", "Program", "ABCD"],
    ["20x", "Agency", ""],
    ["Rev5", "Program", "BCD"],
    ["Rev5", "Agency", "BCD"],
    ["A-130", "Agency", "G"],
    ["A-130", "Program", ""],
  ] as const) {
    expect(valid({ [type]: {} })).toBe(false);
    expect(valid({ [type]: { [path]: [] } })).toBe(false);
    for (const name of "ABCDG") {
      expect(valid({ [type]: { [path]: [name] } })).toBe(allowed.includes(name));
      expect(valid({ [type]: { [path]: [name, name] } })).toBe(false);
    }
  }
});

test("pilot Agency Providers inherit G and never acquire a commercial class", async () => {
  const d = document(true);
  const { info, data } = d.FRR.ABC;
  info.subsets.DEF = declaration({ "A-130": { Agency: ["G"] } }, "Agency Providers");
  const member = data.all.DEF["ABC-DEF-ONE"];
  member.affects = ["Agency Providers"];
  Object.assign(member, { varies_by_class: { g: { notes: ["Pilot."] } } });
  expect((await check(document(), d)).result.findings).toEqual([]);
  expect(membership(index(d).rules[0]!).profiles).toMatchObject([
    { type: "A-130", path: "Agency", classes: ["G"] },
  ]);
  Object.assign(member, { varies_by_class: { b: { applicable: true }, g: { applicable: true } } });
  const records = index(d);
  expect(membership(records.rules[0]!).classes).toEqual(["G"]);
  expect(applicability(records)).toMatchObject([
    { code: "orphaned-override", actual: "B" },
    { code: "redundant-inclusion" },
  ]);
});

test("a subset requires a stakeholder and profile map and accepts no extra fields", async () => {
  for (const key of ["stakeholder", "profiles"]) {
    const d = document();
    Reflect.deleteProperty(d.FRR.ABC.info.subsets.DEF.applicability, key);
    const report = await check(d);
    expect(report.result.findings).toMatchObject([
      {
        checkId: "schema.validate",
        code: "required",
        at: { pointer: parent },
        expected: key,
        actual: "missing",
      },
    ]);
    expect(membership(index(d).rules[0]!).profiles).toEqual([]);
    if (key === "stakeholder") {
      expect(report.result.findings[0]!.related).toMatchObject([
        { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/affects" },
      ]);
      expect(renderText(report)).toContain("Providers");
      expect(renderText(report)).toContain("separate subsets");
    }
  }
  const d = document();
  Object.assign(d.FRR.ABC.info.subsets.DEF.applicability, { unexpected: [] });
  expect((await check(d)).result.findings).toMatchObject([
    {
      checkId: "schema.validate",
      code: "additionalProperties",
      at: { pointer: parent + "/unexpected" },
    },
  ]);
});

test("a rule must agree with each covering declaration's stakeholder", () => {
  expect(audience(group(subset, subset))).toEqual([]);
  const conflicting = group(subset, declaration(defaults.profiles, "Assessors"));
  expect(audience(conflicting)).toMatchObject([
    {
      code: "rule-audience",
      related: [{ pointer: "/FRR/ABC/info/20x/subsets/DEF/applicability/stakeholder" }],
    },
  ]);
  expect(membership(conflicting.rules[0]!).profiles).toEqual([]);
  for (const affects of [["Agencies"], ["Providers", "Agencies"]]) {
    const records = group(subset, undefined, { ...rule, affects });
    expect(audience(records)[0]!.code).toBe("rule-audience");
    expect(membership(records.rules[0]!).profiles).toEqual([]);
  }
});

test("FRR designations are optional and limited to four stakeholders", () => {
  const valid = compileTarget({ $defs: schema.$defs, $ref: "#/$defs/frr_requirement" }, () => {});
  const eligible = ["Agency Providers", "Providers", "Advisors", "Assessors"];
  const designations = ["BAR", "DVR", "CAR"];
  for (const stakeholder of [...eligible, "Agencies", "FedRAMP", "Everyone"]) {
    const member = { ...rule, affects: [stakeholder] };
    expect(valid(member)).toBe(true);
    for (const designation of designations)
      expect(valid({ ...member, designation })).toBe(eligible.includes(stakeholder));
  }
  for (const designation of designations)
    expect(valid({ ...rule, affects: ["Providers", "Agencies"], designation })).toBe(false);
  expect(valid({ ...rule, designation: "UNKNOWN" })).toBe(false);
  expect(valid({ ...rule, varies_by_class: { a: { designation: "CAR" } } })).toBe(false);
});

test("class-specific human review requirements preserve designation and applicability", () => {
  const provider = "Date and time of approval by a qualified human at the provider";
  const assessor = "Date and time of approval by a qualified human at the assessor";
  const records = group(program("A", "B"), undefined, {
    ...rule,
    statement: "Providers MUST record the following for each applicable Complex Assurance Rule:",
    designation: "DVR",
    following_information: [provider, assessor],
    varies_by_class: { a: { following_information: [provider] } },
  });
  const resolved = contentFor(records.rules[0]!);
  expect(resolved.classes).toEqual(["A", "B"]);
  expect(resolved.forClass("A").fields).toMatchObject({
    designation: "DVR",
    following_information: [provider],
  });
  expect(resolved.forClass("B").fields).toMatchObject({
    designation: "DVR",
    following_information: [provider, assessor],
  });
});

test("a designation cannot bypass the subset stakeholder", async () => {
  const d = document();
  const { info, data } = d.FRR.ABC;
  info.subsets.DEF = declaration({}, "FedRAMP");
  const member = data.all.DEF["ABC-DEF-ONE"];
  Object.assign(member, { designation: "DVR" });
  expect((await check(d)).result.findings).toMatchObject([
    { code: "rule-audience", expected: ["FedRAMP"] },
  ]);
  member.affects = ["FedRAMP"];
  expect((await check(d)).result.findings).toMatchObject([
    {
      checkId: "schema.validate",
      recordId: "ABC-DEF-ONE",
      at: { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/designation" },
      expected: "omitted",
      actual: "DVR",
    },
  ]);
});

test("only compatible local declarations supply a profile and its audience", () => {
  const common = program("A");
  const incompatible = declaration({ Rev5: { Agency: ["C"] } }, "Agencies");
  const records = group(common, incompatible);
  expect(declarations(records)).toMatchObject([
    {
      code: "framework-mismatch",
      at: { pointer: "/FRR/ABC/info/20x/subsets/DEF/applicability/profiles" },
    },
  ]);
  const selected = membership(records.rules[0]!);
  expect(selected.classes).toEqual(["A"]);
  expect(selected.profiles).toMatchObject([{ type: "20x", classes: ["A"] }]);
  const alternate = group(incompatible, common);
  expect(audience(alternate)).toEqual([]);
  expect(membership(alternate.rules[0]!).profiles).toMatchObject([{ type: "20x", classes: ["A"] }]);
  expect(declarations(group(incompatible, undefined))[0]).toMatchObject({
    code: "uncovered-bucket",
    at: { pointer: parent + "/profiles" },
  });
});

test("inclusion is redundant only when all eligible type and path pairs already inherit it", () => {
  const d = document();
  const { info, data } = d.FRR.ABC;
  info.subsets.DEF = declaration({
    "20x": { Program: ["A", "B"] },
    Rev5: { Program: ["B"], Agency: ["C"] },
  });
  const member = data.all.DEF["ABC-DEF-ONE"];
  Object.assign(member, {
    varies_by_class: { a: { applicable: true }, b: { applicable: true }, c: { applicable: false } },
  });
  const records = index(d);
  expect(applicability(records)).toMatchObject([
    {
      code: "redundant-inclusion",
      at: { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/varies_by_class/a/applicable" },
    },
  ]);
  expect(membership(records.rules[0]!).profiles).toMatchObject([
    { type: "20x", path: "Program", classes: ["A", "B"] },
    { type: "Rev5", path: "Program", classes: ["B"] },
    { type: "Rev5", path: "Agency", classes: ["B"] },
  ]);
  const overrides = {
    ...rule,
    varies_by_class: { b: { applicable: true }, a: { applicable: false } },
  };
  const local = program("A", "C");
  expect(applicability(group(undefined, local, overrides))).toEqual([]);
  expect(applicability(group(subset, local, overrides))).toMatchObject([
    {
      code: "redundant-inclusion",
      at: { pointer: "/FRR/ABC/data/20x/DEF/ABC-DEF-ONE/varies_by_class/b/applicable" },
    },
  ]);
});

test("a Rev5 rule inherits no Class A from the same subset's 20x path", () => {
  const d = document();
  const { info, data } = d.FRR.ABC;
  info.subsets.DEF = declaration({
    "20x": { Program: ["A"] },
    Rev5: { Program: ["B"], Agency: ["C"] },
  });
  Reflect.deleteProperty(data, "all");
  for (const applicable of [true, false]) {
    const member = { ...rule, varies_by_class: { a: { applicable }, c: { applicable: false } } };
    Object.assign(data, { rev5: { DEF: { "ABC-DEF-ONE": member } } });
    const records = index(d);
    expect(membership(records.rules[0]!).profiles).toMatchObject([
      { type: "Rev5", path: "Program", classes: ["B"] },
    ]);
    expect(applicability(records)).toMatchObject([
      {
        code: "orphaned-override",
        actual: "A",
        expected: ["B", "C"],
        related: [{ pointer: parent + "/profiles" }],
      },
    ]);
  }
});

test("provider profiles must survive exclusions, other audiences may be independent", () => {
  for (const party of [
    "Providers",
    "Agency Providers",
    "Assessors",
    "Advisors",
    "Everyone",
    "Agencies",
    "FedRAMP",
  ]) {
    const affects = [party];
    const required = party === "Providers" || party === "Agency Providers";
    const records = group(declaration({}, party), undefined, { ...rule, affects });
    expect(applicability(records).map((f) => f.at.pointer)).toEqual(
      required ? [parent + "/profiles"] : [],
    );
    const excluded = group(declaration({ "20x": { Program: ["A"] } }, party), undefined, {
      ...rule,
      affects,
      varies_by_class: { a: { applicable: false } },
    });
    expect(applicability(excluded)).toHaveLength(required ? 1 : 0);
    const added = group(declaration({}, party), undefined, {
      ...rule,
      affects,
      varies_by_class: { b: { applicable: true } },
    });
    expect(applicability(added)[0]!.code).toBe("orphaned-override");
    expect(membership(added.rules[0]!).classes).toEqual([]);
  }
});

test("shared missing profiles are reported once with every rule", () => {
  const d = document();
  d.FRR.ABC.info.subsets.DEF = declaration({});
  Object.assign(d.FRR.ABC.data.all.DEF, { "ABC-DEF-TWO": { ...rule, name: "Alternate" } });
  const issues = applicability(index(d));
  expect(issues).toHaveLength(1);
  expect(issues[0]!.related!.map((l) => l.pointer)).toEqual([
    "/FRR/ABC/data/all/DEF/ABC-DEF-ONE",
    "/FRR/ABC/data/all/DEF/ABC-DEF-TWO",
  ]);
});

test("each rule that eliminates its last complete profile identifies the causal exclusion", () => {
  const member = { ...rule, varies_by_class: { c: { applicable: false } } };
  const data = {
    FRR: {
      ABC: {
        info: { subsets: { DEF: declaration({}) }, "20x": { subsets: { DEF: program("C") } } },
        data: { "20x": { DEF: { "ABC-DEF-ONE": member, "ABC-DEF-TWO": member } } },
      },
    },
  };
  expect(applicability(index(data)).map((f) => f.at.pointer)).toEqual([
    "/FRR/ABC/data/20x/DEF/ABC-DEF-ONE/varies_by_class/c/applicable",
    "/FRR/ABC/data/20x/DEF/ABC-DEF-TWO/varies_by_class/c/applicable",
  ]);
});

test("the rule audience must list the stakeholder exactly once", async () => {
  const d = document();
  d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].affects.push("Providers");
  expect((await check(d)).result.findings).toMatchObject([
    {
      checkId: "schema.validate",
      code: "uniqueItems",
      at: { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/affects" },
    },
  ]);
});

test("invalid classes cannot supply a profile or manufacture an obligation", async () => {
  const d = document();
  const r = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  const dims = d.FRR.ABC.info.subsets.DEF.applicability;
  dims.profiles = { "20x": { Program: ["G"] } };
  Reflect.deleteProperty(r, "force");
  Object.assign(r, { varies_by_class: { b: { force: "MUST" } } });
  expect((await check(d)).result.findings.map((f) => f.code)).toEqual(["enum"]);
  Object.assign(r, { varies_by_class: { a: { force: "MUST", applicable: true } } });
  const resolved = membership(index(d).rules[0]!);
  expect(resolved.classes).toEqual([]);
  expect(resolved.profiles).toEqual([]);
  dims.profiles = { "20x": { Program: ["G", "B"] } };
  expect(membership(index(d).rules[0]!).profiles.map((p) => p.classes)).toEqual([["B", "A"]]);
});

test("suggested declaration pointers escape process, bucket and subset names", () => {
  const data = index({ FRR: { "A/B": { data: { "20~x": { "D/E": {} } } } } });
  expect(declarations(data)[0]!.expected).toEqual([
    "/FRR/A~1B/info/subsets/D~1E",
    "/FRR/A~1B/info/20~0x/subsets/D~1E",
  ]);
});

test("overrides must apply through a covering declaration or explicit inclusion", () => {
  const a = program("A"),
    b = program("B");
  const check = (fields: object) =>
    applicability(group(a, b, { ...rule, varies_by_class: fields }));
  expect(check({ a: { force: "MAY" }, b: { notes: ["OK"] }, c: { applicable: true } })).toEqual([]);
  expect(check({ c: { notes: ["Dead."] }, d: { applicable: false } })).toMatchObject([
    { code: "orphaned-override", actual: "C", expected: ["A", "B"] },
    { code: "orphaned-override", actual: "D" },
  ]);
  for (const key of ["notes", "statement", "force", "timeframe_num", "effective_date"])
    expect(check({ b: { applicable: false, [key]: "ignored" } })).toMatchObject([
      { code: "excluded-override", actual: [key] },
    ]);
  const other = declaration({ Rev5: { Program: ["C"] } });
  expect(
    applicability(group(other, a, { ...rule, varies_by_class: { c: { force: "MAY" } } })),
  ).toMatchObject([{ code: "orphaned-override", actual: "C", expected: ["A"] }]);
});
