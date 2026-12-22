import type { RecordCheck, Sites } from "../fedramp/records";
import type { Diagnostic } from "../core/types";

function collisions(index: Sites, kind: "id" | "name") {
  const issues: Diagnostic[] = [];
  for (const [value, locations] of index) {
    const [at, ...related] = locations;
    if (!at || !related.length) continue;
    const label = kind === "id" ? "record ID" : "display name";
    issues.push({
      at,
      related,
      severity: "error",
      code: "duplicate-" + kind,
      actual: value,
      expected: "unique " + label,
      message: `${locations.length} records share the ${label} ${JSON.stringify(value)}.`,
      correction: `Review all listed records and give each a distinct ${label}.`,
    });
  }
  return issues;
}

export const uniqueIds: RecordCheck = ({ ids }) => collisions(ids, "id");
export const uniqueNames: RecordCheck = ({ names }) => collisions(names, "name");
