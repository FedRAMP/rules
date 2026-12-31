import { child, object, type Snapshot } from "../core/json";
import type { Diagnostic } from "../core/types";

function describe(value: unknown) {
  if (value === undefined) return "(absent)";
  if (Array.isArray(value)) return "array (" + value.length + " items)";
  if (object(value)) return "object (" + Object.keys(value).length + " fields)";
  return value;
}

// A compact file may spell a number differently. Compare exact decimal
// values even when two different numbers round to the same JavaScript Number.
function decimal(token: string) {
  const [mantissa, power = "0"] = token.split(/[Ee]/);
  const [whole, fraction = ""] = mantissa!.replace(/^-/, "").split(".");
  const digits = (whole + fraction).replace(/^0+/, "");
  if (!digits) return "0";
  const significant = digits.replace(/0+$/, "");
  const exponent = BigInt(power) + BigInt(digits.length - significant.length - fraction.length);
  return (token.startsWith("-") ? "-" : "") + significant + "e" + exponent;
}

// Compare key sets, never the order of object members. A missing subtree
// needs one actionable diagnostic, not one for every field underneath it.
export function differences(
  expected: unknown,
  output: Snapshot,
  reference?: Snapshot | ((pointer: string) => string | undefined),
) {
  const original = typeof reference === "function" ? undefined : reference;
  const numberToken = typeof reference === "function" ? reference : reference?.numberToken;
  const issues: Diagnostic[] = [];
  function visit(left: unknown, right: unknown, path: string) {
    if (left === right) {
      if (typeof left !== "number") return;
      const a = numberToken?.(path) ?? String(left),
        b = output.numberToken?.(path);
      if (!a || !b || a === b || decimal(a) === decimal(b)) return;
      left = a;
      right = b;
    }
    if ((object(left) && object(right)) || (Array.isArray(left) && Array.isArray(right))) {
      for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        visit(
          Object.hasOwn(left, key) ? Reflect.get(left, key) : undefined,
          Object.hasOwn(right, key) ? Reflect.get(right, key) : undefined,
          child(path, key),
        );
      }
      return;
    }
    const missing = right === undefined;
    const provenance = !original && path === "/info/meta/source";
    const metadata =
      !original &&
      /\/([^/]+)\/(enriched(?:\/(?:related|terms))?|related|terms)(?:\/\d+)?$/.exec(path);
    const code = original
      ? "pair-mismatch"
      : provenance
        ? "generator-path"
        : missing
          ? "missing"
          : left === undefined
            ? "unexpected"
            : "changed";
    const at = output.at(path);
    const parent = output.at(path.slice(0, path.lastIndexOf("/")));
    const location = missing ? { ...parent, pointer: path } : at;
    if (!original && (path === "/info/enriched" || path.startsWith("/info/enriched/"))) {
      const [, , , section, key] = path.split("/");
      issues.push({
        code,
        severity: "error",
        at: location,
        recordId: section === "index" || section === "control_mappings" ? key : undefined,
        expected: describe(left),
        actual: describe(right),
        message: "Incorrect dataset enrichment at " + path + ".",
        correction:
          "Rebuild the summary, index and control mappings from the selected records and Rev5 lists.",
      });
      return;
    }
    if (metadata) {
      issues.push({
        code,
        severity: "error",
        at: location,
        recordId: metadata[1],
        expected: missing ? left : describe(left),
        actual: left === undefined ? right : describe(right),
        message: "Incorrect generated " + metadata[2] + " for " + metadata[1] + ".",
        correction:
          "Recompute enrichment from the selected statements and notes, then regenerate the export.",
      });
      return;
    }
    issues.push({
      code,
      severity: "error",
      at: location,
      related: original ? [original.at(path)] : undefined,
      expected: describe(left),
      actual: describe(right),
      message: original
        ? "Compact JSON differs from the readable file."
        : provenance
          ? "Incorrect generator path."
          : "Export differs from the consolidated projection.",
      correction: original
        ? "Regenerate the compact copy from its readable partner."
        : provenance
          ? "Record the actual repository-relative generator path."
          : "Check selection and class resolution in the exporter and regenerate this file.",
    });
  }
  visit(expected, output.value, "");
  return issues;
}
