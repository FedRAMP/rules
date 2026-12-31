import { expect, test } from "bun:test";
import { force } from "../src/checks/force";
import { check, document, index, schema } from "./fixtures";

const rule = (d: ReturnType<typeof document>) => d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
const parent = "/FRR/ABC/data/all/DEF/ABC-DEF-ONE";
const validate = force(schema);

test("first complete FRR keyword preserves negation and conditional obligations", () => {
  const d = document();
  d.KSI.ABC.indicators["KSI-ABC-ONE"].statement = "A capability.";
  for (const word of ["MUST NOT", "SHOULD NOT", "MAY", "SHOULD", "MUST"]) {
    Object.assign(rule(d), {
      statement: `Providers MAYBE ${word} act, and MUST log it if they do.`,
      force: word,
    });
    expect(validate(index(d))).toEqual([]);
    rule(d).force = word === "MUST" ? "MUST NOT" : "MUST";
    expect(validate(index(d))).toMatchObject([
      { code: "force-mismatch", at: { pointer: parent + "/force" }, expected: word },
    ]);
  }
  rule(d).statement = "Providers MUSTARD act.";
  expect(validate(index(d))).toMatchObject([
    { code: "missing-keyword", at: { pointer: parent + "/statement" } },
  ]);
  const custom = { $defs: { force_enum: { enum: ["SHALL", "SHALL NOT"] } } };
  Object.assign(rule(d), { statement: "Providers SHALL NOT act.", force: "SHALL" });
  expect(force(custom)(index(d))[0]?.expected).toBe("SHALL NOT");
});

test("common errors occur once, variant conflicts point at the supplied side", () => {
  const d = document();
  Object.assign(rule(d), {
    varies_by_class: { a: { notes: ["Local"] }, b: { applicable: false } },
  });
  expect(validate(index(d))).toEqual([]);
  rule(d).force = "MAY";
  expect(validate(index(d)).map((f) => f.at.pointer)).toEqual([parent + "/force"]);
  rule(d).force = "MUST";
  Object.assign(rule(d), {
    varies_by_class: { a: { force: "MAY" }, b: { statement: "They MUST NOT act." } },
  });
  expect(validate(index(d)).map((f) => [f.at.pointer, f.related?.[0]?.pointer])).toEqual([
    [parent + "/varies_by_class/a/force", parent + "/statement"],
    [parent + "/varies_by_class/b/statement", parent + "/force"],
  ]);
});

test("class-independent rules have the same wording obligations", async () => {
  const d = document();
  const affects = ["Assessors"];
  d.FRR.ABC.info.subsets.DEF.applicability = {
    stakeholder: "Assessors",
    profiles: {},
  };
  rule(d).affects = affects;
  expect((await check(d)).result.findings).toEqual([]);
  rule(d).force = "MAY";
  expect((await check(d)).result.findings).toMatchObject([
    {
      checkId: "fedramp.force",
      code: "force-mismatch",
      severity: "error",
      expected: "MUST",
      actual: "MAY",
      at: { pointer: parent + "/force" },
    },
  ]);
});

test("a shared wrong force keeps every statement origin, and keywords need word boundaries", () => {
  const d = document();
  Object.assign(rule(d), {
    force: "MAY",
    varies_by_class: { a: { statement: "MUST act." }, b: { statement: "MUST log." } },
  });
  const issues = validate(index(d));
  expect(issues).toHaveLength(1);
  expect(issues[0]?.at.pointer).toBe(parent + "/force");
  expect(issues[0]?.related?.map((r) => r.pointer)).toEqual([
    parent + "/statement",
    parent + "/varies_by_class/a/statement",
    parent + "/varies_by_class/b/statement",
  ]);
  Object.assign(rule(d), { statement: "MUSTé act.", varies_by_class: { a: { statement: " " } } });
  expect(validate(index(d)).map((f) => f.code)).toEqual(["missing-keyword", "missing-keyword"]);
});

test("ID segments do not introduce primary or secondary obligations", async () => {
  const d = document();
  const r = rule(d);
  const companion = { ...r, name: "Timing" };
  d.FRR.ABC.data.all.DEF = {
    "ABC-DEF-MAY": companion,
    "ABC-DEF-ONE": r,
  } as typeof d.FRR.ABC.data.all.DEF;
  d.FRR.ABC.info.subsets.DEF.display_order.push("ABC-DEF-MAY");
  r.statement = "Under ABC-DEF-MAY (Timing), providers MUST act within 3 days.";
  const report = await check(d);
  expect(report.result.findings).toMatchObject([{ code: "missing-timeframe", severity: "error" }]);
  expect(report.result.findings[0]?.message).not.toContain("secondary");
  r.statement = "Providers—MUST act.";
  expect(validate(index(d))).toEqual([]);
});
