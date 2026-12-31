import { fileURLToPath } from "node:url";
import type { Finding } from "../core/types";
import { object, parts } from "../core/json";
import { run, type SourceCheck } from "../core/runner";
import { inputChecks } from "../core/inputs";

import type { RecordCheck, Records } from "../fedramp/records";

function indexed(id: string, decisions: string[], load: () => Promise<RecordCheck>): SourceCheck {
  return {
    id,
    scope: "source",
    requires: ["snapshot", "records"],
    decisions,
    async prepare(schema) {
      const { recordsFor } = await import("../fedramp/records");
      const check = await load();
      if (typeof check !== "function") throw new Error("Missing registered validator.");
      return (source) => check(recordsFor(source, schema?.value));
    },
  };
}

function fromSchema(
  id: string,
  decisions: string[],
  load: () => Promise<(schema: unknown) => RecordCheck>,
): SourceCheck {
  return {
    id,
    decisions,
    scope: "source",
    requires: ["snapshot", "records", "schema"],
    async prepare(schema) {
      const { recordsFor } = await import("../fedramp/records");
      const check = (await load())(schema!.value);
      return (source) => check(recordsFor(source, schema!.value));
    },
  };
}

function visible(
  id: string,
  decisions: string[],
  load: (
    schema: unknown,
  ) => Promise<(records: Records, base?: Records, unverified?: boolean) => ReturnType<RecordCheck>>,
  needsSchema = false,
): SourceCheck {
  return {
    id,
    decisions,
    scope: "source",
    requires: ["snapshot", "records", "base", ...(needsSchema ? ["schema"] : [])],
    async prepare(schema) {
      const { recordsFor } = await import("../fedramp/records");
      const check = await load(schema?.value);
      if (typeof check !== "function") throw new Error("Missing registered validator.");
      return (source, { role, base }) =>
        check(
          recordsFor(source, schema?.value),
          base && recordsFor(base, schema?.value),
          role === "overlay" && !base,
        );
    },
  };
}

const schemaCheck: SourceCheck = {
  id: "schema.validate",
  scope: "source",
  requires: ["snapshot", "schema"],
  decisions: ["1A", "4C", "5C", "5D", "10D", "19B", "19C", "7A", "7D", "9B", "9C"],
  async prepare(schema, onCompile) {
    const { compile } = await import("../core/schema");
    return compile(schema!.value, onCompile);
  },
};

const checks: SourceCheck[] = [
  schemaCheck,
  {
    id: "fedramp.source-metadata",
    scope: "source",
    requires: ["snapshot"],
    decisions: ["1A"],
    async prepare() {
      const { metadata } = await import("../checks/metadata");
      return (source, { role }) => metadata(source, role);
    },
  },
  indexed("fedramp.web-names", ["6C"], async () => (await import("../checks/metadata")).webNames),
  indexed(
    "fedramp.destinations",
    ["5D", "19B"],
    async () => (await import("../checks/destinations")).destinations,
  ),
  indexed(
    "fedramp.control-references",
    ["13A"],
    async () => (await import("../checks/controls")).controlReferences,
  ),
  indexed(
    "fedramp.id-placement",
    ["6D", "13G"],
    async () => (await import("../checks/placement")).placement,
  ),
  indexed(
    "fedramp.unique-ids",
    ["6B", "6E", "6F"],
    async () => (await import("../checks/identity")).uniqueIds,
  ),
  indexed(
    "fedramp.unique-names",
    ["6C", "6G", "2E"],
    async () => (await import("../checks/identity")).uniqueNames,
  ),
  indexed(
    "fedramp.subset-identity",
    ["7B", "7C", "22C"],
    async () => (await import("../checks/subsets")).subsetIdentity,
  ),
  indexed(
    "fedramp.declarations",
    ["8A", "8B", "8F", "20C"],
    async () => (await import("../checks/subsets")).declarations,
  ),
  indexed(
    "fedramp.display-order",
    ["8A", "8B", "20C"],
    async () => (await import("../checks/subsets")).displayOrder,
  ),
  indexed(
    "fedramp.audience",
    ["8C"],
    async () => (await import("../checks/applicability")).audience,
  ),
  indexed(
    "fedramp.applicability",
    ["8D", "8G", "9B", "20C"],
    async () => (await import("../checks/applicability")).applicability,
  ),
  indexed(
    "fedramp.completeness",
    ["1B", "2B", "2C", "2D", "9C"],
    async () => (await import("../checks/content")).completeness,
  ),
  indexed(
    "fedramp.evidence-scope",
    ["9D"],
    async () => (await import("../checks/content")).evidenceScope,
  ),
  {
    id: "fedramp.content-dependencies",
    scope: "source",
    requires: ["snapshot", "records", "schema"],
    decisions: ["1B", "2B", "2C", "2D", "3B"],
    async prepare(schema, onCompile) {
      const { dependencies } = await import("../checks/dependencies");
      const { recordsFor } = await import("../fedramp/records");
      const check = dependencies(schema!.value, onCompile);
      return (source) => check(recordsFor(source, schema?.value));
    },
  },
  fromSchema(
    "fedramp.force",
    ["2A", "2B", "2C", "2D"],
    async () => (await import("../checks/force")).force,
  ),
  indexed(
    "fedramp.timeframes",
    ["2B", "2C", "2D", "3A", "3B", "3C", "3D", "3E", "3F"],
    async () => (await import("../checks/timeframes")).timeframes,
  ),
  indexed(
    "fedramp.text-quality",
    ["10A", "10B", "10E", "10F"],
    async () => (await import("../checks/text")).textQuality,
  ),
  fromSchema(
    "fedramp.class-mentions",
    ["10C"],
    async () => (await import("../checks/text")).classMentions,
  ),
  indexed(
    "fedramp.definition-titles",
    ["12A", "18B"],
    async () => (await import("../checks/glossary")).titles,
  ),
  visible(
    "fedramp.glossary",
    ["2E", "12B"],
    async () => (await import("../checks/glossary")).glossary,
  ),
  visible(
    "fedramp.citations",
    ["2E", "11A", "11B", "11E", "11F", "18G"],
    async (schema) => (await import("../checks/citations")).citations(schema),
    true,
  ),
  {
    id: "fedramp.rev5-controls",
    scope: "source",
    requires: ["snapshot", "records", "schema"],
    decisions: ["13A", "13B", "13C", "13D", "13E", "13F", "13H", "13I"],
    async prepare(schema) {
      const { controls } = await import("../checks/controls");
      const { recordsFor } = await import("../fedramp/records");
      const check = controls(schema!.value);
      return (source, { role }) =>
        role === "consolidated" ? check(recordsFor(source, schema!.value)) : [];
    },
  },
  indexed(
    "fedramp.history",
    ["14C", "14D", "14F"],
    async () => (await import("../checks/history")).history,
  ),
  {
    id: "fedramp.layout",
    scope: "source",
    requires: ["snapshot", "schema", "ordering"],
    decisions: ["16A", "16B", "16C", "16D", "16E", "17A"],
    async prepare(schema, _, policy) {
      const { layout } = await import("../checks/layout");
      return layout(schema!.value, policy?.value);
    },
  },
  {
    id: "fedramp.formatting",
    scope: "source",
    requires: ["snapshot"],
    decisions: ["17C", "17D"],
    async prepare() {
      return (await import("../checks/formatting")).formatting;
    },
  },
];

// Preserve independent failures. Only coalesce schema and contextual checks
// that describe the same defect in the same file (22A).
function reconcile(findings: Finding[]) {
  const key = (f: Finding, pointer = f.at.pointer) => JSON.stringify([f.at.sourceId, pointer]);
  const invalidVersions = new Set(
    findings
      .filter(
        (f) =>
          f.checkId === "schema.validate" &&
          f.code === "anyOf" &&
          f.at.pointer.endsWith("/version"),
      )
      .map((f) => key(f)),
  );
  const blank = new Map<string, Finding>();
  const invalidDestinations = new Map<string, Finding>();
  const malformed = new Set(
    findings
      .filter(
        (f) => f.checkId === "schema.validate" && ["enum", "exclusiveMinimum"].includes(f.code),
      )
      .map((f) => key(f)),
  );
  const duplicateTitles = new Set(
    findings
      .filter((f) => f.code === "duplicate-name" && f.at.pointer.startsWith("/FRD/"))
      .map((f) =>
        JSON.stringify(
          [f.at, ...(f.related ?? [])].filter((site) => site.pointer.startsWith("/FRD/")),
        ),
      ),
  );
  const missing = new Map<string, Finding>();
  const audiences = new Map<string, Finding>();
  const misplaced = new Map<string, Finding>();
  function group(owner: Finding, schema: Finding) {
    (owner.schemaErrors ??= []).push(schema);
    return false;
  }
  for (const f of findings) {
    if (
      f.checkId === "schema.validate" &&
      (f.code === "enum" || f.code === "type") &&
      f.at.pointer.endsWith("/applicability/stakeholder")
    )
      audiences.set(key(f), f);
    if (f.checkId === "schema.validate" && f.code === "required" && f.expected === "stakeholder")
      audiences.set(key(f, f.at.pointer + "/stakeholder"), f);
    if (f.code === "blank-string") blank.set(key(f), f);
    if (f.code === "invalid-destination") invalidDestinations.set(key(f), f);
    if (f.code === "missing-content") {
      const record = key(f, f.at.pointer.split("/varies_by_class/")[0]);
      if (!missing.has(record)) missing.set(record, f);
    }
    if (f.checkId === "fedramp.id-placement" && f.at.pointer.startsWith("/KSI/") && f.recordId)
      misplaced.set(key(f), f);
  }
  return findings.filter((f) => {
    if (f.code === "missing-audience") {
      const structural = audiences.get(key(f));
      if (structural) {
        structural.message += " " + f.message;
        structural.correction = f.correction;
        structural.related = f.related;
        return false;
      }
    }
    if (f.code === "unorderable-version" && invalidVersions.has(key(f))) return false;
    if (f.code === "timeframe-mismatch" && malformed.has(key(f))) return false;
    const empty = blank.get(key(f));
    if (
      empty &&
      [
        "minLength",
        "missing-keyword",
        "format",
        "pattern",
        "enum",
        "anyOf",
        "const",
        "invalid-web-name",
        "invalid-destination",
      ].includes(f.code)
    )
      return f.checkId === "schema.validate" ? group(empty, f) : false;
    // Keep the method-specific correction and all failed schema constraints.
    if (f.checkId === "schema.validate" && (f.code === "pattern" || f.code === "format")) {
      const destination = invalidDestinations.get(key(f));
      if (destination) return group(destination, f);
    }
    if (
      f.code === "ambiguous-definition" &&
      duplicateTitles.has(JSON.stringify([f.at, ...(f.related ?? [])]))
    )
      return false;
    // 6D already reports a wrong KSI prefix, including any occupied target.
    // Keep the schema finding if correcting just the prefix still fails.
    const placement = misplaced.get(key(f));
    if (
      f.checkId === "schema.validate" &&
      f.code === "pattern" &&
      placement &&
      typeof f.actual === "string" &&
      object(f.expected) &&
      typeof f.expected.pattern === "string" &&
      new RegExp(f.expected.pattern, "u").test(f.actual.replace(/^[^-]+-/, "KSI-"))
    )
      return group(placement, f);
    // Prefer the exact missing classes to the common/override alternatives.
    const content = missing.get(key(f));
    if (
      f.checkId === "schema.validate" &&
      f.code === "anyOf" &&
      content &&
      Array.isArray(f.expected) &&
      f.expected.some((branch) =>
        ["/statement", "/force", "/statement and /force"].includes(branch),
      ) &&
      f.expected.some(
        (branch) => typeof branch === "string" && branch.startsWith("/varies_by_class"),
      )
    )
      return group(content, f);
    return true;
  });
}

function recordId(pointer: string) {
  const path = parts(pointer);
  switch (path[0]) {
    case "FRR":
      if (path[2] === "data") return path[5];
      break;
    case "FRD":
      if (path[1] === "data") return path[3];
      break;
    case "KSI":
      if (path[2] === "indicators") return path[3];
      break;
    case "CTL":
      return path[2];
  }
}

const defaultOrdering = fileURLToPath(new URL("../../data/order-config.json", import.meta.url));

// Focused export and pair tests use their own prerequisites. Candidate
// preparation and the complete outputs suite use every consolidated rule.
export async function openOutputInputs(configPath: string, exports: boolean) {
  const needed = new Set(["schema.validate"]);
  if (exports) {
    for (const id of [
      "fedramp.unique-ids",
      "fedramp.declarations",
      "fedramp.display-order",
      "fedramp.audience",
      "fedramp.applicability",
      "fedramp.completeness",
      "fedramp.content-dependencies",
      "fedramp.rev5-controls",
    ])
      needed.add(id);
  }
  const report = await run(
    configPath,
    "prerequisites",
    checks.filter((c) => needed.has(c.id)),
    undefined,
    true,
  );
  report.result.findings = finalize(report.result.findings);
  return report;
}

export function openRepairInputs(configPath: string) {
  return run(configPath, "repair", [schemaCheck], defaultOrdering);
}

export const sourceCheckIds = [...inputChecks, ...checks].map((check) => check.id);

export async function openRules(configPath: string, consolidatedOnly = false) {
  const report = await run(configPath, "rules", checks, defaultOrdering, consolidatedOnly);
  report.result.findings = finalize(report.result.findings);
  return report;
}

export function finalize(raw: Finding[]) {
  const findings = reconcile(raw.map((f) => ({ ...f })));
  for (const finding of findings) {
    const id = recordId(finding.at.pointer);
    if (id) finding.recordId = id;
    if (
      finding.checkId === "schema.validate" &&
      finding.code === "false schema" &&
      finding.at.pointer.endsWith("/designation")
    ) {
      finding.message = "This rule's stakeholder does not allow a designation.";
      finding.expected = "omitted";
      finding.correction = "Remove designation from this rule.";
    }
  }
  return findings;
}

export async function runRules(configPath: string) {
  const { result, files } = await openRules(configPath);
  return { result, files };
}
