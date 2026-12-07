import { applyAutoFixes } from "../src/fix";
import { loadSchemaDocument } from "../src/rules";
import { expect, test } from "bun:test";
import {
  collectCrossReferenceIssues,
  collectInlineRuleDisplayNameIssues,
} from "../src/consistency";
import { collectTermSyncChanges } from "../src/terms";
import type { RulesDocument } from "../src/types";

function documentWithIndicators(
  names: Record<string, string>,
  statement: string,
) {
  return {
    info: { last_updated: "2026-12-08" },
    FRD: { data: { all: {} } },
    FRR: {
      ABC: {
        info: { web_name: "example" },
        data: {
          all: { CSO: { "ABC-CSO-TST": { name: "Example", statement } } },
        },
      },
    },
    KSI: {
      TST: {
        web_name: "test",
        indicators: Object.fromEntries(
          Object.entries(names).map(([id, name]) => [id, { name }]),
        ),
      },
    },
  } as unknown as RulesDocument;
}

test("overlay KSI references inherit base IDs and use the overlay name on override", () => {
  const base = documentWithIndicators(
    {
      "KSI-TST-ONE": "First",
      "KSI-TST-TWO": "Second",
    },
    "See KSI-TST-NEW.",
  );
  const overlay = documentWithIndicators(
    {
      "KSI-TST-TWO": "Renamed",
      "KSI-TST-NEW": "New",
    },
    "See KSI-TST-ONE (First), KSI-TST-TWO (Renamed), and KSI-TST-NEW (New).",
  );

  expect(collectCrossReferenceIssues(overlay, base)).toEqual([]);
  expect(collectInlineRuleDisplayNameIssues(overlay, base)).toEqual([]);
  expect(collectCrossReferenceIssues(base).map((i) => i.message)).toEqual([
    "referenced KSI indicator ID KSI-TST-NEW does not exist.",
  ]);
  overlay.FRR.ABC!.data.all!.CSO!["ABC-CSO-TST"]!.statement =
    "See KSI-TST-MIS and KSI-TST-TWO (Second).";
  expect(
    collectCrossReferenceIssues(overlay, base).map((i) => i.message),
  ).toEqual(["referenced KSI indicator ID KSI-TST-MIS does not exist."]);
  expect(
    collectInlineRuleDisplayNameIssues(overlay, base)[0]?.message,
  ).toContain("KSI-TST-TWO (Renamed)");
});

test("overlay term lookup inherits definitions and replaces aliases by definition ID", () => {
  const base = documentWithIndicators({}, "First, old term, new term.");
  const overlay = documentWithIndicators({}, "First, old term, new term.");
  const first = {
    term: "First",
    definition: "First definition.",
    alts: [],
    updated: [],
  };
  base.FRD.data.all = {
    "FRD-ONE": first,
    "FRD-TWO": { ...first, term: "Second", alts: ["old term"] },
  };
  overlay.FRD.data.all = {
    "FRD-TWO": { ...first, term: "Replacement", alts: ["new term"] },
  };
  expect(collectTermSyncChanges(overlay, base)[0]?.nextTerms).toEqual([
    "First",
    "Replacement",
  ]);
  expect(collectTermSyncChanges(base)[0]?.nextTerms).toEqual([
    "First",
    "Second",
  ]);
});

test("automatic overlay fixes resolve inherited names before synchronizing terms", () => {
  const base = documentWithIndicators(
    { "KSI-TST-ONE": "Trust Center" },
    "Base statement.",
  );
  const overlay = documentWithIndicators({}, "See KSI-TST-ONE.");
  base.FRD.data.all["FRD-TST"] = {
    term: "Trust Center",
    definition: "Example.",
    alts: [],
    updated: [],
  };
  const originalBase = structuredClone(base);
  const fixed = applyAutoFixes(
    overlay,
    loadSchemaDocument(),
    { entryDate: "2026-12-08" },
    base,
  );
  const rule = fixed.document.FRR.ABC!.data.all!.CSO!["ABC-CSO-TST"]!;
  expect(rule.statement).toBe("See KSI-TST-ONE (Trust Center).");
  expect(rule.terms).toEqual(["Trust Center"]);
  expect(fixed.document.KSI.TST!.indicators).toEqual({});
  expect(fixed.document.FRD.data.all).toEqual({});
  expect(collectTermSyncChanges(fixed.document, base)).toEqual([]);
  expect(base).toEqual(originalBase);
});
