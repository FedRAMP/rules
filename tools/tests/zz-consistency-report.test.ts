import { rulesTest, RulesFailure } from "./rules-test";
import { expect, test } from "bun:test";

import {
  collectConsistencyChecks,
  collectDuplicateRuleIdIssues,
  collectDuplicateRuleNameIssues,
  collectAuditHistoryIssues,
  collectFrrSubsetApplicabilityAffectsIssues,
  collectFrrSubsetDeclarationIssues,
  collectFrrSubsetIdentityIssues,
  collectFrrSubsetForceOrderWarnings,
  collectFrrUnusedSubsetWarnings,
  collectInlineRuleDisplayNameIssues,
  collectRelatedRuleReferenceIssues,
  formatConsistencyIssues,
  formatConsistencyReport,
} from "../src/consistency";
import type { RulesDocument } from "../src/types";

rulesTest("consistency validation report", (document, _path, base) => {
  const checks = collectConsistencyChecks(document, base);

  const failures = checks.filter(check => check.issues.length);
  if (failures.length) {
    throw new RulesFailure(
      failures.flatMap(({ issues }) =>
        issues.map((i) => i.summary ?? `${i.location} — ${i.message}`),
      ),
      failures.map(check => formatConsistencyIssues(check.title, check.issues)).join("\n"),
    );
  }
});

test("duplicate rule IDs fail consistency validation", () => {
  const document = {
    FRD: {
      data: {
        all: {},
      },
    },
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-001": {
                name: "Common Rule",
                statement: "Providers MUST do the thing.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
          rev5: {
            CSO: {
              "ABC-CSO-001": {
                name: "Rev5 Rule",
                statement: "Providers MUST do the other thing.",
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

  expect(collectDuplicateRuleIdIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-001",
      message:
        "requirement ID ABC-CSO-001 appears in multiple locations: " +
        "FRR.ABC.data.all.CSO.ABC-CSO-001, FRR.ABC.data.rev5.CSO.ABC-CSO-001.",
    },
  ]);
});

test("duplicate rule names fail consistency validation", () => {
  const document = {
    FRD: {
      data: {
        all: {},
      },
    },
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-001": {
                name: "Shared Rule Name",
                statement: "Providers MUST do the thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-002": {
                name: "Shared Rule Name",
                statement: "Providers MUST do the other thing.",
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

  expect(collectDuplicateRuleNameIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-001",
      message:
        'requirement name "Shared Rule Name" appears in multiple locations: ' +
        "FRR.ABC.data.all.CSO.ABC-CSO-001, FRR.ABC.data.all.CSO.ABC-CSO-002.",
    },
  ]);
});

test("updated histories use the order defined outside the schema", () => {
  const document = {
    FRD: {
      data: {
        all: {
          "FRD-TST": {
            term: "Test",
            definition: "Test definition.",
            updated: [
              { version: "2026.11.02.01", comment: "Older change." },
              { version: "33", comment: "Newer change." },
            ],
          },
        },
      },
    },
    FRR: {},
    KSI: {},
  } as unknown as RulesDocument;

  expect(collectAuditHistoryIssues(document)).toEqual([
    {
      location: "FRD.data.all.FRD-TST.updated",
      message:
        "updated history must be sorted newest-first; found 2026.11.02.01, 33.",
    },
  ]);
});

function subsetDocument(
  id: string,
  name: string,
  description: string,
  firstId = "NEW",
) {
  return {
    FRR: {
      ABC: {
        info: {
          subsets: {
            [firstId]: {
              name: "Review",
              description: "Review records.",
              applicability: { classes: ["B"] },
            },
          },
        },
        data: {},
      },
      DEF: {
        info: {
          "20x": {
            subsets: {
              [id]: { name, description, applicability: { classes: ["C"] } },
            },
          },
        },
        data: {},
      },
    },
  } as unknown as RulesDocument;
}

test("FRR subset identities allow new triples and reuse with different applicability", () => {
  for (const document of [
    subsetDocument("NEW", "Review", "Review records."),
    subsetDocument("OTH", "Audit", "Audit records."),
  ]) {
    expect(collectFrrSubsetIdentityIssues(document)).toEqual([]);
  }
});

test("FRR subset IAS allows different descriptions but still requires a consistent name", () => {
  const document = subsetDocument("IAS", "Review", "Audit records.", "IAS");
  expect(collectFrrSubsetIdentityIssues(document)).toEqual([]);

  document.FRR.ABC!.info.subsets!.IAS!.name = "Audit";
  const issues = collectFrrSubsetIdentityIssues(document);
  expect(issues).toHaveLength(1);
  expect(issues[0]!.summary).toContain("Use the same name for IAS");
  expect(issues[0]!.summary).toContain('Name (1/2) — "Audit"');
  expect(issues[0]!.summary).toContain('Name (1/2) — "Review"');
  expect(issues[0]!.summary).not.toContain("Description");
  expect(issues[0]!.message).not.toContain("description");
});

test("FRR subset IAS can share a description with another ID but cannot share its name", () => {
  const document = subsetDocument("IAS", "Audit", "Review records.");
  expect(collectFrrSubsetIdentityIssues(document)).toEqual([]);

  document.FRR.ABC!.info.subsets!.NEW!.name = "Audit";
  const issues = collectFrrSubsetIdentityIssues(document);
  expect(issues).toHaveLength(1);
  expect(issues[0]!.message).toContain('subset name "Audit"');
});

test("FRR subset conflicts identify both declarations and the shared field", () => {
  for (const [id, name, description, field] of [
    ["NEW", "Audit", "Audit records.", "ID"],
    ["NEW", "Audit", "Review records.", "ID"],
    ["NEW", "Review", "Audit records.", "ID"],
    ["OTH", "Review", "Audit records.", "name"],
    ["OTH", "Audit", "Review records.", "description"],
    ["OTH", "Review", "Review records.", "name"],
  ] as const) {
    const document = subsetDocument(id, name, description);
    const issues = collectFrrSubsetIdentityIssues(document);
    const conflict = issues.find((i) => i.message.includes(`subset ${field} `));
    expect(conflict?.location).toBe("FRR.ABC.info.subsets.NEW");
    expect(conflict?.message).toContain(`FRR.DEF.info.20x.subsets.${id}`);
    expect(conflict?.summary).toContain("FRR.*.info.subsets.NEW (ABC)");
    expect(conflict?.summary).toContain(`FRR.*.info.20x.subsets.${id} (DEF)`);
  }
});

test("FRR subset summaries rank names and descriptions independently by frequency", () => {
  const document = subsetDocument("NEW", "Audit", "Audit records.");
  document.FRR.GHI = structuredClone(document.FRR.ABC!);
  const subset = document.FRR.GHI.info.subsets!.NEW!;
  subset.name = "Audit";

  const issues = collectFrrSubsetIdentityIssues(document);
  expect(issues).toHaveLength(1);
  expect(issues[0]!.summary).toBe(
    `Use the same name and description for NEW or assign distinct IDs.
Name (2/3) — "Audit"
  FRR.*.info.20x.subsets.NEW (DEF)
  FRR.*.info.subsets.NEW (GHI)
Name (1/3) — "Review"
  FRR.*.info.subsets.NEW (ABC)
Description (2/3) — "Review records."
  FRR.*.info.subsets.NEW (ABC, GHI)
Description (1/3) — "Audit records."
  FRR.*.info.20x.subsets.NEW (DEF)`,
  );
});

test("FRR subset lookups include all declarations and respect local data scope", () => {
  const document = subsetDocument("OTH", "Audit", "Audit records.");
  const section = document.FRR.DEF!;
  const subsets = { XYZ: { name: "Audit", description: "Different." } };
  Object.assign(section.info, { rev5: { subsets }, "A-130": { subsets } });
  section.data.all = { NEW: {} };
  const issues = collectFrrSubsetIdentityIssues(document);
  expect(issues).toHaveLength(1);
  expect(issues[0]!.message).toContain("FRR.DEF.info.rev5.subsets.XYZ");
  expect(issues[0]!.message).toContain("FRR.DEF.info.A-130.subsets.XYZ");
  expect(issues[0]!.summary).toContain(
    `ID (2/3) — "XYZ"
  FRR.*.info.rev5.subsets.XYZ (DEF)
  FRR.*.info.A-130.subsets.XYZ (DEF)`,
  );
  expect(collectFrrSubsetDeclarationIssues(document)[0]?.location).toBe(
    "FRR.DEF.data.all.NEW",
  );
});

test("FRR subset declarations include certification-specific info subsets", () => {
  const document = {
    FRR: {
      ABC: {
        info: {
          subsets: {
            CSO: { name: "Common", description: "Common subset." },
          },
          "20x": {
            subsets: {
              CSX: { name: "20x", description: "20x subset." },
            },
          },
          rev5: {
            subsets: {
              CSF: { name: "Rev5", description: "Rev5 subset." },
            },
          },
        },
        data: {
          all: {
            CSO: {},
          },
          "20x": {
            CSO: {},
            CSX: {},
          },
          rev5: {
            CSO: {},
            CSF: {},
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectFrrSubsetDeclarationIssues(document)).toEqual([]);
});

test("FRR subset applicability affects match corresponding requirement affects", () => {
  const document = {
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
          rev5: {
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
  } as unknown as RulesDocument;

  expect(collectFrrSubsetApplicabilityAffectsIssues(document)).toEqual([
    {
      location: "FRR.ABC.info.subsets.FRP.applicability.affects",
      message:
        "applicability.affects must match corresponding requirement affects arrays. " +
        "Expected: Agencies, FedRAMP; found: Providers.",
    },
  ]);

  (document.FRR.ABC!.info as any).subsets.FRP.applicability.affects = [
    "Agencies",
    "FedRAMP",
  ];

  expect(collectFrrSubsetApplicabilityAffectsIssues(document)).toEqual([]);
});

test("FRR subset applicability affects require a populated affects array when rules exist", () => {
  const document = {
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
                affects: [],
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
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectFrrSubsetApplicabilityAffectsIssues(document)).toEqual([
    {
      location: "FRR.ABC.info.subsets.FRP.applicability.affects",
      message:
        "applicability.affects must list every party used by corresponding requirement affects arrays. " +
        "Expected: FedRAMP.",
    },
  ]);
});

test("FRR unused subset warnings detect subset declarations without rules", () => {
  const document = {
    FRR: {
      ABC: {
        info: {
          subsets: {
            CSO: { name: "Provider", description: "Provider subset." },
            FRP: { name: "FedRAMP", description: "FedRAMP subset." },
          },
          "20x": {
            subsets: {
              CSX: { name: "20x", description: "20x subset." },
            },
          },
        },
        data: {
          all: {
            CSO: {
              "ABC-CSO-001": {
                name: "Provider Rule",
                statement: "Providers MUST do the thing.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
            FRP: {},
          },
          "20x": {
            CSX: {},
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectFrrUnusedSubsetWarnings(document)).toEqual([
    {
      location: "FRR.ABC.info.subsets.FRP",
      message:
        "subset FRP is declared but has no corresponding rules in FRR.ABC.data.",
    },
    {
      location: "FRR.ABC.info.20x.subsets.CSX",
      message:
        "subset CSX is declared but has no corresponding rules in FRR.ABC.data.",
    },
  ]);

  (document.FRR.ABC!.data["20x"]!.CSX as any)["ABC-CSX-001"] = {
    name: "20x Rule",
    statement: "Providers MUST do the 20x thing.",
    force: "MUST",
    affects: ["Providers"],
  };

  expect(collectFrrUnusedSubsetWarnings(document)).toEqual([
    {
      location: "FRR.ABC.info.subsets.FRP",
      message:
        "subset FRP is declared but has no corresponding rules in FRR.ABC.data.",
    },
  ]);
});

test.each(["all", "20x", "rev5"] as const)(
  "FRR unused subset warnings detect missing %s subsets",
  (scope) => {
    const subsets = {
      CSO: { name: "Provider", description: "Provider subset." },
    };
    const document = {
      FRR: {
        ABC: {
          info: scope === "all" ? { subsets } : { [scope]: { subsets } },
          data: { all: {}, "20x": {}, rev5: {} },
        },
      },
    } as unknown as RulesDocument;
    const expectedWarnings = [
      {
        location: `FRR.ABC.info.${scope === "all" ? "" : `${scope}.`}subsets.CSO`,
        message:
          "subset CSO is declared but has no corresponding rules in FRR.ABC.data.",
      },
    ];

    expect(collectFrrUnusedSubsetWarnings(document)).toEqual(expectedWarnings);

    // A missing data bucket must also produce a warning.
    delete document.FRR.ABC!.data[scope];
    expect(collectFrrUnusedSubsetWarnings(document)).toEqual(expectedWarnings);

    const requirements = {
      "ABC-CSO-001": {
        name: "Provider Rule",
        statement: "Providers MUST do the thing.",
        force: "MUST" as const,
        affects: ["Providers" as const],
        updated: [],
      },
    };
    const otherScope = scope === "20x" ? "rev5" : "20x";
    document.FRR.ABC!.data[otherScope] = { CSO: requirements };

    // Common declarations can be used in any scope; framework declarations
    // must have rules in their own framework's data bucket.
    expect(collectFrrUnusedSubsetWarnings(document)).toEqual(
      scope === "all" ? [] : expectedWarnings,
    );

    document.FRR.ABC!.data[scope] = { CSO: requirements };
    expect(collectFrrUnusedSubsetWarnings(document)).toEqual([]);
  },
);

test("FRR subset force order warnings detect out-of-order groups", () => {
  const document = {
    FRR: {
      ABC: {
        info: {
          subsets: {
            CSO: { name: "Provider", description: "Provider subset." },
          },
        },
        data: {
          all: {
            CSO: {
              "ABC-CSO-001": {
                name: "Must Rule",
                statement: "Providers MUST do the first thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-002": {
                name: "Should Rule",
                statement: "Providers SHOULD do the second thing.",
                force: "SHOULD",
                affects: ["Providers"],
              },
              "ABC-CSO-003": {
                name: "Must Not Rule",
                statement: "Providers MUST NOT do the third thing.",
                force: "MUST NOT",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectFrrSubsetForceOrderWarnings(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO",
      message:
        "expected force groups MUST, MUST NOT, SHOULD, SHOULD NOT, MAY; found MUST, SHOULD, MUST NOT.",
    },
  ]);

  const orderedRequirements = document.FRR.ABC!.data.all!.CSO!;
  const shouldRequirement = orderedRequirements["ABC-CSO-002"]!;
  delete orderedRequirements["ABC-CSO-002"];
  orderedRequirements["ABC-CSO-002"] = shouldRequirement;

  expect(collectFrrSubsetForceOrderWarnings(document)).toEqual([]);
});

test("FRR subset force order warnings use class-specific force values", () => {
  const document = {
    FRR: {
      ABC: {
        info: {
          subsets: {
            CSO: { name: "Provider", description: "Provider subset." },
          },
        },
        data: {
          all: {
            CSO: {
              "ABC-CSO-001": {
                name: "Class Should Rule",
                varies_by_class: {
                  a: {
                    statement: "Class A providers SHOULD do the first thing.",
                    force: "SHOULD",
                  },
                },
                affects: ["Providers"],
              },
              "ABC-CSO-002": {
                name: "Class Must Rule",
                varies_by_class: {
                  a: {
                    statement: "Class A providers MUST do the second thing.",
                    force: "MUST",
                  },
                },
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectFrrSubsetForceOrderWarnings(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO",
      message:
        "expected force groups MUST, MUST NOT, SHOULD, SHOULD NOT, MAY; found SHOULD, MUST.",
    },
  ]);
});

test("related rule references cover inline FRR IDs in requirement text fields", () => {
  const document = {
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement: "Providers MUST follow ABC-CSO-BBB.",
                note: "Also see ABC-CSO-CCC.",
                notes: [
                  "This note has no rule mention.",
                  "Coordinate with ABC-CSO-DDD.",
                ],
                following_information: ["Map the outcome to ABC-CSO-EEE."],
                following_information_bullets: [
                  "Escalate when ABC-CSO-FFF applies.",
                ],
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-BBB": {
                name: "Target Rule B",
                statement: "Providers MUST do the thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-CCC": {
                name: "Target Rule C",
                statement: "Providers MUST do the other thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-DDD": {
                name: "Target Rule D",
                statement: "Providers MUST do the final thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-EEE": {
                name: "Target Rule E",
                statement: "Providers MUST document the outcome.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-FFF": {
                name: "Target Rule F",
                statement: "Providers MUST escalate the outcome.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-GGG": {
                name: "Target Rule G",
                statement: "Providers MUST preserve the outcome.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related",
      message:
        "related must be an array containing mentioned rule IDs: " +
        "ABC-CSO-BBB in FRR.ABC.data.all.CSO.ABC-CSO-AAA.statement; " +
        "ABC-CSO-CCC in FRR.ABC.data.all.CSO.ABC-CSO-AAA.note; " +
        "ABC-CSO-DDD in FRR.ABC.data.all.CSO.ABC-CSO-AAA.notes[1]; " +
        "ABC-CSO-EEE in FRR.ABC.data.all.CSO.ABC-CSO-AAA.following_information[0]; " +
        "ABC-CSO-FFF in FRR.ABC.data.all.CSO.ABC-CSO-AAA.following_information_bullets[0].",
    },
  ]);

  const sourceRequirement = document.FRR.ABC?.data.all?.CSO?.["ABC-CSO-AAA"];
  expect(sourceRequirement).toBeDefined();
  if (!sourceRequirement) {
    throw new Error("expected source requirement fixture to exist");
  }

  sourceRequirement.related = [
    "ABC-CSO-BBB",
    "ABC-CSO-CCC",
    "ABC-CSO-EEE",
    "ABC-CSO-FFF",
  ];

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related",
      message:
        "related is missing mentioned rule IDs: " +
        "ABC-CSO-DDD in FRR.ABC.data.all.CSO.ABC-CSO-AAA.notes[1].",
    },
  ]);

  sourceRequirement.related = [
    "ABC-CSO-BBB",
    "ABC-CSO-CCC",
    "ABC-CSO-DDD",
    "ABC-CSO-EEE",
    "ABC-CSO-FFF",
  ];

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([]);

  sourceRequirement.related.push("ABC-CSO-GGG");

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related[5]",
      message:
        "related ID ABC-CSO-GGG is not mentioned in statement, note, notes, following_information, " +
        "following_information_bullets, or varies_by_class text.",
    },
  ]);
});

test("related rule references cover class-specific statements and following information", () => {
  const document = {
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                varies_by_class: {
                  b: {
                    statement:
                      "Providers with Class B MUST follow ABC-CSO-BBB.",
                    following_information: ["Document ABC-CSO-CCC evidence."],
                    force: "MUST",
                  },
                  c: {
                    statement: "Providers with Class C MUST do the thing.",
                    force: "MUST",
                  },
                },
                related: ["ABC-CSO-BBB"],
                affects: ["Providers"],
              },
              "ABC-CSO-BBB": {
                name: "Target Rule B",
                statement: "Providers MUST do the thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-CCC": {
                name: "Target Rule C",
                statement: "Providers MUST document the evidence.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related",
      message:
        "related is missing mentioned rule IDs: " +
        "ABC-CSO-CCC in FRR.ABC.data.all.CSO.ABC-CSO-AAA.varies_by_class.b.following_information[0].",
    },
  ]);
});

test("related rule references cover inline KSI IDs in requirement text fields", () => {
  const document = {
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement: "Providers MUST follow KSI-IAM-AAA.",
                following_information: ["Map the outcome to KSI-MLA-BBB."],
                varies_by_class: {
                  b: {
                    statement: "Class B providers MUST document KSI-CNA-CCC.",
                    following_information: ["Review KSI-SVC-DDD evidence."],
                    force: "MUST",
                  },
                },
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related",
      message:
        "related must be an array containing mentioned rule IDs: " +
        "KSI-IAM-AAA in FRR.ABC.data.all.CSO.ABC-CSO-AAA.statement; " +
        "KSI-MLA-BBB in FRR.ABC.data.all.CSO.ABC-CSO-AAA.following_information[0]; " +
        "KSI-CNA-CCC in FRR.ABC.data.all.CSO.ABC-CSO-AAA.varies_by_class.b.statement; " +
        "KSI-SVC-DDD in FRR.ABC.data.all.CSO.ABC-CSO-AAA.varies_by_class.b.following_information[0].",
    },
  ]);

  const sourceRequirement = document.FRR.ABC?.data.all?.CSO?.["ABC-CSO-AAA"];
  expect(sourceRequirement).toBeDefined();
  if (!sourceRequirement) {
    throw new Error("expected source requirement fixture to exist");
  }

  sourceRequirement.related = ["KSI-IAM-AAA", "KSI-MLA-BBB", "KSI-CNA-CCC"];

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related",
      message:
        "related is missing mentioned rule IDs: " +
        "KSI-SVC-DDD in FRR.ABC.data.all.CSO.ABC-CSO-AAA.varies_by_class.b.following_information[0].",
    },
  ]);

  sourceRequirement.related = [
    "KSI-IAM-AAA",
    "KSI-MLA-BBB",
    "KSI-CNA-CCC",
    "KSI-SVC-DDD",
  ];

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([]);

  sourceRequirement.related.push("KSI-SCR-EEE");

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related[4]",
      message:
        "related ID KSI-SCR-EEE is not mentioned in statement, note, notes, following_information, " +
        "following_information_bullets, or varies_by_class text.",
    },
  ]);
});

test("related rule references reject IDs that are not mentioned anywhere", () => {
  const document = {
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement: "Providers MUST do the source thing.",
                related: ["ABC-CSO-BBB"],
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-BBB": {
                name: "Unmentioned Rule",
                statement: "Providers MUST do the unmentioned thing.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectRelatedRuleReferenceIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.related[0]",
      message:
        "related ID ABC-CSO-BBB is not mentioned in statement, note, notes, following_information, " +
        "following_information_bullets, or varies_by_class text.",
    },
  ]);
});

test("inline rule IDs are followed by their rule names in parentheses", () => {
  const document = {
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement:
                  "Providers MUST use ABC-CSO-BBB and ABC-CSO-CCC Target Rule C.",
                note: "ABC-CSO-DDD (Target Rule D) is already formatted.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-BBB": {
                name: "Target Rule B",
                statement: "Providers MUST do the missing-name thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-CCC": {
                name: "Target Rule C",
                statement: "Providers MUST do the unparenthesized-name thing.",
                force: "MUST",
                affects: ["Providers"],
              },
              "ABC-CSO-DDD": {
                name: "Target Rule D",
                statement: "Providers MUST do the correctly formatted thing.",
                force: "MUST",
                affects: ["Providers"],
              },
            },
          },
        },
      },
    },
  } as unknown as RulesDocument;

  expect(collectInlineRuleDisplayNameIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.statement",
      message:
        "referenced FRR requirement ID ABC-CSO-BBB must be followed by its rule name in parentheses: " +
        "ABC-CSO-BBB (Target Rule B).",
    },
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.statement",
      message:
        'referenced FRR requirement ID ABC-CSO-CCC is followed by "Target Rule C" without parentheses; ' +
        "use ABC-CSO-CCC (Target Rule C).",
    },
  ]);
});

test("inline KSI IDs are followed by their indicator names in parentheses", () => {
  const document = {
    FRR: {
      ABC: {
        data: {
          all: {
            CSO: {
              "ABC-CSO-AAA": {
                name: "Source Rule",
                statement:
                  "Providers MUST use KSI-IAM-AAA and KSI-IAM-BBB Identity Boundary.",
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

  expect(collectInlineRuleDisplayNameIssues(document)).toEqual([
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.statement",
      message:
        "referenced KSI indicator ID KSI-IAM-AAA must be followed by its indicator name in parentheses: " +
        "KSI-IAM-AAA (Identity Verification).",
    },
    {
      location: "FRR.ABC.data.all.CSO.ABC-CSO-AAA.statement",
      message:
        'referenced KSI indicator ID KSI-IAM-BBB is followed by "Identity Boundary" without parentheses; ' +
        "use KSI-IAM-BBB (Identity Boundary).",
    },
  ]);
});
