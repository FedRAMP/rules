import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import policy from "../data/order-config.json";
import { renderText, runRules } from "../src";
import { history } from "../src/checks/history";
import { layout } from "../src/checks/layout";
import { check, document, index, pretty, schema } from "./fixtures";

const updates = (...versions: string[]) =>
  versions.map((version) => ({ version, comment: "Retired XYZ-ABC-OLD." }));
const modern = updates(
  "12",
  "09",
  "2026.09.13.02",
  "2026.09.13.01",
  "2026.06.19.02-preview",
  "2026.06.19.01-preview",
);

test("one chronology check per record across collections, numeric then legacy dates and sequences", async () => {
  const d = document();
  d.info.version = "12";
  const entries = [
    d.FRD.data.all["FRD-ONE"],
    d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"],
    d.KSI.ABC.indicators["KSI-ABC-ONE"],
    d.CTL.AC["AC-01"],
  ];
  for (const entry of entries) Object.assign(entry, { updated: modern });
  expect((await check(d)).result.findings).toEqual([]);
  for (const entry of entries) Object.assign(entry, { updated: modern.toReversed() });
  const result = (await check(d)).result;
  expect(result.findings.map((f) => f.at.pointer)).toEqual([
    "/CTL/AC/AC-01/updated",
    "/FRD/data/all/FRD-ONE/updated",
    "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/updated",
    "/KSI/ABC/indicators/KSI-ABC-ONE/updated",
  ]);
  for (const f of result.findings)
    expect(f).toMatchObject({ code: "history-order", expected: modern.map((e) => e.version) });
});

test("report repeated entries together without losing ties and flag unranked legacy versions", async () => {
  const d = document();
  d.info.version = "12";
  const entry = d.FRD.data.all["FRD-ONE"];
  entry.updated = updates("11", "11", "11", "03");
  const stored = index(d);
  const before = JSON.stringify(stored.source.value);
  const issues = history(stored);
  expect(issues).toMatchObject([
    {
      code: "duplicate-version",
      actual: "11",
      at: { pointer: "/FRD/data/all/FRD-ONE/updated/0/version" },
    },
  ]);
  expect(issues[0]?.related?.map((f) => f.pointer)).toEqual([
    "/FRD/data/all/FRD-ONE/updated/1/version",
    "/FRD/data/all/FRD-ONE/updated/2/version",
  ]);
  expect(JSON.stringify(stored.source.value)).toBe(before);
  entry.updated = updates("2026.0.1.1-wip-preview", "11");
  expect((await check(d)).result.findings).toMatchObject([
    { code: "unorderable-version", actual: "2026.0.1.1-wip-preview" },
  ]);
  entry.updated = updates("not-a-version");
  expect((await check(d)).result.findings).toMatchObject([
    { checkId: "schema.validate", code: "anyOf" },
  ]);
});

test("property order follows supplied references through maps, arrays, patterns and allOf", () => {
  const contract = {
    properties: {
      z: {},
      a: { additionalProperties: { items: { $ref: "#/$defs/link" } } },
      raw: { patternProperties: { X$: { allOf: [{ $ref: "#/$defs/rank" }] } } },
    },
    $defs: { link: { $ref: "#/$defs/rank" }, rank: { properties: { second: {}, first: {} } } },
  };
  const verify = layout(contract, policy);
  const ordered = { second: 2, first: 1 };
  const wrong = { first: 1, second: 2 };
  expect(verify(index({ z: 1, a: { "/~": [ordered] }, raw: { AX: ordered } }).source)).toEqual([]);
  const result = verify(index({ a: { "/~": [wrong] }, z: 1, raw: { AX: wrong } }).source);
  expect(result.map((f) => [f.at.pointer, f.expected])).toEqual([
    ["", ["z", "a", "raw"]],
    ["/a/~1~0/0", ["second", "first"]],
    ["/raw/AX", ["second", "first"]],
  ]);
  const applicability = {
    profiles: { "20x": { Program: ["A"] } },
    stakeholder: "Providers",
  };
  const subset = { name: "Test", applicability, description: "Test" };
  const order = ["stakeholder", "profiles"];
  expect(schema.$defs.frr_subset_applicability.required).toEqual(order);
  expect(Object.keys(schema.$defs.frr_subset_applicability.properties)).toEqual(order);
  expect(
    layout(
      schema,
      policy,
    )(index({ FRR: { ABC: { info: { "20x": { subsets: { ABX: subset } } } } } }).source).map(
      (i) => i.at.pointer,
    ),
  ).toEqual(["/FRR/ABC/info/20x/subsets/ABX", "/FRR/ABC/info/20x/subsets/ABX/applicability"]);
});

test("alphabetical policy covers definition, process, theme, declaration, data and full rule ID maps", () => {
  const groups = {
    FRP: { "ZZZ-FRP-ZZZ": { force: "MUST" }, "ZZZ-FRP-AAA": { force: "MAY" } },
    CSO: {},
  };
  const subsets = { FRP: {}, CSO: {} };
  const definitions = {
    "FRD-ZZZ": { term: "Alpha", alts: ["z", "a"] },
    "FRD-AAA": { term: "Zulu" },
  };
  const d = {
    FRD: { data: { all: definitions, rev5: definitions } },
    FRR: {
      ZZZ: { info: { subsets, rev5: { subsets } }, data: { all: groups, rev5: groups } },
      AAA: {},
    },
    KSI: { ZZZ: {}, AAA: {} },
  };
  const source = index(d).source;
  const snapshot = JSON.stringify(source.value);
  const verify = layout(schema, policy);
  const issues = verify(source);
  expect(issues.map((i) => i.at.pointer)).toEqual([
    "/FRD/data/all",
    "/FRD/data/rev5",
    "/FRR",
    "/FRR/ZZZ/info/subsets",
    "/FRR/ZZZ/info/rev5/subsets",
    "/FRR/ZZZ/data/all",
    "/FRR/ZZZ/data/all/FRP",
    "/FRR/ZZZ/data/rev5",
    "/FRR/ZZZ/data/rev5/FRP",
    "/KSI",
  ]);
  expect(issues[0]?.expected).toEqual(["FRD-AAA", "FRD-ZZZ"]);
  expect(issues[6]?.expected).toEqual(["ZZZ-FRP-AAA", "ZZZ-FRP-ZZZ"]);
  expect(JSON.stringify(source.value)).toBe(snapshot);
  expect(
    verify(
      index({
        FRD: {
          data: { all: { "FRD-AAA": definitions["FRD-AAA"], "FRD-ZZZ": definitions["FRD-ZZZ"] } },
        },
      }).source,
    ),
  ).toEqual([]);
});

test("only source formatting warns, original text stays unchanged and policy failures are explicit", async () => {
  const dir = mkdtempSync(join(tmpdir(), "validation-layout-"));
  try {
    const config = join(dir, "config");
    const original = JSON.stringify(document());
    const path = join(dir, "source");
    const write = (file: string, text: string) => writeFileSync(join(dir, file), text);
    write("contract", JSON.stringify(schema));
    write("source", original);
    write("policy", JSON.stringify(policy));
    write(
      "config",
      JSON.stringify({
        schema: "contract",
        ordering: "policy",
        sources: [{ id: "main", role: "consolidated", path: "source" }],
      }),
    );
    const report = await runRules(config);
    expect(report.result.status).toBe(0);
    expect(report.result.findings).toMatchObject([
      { severity: "warning", code: "formatting", at: { sourceId: "main", pointer: "" } },
    ]);
    expect(renderText(report)).toContain("Warnings (1)");
    expect(await Bun.file(path).text()).toBe(original);
    write("source", await pretty(document()));
    expect((await runRules(config)).result.findings).toEqual([]);
    write("policy", JSON.stringify({ alphabetical: ["FRR.*.info.subsets", "info.meta"] }));
    expect((await runRules(config)).result.findings).toMatchObject([
      { code: "id-order", at: { pointer: "/info/meta" } },
    ]);
    for (const bad of ["{", "{}", '{"alphabetical":["*..*"]}']) {
      write("policy", bad);
      const { result } = await runRules(config);
      expect(result.status).toBe(2);
      expect(result.inputs.at(-1)?.unavailable.map((u) => u.checkId)).toEqual(["fedramp.layout"]);
      expect(result.failures[0]?.at.sourceId).toBe("ordering");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("unknown chronology cannot hide an independent inversion of known versions", async () => {
  const d = document();
  d.info.version = "12";
  for (const [unknown, code] of [
    ["2026.0.1.1-wip-preview", "unorderable-version"],
    ["oops", "anyOf"],
  ] as const) {
    d.FRD.data.all["FRD-ONE"].updated = updates("01", unknown, "11");
    expect((await check(d)).result.findings).toMatchObject([
      { code: "history-order", actual: ["01", "11"], expected: ["11", "01"] },
      { code },
    ]);
  }
});

test("history compares every numeric version with its own source and leaves dated entries alone", async () => {
  const base = document(),
    pilot = document(true);
  base.info.version = "10";
  const history = updates("10", "09", "01", "2026.09.13.02");
  base.FRD.data.all["FRD-ONE"].updated = pilot.FRD.data.all["FRD-ONE"].updated = history;
  const { result } = await check(base, pilot);
  expect(result.findings).toMatchObject(
    ["10", "09"].map((actual, i) => ({
      code: "future-version",
      actual,
      recordId: "FRD-ONE",
      at: { sourceId: "extra", pointer: "/FRD/data/all/FRD-ONE/updated/" + i + "/version" },
      related: [{ sourceId: "extra", pointer: "/info/version" }],
    })),
  );
});
