import { expect, test } from "bun:test";
import { config } from "./project";
import { openRules } from "../src/suites/rules";
import { runTools, options } from "../src/suites/tools";
import { catalog, independent } from "../src/testing/catalog";
import { derive } from "../src/testing/schema";
import { generation } from "../src/testing/fuzz";
import { selections } from "../src/testing/select";

test("each registered check has both clean and adverse evidence", async () => {
  const { result, session } = await openRules(config);
  const recipes = [...independent(), ...derive(session!.schema!.value)];
  expect(new Set(recipes.map((r) => r.id)).size).toBe(recipes.length);
  expect(new Set(recipes.flatMap((r) => r.pass ?? []))).toEqual(new Set(result.selected));
  expect(new Set(recipes.flatMap((r) => r.expect.map((e) => e.checkId)))).toEqual(
    new Set(result.selected),
  );
  const select = selections({ session: session!, result });
  for (const r of recipes) {
    expect(r.select).toBeTruthy();
    expect(r.edit.length || r.pass?.length).toBeGreaterThan(0);
    for (const issue of r.expect) {
      expect(issue.code).toBeTruthy();
      expect(["warning", "error"]).toContain(issue.severity);
      expect(typeof issue.path).toBe("string");
    }
    expect(select(r).length, r.id).toBeGreaterThan(0);
  }
  const pair = select(recipes.find((r) => r.id === "visible-name")!)[0]!;
  if (result.inputs.some((i) => i.role === "overlay"))
    expect(result.inputs.find((i) => i.sourceId === pair.sourceId)?.role).toBe("overlay");
});

test("missed, spurious, unrelated, unavailable and unselectable cases have distinct outcomes", async () => {
  const { session, result } = await openRules(config);
  const r = independent().find((r) => r.id === "lower-bound")!;
  const cases = [
    r,
    { ...r, id: "wrong", expect: [{ ...r.expect[0]!, code: "unrelated" }] },
    { ...r, id: "false-positive", expect: [], pass: ["fedramp.timeframes"] },
    { ...r, id: "gap", select: "nonexistent" },
    { ...r, id: "unsupported", pass: ["unknown"] },
  ];
  const report = await catalog({ session: session!, result }, cases, { seed: 1, budget: 0 });
  expect(report.counts).toEqual({
    detected: 1,
    missed: 1,
    unexpected: 1,
    falsePositives: 1,
    gaps: 1,
    failures: 1,
    valid: 0,
  });
  const place = report.cases[0]!.pointer!;
  // A dirty candidate can never be the positive control for its own edit.
  const sourceId = report.cases[0]!.sourceId!;
  const dirty = {
    checkId: r.expect[0]!.checkId,
    at: { sourceId, pointer: place + "/timeframe_num_min" },
    code: r.expect[0]!.code,
    severity: "error" as const,
    message: "already present",
    correction: "correct it",
  };
  const select = selections({ session: { ...session!, raw: [...session!.raw, dirty] }, result });
  expect(select(r).some((s) => s.sourceId === sourceId && s.target.pointer === place)).toBe(false);
  expect(
    select({ id: "whole", select: "document", pass: [dirty.checkId], edit: [], expect: [] }).some(
      (s) => s.sourceId === sourceId,
    ),
  ).toBe(false);
});

test("random access replays the same minimal edits from different budgets", async () => {
  const seed = 194;
  const { session } = await openRules(config);
  const generate = generation(derive(session!.schema!.value));
  const chosen = generate(seed, 6);
  expect(chosen).toEqual(generate(seed, 6));
  expect(chosen).not.toEqual(generate(seed + 1, 6));
  const short = await runTools(config, "catalog", { seed, budget: 7, only: "fuzz-6" });
  const long = await runTools(config, "fuzz", { seed, budget: 650, only: "fuzz-6" });
  expect(short.result.status).toBe(0);
  expect(short.result.checks!.cases).toEqual(long.result.checks!.cases);
  expect(short.result.checks!.cases[0]!.edit).toHaveLength(1);
  expect(short.result.baseline.schemaCompiles).toBe(2);
  for (const input of short.result.baseline.inputs)
    expect([input.reads, input.parses]).toEqual([1, 1]);
  for (const input of [
    { budget: -1 },
    { budget: 10001 },
    { seed: NaN },
    { seed: 1.5 },
    { only: "" },
  ])
    expect(() => options("fuzz", input)).toThrow();
  expect(() => options("tools", { budget: 0 })).toThrow();
  expect(() => options("all", { only: "fuzz-6" })).toThrow();
});

test("a refreshed version pattern controls successful boundary generation", async () => {
  const { session } = await openRules(config);
  const schema = JSON.parse(session!.schema!.text);
  schema.$defs.rules_version.pattern = "^(?!35)[0-9]{2}$";
  const generate = generation(derive(schema));
  const versions = Array.from({ length: 120 }, (_, i) => generate(20261222, i).recipe)
    .filter((r) => r.edit[0]?.path === "/version")
    .map((r) => r.edit[0]?.value);
  expect(versions.length).toBeGreaterThan(0);
  expect(versions).not.toContain("35");
});

test("schema annotations leave generated cases unchanged, including required title and description", async () => {
  const { session } = await openRules(config);
  const schema = JSON.parse(session!.schema!.text);
  const original = derive(schema);
  schema.title = "Documentation";
  schema.$comment = "Example";
  schema.properties.info.properties.description.description = "New wording";
  expect(derive(schema)).toEqual(original);
  expect(original.map((c) => c.id)).toEqual(
    expect.arrayContaining([
      "schema-required-metadata-title",
      "schema-required-metadata-description",
    ]),
  );
});
