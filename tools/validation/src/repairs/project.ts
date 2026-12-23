import type { Location } from "../core/types";
import { timeframeKeys } from "../checks/timeframes";
import { child, object, type Snapshot } from "../core/json";
import type { Rename } from "./ids";
import type { NameEdit } from "./names";
import { permutation, type OrderEdit } from "./order";

export type Edit = Rename | NameEdit | OrderEdit;
export type TimeframeChange = {
  pointer: string;
  set: Record<string, string | number>;
  remove: string[];
};

// Serialize a projection without mutating the indexed input. JSON.stringify
// on a clone can round numbers and move integer-like keys ahead of other keys.
export function project(
  source: Snapshot,
  edits: readonly Edit[],
  timeframe?: TimeframeChange & { properties: string[] },
) {
  if (!edits.length && !timeframe) return source.text;
  const changes = new Map(edits.map((edit) => [edit.at.pointer, edit]));
  const keys = new Map(source.containers.map((c) => [c.pointer, c.keys]));
  const lines = source.text.split(/\r\n?|\n/);
  function token(path: string, key = false) {
    const { line, column } = source.at(path, key);
    return /^(?:"(?:[^"\\]|\\.)*"|[^\s,\]}]+)/.exec(lines[line! - 1]!.slice(column! - 1))![0];
  }
  function print(value: unknown, path: string, event?: Rename): string {
    const edit = changes.get(path);
    if (edit?.kind === "display-name") return JSON.stringify(edit.after);
    if (Array.isArray(value)) {
      const items = value.map((item, i) =>
        print(
          item,
          child(path, i),
          event?.history === "append" && item.version === event.version ? event : undefined,
        ),
      );
      if (event?.history === "create")
        items.unshift(JSON.stringify({ version: event.version, comment: event.event }));
      if (edit?.kind === "history-order") {
        const sequence = permutation(
          value.map((item) => item.version),
          edit,
        );
        return "[" + sequence.map((i) => items[i]).join(",") + "]";
      }
      return "[" + items.join(",") + "]";
    }
    if (object(value)) {
      const original = keys.get(path)!;
      let ordered =
        edit?.kind === "property-order" || edit?.kind === "id-order"
          ? permutation(original, edit).map((i) => original[i]!)
          : original;
      const patch = timeframe?.pointer === path ? timeframe : undefined;
      if (patch) {
        // Reinsert just the timeframe fields. The schema may have rejected
        // a bad unit before the regular ordering pass could run.
        const next = original.filter((key) => !timeframeKeys.some((field) => field === key));
        for (const key of timeframeKeys) {
          if (
            patch.remove.includes(key) ||
            !(original.includes(key) || Object.hasOwn(patch.set, key))
          )
            continue;
          const rank = patch.properties.indexOf(key);
          if (rank < 0) throw new Error(`No schema position for ${key} at ${path}.`);
          const index = next.findIndex((k) => patch.properties.indexOf(k) > rank);
          next.splice(index < 0 ? next.length : index, 0, key);
        }
        ordered = next;
      }
      // Prettier preserves the newline before an object's first property.
      // Keep that choice on untouched objects, including inside moved records.
      const multiline =
        original.length && source.at(path).line !== source.at(child(path, original[0]!), true).line;
      return (
        (multiline ? "{\n" : "{") +
        ordered
          .map((key) => {
            const pointer = child(path, key);
            if (patch && Object.hasOwn(patch.set, key))
              return JSON.stringify(key) + ":" + JSON.stringify(patch.set[key]);
            const rename = changes.get(pointer);
            const field =
              rename?.kind === "rename" ? JSON.stringify(rename.after) : token(pointer, true);
            const item = value[key];
            if (event && key === "comment" && typeof item === "string") {
              // Append inside the original quoted token. Even escape spellings
              // in the previous comment remain byte-for-byte intact.
              const suffix = JSON.stringify((item ? " " : "") + event.event);
              return field + ":" + token(pointer).slice(0, -1) + suffix.slice(1);
            }
            return (
              field +
              ":" +
              print(item, pointer, edit?.kind === "rename" && key === "updated" ? edit : undefined)
            );
          })
          .join(",") +
        "}"
      );
    }
    return token(path);
  }
  return print(source.value, "");
}

// Combined repairs use the projected IDs for lookup, but editors need the
// original pointers and coordinates. Only renames and prepended events have
// moved at the time name and order changes are planned.
export function inputLocations(source: Snapshot, renames: readonly Rename[]) {
  const byId = new Map(renames.map((r) => [r.after, r]));
  return ({ pointer }: Location) => {
    const path = pointer.split("/");
    const rename = path[1] === "FRR" && path[3] === "data" && byId.get(path[6]!);
    if (!rename) return source.at(pointer);
    path[6] = rename.before;
    if (rename.history === "create" && path[7] === "updated" && path[8] !== undefined) {
      if (path[8] === "0") return source.at(rename.at.pointer + "/updated");
      path[8] = String(Number(path[8]) - 1);
    }
    return source.at(path.join("/"));
  };
}
