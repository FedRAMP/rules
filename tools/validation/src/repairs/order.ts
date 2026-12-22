import { history } from "../checks/history";
import type { layout } from "../checks/layout";
import type { Location } from "../core/types";
import type { Records } from "../fedramp/records";
import type { Review } from "./names";

export type OrderEdit = {
  kind: "property-order" | "id-order" | "history-order";
  at: Location;
  before: string[];
  after: string[];
};

// Use the exact schema expansion, policy paths and chronology of the source
// checks. Duplicate entries remain distinct. Unknown dates have no guessed rank.
export function planOrder(local: Records, check: ReturnType<typeof layout>, review: Review[]) {
  const edits: OrderEdit[] = [];
  for (const issue of [...check(local.source), ...history(local)]) {
    const { code, at, expected, actual } = issue;
    if (code === "property-order" || code === "id-order" || code === "history-order") {
      if (!Array.isArray(expected) || !Array.isArray(actual))
        throw new Error(`Missing ordering evidence at ${at.pointer}.`);
      edits.push({ kind: code, at, before: actual, after: expected });
    } else {
      review.push({ at, message: issue.message + " " + issue.correction, related: issue.related });
    }
  }
  return edits;
}

// Apply the specified permutation only to the matching slots. Preserve ties,
// unknown versions, and keys outside the schema's property list in place.
export function permutation(keys: readonly string[], order: OrderEdit) {
  const indices = Map.groupBy(keys.keys(), (i) => keys[i]!);
  const desired = order.after.map((key) => indices.get(key)!.shift()!);
  const active = new Set(order.before);
  let i = 0;
  return keys.map((key, j) => (active.has(key) ? desired[i++]! : j));
}
