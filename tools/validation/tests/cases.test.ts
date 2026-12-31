import { expect, test } from "bun:test";
import { config } from "./project";
import { openRules } from "../src/suites/rules";
import { parse } from "../src/core/json";
import { mutate, trial, assess, delta, scope, type Recipe } from "../src/testing/cases";
import { recordsFor } from "../src/fedramp/records";

test("a real isolated edit must add exactly the intended defect", async () => {
  const { session, result } = await openRules(config);
  const base = { session: session!, result };
  const sourceId = result.inputs.find((i) => i.role === "consolidated")?.sourceId;
  if (!sourceId || !session?.sources.has(sourceId))
    throw new Error(
      "Controlled range edit requires a readable consolidated source. Check the source report.",
    );
  const source = session.sources.get(sourceId)!;
  const target = recordsFor(source).rules.find(
    (r) => r.fields.timeframe_num_min && r.fields.timeframe_num_max,
  );
  if (!target) throw new Error("Coverage gap: no process rule with both timeframe bounds.");
  const sample = { target, sourceId, source };
  const recipe: Recipe = {
    id: "range",
    select: "range",
    edit: [{ op: "swap", path: "/timeframe_num_min", value: "/timeframe_num_max" }],
    expect: [
      {
        checkId: "fedramp.timeframes",
        code: "non-increasing-range",
        severity: "error",
        path: "/timeframe_num_min",
      },
    ],
  };
  expect([...scope(recipe)]).toEqual(["fedramp.timeframes"]);
  expect([...scope({ ...recipe, pass: ["schema.validate"] })]).toEqual([
    "fedramp.timeframes",
    "schema.validate",
  ]);
  const first = await trial(base, sample, recipe);
  expect(first.missed).toEqual([]);
  expect(first.unexpected).toEqual([]);
  expect(first.detected).toHaveLength(1);
  expect(await trial(base, sample, recipe)).toEqual(first);
  const [f] = first.detected;
  expect(delta([f!], [{ ...f!, at: { ...f!.at, line: 1 } }])).toEqual([]);
  expect(assess(sample, recipe, []).missed).toHaveLength(1);
  for (const altered of [
    { code: "other" },
    { checkId: "other" },
    { severity: "warning" as const },
    { at: { sourceId, pointer: "" } },
    { at: { ...f!.at, sourceId: "other" } },
  ]) {
    const changed = assess(sample, recipe, [{ ...f!, ...altered }]);
    expect(changed.missed).toHaveLength(1);
    expect(changed.unexpected).toHaveLength(1);
  }
  expect(result.schemaCompiles).toBe(2);
});

test("copy edits cannot change a recipe or alias fields and related paths stay in scope", () => {
  const source = parse("base", new TextEncoder().encode('{ "a": {"n":1} }\n')).snapshot!;
  const sample = { sourceId: "base", source, target: { pointer: "" } };
  expect(new TextDecoder().decode(mutate(sample, []))).toBe(source.text);
  const recipe: Recipe = {
    id: "probe",
    select: "document",
    edit: [
      { op: "set", path: "/example", value: { n: 1 } },
      { op: "set", path: "/example/n", value: 2 },
      { op: "copy", path: "/a", value: "/b" },
      { op: "set", path: "/b/n", value: 2 },
    ],
    expect: [
      {
        checkId: "sample",
        code: "probe",
        severity: "error",
        path: "/a",
        related: ["/b"],
      },
    ],
  };
  const bytes = mutate(sample, recipe.edit);
  expect(bytes).toEqual(mutate(sample, recipe.edit));
  expect(recipe.edit[0]!.value).toEqual({ n: 1 });
  expect(JSON.parse(new TextDecoder().decode(bytes)).a.n).toBe(1);
  const outcome = assess(sample, recipe, [
    {
      checkId: "sample",
      code: "probe",
      severity: "error",
      at: source.at("/a"),
      related: [{ sourceId: "other", pointer: "/b" }],
      message: "",
      correction: "",
    },
  ]);
  expect(outcome.missed).toHaveLength(1);
});
