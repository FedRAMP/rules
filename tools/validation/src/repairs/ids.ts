import type { Mention } from "../checks/citations";
import type { Location } from "../core/types";
import { fields, type Records } from "../fedramp/records";
import type { Review } from "./names";

export type Rename = {
  kind: "rename";
  at: Location;
  before: string;
  after: string;
  version: string;
  event: string;
  history: "create" | "append" | "recorded";
};
export type Impact = {
  at: Location;
  character: number;
  id: string;
  value: string;
  rename: Location;
  suggestedId?: string;
  message: string;
};

// 18A authorizes alignment to the containing subset, not a move between
// processes or a change of theme. Reserve destinations across all buckets.
export function planIds(local: Records, review: Review[]) {
  const { source, ids } = local;
  const version = fields(fields(source.value).info).version;
  const occupied = new Set<string>();
  const pending = new Map<string, Rename[]>();
  for (const { id, pointer, group, fields: record } of local.rules) {
    const [process, subset, suffix] = id.split("-");
    const at = source.at(pointer, true);
    if (process !== group.process) {
      review.push({
        at,
        message: `Check the process for ${id} manually before aligning its subset.`,
      });
      continue;
    }
    if (subset === group.subset) continue;
    const after = `${process}-${group.subset}-${suffix}`;
    const conflicts = [
      ...(ids.get(after) ?? []),
      ...(ids.get(id) ?? []).filter((s) => s.pointer !== pointer),
    ];
    if (conflicts.length) {
      occupied.add(after);
      review.push({
        at,
        related: conflicts,
        message: `Cannot rename ${id} to ${after}. Resolve the ID collision first.`,
      });
      continue;
    }
    const list = record.updated;
    if (typeof version !== "string" || !Array.isArray(list))
      throw new Error(`Missing version or history at ${pointer}.`);
    const current = list.filter((item) => item.version === version);
    if (current.length > 1) {
      review.push({
        at,
        message: `Combine the duplicate updates for ${version} before renaming ${id}.`,
      });
      continue;
    }
    const event = `Renamed ${id} to ${after} to match the containing subset.`;
    // Compare a complete sentence, never a substring inside a longer comment.
    const recorded = current[0]?.comment
      .trim()
      .split(/(?<=[.!?])\s+/u)
      .includes(event);
    const edits = pending.get(after) ?? [];
    edits.push({
      kind: "rename",
      at,
      before: id,
      after,
      version,
      event,
      history: !current.length ? "create" : recorded ? "recorded" : "append",
    });
    pending.set(after, edits);
  }
  const edits: Rename[] = [];
  for (const [target, attempts] of pending) {
    const first = attempts[0]!;
    if (attempts.length === 1) {
      // Moving an occupied destination now would enable a previously
      // blocked rename on a second pass.
      if (!occupied.has(first.before)) edits.push(first);
    } else
      review.push({
        at: first.at,
        related: attempts.slice(1).map((r) => r.at),
        message: `Multiple renames would create ${target}. Choose distinct IDs manually.`,
      });
  }
  return edits;
}

// 18F. Resolve the cited ID before the rename, including in unselected
// overlays. A new local ID can also shadow a previously inherited target.
export function impacts(
  local: Records,
  mentions: readonly Mention[],
  renames: readonly Rename[],
  inherited: readonly Rename[] = [],
) {
  const byId = (edits: readonly Rename[], key: "before" | "after") =>
    new Map(edits.map((edit) => [edit[key], edit]));
  const from = byId(renames, "before"),
    to = byId(renames, "after");
  const baseFrom = byId(inherited, "before"),
    baseTo = byId(inherited, "after");
  const result: Impact[] = [];
  for (const { id, pointer, offset, value } of mentions) {
    const own = local.target(id);
    const moved = own ? from.get(id) : baseFrom.get(id);
    const arrived = to.get(id) ?? (!own && baseTo.get(id));
    const site = { at: local.source.at(pointer), character: offset + 1, id, value };
    if (moved) {
      const shadowed =
        !own && (to.has(moved.after) || (local.target(moved.after) && !from.has(moved.after)));
      result.push({
        ...site,
        rename: moved.at,
        ...(shadowed ? {} : { suggestedId: moved.after }),
        message: shadowed
          ? `The local override of ${moved.after} hides the renamed target. Resolve manually.`
          : `Review this citation of the renamed record. Verify ${moved.after} before editing the ID manually.`,
      });
    }
    if (arrived)
      result.push({
        ...site,
        rename: arrived.at,
        message: `This ID will resolve to the renamed ${arrived.before}. Verify the intended target manually.`,
      });
  }
  return result;
}
