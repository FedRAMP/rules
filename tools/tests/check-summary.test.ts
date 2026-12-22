import { expect, test } from "bun:test";
import { CheckSummary } from "../src/check-summary";

test("the final report groups actionable findings by severity and file exactly once", () => {
  const summary = new CheckSummary();
  for (const line of [
    "tests/zz-consistency-report.test.ts:",
    "error: raw validation details",
    "      at <anonymous> (tests/rules-test.ts:11:5)",
    "✗ consistency validation report [19.75ms]",
    "1 tests failed:",
    "✗ consistency validation report [19.75ms]",
    " 1 fail",
  ])
    summary.readLine(line);
  for (const source of ["rules.json", "overlay.json"]) {
    summary.receive({
      level: "warning",
      source,
      message: "Check info.version.",
    });
    summary.receive({
      level: "error",
      source,
      test: "consistency validation report",
      message: "Use one name for ABC.\nFRR.XYZ.info.subsets.ABC",
    });
  }

  expect(summary.format(1)).toBe(`
Errors to fix (2)

  rules.json
    - Use one name for ABC.
      FRR.XYZ.info.subsets.ABC

  overlay.json
    - Use one name for ABC.
      FRR.XYZ.info.subsets.ABC

Warnings to review (2)

  rules.json
    - Check info.version.

  overlay.json
    - Check info.version.`);
  expect(Bun.stripANSI(summary.format(1, true))).toBe(summary.format(1));
});

test("subset colors distinguish uncommon values and their rulesets while preserving ties", () => {
  const summary = new CheckSummary();
  summary.receive({
    level: "error",
    source: "rules.json",
    message: `Use the same name and description for CSO or assign distinct IDs.
Name (3/4) — "General Provider Responsibilities"
  FRR.*.info.subsets.CSO (AFC, CDS, CPO)
Name (1/4) — "Cloud Service Provider Responsibilities"
  FRR.*.info.subsets.CSO (CMU)
Description (2/4) — "First."
  FRR.*.info.subsets.CSO (AFC, CDS)
Description (2/4) — "Second."
  FRR.*.info.subsets.CSO (CMU, CPO)`,
  });
  summary.receive({
    level: "error",
    source: "rules.json",
    message: "Next issue.",
  });
  const plain = summary.format(1);
  const colored = summary.format(1, true);
  expect(plain).not.toContain("\x1b");
  expect(plain).toContain("(CMU, CPO)\n\n    - Next issue.");
  expect(Bun.stripANSI(colored)).toBe(plain);
  expect(colored).toContain("\x1b[1;4mrules.json\x1b[0m");
  expect(colored).toContain("\x1b[1;36mName (3/4)");
  expect(colored).toContain("\x1b[1;33mName (1/4)");
  expect(colored).toContain('\x1b[33m"Cloud Service Provider Responsibilities"\x1b[0m');
  expect(colored).toContain("\x1b[1;33m(CMU)\x1b[0m");
  expect(colored.split("\x1b[1;36mDescription (2/4)")).toHaveLength(3);
});

test("a clean run is quiet and warnings survive a successful run", () => {
  const summary = new CheckSummary();
  expect(summary.format(0)).toBe("");
  summary.receive({
    level: "warning",
    source: "overlay.json",
    message: "FRD.data.all.FRD-TST.reference_url — Verify https://example.org",
  });
  const report = Bun.stripANSI(summary.format(0, true));
  expect(report).toContain("Warnings to review (1)\n\n  overlay.json");
  expect(report).toContain("FRD-TST.reference_url");
  expect(report).not.toContain("Errors");
});

test("ordinary failures retain their test and expected values without JavaScript traces", () => {
  const summary = new CheckSummary();
  for (const line of [
    "tests/example.test.ts:",
    "4 | expect(actual).toBe(5)",
    "error: expect(received).toBe(expected)",
    "Expected: 5",
    "Received: 4",
    "      at <anonymous> (tests/example.test.ts:4:8)",
    "(fail) counts match [0.40ms]",
    "error: Missing rule ABC",
    "\x1b[31m✗\x1b[0m rule exists",
    "2 tests failed:",
    "(fail) counts match",
    "(fail) rule exists",
  ])
    summary.readLine(line);
  const report = summary.format(1);
  expect(report).toContain("Errors to fix (2)");
  expect(report).toContain("tests/example.test.ts");
  expect(report).toContain(
    "counts match\n      Expected: 5\n      Received: 4",
  );
  expect(report).toContain("rule exists\n      Missing rule ABC");
  expect(report).not.toMatch(/anonymous|expect\(|\x1b/);
});

test("typecheck errors retain file and line, including continuation text", () => {
  const summary = new CheckSummary();
  summary.typeErrors(
    'src/example.ts(5,7): error TS2322: Incorrect type\n  Expected a string.\nerror: script "typecheck" exited with code 2',
  );
  expect(summary.format(2)).toContain(
    "src/example.ts\n    - Line 5, column 7 (TS2322) — Incorrect type\n        Expected a string.",
  );
});

test("failure before a test starts still gives a diagnostic", () => {
  const summary = new CheckSummary();
  summary.readLine("tests/broken.test.ts:");
  summary.readLine("SyntaxError: Unexpected token in rules.json");
  expect(summary.format(1)).toContain("Unexpected token in rules.json");
  expect(new CheckSummary().format(2)).toContain("Bun exited with code 2");
});
