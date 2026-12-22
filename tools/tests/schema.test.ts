import { rulesTest, RulesFailure } from "./rules-test";
import { expect, test } from "bun:test";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";

import { validateSchema } from "../src/schema-validation";
import {
  cloneDocument,
  loadRulesDocument,
  loadSchemaDocument,
} from "../src/rules";
import { visitIndicators, visitRequirements } from "../src/traversal";
import type { FrrSubsetDefinition, RulesDocument } from "../src/types";

type MutableRuleEntity = Record<string, unknown> & {
  statement?: string;
  force?: string;
  varies_by_class?: Record<string, unknown>;
};

function effectiveEntry() {
  return {
    is: "required",
    current_status: "Test status",
    date: {
      obtain: "2026-01-01",
      maintain: "2026-01-01",
      grace: {
        default: "2026-07-01",
        until_next_assessment: false,
      },
    },
  };
}

function subsetDefinition(
  overrides: Record<string, unknown> = {},
): FrrSubsetDefinition {
  return {
    name: "Common",
    description: "Common subset.",
    applicability: {
      types: ["20x", "Rev5"],
      paths: ["Program", "Agency"],
      classes: ["A", "B", "C", "D"],
      affects: ["Providers"],
    },
    ...overrides,
  };
}

function minimalRulesDocument(): RulesDocument {
  return {
    info: {
      title: "Test Rules",
      description: "Minimal schema fixture.",
      version: "01",
      meta: { baseline: "CR26", generated: false, source: "test", profiles: {} },
      last_updated: "2026-01-01",
    },
    FRD: {
      info: {
        name: "FedRAMP Definitions",
        short_name: "FRD",
        web_name: "definitions",
        purpose: "Define terms.",
        status: "stable",
        effective: effectiveEntry(),
      },
      data: {
        all: {},
      },
    },
    FRR: {
      ABC: {
        info: {
          name: "Example Rules",
          short_name: "ABC",
          web_name: "example-rules",
          purpose: "Exercise schema rules.",
          status: "stable",
          effective: effectiveEntry(),
        },
        data: {},
      },
    },
    KSI: {},
  } as RulesDocument;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasSingleRequirementStatement(entity: MutableRuleEntity): boolean {
  return (
    typeof entity.statement === "string" &&
    typeof entity.force === "string" &&
    !isRecord(entity.varies_by_class)
  );
}

function findFrrRequirement(
  document: RulesDocument,
  predicate: (entity: MutableRuleEntity) => boolean,
  description: string,
): MutableRuleEntity {
  let match: MutableRuleEntity | undefined;

  visitRequirements(document, ({ requirement }) => {
    const entity = requirement as unknown as MutableRuleEntity;
    if (!match && predicate(entity)) {
      match = entity;
    }
  });

  if (!match) {
    throw new Error(`Expected the rules document to contain ${description}.`);
  }

  return match;
}

test("the dataset requires a baseline and an exactly two-digit version string", () => {
  const validate = (input: unknown) => validateSchema(input as RulesDocument).valid;
  const document = minimalRulesDocument();
  expect(validate(document)).toBe(true);
  for (const version of ["1", "100", "CR26.v01", "2026.11.02.01", 1]) {
    expect(validate({ ...document, info: { ...document.info, version } })).toBe(false);
  }
  const { meta, ...info } = document.info;
  expect(validate({ ...document, info })).toBe(false);
  expect(validate({ ...document, info: { ...info, meta: { ...meta, baseline: "" } } })).toBe(false);
});

test("updated entries require a current or historical version and reject dates", () => {
  const document = minimalRulesDocument();
  const entry = { version: "34", comment: "Added definition." };
  document.FRD.data.all["FRD-ABC"] = {
    term: "Example",
    definition: "An example.",
    alts: [],
    updated: [entry],
  };
  expect(validateSchema(document).valid).toBe(true);
  Object.assign(entry, { date: "2026-01-01" });
  expect(validateSchema(document).valid).toBe(false);
  Reflect.deleteProperty(entry, "version");
  expect(validateSchema(document).valid).toBe(false);
  Reflect.deleteProperty(entry, "date");
  expect(validateSchema(document).valid).toBe(false);
  for (const version of ["1", "100", "CR26.v34", "ab", "2026-06-24", "2026.10.31.01", 34]) {
    Object.assign(entry, { version });
    expect(validateSchema(document).valid).toBe(false);
  }
});

rulesTest("each rules document matches the configured schema", (document) => {
  const result = validateSchema(document);

  if (!result.valid) {
    throw new RulesFailure(result.humanReadableErrors);
  }

  expect(result.valid).toBe(true);
});

test("the schema does not contain custom extension keywords", () => {
  const extensionKeywords: string[] = [];

  function visit(value: unknown, path: string): void {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, `${path}[${index}]`));
      return;
    }
    if (!isRecord(value)) {
      return;
    }

    for (const [key, child] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      if (key.startsWith("x-")) {
        extensionKeywords.push(childPath);
      }
      visit(child, childPath);
    }
  }

  visit(loadSchemaDocument(), "");
  expect(extensionKeywords).toEqual([]);
});

function expectSchemaAccepts(title: string, document: RulesDocument): void {
  const result = validateSchema(document, loadSchemaDocument());

  if (!result.valid) {
    throw new Error(
      [
        `${title}: schema rejected a valid document.`,
        ...result.humanReadableErrors.map((error) => `- ${error}`),
      ].join("\n"),
    );
  }

  expect(result.valid).toBe(true);
}

function expectSchemaRejects(
  title: string,
  document: RulesDocument,
  details = "schema accepted an invalid document.",
): void {
  const result = validateSchema(document, loadSchemaDocument());

  if (result.valid) {
    throw new Error(`${title}: ${details}`);
  }

  expect(result.valid).toBe(false);
}

test("the schema accepts common FRR info with certification-specific subsets and flows", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info.subsets = {
    CSO: subsetDefinition(),
  };
  (document as any).FRR.ABC.info.flows = ["Common flow"];
  (document as any).FRR.ABC.info["20x"] = {
    subsets: {
      CSX: subsetDefinition({
        name: "20x",
        description: "20x subset.",
        applicability: {
          types: ["20x"],
          paths: ["Program"],
          classes: ["A", "B", "C", "D"],
          affects: ["Providers"],
        },
      }),
    },
    flows: ["20x flow"],
  };
  (document as any).FRR.ABC.info.rev5 = {
    subsets: {
      CSF: subsetDefinition({
        name: "Rev5",
        description: "Rev5 subset.",
        applicability: {
          types: ["Rev5"],
          paths: ["Program", "Agency"],
          classes: ["A", "B", "C", "D"],
          affects: ["Providers"],
        },
      }),
    },
    flows: ["Rev5 flow"],
  };

  expectSchemaAccepts(
    "FRR certification-specific subsets and flows overlay common info",
    document,
  );
});

test("FRR accepts new three-letter subset IDs in declarations and data", () => {
  const document = minimalRulesDocument();
  const section = document.FRR.ABC!;
  section.info.subsets = { QYZ: subsetDefinition() };
  section.data.all = { QYZ: {} };
  expectSchemaAccepts("new subset ID", document);

  for (const id of ["AB", "ABCD", "aBC", "AB1"]) {
    section.info.subsets = {};
    section.data.all = { [id]: {} };
    expectSchemaRejects(`invalid data subset ID ${id}`, document);
    section.data.all = {};
    section.info.subsets = { [id]: subsetDefinition() };
    expectSchemaRejects(`invalid declaration subset ID ${id}`, document);
  }
});

test("the schema requires FRR subset applicability fields", () => {
  const missingApplicabilityDocument = minimalRulesDocument();
  (missingApplicabilityDocument as any).FRR.ABC.info.subsets = {
    CSO: { name: "Common", description: "Common subset." },
  };

  expectSchemaRejects(
    "FRR subset without applicability metadata",
    missingApplicabilityDocument,
  );

  const missingFieldDocument = minimalRulesDocument();
  (missingFieldDocument as any).FRR.ABC.info.subsets = {
    CSO: subsetDefinition({
      applicability: {
        types: ["20x", "Rev5"],
        paths: ["Program", "Agency"],
        affects: ["Providers"],
      },
    }),
  };

  expectSchemaRejects(
    "FRR subset applicability without classes",
    missingFieldDocument,
  );
});

test("the schema requires notification names", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info.subsets = {
    CSO: subsetDefinition(),
  };
  (document as any).FRR.ABC.data = {
    all: {
      CSO: {
        "ABC-CSO-NTF": {
          name: "Example Notification",
          statement: "Providers MUST notify FedRAMP.",
          force: "MUST",
          affects: ["Providers"],
          notification: [
            {
              party: "FedRAMP",
              method: "form",
              target: "https://example.gov/notify",
              name: "Notification Form",
            },
          ],
          updated: [
            {
              version: "34",
              comment: "Added example notification.",
            },
          ],
        },
      },
    },
  };

  expectSchemaAccepts("notification with a name", document);

  delete (document as any).FRR.ABC.data.all.CSO["ABC-CSO-NTF"].notification[0]
    .name;

  expectSchemaRejects("notification without a name", document);
});

for (const [hasType, hasNum, hasMin, hasMax, valid] of [
  [false, false, false, false, true],
  [false, false, false, true, false],
  [false, false, true, false, false],
  [false, false, true, true, false],
  [false, true, false, false, false],
  [false, true, false, true, false],
  [false, true, true, false, false],
  [false, true, true, true, false],
  [true, false, false, false, false],
  [true, false, false, true, false],
  [true, false, true, false, false],
  [true, false, true, true, true],
  [true, true, false, false, true],
  [true, true, false, true, false],
  [true, true, true, false, false],
  [true, true, true, true, false],
]) {
  test(`FRR timeframe fields (type=${hasType}, num=${hasNum}, min=${hasMin}, max=${hasMax}) validate as ${valid}`, () => {
    const document = minimalRulesDocument();
    (document as any).FRR.ABC.data = {
      all: {
        CSO: {
          "ABC-CSO-TST": {
            name: "Example Timeframe",
            statement: "Providers MUST complete the review.",
            force: "MUST",
            affects: ["Providers"],
            ...(hasType ? { timeframe_type: "days" } : {}),
            ...(hasNum ? { timeframe_num: 5 } : {}),
            ...(hasMin ? { timeframe_num_min: 1 } : {}),
            ...(hasMax ? { timeframe_num_max: 10 } : {}),
            updated: [{ version: "34", comment: "Added timeframe." }],
          },
        },
      },
    };

    if (valid) {
      expectSchemaAccepts("complete, exclusive timeframe", document);
    } else {
      expectSchemaRejects("incomplete or mixed timeframe", document);
    }
  });
}

test("the schema owns requirement vocabularies and scalar constraints", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info.subsets = {
    CSO: subsetDefinition(),
  };
  const requirement = {
    name: "Example Requirement",
    statement: "Providers MUST notify FedRAMP.",
    force: "MUST",
    affects: ["Providers"],
    controls: ["ac-2"],
    timeframe_type: "days",
    timeframe_num: 1,
    notification: [
      {
        party: "FedRAMP",
        method: "form",
        target: "https://example.gov/notify",
        name: "Notification Form",
      },
    ],
    updated: [
      {
        version: "34",
        comment: "Added example requirement.",
      },
    ],
  };
  (document as any).FRR.ABC.data = {
    all: {
      CSO: {
        "ABC-CSO-TST": requirement,
      },
    },
  };

  expectSchemaAccepts("requirement using schema vocabularies", document);

  requirement.affects = ["Customers"];
  expectSchemaRejects("requirement with unsupported affects", document);
  requirement.affects = ["Providers"];

  requirement.controls = ["AC-2"];
  expectSchemaRejects("requirement with malformed control ID", document);
  requirement.controls = ["ac-2"];

  requirement.timeframe_type = "fortnights";
  expectSchemaRejects("requirement with unsupported timeframe type", document);
  requirement.timeframe_type = "days";

  delete (requirement as any).timeframe_num;
  expectSchemaRejects("requirement with incomplete timeframe", document);
  requirement.timeframe_num = 0;
  expectSchemaRejects("requirement with non-positive timeframe", document);
  requirement.timeframe_num = 1;

  requirement.notification[0]!.method = "carrier-pigeon";
  expectSchemaRejects("notification with unsupported method", document);
  requirement.notification[0]!.method = "form";

  requirement.notification[0]!.party = "Nobody";
  expectSchemaRejects("notification with unsupported party", document);
  requirement.notification[0]!.party = "FedRAMP";

  requirement.updated = [];
  expectSchemaRejects("requirement without audit history", document);
});

test("the schema constrains X-suffix subsets to 20x Program applicability", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info.subsets = {
    CSX: subsetDefinition({
      applicability: {
        types: ["20x", "Rev5"],
        paths: ["Program", "Agency"],
        classes: ["A", "B", "C", "D"],
        affects: ["Providers"],
      },
    }),
  };

  expectSchemaRejects("X-suffix subset with broad applicability", document);

  (document as any).FRR.ABC.info.subsets.CSX.applicability.types = ["20x"];
  (document as any).FRR.ABC.info.subsets.CSX.applicability.paths = ["Program"];

  expectSchemaAccepts(
    "X-suffix subset with 20x Program applicability",
    document,
  );
});

test("the schema permits empty type, path, and class applicability arrays", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info.subsets = {
    IAS: subsetDefinition({
      name: "Independent Assessors",
      description: "Non-certification subset.",
      applicability: {
        types: [],
        paths: [],
        classes: [],
        affects: ["Assessors"],
      },
    }),
  };

  expectSchemaAccepts(
    "FRR subset applicability with empty non-affects arrays",
    document,
  );
});

test("the schema rejects unsupported FRR subset applicability values", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info.subsets = {
    CSO: subsetDefinition({
      applicability: {
        types: ["Rev4"],
        paths: ["Program"],
        classes: ["A"],
        affects: ["Providers"],
      },
    }),
  };

  expectSchemaRejects("FRR subset applicability with unknown type", document);
});

test("the schema requires FRR subset applicability affects to be populated", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info.subsets = {
    CSO: subsetDefinition({
      applicability: {
        types: ["20x", "Rev5"],
        paths: ["Program", "Agency"],
        classes: ["A", "B", "C", "D"],
        affects: [],
      },
    }),
  };

  expectSchemaRejects("FRR subset applicability without affects", document);
});

test("grace.expires is optional and must be a valid date when present", () => {
  const document = minimalRulesDocument();
  const grace = document.FRD.info.effective!.date!.grace;
  expect(validateSchema(document).valid).toBe(true);

  grace.expires = "2028-02-01";
  expect(validateSchema(document).valid).toBe(true);

  grace.expires = "2028-02-30";
  expectSchemaRejects("invalid grace expiration date", document);
});

test("the schema requires certification-specific effective entries to be paired", () => {
  const document = minimalRulesDocument();
  delete (document as any).FRR.ABC.info.effective;
  (document as any).FRR.ABC.info["20x"] = {
    effective: effectiveEntry(),
  };

  expectSchemaRejects(
    "FRR certification-specific effective without rev5 counterpart",
    document,
  );
});

test("the schema rejects mixed common and certification-specific effective entries", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info["20x"] = {
    effective: effectiveEntry(),
  };
  (document as any).FRR.ABC.info.rev5 = {
    effective: effectiveEntry(),
  };

  expectSchemaRejects(
    "FRR common effective mixed with certification-specific effective",
    document,
  );
});

test("the schema keeps common-only info properties out of certification blocks", () => {
  const document = minimalRulesDocument();
  (document as any).FRR.ABC.info["20x"] = {
    status: "stable",
  };

  expectSchemaRejects(
    "FRR certification block with common-only status",
    document,
  );
});

test("FRR allows partial class overrides alongside common content", () => {
  const document = cloneDocument(loadRulesDocument());
  const rule = findFrrRequirement(
    document,
    hasSingleRequirementStatement,
    "a common statement",
  );
  rule.varies_by_class = { a: { note: "A note" }, b: { force: "MAY" } };
  expectSchemaAccepts("partial override", document);
});

function indicatorValidator() {
  const schema = loadSchemaDocument() as { $defs: Record<string, unknown> };
  const ajv = new Ajv2020({ strict: true, allErrors: true });
  addFormats(ajv as any);
  return ajv.compile({
    $defs: schema.$defs,
    $ref: "#/$defs/ksi_indicator",
  });
}

rulesTest("stored KSI indicators validate and reject legacy forces", (document) => {
  const validate = indicatorValidator();
  const invalid: string[] = [];
  const acceptsLegacyForce: string[] = [];
  visitIndicators(document, ({ indicator, id }) => {
    if (!validate(indicator)) invalid.push(id);
    if (validate({ ...indicator, force_by_class: { a: "MAY" } })) {
      acceptsLegacyForce.push(id);
    }
  });
  const issues = [];
  if (invalid.length) issues.push(`Invalid KSI indicators: ${invalid.join(", ")}`);
  if (acceptsLegacyForce.length) {
    issues.push(`Accepted legacy force_by_class: ${acceptsLegacyForce.join(", ")}`);
  }
  if (issues.length) throw new Error(issues.join("\n"));
});

test("KSI requires effective statements and forces for A-D", () => {
  const validate = indicatorValidator();
  const common = {
    name: "Fixture",
    statement: "Capability",
    force: "MUST",
    controls: [],
    updated: [{ version: "33", comment: "Fixture" }],
  };
  expect(validate(common)).toBe(true);
  expect(
    validate({ ...common, varies_by_class: { a: { force: "MAY" } } }),
  ).toBe(true);
  expect(
    validate({ ...common, varies_by_class: { e: { force: "MAY" } } }),
  ).toBe(false);
  expect(
    validate({ ...common, varies_by_class: { a: { force: "INVALID" } } }),
  ).toBe(false);
  const variants = Object.fromEntries(
    ["a", "b", "c", "d"].map((c) => [
      c,
      { statement: "Capability", force: "MUST" },
    ]),
  );
  const onlyVariants = {
    name: "Fixture",
    controls: [],
    updated: common.updated,
    varies_by_class: variants,
  };
  expect(validate(onlyVariants)).toBe(true);
  delete variants.a;
  expect(validate(onlyVariants)).toBe(false);
});

test("class overrides replace entire fields and inherit missing fields", async () => {
  const { resolveClassContent } = await import("../src/class-content");
  const rule = {
    statement: "Common",
    force: "MUST" as const,
    artifacts: { all: ["Common"], rev5: ["Rev5"] },
    following_information: ["One", "Two"],
    varies_by_class: {
      a: { artifacts: { all: [] }, following_information: [] },
    },
  };
  expect(resolveClassContent(rule, "a")).toEqual({
    statement: "Common",
    force: "MUST",
    artifacts: { all: [] },
    following_information: [],
  });
  expect(resolveClassContent(rule, "b").artifacts).toEqual(rule.artifacts);
});

test("timeframe dependencies are validated after class inheritance", () => {
  const document = loadRulesDocument();
  const rule = findFrrRequirement(
    document,
    hasSingleRequirementStatement,
    "a common statement",
  );
  Object.assign(rule, {
    timeframe_type: "days",
    timeframe_num: 10,
    varies_by_class: { a: { timeframe_num: 20 } },
  });
  expectSchemaAccepts("inherited timeframe type", document);
  Reflect.deleteProperty(rule, "timeframe_type");
  expectSchemaRejects("missing effective timeframe type", document);
});
