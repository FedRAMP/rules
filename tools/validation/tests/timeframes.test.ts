import { expect, test } from "bun:test";
import { timeframes } from "../src/checks/timeframes";
import { renderText } from "../src";
import { check, document, index } from "./fixtures";

const parent = "/FRR/ABC/data/all/DEF/ABC-DEF-ONE";
const rule = (d: ReturnType<typeof document>) => d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
function example(statement: string, fields = {}) {
  const d = document();
  Object.assign(rule(d), { statement: "Providers MUST " + statement, ...fields });
  return d;
}
const validate = (d: ReturnType<typeof document>) => timeframes(index(d));
const range = { timeframe_type: "bizdays", timeframe_num_min: 3, timeframe_num_max: 10 };

test("VDR-TFR-PVR allows an empty PAIN level 1 group for classes B–D", async () => {
  const d = document();
  d.FRR.ABC.info.subsets.DEF.applicability.profiles = { "20x": { Program: ["A", "B", "C", "D"] } };
  // Level 1 has no mandatory remediation timeframe, but the group is still required.
  const group = { remediation: { timeframe_type: "days", timeframe_num: 7, description: "Act." } };
  const variant = { pain_timeframes: { 1: {}, 2: group, 3: group, 4: group, 5: group } };
  Object.assign(rule(d), { varies_by_class: { b: variant, c: variant, d: variant } });
  expect((await check(d)).result.findings).toEqual([]);
});

test("agreed range wording, lower bound, unit, swapped and equal bounds", () => {
  for (const phrase of [
    "wait at least 3 business days after notice AND within 10 business days of release.",
    "wait 3–10 business days.",
    "wait between three and ten business days.",
    "wait from 3 to 10 business days.",
  ]) {
    const d = example(phrase, range);
    expect(validate(d)).toEqual([]);
    Object.assign(rule(d), { timeframe_num_min: 2 });
    expect(validate(d)).toMatchObject([
      {
        code: "timeframe-mismatch",
        at: { pointer: parent + "/timeframe_num_min" },
        expected: { timeframe_num_min: 3 },
        actual: { timeframe_num_min: 2 },
      },
    ]);
    Object.assign(rule(d), range, { timeframe_type: "months" });
    expect(validate(d)).toMatchObject([
      { at: { pointer: parent + "/timeframe_type" }, expected: { timeframe_type: "bizdays" } },
    ]);
    for (const upper of [3, 10]) {
      Object.assign(rule(d), range, { timeframe_num_min: upper, timeframe_num_max: 3 });
      expect(validate(d)).toMatchObject([
        {
          code: "non-increasing-range",
          severity: "error",
          at: { pointer: parent + "/timeframe_num_min" },
        },
      ]);
    }
  }
});

test("one-sided amounts retain accepted storage, recurrence and units come from wording", () => {
  for (const [phrase, n, u] of [
    ["notify within an hour", 1, "hours"],
    ["wait at least 10 business days", 10, "bizdays"],
    ["retain for six months", 6, "months"],
    ["act every week", 1, "weeks"],
    ["act once per year", 1, "years"],
    ["act once every 3 days", 3, "days"],
    ["act within twenty-one calendar days", 21, "days"],
    ["wait one hundred and twenty-one (121) days", 121, "days"],
    ["wait one hundred twenty-one days", 121, "days"],
    ["act within one thousand days", 1000, "days"],
    ["wait a thousand and one hours", 1001, "hours"],
    ["wait two thousand three hundred twenty-one (2,321) days", 2321, "days"],
    ["act within half-an-hour", 0.5, "hours"],
    ["follow a 3-month cycle", 3, "months"],
    ["do 12 reviews every two years", 2, "years"],
    ["check annually", 1, "years"],
    ["conduct an annual review", 1, "years"],
    ["report monthly", 1, "months"],
    ["report at least quarterly", 3, "months"],
  ] as const) {
    const fields = { timeframe_type: u, timeframe_num: n };
    const d = example(phrase, fields);
    expect(validate(d)).toEqual([]);
    expect(validate(example(phrase))).toMatchObject([
      {
        code: "missing-timeframe",
        severity: "error",
        expected: fields,
        at: { pointer: parent + "/statement" },
      },
    ]);
    Object.assign(rule(d), { timeframe_num: n + 1 });
    expect(validate(d)).toMatchObject([
      {
        code: "timeframe-mismatch",
        at: { pointer: parent + "/timeframe_num" },
        expected: { timeframe_num: n },
      },
    ]);
  }
  expect(validate(example("do 12 reviews."))).toEqual([]);
});

test("a compound range cannot pass as its final amount alone", () => {
  for (const [phrase, lower, upper, unit] of [
    ["follow a 30- to 60-day cycle.", 30, 60, "days"],
    ["wait two (2) to three (3) business days.", 2, 3, "bizdays"],
    ["wait twenty-one–thirty days.", 21, 30, "days"],
    ["wait at least 3 and no more than 10 days.", 3, 10, "days"],
  ] as const) {
    const expected = { timeframe_type: unit, timeframe_num_min: lower, timeframe_num_max: upper };
    expect(validate(example(phrase, expected))).toEqual([]);
    expect(validate(example(phrase))).toMatchObject([{ code: "missing-timeframe", expected }]);
    expect(validate(example(phrase, { timeframe_type: unit, timeframe_num: upper }))).toMatchObject(
      [{ code: "timeframe-mismatch", expected, at: { pointer: parent + "/timeframe_num" } }],
    );
  }
  expect(validate(example("operate during business hours."))).toEqual([]);
  for (const phrase of [
    "wait two (4) to three (3) days.",
    "respond within 24 business hours.",
    "wait five working days.",
  ])
    expect(validate(example(phrase))).toMatchObject([
      { code: "review-timeframe", severity: "warning" },
    ]);
});

test("inherit an actual unit, attribute its defect once even across different amounts", () => {
  const d = example("act every 10 days.", {
    timeframe_type: "days",
    timeframe_num: 10,
    varies_by_class: {
      a: { timeframe_num: 20, statement: "Providers MUST act every 20 days." },
      b: { notes: ["Note."] },
    },
  });
  expect(validate(d)).toEqual([]);
  Object.assign(rule(d), { timeframe_type: "bizdays" });
  const result = validate(d);
  expect(result).toMatchObject([
    {
      code: "timeframe-mismatch",
      at: { pointer: parent + "/timeframe_type" },
      expected: { timeframe_type: "days" },
    },
  ]);
  expect(result[0]?.related?.map((f) => f.pointer)).toContain(
    parent + "/varies_by_class/a/statement",
  );
  const local = example("act every 10 days.", {
    timeframe_type: "days",
    timeframe_num: 10,
    varies_by_class: { b: { timeframe_num: 20 } },
  });
  expect(validate(local)).toMatchObject([
    { at: { pointer: parent + "/varies_by_class/b/timeframe_num" } },
  ]);
  const complete = example("act monthly.", {
    varies_by_class: {
      a: { timeframe_type: "months", timeframe_num: 1 },
      b: { timeframe_type: "months", timeframe_num: 1 },
    },
  });
  expect(validate(complete)).toEqual([]);
});

test("ambiguous timing warns and identifies original wording and stored values", async () => {
  for (const phrase of [
    "describe the previous 7 days.",
    "keep 12 months of historical logs.",
    "act for 6 months OR receive an exemption.",
    "act every 2 weeks and report within 3 days.",
    "act every other day.",
  ]) {
    expect(validate(example(phrase))).toMatchObject([
      {
        code: "review-timeframe",
        severity: "warning",
        at: { pointer: parent + "/statement" },
        actual: {},
      },
    ]);
  }
  const phrase = "act every 2 weeks and report within 3 days.";
  const report = await check(example(phrase, { timeframe_type: "days", timeframe_num: 3 }));
  expect(report.result.status).toBe(0);
  for (const word of [phrase, "timeframe_num", "days", parent + "/statement", "review-timeframe"])
    expect(renderText(report)).toContain(word);
  expect(
    validate(example("act, and the system SHOULD update once every 7 days."))[0]?.message,
  ).toContain("secondary");
});

test("KSI timing, class-independent omissions, bound shape and incomplete common data", () => {
  const d = document();
  const fields = { timeframe_type: "months", timeframe_num: 1 };
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], { statement: "Monthly evidence.", ...fields });
  expect(validate(d)).toEqual([]);
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], { timeframe_type: "days" });
  expect(validate(d)).toMatchObject([
    { at: { pointer: "/KSI/ABC/indicators/KSI-ABC-ONE/timeframe_type" } },
  ]);
  expect(validate(example("act monthly.", range))).toHaveLength(2);
  expect(validate(example("act every 3 days.", { timeframe_num: 3 }))).toEqual([]);
  const noClasses = example("act once per week.");
  noClasses.FRR.ABC.info.subsets.DEF.applicability.profiles = {};
  expect(validate(noClasses)).toMatchObject([
    { code: "missing-timeframe", expected: { timeframe_num: 1, timeframe_type: "weeks" } },
  ]);
});

test("secondary requirements survive a primary choice and separate actions are not a range", () => {
  const d = example("act.");
  rule(d).statement = "They MAY act but MUST notify within 3 days.";
  expect(validate(d)).toMatchObject([
    { code: "missing-timeframe", expected: { timeframe_num: 3 } },
  ]);
  for (const phrase of [
    "wait at least 3 days and report within 10 days.",
    "act twice a month.",
    "act two times a month.",
    "report semi-annually.",
    "report within 30 minutes.",
  ]) {
    expect(validate(example(phrase, { timeframe_type: "months", timeframe_num: 1 }))).toMatchObject(
      [{ code: "review-timeframe", severity: "warning" }],
    );
  }
  for (const [phrase, n, u] of [
    ["act within one hundred and twenty days.", 120, "days"],
    ["wait 1,000 days.", 1000, "days"],
    ["act once a quarter.", 3, "months"],
    ["act every six (6) months.", 6, "months"],
    ["act each calendar month.", 1, "months"],
  ] as const)
    expect(validate(example(phrase))).toMatchObject([
      { code: "missing-timeframe", expected: { timeframe_type: u, timeframe_num: n } },
    ]);
});

test("preserve distinct review values and do not blame a valid inherited unit for a new statement", async () => {
  const d = example("act every other day.", {
    varies_by_class: {
      a: { timeframe_num: 3, timeframe_type: "days" },
      b: { timeframe_num: 4, timeframe_type: "days" },
    },
  });
  expect(validate(d).map((f) => f.actual)).toEqual([
    { timeframe_num: 3, timeframe_type: "days" },
    { timeframe_num: 4, timeframe_type: "days" },
  ]);
  Object.assign(rule(d), {
    statement: "They MUST act within 3 days.",
    timeframe_type: "days",
    timeframe_num: 3,
    varies_by_class: { a: { statement: "They MUST act within 3 business days." } },
  });
  expect(validate(d)).toMatchObject([{ at: { pointer: parent + "/varies_by_class/a/statement" } }]);
  for (const [field, value] of [
    ["timeframe_num", 0],
    ["timeframe_type", "hrs"],
  ] as const) {
    const bad = example("act within 3 days.", {
      timeframe_type: "days",
      timeframe_num: 3,
      [field]: value,
    });
    expect((await check(bad)).result.findings).toMatchObject([
      { checkId: "schema.validate", at: { pointer: parent + "/" + field } },
    ]);
  }
});

test("a shared inverted range is one error even across distinct unit overrides", () => {
  const d = example("wait 3 to 10 days.", {
    timeframe_type: "days",
    timeframe_num_min: 10,
    timeframe_num_max: 3,
    varies_by_class: {
      a: { timeframe_type: "bizdays", statement: "They MUST wait 3 to 10 business days." },
    },
  });
  const issues = validate(d);
  expect(issues).toMatchObject([
    { code: "non-increasing-range", at: { pointer: parent + "/timeframe_num_min" } },
  ]);
  expect(issues[0]?.related?.map((site) => site.pointer)).toContain(
    parent + "/varies_by_class/a/statement",
  );
});

test("fractional intervals, multiple occurrences per period and alternating days", async () => {
  const half = example("respond within half an hour.", {
    timeframe_type: "hours",
    timeframe_num: 0.5,
  });
  expect((await check(half)).result.findings).toEqual([]);
  Object.assign(rule(half), { timeframe_num: 1 });
  expect(validate(half)).toMatchObject([
    { code: "timeframe-mismatch", expected: { timeframe_num: 0.5 } },
  ]);
  for (const phrase of [
    "respond every other business day.",
    "act every other calendar day.",
    "report twice daily.",
    "act three times weekly.",
    "wait one and a half days.",
    "respond within 1/2 hour.",
  ]) {
    expect(validate(example(phrase))).toMatchObject([
      { code: "review-timeframe", severity: "warning" },
    ]);
  }
  expect(
    validate(example("report twice daily.", { timeframe_type: "days", timeframe_num: 1 })),
  ).toMatchObject([{ code: "review-timeframe", actual: { timeframe_num: 1 } }]);
});
