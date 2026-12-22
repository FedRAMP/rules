import { rulesTest } from "./rules-test";
import { expect, test } from "bun:test";

import {
  collectPropertyOrderIssues,
  fixPropertyOrder,
  formatPropertyOrderReport,
} from "../src/property-order";
import { loadRulesDocument, loadSchemaDocument } from "../src/rules";
import type { RulesDocument } from "../src/types";
import { collectAutoFixPlan, applyAutoFixes } from "../src/fix";
import { collectAuditHistoryIssues } from "../src/consistency";

rulesTest("each rules document follows the configured property order", (document) => {
  const issues = collectPropertyOrderIssues(
    document,
    loadSchemaDocument(),
  );

  if (issues.length > 0) {
    throw new Error(formatPropertyOrderReport(issues));
  }

  expect(issues).toEqual([]);
});

test("order fixes detect and repair histories across FRD, FRR, KSI, and CTL without mutating the source", () => {
  const document = loadRulesDocument();
  const schema = loadSchemaDocument();
  let count = 0;
  function reverseHistories(value: unknown): void {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "updated" && Array.isArray(child) && child.length > 1) {
        child.reverse();
        count++;
      } else reverseHistories(child);
    }
  }
  reverseHistories(document);
  document.CTL = {
    AC: {
      "AC-01": {
        varies_by_class: {
          b: { force: "MUST" },
          c: { force: "MUST" },
          d: { force: "MUST" },
        },
        assess_yearly_by_class: { b: false, c: false, d: false },
        updated: [
          { version: "2026.11.02.01", comment: "Older" },
          { version: "33", comment: "Newer" },
        ],
      },
    },
  };
  const original = structuredClone(document);
  const issues = collectPropertyOrderIssues(document, schema);
  expect(count).toBeGreaterThan(0);
  expect(
    issues.filter((issue) => issue.path.endsWith(".updated")),
  ).toHaveLength(count + 1);
  expect(issues).toContainEqual({
    path: "CTL.AC.AC-01.updated",
    actualOrder: ["2026.11.02.01", "33"],
    expectedOrder: ["33", "2026.11.02.01"],
  });
  expect(collectAutoFixPlan(document, schema).needsOrderFix).toBe(true);
  const result = fixPropertyOrder(document, schema);
  expect(document).toEqual(original);
  expect(collectPropertyOrderIssues(result.document, schema)).toEqual([]);
  expect(collectAuditHistoryIssues(result.document)).toEqual([]);
  expect(fixPropertyOrder(result.document, schema).fixedCount).toBe(0);
  const auto = applyAutoFixes(structuredClone(document), schema);
  expect(collectAutoFixPlan(auto.document, schema).needsOrderFix).toBe(false);
});

test("history sorting preserves equal-version entries and leaves unconfigured arrays in place", () => {
  const document = loadRulesDocument();
  const entry = document.FRD.data.all["FRD-ACV"]!;
  entry.alts = ["z", "a"];
  entry.updated = [
    { version: "2026.11.02.01", comment: "Older" },
    { version: "33", comment: "First at this version" },
    { version: "33", comment: "Second at this version" },
  ];
  const fixed = fixPropertyOrder(document, loadSchemaDocument()).document.FRD
    .data.all["FRD-ACV"]!;
  expect(fixed.updated.map((entry) => entry.comment)).toEqual([
    "First at this version",
    "Second at this version",
    "Older",
  ]);
  expect(fixed.alts).toEqual(["z", "a"]);
});

test("property order fixes use schema property order as the source of truth", () => {
  const schema = {
    type: "object",
    properties: {
      FRD: {
        type: "object",
        properties: {
          data: {
            type: "object",
            patternProperties: {
              "^[a-z]+$": {
                type: "object",
                patternProperties: {
                  "^FRD-[A-Z]{3}$": {
                    $ref: "#/$defs/frd_definition",
                  },
                },
              },
            },
          },
        },
      },
    },
    $defs: {
      frd_definition: {
        type: "object",
        properties: {
          term: { type: "string" },
          alts: { type: "array" },
          definition: { type: "string" },
          note: { type: "string" },
          updated: { type: "array" },
        },
      },
    },
  };

  const document = {
    FRD: {
      data: {
        all: {
          "FRD-TST": {
            definition: "Test definition",
            term: "Test Term",
            updated: [],
            note: "Test note",
            alts: ["test"],
          },
        },
      },
    },
  } as unknown as RulesDocument;

  const checkIssues = collectPropertyOrderIssues(document, schema);
  expect(checkIssues).toEqual([
    {
      path: "FRD.data.all.FRD-TST",
      actualOrder: ["definition", "term", "updated", "note", "alts"],
      expectedOrder: ["term", "alts", "definition", "note", "updated"],
    },
  ]);

  const fixed = fixPropertyOrder(document, schema);
  expect(fixed.fixedCount).toBe(1);
  expect(Object.keys(fixed.document.FRD.data.all!["FRD-TST"]!)).toEqual([
    "term",
    "alts",
    "definition",
    "note",
    "updated",
  ]);
});

test("property order fixes sort FRD shared definitions by term instead of ID", () => {
  const document = {
    FRD: {
      data: {
        all: {
          "FRD-AAA": {
            term: "Zeta Term",
            definition: "Zeta definition",
            alts: [],
            updated: [],
          },
          "FRD-MMM": {
            term: "Middle Term",
            definition: "Middle definition",
            alts: [],
            updated: [],
          },
          "FRD-ZZZ": {
            term: "Alpha Term",
            definition: "Alpha definition",
            alts: [],
            updated: [],
          },
        },
      },
    },
  } as unknown as RulesDocument;

  const schema = loadSchemaDocument();
  const checkIssues = collectPropertyOrderIssues(document, schema);
  expect(checkIssues).toEqual([
    {
      path: "FRD.data.all",
      actualOrder: ["FRD-AAA", "FRD-MMM", "FRD-ZZZ"],
      expectedOrder: ["FRD-ZZZ", "FRD-MMM", "FRD-AAA"],
    },
  ]);

  const fixed = fixPropertyOrder(document, schema);
  expect(fixed.fixedCount).toBe(1);
  expect(Object.keys(fixed.document.FRD.data.all!)).toEqual([
    "FRD-ZZZ",
    "FRD-MMM",
    "FRD-AAA",
  ]);
});

test("property order fixes alphabetize FRR and KSI primary objects", () => {
  const document = {
    FRR: {
      VDR: { info: {}, data: {} },
      CDS: { info: {}, data: {} },
      CMT: { info: {}, data: {} },
    },
    KSI: {
      MLA: {
        id: "KSI-MLA",
        name: "Monitoring, Logging, and Auditing",
        web_name: "Monitoring, Logging, and Auditing",
        short_name: "MLA",
        status: "stable",
        indicators: {},
      },
      CNA: {
        id: "KSI-CNA",
        name: "Cloud Native Architecture",
        web_name: "Cloud Native Architecture",
        short_name: "CNA",
        status: "stable",
        indicators: {},
      },
      CMT: {
        id: "KSI-CMT",
        name: "Configuration Management",
        web_name: "Configuration Management",
        short_name: "CMT",
        status: "stable",
        indicators: {},
      },
    },
  } as unknown as RulesDocument;

  const schema = loadSchemaDocument();
  const checkIssues = collectPropertyOrderIssues(document, schema);
  expect(checkIssues).toEqual([
    {
      path: "FRR",
      actualOrder: ["VDR", "CDS", "CMT"],
      expectedOrder: ["CDS", "CMT", "VDR"],
    },
    {
      path: "KSI",
      actualOrder: ["MLA", "CNA", "CMT"],
      expectedOrder: ["CMT", "CNA", "MLA"],
    },
  ]);

  const fixed = fixPropertyOrder(document, schema);
  expect(fixed.fixedCount).toBe(2);
  expect(Object.keys(fixed.document.FRR)).toEqual(["CDS", "CMT", "VDR"]);
  expect(Object.keys(fixed.document.KSI)).toEqual(["CMT", "CNA", "MLA"]);
});

test("only FRP and CSO take priority over source order in FRR subsets", () => {
  const schema = loadSchemaDocument();
  const document = {
    FRR: {
      ABC: {
        info: {
          subsets: { ZZZ: {}, CSO: {}, CSX: {}, FRP: {}, AAA: {} },
          "20x": { subsets: { ZZZ: {}, CSX: {}, AAA: {} } },
        },
        data: {
          all: { AAA: {}, CSO: {}, ZZZ: {}, FRP: {}, AGP: {} },
          "20x": { ZZZ: {}, CSO: {}, AAA: {} },
        },
      },
    },
  } as unknown as RulesDocument;

  const fixed = fixPropertyOrder(document, schema);
  expect(fixed.fixedCount).toBe(3);
  const { info, data } = fixed.document.FRR.ABC!;
  expect(Object.keys(info.subsets!)).toEqual(["FRP", "CSO", "ZZZ", "CSX", "AAA"]);
  expect(Object.keys(info["20x"]!.subsets!)).toEqual(["ZZZ", "CSX", "AAA"]);
  expect(Object.keys(data.all!)).toEqual(["FRP", "CSO", "AAA", "ZZZ", "AGP"]);
  expect(Object.keys(data["20x"]!)).toEqual(["CSO", "ZZZ", "AAA"]);
  expect(collectPropertyOrderIssues(fixed.document, schema)).toEqual([]);
});

test("property order fixes follow schema order for referenced data containers", () => {
  const schema = {
    type: "object",
    properties: {
      FRR: {
        type: "object",
        patternProperties: {
          "^[A-Z]{3}$": {
            type: "object",
            properties: {
              info: {
                type: "object",
                properties: {
                  effective: {
                    type: "object",
                    properties: {
                      rev5: { type: "string" },
                      "20x": { type: "string" },
                    },
                  },
                },
              },
              data: { $ref: "#/$defs/data_container_frr" },
            },
          },
        },
      },
    },
    $defs: {
      data_container_frd: {
        type: "object",
        properties: {
          all: { type: "object" },
          "20x": { type: "object" },
          rev5: { type: "object" },
        },
      },
      data_container_frr: {
        type: "object",
        properties: {
          all: { type: "object" },
          "20x": { type: "object" },
          rev5: { type: "object" },
        },
      },
    },
  };

  const document = {
    FRR: {
      ABC: {
        info: {
          effective: {
            rev5: "2024-01-01",
            "20x": "2025-01-01",
          },
        },
        data: {
          rev5: {},
          all: {},
          "20x": {},
        },
      },
    },
  } as unknown as RulesDocument;

  const checkIssues = collectPropertyOrderIssues(document, schema);
  expect(checkIssues).toEqual([
    {
      path: "FRR.ABC.data",
      actualOrder: ["rev5", "all", "20x"],
      expectedOrder: ["all", "20x", "rev5"],
    },
  ]);

  const fixed = fixPropertyOrder(document, schema);
  expect(fixed.fixedCount).toBe(1);
  expect(Object.keys(fixed.document.FRR.ABC!.data)).toEqual([
    "all",
    "20x",
    "rev5",
  ]);
  expect(Object.keys(fixed.document.FRR.ABC!.info.effective as object)).toEqual(
    ["rev5", "20x"],
  );
});
