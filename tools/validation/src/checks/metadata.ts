import { object, type Snapshot } from "../core/json";
import type { Diagnostic, Location } from "../core/types";
import { fields, type RecordCheck } from "../fedramp/records";

export function metadata(source: Snapshot, role: "consolidated" | "overlay") {
  const meta = fields(fields(source.value).info).meta;
  const issues: Diagnostic[] = [];
  // The schema reports missing required fields and invalid types.
  if (!object(meta)) return issues;
  function mismatch(key: string, actual: unknown, expected: boolean) {
    issues.push({
      code: "source-" + key,
      severity: "error",
      at: source.at("/info/meta" + (actual === undefined ? "" : "/" + key)),
      actual: actual ?? "missing",
      expected,
      message: "The " + key + " flag conflicts with the configured " + role + " source.",
      correction: "Check the source path and role before correcting info.meta." + key + ".",
    });
  }
  if (meta.generated === true) mismatch("generated", true, false);
  if (
    (role === "overlay" && meta.overlay === undefined) ||
    (typeof meta.overlay === "boolean" && meta.overlay !== (role === "overlay"))
  )
    mismatch("overlay", meta.overlay, role === "overlay");
  return issues;
}

export const webNames: RecordCheck = ({ source }) => {
  const issues: Diagnostic[] = [];
  const seen = new Map<string, Location>();
  for (const { pointer, value } of source.strings) {
    if (!/^\/(?:FRD\/info|FRR\/[^/]+\/info|KSI\/[^/]+)\/web_name$/.test(pointer)) continue;
    const at = source.at(pointer);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
      issues.push({
        code: "invalid-web-name",
        severity: "error",
        at,
        actual: value,
        expected: "lowercase URL slug",
        message: "Invalid web_name.",
        correction: "Use lowercase letters and digits with single hyphens between words.",
      });
    const first = seen.get(value);
    if (!first) seen.set(value, at);
    else
      issues.push({
        code: "duplicate-web-name",
        severity: "error",
        at,
        related: [first],
        actual: value,
        expected: "unique web_name",
        message: "Two sections share a URL slug.",
        correction: "Choose a distinct web_name within this source.",
      });
  }
  return issues;
};
