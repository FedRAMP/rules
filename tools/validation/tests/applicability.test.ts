import { expect, test } from "bun:test";
import { renderText } from "../src";
import { subsetIdentity, declarations } from "../src/checks/subsets";
import { audience, applicability } from "../src/checks/applicability";
import { membership } from "../src/fedramp/applicability";
import { index, check, document, subset, applicability as defaults, rule } from "./fixtures";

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

function declaration(overrides: Partial<typeof defaults> = {}) {
  return { ...subset, applicability: { ...defaults, ...overrides } };
}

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
  second.info.short_name = "XYZ";
  second.info.subsets.DEF.name = "Another";
  second.info.subsets.DEF.description = "Different";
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
  const pilot = document();
  const section = pilot.FRR.ABC;
  Reflect.deleteProperty(section.info, "subsets");
  Object.assign(section.info, { rev5: { subsets: { DEF: declaration({ types: ["Rev5"] }) } } });
  Object.assign(pilot.FRR, {
    XYZ: { info: { ...base.FRR.ABC.info, short_name: "XYZ" }, data: {} },
  });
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
  const warning = await check(unused);
  expect(warning.result.status).toBe(0);
  expect(warning.result.findings[0]!.severity).toBe("warning");
  expect(renderText(warning)).toContain("unused-subset");
});

test("X-suffix type and path restrictions use the supplied schema", async () => {
  const data = document();
  const section = data.FRR.ABC;
  Reflect.deleteProperty(section.info, "subsets");
  Object.assign(section.info, { "20x": { subsets: { DEX: subset } } });
  Reflect.deleteProperty(section.data, "all");
  Object.assign(section.data, { "20x": { DEX: { "ABC-DEX-ONE": rule } } });
  expect((await check(data)).result.status).toBe(0);
  for (const [field, value] of [
    ["paths", ["Agency"]],
    ["types", ["Rev5"]],
  ] as const) {
    Object.assign(section.info, { "20x": { subsets: { DEX: declaration({ [field]: value }) } } });
    const { result } = await check(data);
    expect(result.findings).toHaveLength(1);
    expect(result.findings).toMatchObject([
      {
        checkId: "schema.validate",
        code: "const",
        at: { pointer: `/FRR/ABC/info/20x/subsets/DEX/applicability/${field}` },
      },
    ]);
  }
});

test("a missing declaration property is distinct from an empty list", async () => {
  const data = document();
  const dims = data.FRR.ABC.info.subsets.DEF.applicability;
  Reflect.deleteProperty(dims, "types");
  dims.paths = [];
  const { result } = await check(data);
  const parent = "/FRR/ABC/info/subsets/DEF/applicability";
  expect(result.findings.map((f) => [f.code, f.at.pointer])).toEqual([
    ["required", parent],
    ["incomplete-applicability", parent + "/paths"],
  ]);
});

test("mixed stakeholders and disagreement are errors at the responsible declaration or member", () => {
  expect(audience(group(subset, subset))).toEqual([]);
  const mixed = group(declaration({ affects: ["Agencies", "Providers"] }), undefined);
  expect(audience(mixed)[0]).toMatchObject({
    code: "mixed-audience",
    related: [{ pointer: "/FRR/ABC/data/20x/DEF/ABC-DEF-ONE/affects" }],
  });
  expect(membership(mixed.rules[0]!).profiles).toEqual([]);
  for (const affects of [["Agencies"], ["Providers", "Agencies"]]) {
    const records = group(subset, undefined, { ...rule, affects });
    expect(audience(records)[0]!.code).toBe("rule-audience");
    expect(membership(records.rules[0]!).profiles).toEqual([]);
  }
});

test("missing and empty audiences retain member evidence on one structural error", async () => {
  for (const missing of [false, true]) {
    const d = document();
    const app = d.FRR.ABC.info.subsets.DEF.applicability;
    if (missing) Reflect.deleteProperty(app, "affects");
    else app.affects = [];
    const report = await check(d);
    expect(report.result.findings).toMatchObject([
      {
        checkId: "schema.validate",
        code: missing ? "required" : "minItems",
        at: { pointer: "/FRR/ABC/info/subsets/DEF/applicability" + (missing ? "" : "/affects") },
        related: [{ pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/affects" }],
      },
    ]);
    expect(renderText(report)).toContain("Providers");
    expect(renderText(report)).toContain("separate subsets");
  }
});

test("only compatible local declarations supply a profile and its audience", () => {
  const common = declaration({ classes: ["A"] });
  const incompatible = declaration({ types: ["Rev5"], classes: ["C"] });
  const records = group(common, incompatible);
  expect(declarations(records).map((f) => f.code)).toEqual(["framework-mismatch"]);
  const selected = membership(records.rules[0]!);
  expect(selected.classes).toEqual(["A"]);
  expect(selected.profiles).toMatchObject([{ types: ["20x"], classes: ["A"] }]);
  const alternate = group(declaration({ types: ["Rev5"], affects: ["Agencies"] }), common);
  expect(audience(alternate)).toEqual([]);
  expect(membership(alternate.rules[0]!).profiles).toMatchObject([
    { types: ["20x"], classes: ["A"] },
  ]);
  expect(declarations(group(incompatible, undefined)).map((f) => f.code)).toContain(
    "uncovered-bucket",
  );
});

test("type, path and class cannot be pooled and a meaningful explicit addition is retained", () => {
  const partial = group(declaration({ paths: [] }), declaration({ classes: [] }));
  expect(membership(partial.rules[0]!).profiles).toEqual([]);
  expect(applicability(partial)[0]!.code).toBe("incomplete-applicability");
  const overrides = {
    ...rule,
    varies_by_class: { b: { applicable: true }, a: { applicable: false } },
  };
  const local = declaration({ classes: ["A", "C"] });
  for (const types of [[], ["20x"]]) {
    const records = group(
      declaration({ types, paths: ["Agency"], classes: ["B"] }),
      local,
      overrides,
    );
    expect(applicability(records)).toEqual([]);
    const { profiles } = membership(records.rules[0]!);
    expect(profiles.at(-1)).toMatchObject({
      types: ["20x"],
      paths: ["Program"],
      classes: ["C", "B"],
    });
  }
  const redundant = group(subset, local, overrides);
  expect(applicability(redundant)).toMatchObject([
    {
      code: "redundant-inclusion",
      at: { pointer: "/FRR/ABC/data/20x/DEF/ABC-DEF-ONE/varies_by_class/b/applicable" },
    },
  ]);
});

test("provider dimensions must survive exclusions, other audiences may be class-independent", () => {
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
    for (const field of ["types", "paths", "classes"]) {
      const records = group(declaration({ affects, [field]: [] }), undefined, { ...rule, affects });
      expect(applicability(records).map((f) => f.at.pointer)).toEqual(
        required ? [`/FRR/ABC/info/subsets/DEF/applicability/${field}`] : [],
      );
    }
    const excluded = group(declaration({ affects, classes: ["A"] }), undefined, {
      ...rule,
      affects,
      varies_by_class: { a: { applicable: false } },
    });
    expect(applicability(excluded)).toHaveLength(required ? 1 : 0);
    const added = group(declaration({ affects, classes: [] }), undefined, {
      ...rule,
      affects,
      varies_by_class: { b: { applicable: true } },
    });
    expect(applicability(added)).toEqual([]);
    expect(membership(added.rules[0]!).classes).toEqual(["B"]);
  }
});

test("shared missing dimensions are counted once without unrelated exclusions", () => {
  const d = document();
  d.FRR.ABC.info.subsets.DEF.applicability.paths = [];
  Object.assign(d.FRR.ABC.data.all.DEF, {
    "ABC-DEF-TWO": { ...rule, name: "Alternate", varies_by_class: { b: { applicable: false } } },
  });
  const issues = applicability(index(d));
  expect(issues).toHaveLength(1);
  expect(issues[0]!.related!.map((l) => l.pointer)).toEqual([
    "/FRR/ABC/data/all/DEF/ABC-DEF-ONE",
    "/FRR/ABC/data/all/DEF/ABC-DEF-TWO",
  ]);
});

test("each rule that eliminates its last complete profile identifies the causal exclusion", () => {
  const common = declaration({ classes: ["B"], paths: [] });
  const local = declaration({ classes: ["C"] });
  const member = { ...rule, varies_by_class: { c: { applicable: false } } };
  const data = {
    FRR: {
      ABC: {
        info: { subsets: { DEF: common }, "20x": { subsets: { DEF: local } } },
        data: { "20x": { DEF: { "ABC-DEF-ONE": member, "ABC-DEF-TWO": member } } },
      },
    },
  };
  expect(applicability(index(data)).map((f) => f.at.pointer)).toEqual([
    "/FRR/ABC/data/20x/DEF/ABC-DEF-ONE/varies_by_class/c/applicable",
    "/FRR/ABC/data/20x/DEF/ABC-DEF-TWO/varies_by_class/c/applicable",
  ]);
});

test("repeated stakeholders are one schema defect per list, never a mixed audience", async () => {
  const d = document();
  d.FRR.ABC.info.subsets.DEF.applicability.affects.push("Providers");
  d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].affects.push("Providers");
  const { result } = await check(d);
  expect(result.findings.map((f) => f.code)).toEqual(["uniqueItems", "uniqueItems"]);
});

test("invalid classes cannot supply a profile or manufacture an obligation", async () => {
  const d = document();
  const r = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  const dims = d.FRR.ABC.info.subsets.DEF.applicability;
  dims.classes = ["ZZ"];
  Reflect.deleteProperty(r, "force");
  Object.assign(r, { varies_by_class: { b: { force: "MUST" } } });
  expect((await check(d)).result.findings.map((f) => f.code)).toEqual(["enum"]);
  Object.assign(r, { varies_by_class: { a: { force: "MUST", applicable: true } } });
  const resolved = membership(index(d).rules[0]!);
  expect(resolved.classes).toEqual(["A"]);
  expect(resolved.profiles).toEqual([]);
  dims.classes = ["ZZ", "B"];
  expect(membership(index(d).rules[0]!).profiles.map((p) => p.classes)).toEqual([["B", "A"]]);
  dims.classes = ["G"];
  const { result } = await check(d);
  expect(result.findings).toMatchObject([{ code: "missing-content", actual: { class: "G" } }]);
  expect(result.findings[0]!.correction).not.toContain("override");
});

test("suggested declaration pointers escape process, bucket and subset names", () => {
  const data = index({ FRR: { "A/B": { data: { "20~x": { "D/E": {} } } } } });
  expect(declarations(data)[0]!.expected).toEqual([
    "/FRR/A~1B/info/subsets/D~1E",
    "/FRR/A~1B/info/20~0x/subsets/D~1E",
  ]);
});
