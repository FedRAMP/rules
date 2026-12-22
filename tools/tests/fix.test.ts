import { rulesTest } from "./rules-test";
import { expect, test } from "bun:test";

import { collectCrossReferenceIssues } from "../src/consistency";
import {
  applyAutoFixes,
  applyDisplayNamesFix,
  applyRelatedFix,
  applySubsetAffectsFix,
  collectAutoFixPlan,
  collectDisplayNamesFixPlan,
  collectOrderFixPlan,
  collectRelatedFixPlan,
  collectSubsetAffectsFixPlan,
} from "../src/fix";
import { loadSchemaDocument } from "../src/rules";
import type { RulesDocument } from "../src/types";

rulesTest("the auto-fix planner reflects each rules document", (document, _path, base) => {
  const schema = loadSchemaDocument();
  const plan = collectAutoFixPlan(document, schema, base);
  const displayNamesPlan = collectDisplayNamesFixPlan(document, base);
  const orderPlan = collectOrderFixPlan(document, schema);
  const relatedPlan = collectRelatedFixPlan(document);
  const subsetAffectsPlan = collectSubsetAffectsFixPlan(document);

  expect(plan.definitionTermIssueCount).toBe(0);
  expect(plan.termSyncIssueCount, "Term synchronization issues").toBe(0);
  expect(plan.idIssueCount).toBe(0);
  expect(plan.needsTermsFix).toBe(false);
  expect(plan.needsIdsFix).toBe(false);
  expect(plan.propertyOrderIssueCount).toBe(orderPlan.issueCount);
  expect(plan.needsOrderFix).toBe(orderPlan.needsFix);
  expect(plan.inlineRuleDisplayNameIssueCount).toBe(
    displayNamesPlan.issueCount,
  );
  expect(plan.needsDisplayNamesFix).toBe(displayNamesPlan.needsFix);
  expect(plan.relatedRuleIssueCount).toBe(relatedPlan.issueCount);
  expect(plan.needsRelatedFix).toBe(relatedPlan.needsFix);
  expect(plan.subsetApplicabilityAffectsIssueCount).toBe(
    subsetAffectsPlan.issueCount,
  );
  expect(plan.needsSubsetAffectsFix).toBe(subsetAffectsPlan.needsFix);
});

test("auto-fix applies ID, term, related, subset-affects, and property-order fixes in one pass", () => {
  const schema = {
    type: "object",
    properties: {
      info: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          version: { type: "string" },
          last_updated: { type: "string" },
        },
      },
      FRD: {
        type: "object",
        properties: {
          info: { type: "object" },
          data: {
            type: "object",
            properties: {
              all: {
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
      FRR: {
        type: "object",
        properties: {
          MAS: {
            type: "object",
            properties: {
              info: { type: "object" },
              data: {
                type: "object",
                properties: {
                  all: {
                    $ref: "#/$defs/frr_requirements_map",
                  },
                },
              },
            },
          },
        },
      },
      KSI: {
        type: "object",
      },
    },
    $defs: {
      frd_definition: {
        type: "object",
        properties: {
          term: { type: "string" },
          alts: { type: "array" },
          ignore_in_terms: { type: "boolean" },
          definition: { type: "string" },
          updated: { type: "array" },
        },
      },
      frr_data_subset_name: {
        enum: ["CSO"],
      },
      frr_requirements_map: {
        type: "object",
        propertyNames: { $ref: "#/$defs/frr_data_subset_name" },
        additionalProperties: { $ref: "#/$defs/frr_requirements_subset_group" },
      },
      frr_requirements_subset_group: {
        type: "object",
        patternProperties: {
          "^[A-Z]{3}-[A-Z]{3}-[A-Z0-9]{3}$": {
            type: "object",
            properties: {
              name: { type: "string" },
              statement: { type: "string" },
              related: { type: "array" },
              force: { type: "string" },
              affects: { type: "array" },
              terms: { type: "array" },
              updated: { type: "array" },
            },
          },
        },
      },
    },
  };

  const document = {
    info: {
      title: "Test",
      description: "Test",
      version: "09",
      last_updated: "2026-04-12",
    },
    FRD: {
      info: {},
      data: {
        all: {
          "FRD-AGY": {
            term: "agency",
            alts: ["agency"],
            definition: "Test definition",
            updated: [],
          },
          "FRD-MST": {
            term: "MUST",
            ignore_in_terms: true,
            definition: "Test definition",
            updated: [],
          },
        },
      },
    },
    FRR: {
      MAS: {
        info: {
          subsets: {
            CSO: {
              name: "Provider",
              description: "Provider subset.",
              applicability: {
                types: ["20x", "Rev5"],
                paths: ["Program", "Agency"],
                classes: ["A", "B", "C", "D"],
                affects: ["Agencies"],
              },
            },
          },
        },
        data: {
          all: {
            CSO: {
              "MAS-CSX-TST": {
                force: "MUST",
                statement:
                  "Providers MUST notify an agency and follow MAS-CSO-REF.",
                related: ["MAS-CSO-OLD"],
                affects: ["Providers"],
                name: "Test requirement",
                terms: ["MUST"],
                updated: [],
              },
              "MAS-CSO-REF": {
                name: "Referenced requirement",
                statement: "Providers MUST retain the reference.",
                force: "MUST",
                affects: ["Providers"],
                terms: [],
                updated: [],
              },
              "MAS-CSO-OLD": {
                name: "Existing related requirement",
                statement: "Providers MUST retain existing related entries.",
                force: "MUST",
                affects: ["Providers"],
                terms: [],
                updated: [],
              },
            },
          },
        },
      },
    },
    KSI: {},
  } as unknown as RulesDocument;

  const plan = collectAutoFixPlan(document, schema);
  expect(plan).toEqual({
    definitionTermIssueCount: 1,
    termSyncIssueCount: 1,
    idIssueCount: 1,
    inlineRuleDisplayNameIssueCount: 1,
    relatedRuleIssueCount: 1,
    subsetApplicabilityAffectsIssueCount: 1,
    propertyOrderIssueCount: 1,
    needsTermsFix: true,
    needsIdsFix: true,
    needsDisplayNamesFix: true,
    needsRelatedFix: true,
    needsSubsetAffectsFix: true,
    needsOrderFix: true,
  });

  const result = applyAutoFixes(document, schema, {
    entryDate: "2026-04-19",
    addTermComments: true,
  });

  expect(result.definitionTermFixedCount).toBe(1);
  expect(result.termSyncFixedCount).toBe(1);
  expect(result.idFixedCount).toBe(1);
  expect(result.idSkippedCount).toBe(0);
  expect(result.inlineRuleDisplayNameFixedCount).toBe(1);
  expect(result.relatedRuleFixedCount).toBe(1);
  expect(result.subsetApplicabilityAffectsFixedCount).toBe(1);
  expect(result.propertyOrderFixedCount).toBe(1);
  expect(result.document.info.version).toBe("09");
  expect(result.document.info.last_updated).toBe("2026-04-19");
  const updates = result.document.FRR.MAS!.data.all!.CSO!["MAS-CSO-TST"]!.updated;
  expect(updates).toHaveLength(1);
  expect(updates[0]!.version).toBe("09");
  expect(updates[0]!.comment).toContain('Renamed to "MAS-CSO-TST".');
  expect(updates[0]!.comment).toContain("Updated the related terms.");
  expect(updates[0]).not.toHaveProperty("date");
  expect(result.document.FRD.data.all!["FRD-AGY"]!.term).toBe("Agency");
  expect(result.document.FRR.MAS!.data.all!.CSO!["MAS-CSO-TST"]!.terms).toEqual(
    ["Agency"],
  );
  expect(
    result.document.FRR.MAS!.data.all!.CSO!["MAS-CSO-TST"]!.statement,
  ).toBe(
    "Providers MUST notify an agency and follow MAS-CSO-REF (Referenced requirement).",
  );
  expect(
    result.document.FRR.MAS!.data.all!.CSO!["MAS-CSO-TST"]!.related,
  ).toEqual(["MAS-CSO-OLD", "MAS-CSO-REF"]);
  expect(
    (result.document.FRR.MAS!.info as any).subsets.CSO.applicability.affects,
  ).toEqual(["Providers"]);
  expect(
    Object.keys(result.document.FRR.MAS!.data.all!.CSO!["MAS-CSO-TST"]!),
  ).toEqual([
    "name",
    "statement",
    "related",
    "force",
    "affects",
    "terms",
    "updated",
  ]);
});

test("rule ID checks and fixes preserve historical references in updated", () => {
  const updated = [
    {
      version: "33",
      comment: "Replaced ABC-CSO-OLD with ABC-CSO-NEW and retired KSI-TST-OLD.",
    },
  ];
  const document = {
    info: { last_updated: "2026-04-12" },
    FRD: { data: {} },
    FRR: {
      ABC: {
        info: {},
        data: {
          all: {
            CSO: {
              "ABC-CSO-NEW": { name: "New rule" },
              "ABC-CSO-TST": {
                name: "Test rule",
                statement: "See ABC-CSO-OLD.",
                updated: structuredClone(updated),
              },
            },
          },
        },
      },
    },
    KSI: {},
  } as unknown as RulesDocument;

  expect(collectCrossReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-TST.statement",
      message: "referenced FRR requirement ID ABC-CSO-OLD does not exist.",
    },
  ]);

  const source = document.FRR.ABC!.data.all!.CSO!["ABC-CSO-TST"]!;
  source.statement = "See ABC-CSO-NEW.";
  const fixed = applyAutoFixes(document, loadSchemaDocument()).document;
  const rule = fixed.FRR.ABC!.data.all!.CSO!["ABC-CSO-TST"]!;
  expect(rule.statement).toBe("See ABC-CSO-NEW (New rule).");
  expect(rule.related).toEqual(["ABC-CSO-NEW"]);
  expect(rule.updated).toEqual(updated);
  expect(collectCrossReferenceIssues(fixed)).toEqual([]);
});

test("subset-affects fix synchronizes FRR subset applicability affects", () => {
  const document = {
    info: {
      title: "Test",
      description: "Test",
      version: "01",
      last_updated: "2026-04-12",
    },
    FRD: { info: {}, data: { all: {} } },
    FRR: {
      ABC: {
        info: {
          subsets: {
            FRP: {
              name: "FedRAMP",
              description: "FedRAMP subset.",
              applicability: {
                types: ["20x", "Rev5"],
                paths: ["Program", "Agency"],
                classes: ["A", "B", "C", "D"],
                affects: ["Providers"],
              },
            },
          },
        },
        data: {
          all: {
            FRP: {
              "ABC-FRP-AAA": {
                name: "FedRAMP Rule",
                statement: "FedRAMP MUST do the thing.",
                force: "MUST",
                affects: ["FedRAMP"],
              },
            },
          },
          "20x": {
            FRP: {
              "ABC-FRP-BBB": {
                name: "Agency Rule",
                statement: "Agencies MUST do the thing.",
                force: "MUST",
                affects: ["Agencies"],
              },
            },
          },
        },
      },
    },
    KSI: {},
  } as unknown as RulesDocument;

  expect(collectSubsetAffectsFixPlan(document)).toEqual({
    issueCount: 1,
    needsFix: true,
  });

  const result = applySubsetAffectsFix(document);

  expect(result.fixedCount).toBe(1);
  expect(
    (result.document.FRR.ABC!.info as any).subsets.FRP.applicability.affects,
  ).toEqual(["Agencies", "FedRAMP"]);
});

test("related fix adds detected rules without deleting existing related entries", () => {
  const document = {
    info: {
      title: "Test",
      description: "Test",
      version: "01",
      last_updated: "2026-04-12",
    },
    FRD: { info: {}, data: { all: {} } },
    FRR: {
      ABC: {
        info: {},
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement: "Providers MUST follow ABC-CSO-BBB.",
                related: ["ABC-CSO-OLD"],
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-BBB": {
                name: "Detected Rule",
                statement: "Providers MUST do the detected thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-OLD": {
                name: "Existing Rule",
                statement: "Providers MUST do the existing thing.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
    KSI: {},
  } as unknown as RulesDocument;

  expect(collectRelatedFixPlan(document)).toEqual({
    issueCount: 1,
    needsFix: true,
  });

  const result = applyRelatedFix(document);

  expect(result.fixedCount).toBe(1);
  expect(
    result.document.FRR.ABC!.data.all!.CSO!["ABC-CSO-AAA"]!.related,
  ).toEqual(["ABC-CSO-OLD", "ABC-CSO-BBB"]);
});

test("related fix adds detected KSI IDs without deleting existing related entries", () => {
  const document = {
    info: {
      title: "Test",
      description: "Test",
      version: "01",
      last_updated: "2026-04-12",
    },
    FRD: { info: {}, data: { all: {} } },
    FRR: {
      ABC: {
        info: {},
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement: "Providers MUST follow KSI-IAM-AAA.",
                related: ["ABC-CSO-OLD"],
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-OLD": {
                name: "Existing Rule",
                statement: "Providers MUST do the existing thing.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
    KSI: {
      IAM: {
        indicators: {
          "KSI-IAM-AAA": {
            name: "Identity Verification",
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectRelatedFixPlan(document)).toEqual({
    issueCount: 1,
    needsFix: true,
  });

  const result = applyRelatedFix(document);

  expect(result.fixedCount).toBe(1);
  expect(
    result.document.FRR.ABC!.data.all!.CSO!["ABC-CSO-AAA"]!.related,
  ).toEqual(["ABC-CSO-OLD", "KSI-IAM-AAA"]);
});

test("display names fix adds parenthesized rule names and repairs unparenthesized names", () => {
  const document = {
    info: {
      title: "Test",
      description: "Test",
      version: "01",
      last_updated: "2026-04-12",
    },
    FRD: { info: {}, data: { all: {} } },
    FRR: {
      ABC: {
        info: {},
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement:
                  "Providers MUST follow ABC-CSO-BBB and ABC-CSO-CCC Target Rule C.",
                note: "ABC-CSO-DDD (Target Rule D) is already formatted.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-BBB": {
                name: "Target Rule B",
                statement: "Providers MUST do the detected thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-CCC": {
                name: "Target Rule C",
                statement: "Providers MUST do the repaired thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-DDD": {
                name: "Target Rule D",
                statement: "Providers MUST do the formatted thing.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
    KSI: {},
  } as unknown as RulesDocument;

  expect(collectDisplayNamesFixPlan(document)).toEqual({
    issueCount: 2,
    needsFix: true,
  });

  const result = applyDisplayNamesFix(document);

  expect(result.fixedCount).toBe(2);
  expect(
    result.document.FRR.ABC!.data.all!.CSO!["ABC-CSO-AAA"]!.statement,
  ).toBe(
    "Providers MUST follow ABC-CSO-BBB (Target Rule B) and ABC-CSO-CCC (Target Rule C).",
  );
  expect(result.document.FRR.ABC!.data.all!.CSO!["ABC-CSO-AAA"]!.note).toBe(
    "ABC-CSO-DDD (Target Rule D) is already formatted.",
  );
});

test("display names fix adds parenthesized KSI indicator names and repairs unparenthesized names", () => {
  const document = {
    info: {
      title: "Test",
      description: "Test",
      version: "01",
      last_updated: "2026-04-12",
    },
    FRD: { info: {}, data: { all: {} } },
    FRR: {
      ABC: {
        info: {},
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement:
                  "Providers MUST follow KSI-IAM-AAA and KSI-IAM-BBB Identity Boundary.",
                note: "KSI-IAM-CCC (Credential Review) is already formatted.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
    KSI: {
      IAM: {
        indicators: {
          "KSI-IAM-AAA": {
            name: "Identity Verification",
          },
          "KSI-IAM-BBB": {
            name: "Identity Boundary",
          },
          "KSI-IAM-CCC": {
            name: "Credential Review",
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectDisplayNamesFixPlan(document)).toEqual({
    issueCount: 2,
    needsFix: true,
  });

  const result = applyDisplayNamesFix(document);

  expect(result.fixedCount).toBe(2);
  expect(
    result.document.FRR.ABC!.data.all!.CSO!["ABC-CSO-AAA"]!.statement,
  ).toBe(
    "Providers MUST follow KSI-IAM-AAA (Identity Verification) and KSI-IAM-BBB (Identity Boundary).",
  );
  expect(result.document.FRR.ABC!.data.all!.CSO!["ABC-CSO-AAA"]!.note).toBe(
    "KSI-IAM-CCC (Credential Review) is already formatted.",
  );
});
