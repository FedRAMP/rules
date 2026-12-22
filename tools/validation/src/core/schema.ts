import Ajv2020 from "ajv/dist/2020";
import { fullFormats } from "ajv-formats/dist/formats";
import type { ErrorObject } from "ajv";
import { child, object, type Snapshot } from "./json";
import type { Diagnostic } from "./types";

function observed(value: unknown) {
  if (Array.isArray(value)) return `array (${value.length} items)`;
  return object(value) ? "object" : value;
}

function diagnostic(source: Snapshot, error: ErrorObject): Diagnostic {
  const { instancePath, keyword, params, propertyName } = error;
  const key = propertyName ?? params.additionalProperty ?? params.unevaluatedProperty;
  const pointer = key === undefined ? instancePath : child(instancePath, key);
  const at = source.at(pointer, key !== undefined);
  const finding: Diagnostic = {
    code: keyword,
    severity: "error",
    at,
    message: error.message ?? `Failed ${keyword}.`,
    correction: "Correct this value to satisfy the schema.",
    expected:
      params.allowedValues ??
      params.allowedValue ??
      (Object.keys(params).length ? params : keyword),
    actual: propertyName ?? observed(error.data),
  };
  if (keyword === "required" || keyword === "dependentRequired") {
    finding.expected = params.missingProperty;
    finding.actual = "missing";
    finding.correction = `Add ${JSON.stringify(params.missingProperty)} to this object.`;
  } else if (propertyName !== undefined) {
    finding.correction = "Use a property name allowed by the schema.";
  } else if (key !== undefined) {
    finding.expected = "no extra property";
    finding.actual = key;
    finding.correction = "Remove or correct the unexpected property.";
  }
  return finding;
}

// Ajv emits each rejected branch immediately before the alternatives error.
// Preserve the constraints together so "A or B" never becomes "add A and B".
function alternatives(source: Snapshot, parent: ErrorObject, pending: ErrorObject[]): Diagnostic {
  const finding = diagnostic(source, parent);
  const branches: unknown[] = Array.isArray(parent.schema) ? parent.schema : [];
  const groups = new Map<string, string[]>();
  const related = new Map<string, string>();
  while (pending.length) {
    const e = pending.at(-1)!;
    if (
      e.instancePath !== parent.instancePath &&
      !e.instancePath.startsWith(parent.instancePath + "/")
    )
      break;
    const prefix = parent.schemaPath + "/";
    const branch = e.schemaPath.startsWith(prefix)
      ? e.schemaPath.slice(prefix.length).split("/")[0]
      : branches.findIndex(
          (s: unknown) =>
            object(s) && typeof s.$ref === "string" && e.schemaPath.startsWith(s.$ref + "/"),
        );
    if (branch === -1 || branch === undefined) break;
    pending.pop();
    const path = e.instancePath.slice(parent.instancePath.length);
    if (path) related.set(path, e.instancePath);
    const items = groups.get(String(branch)) ?? [];
    const constraint =
      e.keyword === "enum" ? `must be one of ${JSON.stringify(e.params.allowedValues)}` : e.message;
    items.unshift(
      e.keyword === "required"
        ? child(path, e.params.missingProperty)
        : `${path || "value"} ${constraint}`,
    );
    groups.set(String(branch), items);
  }
  if (groups.size) {
    finding.expected = [...groups.values()].reverse().map((group) => group.join(" and "));
    if (object(parent.data)) finding.actual = "no matching alternative";
    finding.correction = "Satisfy one of the listed alternatives.";
    if (related.size) finding.related = [...related.values()].map((path) => source.at(path));
  }
  return finding;
}

function diagnostics(source: Snapshot, errors: ErrorObject[]) {
  const pending: ErrorObject[] = [];
  const issues: Diagnostic[] = [];
  for (const error of errors) {
    // Ajv follows detailed key and conditional errors with redundant summaries.
    if (error.keyword === "if" || error.keyword === "propertyNames") continue;
    if (error.keyword === "anyOf" || error.keyword === "oneOf") {
      issues.push(alternatives(source, error, pending));
    } else pending.push(error);
  }
  for (const error of pending) issues.push(diagnostic(source, error));
  const unique = new Map<string, Diagnostic>();
  for (const issue of issues) {
    const identity = [issue.at.pointer, issue.code, issue.expected, issue.actual, issue.related];
    unique.set(JSON.stringify(identity), issue);
  }
  if (!unique.size) throw new Error("Schema validation failed without a diagnostic.");
  return [...unique.values()];
}

export function compileTarget(schema: unknown, onCompile: () => void) {
  if (!object(schema) && typeof schema !== "boolean")
    throw new Error("Expected a schema object or boolean.");
  const ajv = new Ajv2020({
    strict: true,
    allErrors: true,
    ownProperties: true,
    formats: fullFormats,
    verbose: true,
  });
  onCompile();
  const validate = ajv.compile(schema);
  if ("$async" in validate) throw new Error("Asynchronous schemas are unsupported.");
  return validate;
}

export function compile(schema: unknown, onCompile: () => void) {
  const validate = compileTarget(schema, onCompile);
  return (source: Snapshot) =>
    validate(source.value) ? [] : diagnostics(source, validate.errors ?? []);
}
