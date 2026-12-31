import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { collectOverall, renderOverall } from "../../reports/overall";
import { renderProfile } from "../../reports/profile";
import { collectProfile, type SelectedPaths } from "../../rules/profile";
import type { CertificationType, ClassName, RulesDocument } from "../../rules/types";
import { document } from "../../validation/tests/fixtures";

test("overall counts populated subsets, controls and indicators separately", () => {
  const data = document();
  Object.assign(data.FRR.ABC.data.all, { EMP: {} });
  const totals = collectOverall(data as RulesDocument);
  expect(totals).toEqual({ rulesets: 3, subsets: 3, rules: 3, ksis: 1, controls: 2 });
  expect(renderOverall(totals)).toBe("Rulesets: 3\nSubsets: 3\nRules: 3\nKSIs: 1\nControls: 2");
});

test("profile text groups effective provider forces, excludes other audiences and shows missing force", () => {
  const data = document();
  const group = data.FRR.ABC.data.all.DEF;
  const original = group["ABC-DEF-ONE"];
  Object.assign(group, {
    "ABC-DEF-TWO": { ...original, name: "Optional", varies_by_class: { a: { force: "MAY" } } },
    "ABC-DEF-THR": { ...original, name: "Excluded", varies_by_class: { a: { applicable: false } } },
    "ABC-DEF-AGN": { ...original, name: "Other", affects: ["Agencies"] },
    "ABC-DEF-INC": { ...original, name: "Incomplete", force: undefined },
  });
  const profile = collectProfile(data as RulesDocument, "20x", "A");
  expect(renderProfile(profile, "A")).toBe(
    [
      "MUST (1):",
      "",
      "ABC-DEF-ONE (Delivery)",
      "",
      "MAY (1):",
      "",
      "ABC-DEF-TWO (Optional)",
      "",
      "Unspecified (1):",
      "",
      "ABC-DEF-INC (Incomplete) [missing effective Class A force; force unspecified]",
    ].join("\n"),
  );
  expect(renderProfile([], "B")).toBe("0 rules");
});

test("the text CLI keeps help and supported profiles on stdout and usage errors on stderr", () => {
  function run(...args: string[]) {
    const proc = Bun.spawnSync([
      process.execPath,
      "--no-install",
      "--no-env-file",
      resolve(import.meta.dir, "../../report.ts"),
      ...args,
    ]);
    return { status: proc.exitCode, out: proc.stdout.toString(), err: proc.stderr.toString() };
  }
  expect(run()).toEqual(run("--help"));
  expect(run("profile", "--help")).toMatchObject({
    status: 0,
    out: expect.stringContaining("<type> <class>"),
    err: "",
  });
  expect(run("overall")).toMatchObject({
    status: 0,
    out: expect.stringContaining("Rulesets: "),
    err: "",
  });
  for (const [type, cls] of [
    ["20x", "a"],
    ["rev5", "B"],
  ] as const) {
    const result = run("profile", type, cls);
    expect(result).toMatchObject({ status: 0, err: "" });
    expect(result.out).toMatch(/^Dataset: .+ \(updated \d{4}-\d{2}-\d{2}\)/);
    expect(result.out).toContain(
      "Profile: " + (type === "rev5" ? "Rev5" : "20x") + " Class " + cls.toUpperCase(),
    );
    expect(result.out).toMatch(/MUST \(\d+\)/);
    expect(result.out).not.toContain("Unspecified");
  }
  for (const [args, message] of [
    [["other"], "Unknown report"],
    [["profile"], "Usage"],
    [["overall", "extra"], "Usage"],
    [["profile", "unknown", "A"], "Unknown type"],
    [["profile", "20x", "Z"], "Unknown class"],
  ] as const)
    expect(run(...args)).toEqual({ status: 1, out: "", err: expect.stringContaining(message) });
});

test("provider selection applies each override only on eligible paths for that stakeholder", () => {
  const data = document() as RulesDocument;
  const process = data.FRR.ABC!;
  const subset = process.info.subsets!.DEF!;
  const member = process.data.all!.DEF!["ABC-DEF-ONE"]!;
  subset.applicability.profiles = {
    "20x": { Program: ["B"] },
    Rev5: { Program: ["C"], Agency: ["B"] },
  };
  member.varies_by_class = { a: { applicable: true }, g: { applicable: true } };
  const selected: SelectedPaths = new Map();
  const matches = (type: CertificationType, name: ClassName) => {
    selected.clear();
    return collectProfile(data, type, name, selected).some((r) => r.id === "ABC-DEF-ONE");
  };
  expect(matches("Rev5", "A")).toBe(false);
  expect(matches("Rev5", "G")).toBe(false);
  expect(matches("Rev5", "B")).toBe(true);
  expect([...selected.get(subset)!]).toEqual(["Agency"]);
  member.varies_by_class.b = { applicable: true };
  expect(matches("Rev5", "B")).toBe(true);
  expect(selected.get(subset)).toEqual(new Set(["Program", "Agency"]));
  expect(matches("20x", "A")).toBe(true);
  expect(matches("20x", "G")).toBe(false);
  subset.applicability.stakeholder = "Assessors";
  expect(matches("20x", "A")).toBe(false);
});
