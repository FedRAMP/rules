import { afterEach, beforeEach, expect, test } from "bun:test";
import { linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { renderText, runRules } from "../src/index";
import { parse, object } from "../src/core/json";
import { run, type SourceCheck } from "../src/core/runner";
import { openRules } from "../src/suites/rules";

import { document, rev5, pretty } from "./fixtures";
import { schemaPath } from "./project";
const { $defs } = await Bun.file(schemaPath).json();
let dir: string;
let file: string;
const base = { id: "main", role: "consolidated", path: "input" };
const overlay = { id: "extra", role: "overlay", base: "main", path: "pilot" };
const config = { schema: "contract", sources: [overlay, base] };

async function write(path: string, value: unknown) {
  if (path === "contract" && object(value)) value = { ...value, $defs };
  writeFileSync(
    join(dir, path),
    typeof value === "string" || value instanceof Uint8Array ? value : await pretty(value),
  );
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "rules-validation-"));
  file = join(dir, "config");
  await write("config", config);
  await write("contract", { type: "object" });
  await write("input", rev5());
  await write("pilot", {});
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function cli(format?: "json" | "text" | "both") {
  return Bun.spawnSync([
    process.execPath,
    resolve(import.meta.dir, "../src/cli.ts"),
    "rules",
    "--config",
    file,
    ...(format ? ["--format", format] : []),
  ]);
}

const member = { statement: "MUST act.", force: "MUST", affects: ["FedRAMP"] };

test("dual output preserves the exact structured and human reports and process status", async () => {
  for (const [status, data] of [
    [0, rev5()],
    [1, { ...rev5(), typo: "two  spaces" }],
    [2, "{"],
  ] as const) {
    await write("input", data);
    const p = cli("both");
    const report = await runRules(file);
    expect(p.exitCode).toBe(status);
    expect(JSON.parse(p.stdout.toString())).toEqual(report.result);
    const text = p.stderr.toString().trimEnd();
    if (status === 0) {
      expect(text).toMatch(
        /^Rules validation passed · 2 sources · 0 errors · 0 warnings · (\d+ ms|\d+\.\d{2} s)\n/,
      );
      const total = report.result.selected.length;
      expect(text.match(new RegExp(`${total}/${total} checks`, "g"))).toHaveLength(2);
      expect(text).toContain("input");
      expect(text).toContain("pilot");
    } else expect(text).toBe(renderText(report));
  }
});

test("one blank field retains all schema constraints in the grouped result", async () => {
  await write("contract", {
    type: "object",
    properties: { version: { type: "string", minLength: 2, pattern: "^[0-9]{2}$" } },
  });
  await write("pilot", { version: "" });
  const report = await runRules(file);
  expect(report.result.status).toBe(1);
  expect(report.result.findings).toHaveLength(1);
  const [blank] = report.result.findings;
  expect(blank!.code).toBe("blank-string");
  expect(blank!.schemaErrors?.map((issue) => issue.code)).toEqual(["minLength", "pattern"]);
  for (const issue of blank!.schemaErrors!) {
    expect(issue.checkId).toBe("schema.validate");
    expect(issue.at).toEqual(blank!.at);
  }
  expect(renderText(report)).toContain("^[0-9]{2}$");
});

test("rejected property names show every key and the allowed alternatives in both files", async () => {
  const propertyNames = { anyOf: [{ enum: ["first"] }, { enum: ["second"] }] };
  await write("contract", {
    type: "object",
    properties: { example: { type: "object", propertyNames } },
  });
  const example = { third: 1, fourth: 2 };
  await write("input", { ...rev5(), example });
  await write("pilot", { example });
  const p = cli("text");
  expect(p.exitCode).toBe(1);
  const output = p.stderr.toString();
  for (const part of ["input", "pilot", "first", "second"]) expect(output).toContain(part);
  for (const key of Object.keys(example)) expect(output.split("/example/" + key)).toHaveLength(3);
});
const misplaced = {
  CTL: rev5().CTL,
  FRR: {
    ABC: {
      info: {
        subsets: {
          DEF: {
            applicability: {
              stakeholder: "FedRAMP",
              profiles: {},
            },
          },
        },
      },
      data: { all: { DEF: { "XYZ-QRS-T12": member } } },
    },
    ...rev5().FRR,
  },
};

test("the default summary counts only configured rule sources and leaves stdout empty", async () => {
  await write("config", { ...config, sources: [base] });
  await write("pilot", "{");
  const report = await runRules(file);
  expect(report.result.inputs.map((i) => i.sourceId)).toEqual([
    "config",
    "schema",
    "ordering",
    "main",
  ]);
  expect(report.result.status).toBe(0);
  expect(renderText(report)).toBe("");
  const p = cli();
  expect(p.exitCode).toBe(0);
  expect(p.stdout.length).toBe(0);
  const text = p.stderr.toString();
  expect(text).toContain("Rules validation passed · 1 source ·");
  expect(text).toContain("input");
  expect(text).not.toContain("pilot");
  expect(text).toContain("Checked JSON, schema");
  expect(text).not.toContain("\x1b");
});

test("sibling JSON discovery keeps explicit IDs, independent scopes and stable order", async () => {
  mkdirSync(join(dir, "data"));
  mkdirSync(join(dir, "data/nested.json"));
  await write("data/nested.json/ignored.json", "{");
  await write("data/ignored.txt", "{");
  await write("data/base.json", document());
  await write("data/pilot.json", document(true));
  await write("data/z.json", document(true));
  const draft = document(true);
  draft.FRD.data.all["FRD-ONE"].definition = "See ABC-DEF-ONE (Delivery).";
  Reflect.deleteProperty(draft.FRR, "ABC");
  await write("data/draft.json", draft);
  const settings = {
    schema: schemaPath,
    sources: [
      { ...overlay, path: "data/pilot.json" },
      { ...base, path: "data/base.json" },
    ],
  };
  await write("config", settings);
  expect((await runRules(file)).result.inputs.slice(3).map((i) => i.sourceId)).toEqual([
    "main",
    "extra",
  ]);
  await write("config", { ...settings, discoverOverlays: "main" });
  const { result } = await runRules(file);
  expect(result.status).toBe(0);
  expect(result.inputs.slice(3).map((i) => i.sourceId)).toEqual([
    "main",
    "extra",
    "draft.json",
    "z.json",
  ]);
  for (const input of result.inputs.slice(4)) {
    expect(input).toMatchObject({ role: "overlay", base: "main", reads: 1, parses: 1 });
    expect(input.completed).toEqual(result.selected);
  }
  // A sibling overlay cannot supply a missing citation target.
  const main = document();
  Reflect.deleteProperty(main.FRR, "ABC");
  await write("data/base.json", main);
  expect((await runRules(file)).result.findings).toMatchObject([
    { at: { sourceId: "draft.json" }, code: "unknown-citation" },
  ]);
});

test("malformed and mislabeled discoveries are reported but never enter release inputs", async () => {
  await write("config", { ...config, discoverOverlays: "main" });
  await write("bad.json", "{");
  await write("wrong.json", document());
  const { result } = await runRules(file);
  expect(result.status).toBe(2);
  expect(result.findings.map((f) => [f.at.sourceId, f.code])).toEqual([
    ["bad.json", "syntax"],
    ["wrong.json", "source-overlay"],
  ]);
  const release = await openRules(file, true);
  expect(release.result.status).toBe(0);
  expect([...release.session!.sources.keys()]).toEqual(["main"]);
});

test("discovery rejects an unavailable directory, duplicate file or conflicting source ID", async () => {
  const settings = { ...config, discoverOverlays: "main" };
  await write("config", { ...settings, sources: [{ ...base, path: "absent/input" }] });
  expect((await runRules(file)).result.failures[0]?.message).toContain("Cannot list overlays");
  await write("config", { ...settings, sources: [base, { ...overlay, id: "new.json" }] });
  await write("new.json", {});
  expect((await runRules(file)).result.failures[0]?.message).toContain("Duplicate input id");
  await write("config", settings);
  linkSync(join(dir, "input"), join(dir, "alias.json"));
  expect((await runRules(file)).result.failures[0]?.message).toContain("different files");
});

test("reject ambiguous identities, invalid base links and unregistered check selections", async () => {
  for (const value of [
    { ...config, sources: [base, base] },
    { ...config, sources: [base, { ...overlay, base: overlay.id }] },
    { ...config, sources: [overlay] },
    { ...config, sources: [{ ...base, base: base.id }] },
    { ...config, sources: [{ ...base, checks: ["missing"] }] },
    { ...config, checks: ["missing"] },
    { ...config, discoverOverlays: "extra" },
    { ...config, discoverOverlays: true },
    { ...config, sources: [] },
  ]) {
    await write("config", value);
    const { result } = await runRules(file);
    expect(result.status).toBe(2);
    expect(result.failures[0]!.at.sourceId).toBe("config");
    expect(result.failures[0]!.correction).toBeTruthy();
  }
});

test("the same file cannot silently stand in for two configured inputs", async () => {
  linkSync(join(dir, "input"), join(dir, "alias"));
  for (const path of ["input", "./dir/../input", "alias"]) {
    await write("config", { ...config, sources: [base, { ...overlay, path }] });
    const { result } = await runRules(file);
    expect(result.status).toBe(2);
    expect(result.failures[0]!.at.pointer).toBe("/sources/1/path");
    expect(result.failures[0]!.message).toContain("main and extra");
    expect(result.inputs.map((input) => input.sourceId)).toEqual(["config"]);
  }
});

test("escaped duplicate keys retain both key locations, including within arrays and repeated parents", async () => {
  await write(
    "pilot",
    '{\r\n  "a/b~": [{"x":1, "\\u0078":2, "x":3}],\r\n  "a/b~": [{"x":4, "x":5}]\r\n}',
  );
  const { result } = await runRules(file);
  expect(result.status).toBe(2);
  expect(result.findings).toHaveLength(4);
  const nested = result.findings.filter((f) => f.at.pointer === "/a~1b~0/0/x");
  expect(nested.map((f) => [f.at.line, f.at.column, f.related?.[0]?.column])).toEqual([
    [2, 20, 13],
    [2, 32, 13],
    [3, 20, 13],
  ]);
  expect(result.inputs.at(-1)!.completed).toEqual(["json.parse", "json.duplicate-key"]);
  const p = cli("text");
  expect(p.exitCode).toBe(2);
  for (const part of ["Errors (4)", "pilot", "/a~1b~0/0/x", "2:20", "2:13", "Merge"]) {
    expect(p.stderr.toString()).toContain(part);
  }
});

test("invalid overlay syntax preserves prior duplicate evidence and completed base diagnostics", async () => {
  await write("input", misplaced);
  await write("pilot", '{"x":1,"x":2,}');
  const { result } = await runRules(file);
  expect(result.status).toBe(2);
  expect(result.inputs.map((i) => i.sourceId)).toEqual([
    "config",
    "schema",
    "ordering",
    "main",
    "extra",
  ]);
  expect(result.inputs.at(-2)!.completed).toEqual(result.selected);
  expect(result.inputs.at(-1)!.completed).toEqual(["json.parse"]);
  expect(result.findings.map((f) => f.code)).toEqual(["syntax", "duplicate-key", "misplaced-rule"]);
  expect(result.findings.at(-1)).toMatchObject({
    at: { sourceId: "main", pointer: "/FRR/ABC/data/all/DEF/XYZ-QRS-T12" },
    expected: { process: "ABC", subset: "DEF" },
    actual: { process: "XYZ", subset: "QRS" },
  });
  expect(result.findings.at(-1)!.related).toBeUndefined();
});

test("an unavailable base leaves all local overlay checks and tool failures visible", async () => {
  await write("config", { ...config, sources: [overlay, { ...base, path: "missing" }] });
  await write("pilot", misplaced);
  const { result } = await runRules(file);
  expect(result.inputs.at(-2)).toMatchObject({ reads: 1, parses: 0, completed: [] });
  const incomplete = ["fedramp.glossary", "fedramp.citations"];
  expect(result.inputs.at(-1)!.completed).toEqual(
    result.selected.filter((id) => !incomplete.includes(id)),
  );
  expect(result.inputs.at(-1)!.unavailable.map((u) => u.checkId)).toEqual(incomplete);
  expect(result.failures.map((f) => f.message).join(" ")).toContain("unverified");
  expect(result.findings.map((f) => [f.at.sourceId, f.code])).toEqual([
    ["extra", "misplaced-rule"],
  ]);
  const p = cli("json");
  expect(p.exitCode).toBe(2);
  expect(JSON.parse(p.stdout.toString())).toEqual(result);
  expect(p.stdout.toString()).not.toContain(dir);
});

test("an occupied target requires a separate stored rule in this file", async () => {
  const occupied = { "ABC-DEF-T12": { ...member, updated: [{ comment: "XYZ-QRS-T12" }] } };
  const copy = structuredClone(misplaced);
  Object.assign(copy.FRR.ABC.data, { rev5: { DEF: occupied } });
  await write("input", copy);
  await write("pilot", misplaced);
  const { result } = await runRules(file);
  expect(result.status).toBe(1);
  expect(result.findings.map((f) => f.code)).toEqual(["misplaced-rule", "occupied-target"]);
  expect(result.findings[1]!.related).toMatchObject([
    { sourceId: "main", pointer: "/FRR/ABC/data/rev5/DEF/ABC-DEF-T12" },
  ]);
});

test("duplicate, unusable and uncompilable schemas never disable independent placement", async () => {
  await write("input", misplaced);
  for (const [schema, attempts] of [
    ['{"type":"object","type":"array"}', 0],
    ["[]", 0],
    ['{"unrecognizedKeyword":1}', 1],
  ] as const) {
    await write("contract", schema);
    const { result } = await runRules(file);
    expect(result.status).toBe(2);
    expect(result.schemaCompiles).toBe(attempts);
    expect(result.inputs.at(-2)!.unavailable.map((i) => i.checkId)).toEqual([
      "schema.validate",
      "fedramp.content-dependencies",
      "fedramp.force",
      "fedramp.class-mentions",
      "fedramp.citations",
      "fedramp.rev5-controls",
      ...(schema.includes("unrecognizedKeyword") ? [] : ["fedramp.layout"]),
    ]);
    expect(result.findings.some((f) => f.code === "misplaced-rule")).toBe(true);
    if (schema.includes('"type"')) {
      const duplicate = result.findings.find((f) => f.code === "duplicate-key")!;
      expect(duplicate.at).toEqual({ sourceId: "schema", pointer: "/type", line: 1, column: 18 });
      expect(duplicate.related?.[0]?.column).toBe(2);
    }
  }
});

test("schema errors retain file, key, missing field, date and correction in the CLI", async () => {
  await write("contract", {
    type: "object",
    required: ["title", "date"],
    additionalProperties: false,
    properties: {
      date: { type: "string", format: "date" },
      title: { type: "string" },
      FRR: {},
      CTL: {},
    },
  });
  await write("input", { date: "2025-02-29", "a/b": true, ...rev5() });
  await write("pilot", { date: "2024-02-29", title: "Valid" });
  const report = await runRules(file);
  expect(report.result.status).toBe(1);
  expect(report.result.findings.map((f) => [f.code, f.at.pointer])).toEqual([
    ["required", ""],
    ["additionalProperties", "/a~1b"],
    ["format", "/date"],
  ]);
  const p = cli("text");
  expect(p.exitCode).toBe(1);
  expect(p.stderr.toString().trim()).toBe(renderText(report));
  for (const evidence of [
    "input",
    "(root)",
    'Add "title"',
    "/a~1b",
    "2025-02-29",
    "/date",
    "2:11",
  ]) {
    expect(p.stderr.toString()).toContain(evidence);
  }
});

test("schema comparisons see ordinary JSON objects and rejected scalar alternatives retain the value", async () => {
  await write("contract", {
    type: "object",
    properties: {
      list: { type: "array", uniqueItems: true },
      kind: { anyOf: [{ enum: ["a", "b"] }, { const: "c" }] },
    },
  });
  await write("input", { ...rev5(), list: [{ id: "a" }, { id: "a" }], kind: "outside" });
  const { result } = await runRules(file);
  expect(result.status).toBe(1);
  expect(result.findings.map((f) => f.code)).toEqual(["anyOf", "uniqueItems"]);
  expect(result.findings[0]!.actual).toBe("outside");
});

test("Ajv alternatives form one diagnostic, alongside independent missing fields and placement", async () => {
  let contract: unknown = {
    type: "object",
    properties: { name: {}, text: {}, mode: {}, variants: {} },
    required: ["name"],
    anyOf: [
      { properties: { text: {}, mode: {} }, required: ["text", "mode"] },
      { properties: { variants: {} }, required: ["variants"] },
    ],
  };
  for (const key of ["XYZ-QRS-T12", "DEF", "all", "data", "ABC", "FRR"]) {
    contract = { type: "object", properties: { [key]: contract } };
  }
  await write("contract", contract);
  await write("input", misplaced);
  const { result } = await runRules(file);
  expect(result.status).toBe(1);
  expect(result.findings.map((f) => f.code)).toEqual(["misplaced-rule", "anyOf", "required"]);
  expect(result.findings[1]!.expected).toEqual(["/text and /mode", "/variants"]);
  expect(result.findings[2]).toMatchObject({
    recordId: "XYZ-QRS-T12",
    expected: "name",
    actual: "missing",
  });
});

test("bad bytes and overflowing numbers cannot turn into a different JSON value on the CLI", async () => {
  await write("input", new Uint8Array([255]));
  await write("pilot", '{"n":1e9999}');
  const { result } = await runRules(file);
  expect(result.findings[0]).toMatchObject({
    code: "number-range",
    actual: "1e9999",
    at: { pointer: "/n", column: 6 },
  });
  expect(result.findings[1]!.code).toBe("invalid-utf8");
  expect(result.inputs.at(-2)!.completed).toEqual(["json.parse"]);
  expect(JSON.parse(cli("json").stdout.toString())).toEqual(result);
});

test("strict grammar, literal keys and immutable snapshots", () => {
  const read = (text: string) => parse("test", new TextEncoder().encode(text));
  for (const invalid of [
    "",
    "01",
    "1.",
    "1e",
    "/*x*/{}",
    "[1,]",
    '{"a":1,}',
    "{a:1}",
    '"\\x41"',
    '"\n"',
    "true false",
    "[+2]",
  ]) {
    expect(read(invalid).errors[0]?.code).toBe("syntax");
  }
  const text = '{"__proto__":{"constructor":[null,false,true,-1.2e+2,"\\uD83C\\uDF1F","\\n"]}}';
  const snapshot = read(text).snapshot!;
  expect(snapshot.text).toBe(text);
  expect(JSON.stringify(snapshot.value)).toBe(JSON.stringify(JSON.parse(text)));
  expect(Object.isFrozen(snapshot.value)).toBe(true);
});

test("failed validators do not hide independent warnings or turn a missing check green", async () => {
  const warning: SourceCheck = {
    id: "test.warning",
    scope: "source",
    decisions: ["22A"],
    requires: ["snapshot"],
    async prepare() {
      return (source) => [
        {
          code: "review",
          severity: "warning",
          at: source.at(""),
          message: "Review",
          correction: "Check value.",
        },
      ];
    },
  };
  const clean = await run(file, "example", [warning]);
  const duplicate = await run(file, "example", [warning, warning]);
  expect(duplicate.result.status).toBe(2);
  expect(duplicate.result.failures[0]?.checkId).toBe("test.warning");
  expect(clean.result.status).toBe(0);
  expect(renderText(clean)).toContain("Warnings (2)");
  const report = await run(file, "example", [
    {
      ...warning,
      id: "missing",
      async prepare() {
        throw new Error("missing module");
      },
    },
    {
      ...warning,
      id: "broken",
      async prepare() {
        return () => {
          throw new Error("unexpected error");
        };
      },
    },
    warning,
  ]);
  expect(report.result.status).toBe(2);
  expect(report.result.findings).toEqual(clean.result.findings);
  expect(report.result.failures.map((f) => f.checkId)).toEqual(["missing", "broken", "broken"]);
});

test("a broken nested schema reference leaves layout unavailable on every affected source", async () => {
  for (const FRR of [
    { $ref: "#/$defs/missing" },
    { $ref: "#/%zz" },
    { type: "object", patternProperties: { "[": {} } },
  ]) {
    await write("contract", { type: "object", properties: { FRR } });
    await write("pilot", rev5());
    const { result } = await runRules(file);
    expect(result.status).toBe(2);
    for (const input of result.inputs.slice(-2)) {
      expect(input.unavailable.map((u) => u.checkId)).toContain("fedramp.layout");
      expect(input.completed).not.toContain("fedramp.layout");
    }
    expect(
      result.failures.filter((f) => f.checkId === "fedramp.layout").map((f) => f.at.sourceId),
    ).toEqual(["schema", "schema"]);
  }
});
