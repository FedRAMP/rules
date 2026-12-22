import { isDeepStrictEqual } from "node:util";
import { child, object, parts, type Snapshot } from "../core/json";
import type { Finding, RunResult } from "../core/types";
import type { Session } from "../core/runner";
import { finalize } from "../suites/rules";

export type Target = { pointer: string; bindings?: Record<string, unknown> };
export type Edit = {
  op:
    | "set"
    | "remove"
    | "rename"
    | "copy"
    | "swap"
    | "move-last"
    | "syntax"
    | "duplicate"
    | "compact"
    | "overflow"
    | "utf8";
  path: string;
  value?: unknown;
};
export type Expected = Pick<Finding, "checkId" | "code" | "severity" | "expected" | "actual"> & {
  path: string;
  related?: string[];
};
export type Recipe = {
  id: string;
  select: string;
  edit: Edit[];
  expect: Expected[];
  pass?: string[];
};
export type Sample = { sourceId: string; target: Target; source: Snapshot };
export type Baseline = { session: Session; result: RunResult };

export function get(value: unknown, path: string): unknown {
  for (const key of parts(path)) {
    if ((!object(value) && !Array.isArray(value)) || !Object.hasOwn(value, key)) return;
    value = Reflect.get(value, key);
  }
  return value;
}

// Templates can reference selected values, never code or filesystem paths.
export function bind(recipe: Recipe, target: Target): Recipe {
  const bindings = target.bindings ?? {};
  const lookup = (key: string) => {
    if (!Object.hasOwn(bindings, key)) throw new Error("Unknown binding " + key);
    return bindings[key];
  };
  // A schema enum or required field name is literal data even if its
  // spelling looks like a template in the hand-maintained catalog.
  const template =
    "constraint" in recipe
      ? { ...recipe, expect: recipe.expect.map(({ expected, ...issue }) => issue) }
      : recipe;
  const bound: Recipe = JSON.parse(JSON.stringify(template), (_, v) => {
    if (typeof v !== "string") return v;
    if (/^\$\w+$/.test(v)) return lookup(v.slice(1));
    return v.replace(/\{(\w+)\}/g, (_, key) => String(lookup(key)));
  });
  if (template !== recipe)
    recipe.expect.forEach((issue, i) => {
      if (issue.expected !== undefined) bound.expect[i]!.expected = issue.expected;
    });
  return bound;
}

export function mutate(sample: Sample, edits: Edit[]) {
  const { source, target } = sample;
  const encoder = new TextEncoder();
  // No write path. Each trial starts from a fresh copy of the frozen input.
  if (!edits.length) return encoder.encode(source.text);
  const copy = structuredClone(source.value);
  for (const { op, path, value } of structuredClone(edits)) {
    const absolute = target.pointer + path;
    if (op === "syntax") return encoder.encode(source.text + "!");
    if (op === "overflow") return encoder.encode("1e999");
    if (op === "utf8") return new Uint8Array([255]);
    if (op === "compact") return encoder.encode(JSON.stringify(copy));
    const keys = parts(absolute);
    const key = keys.pop();
    const parent = get(copy, keys.reduce(child, ""));
    if (!key || (!object(parent) && !Array.isArray(parent)))
      throw new Error("No parent at " + absolute);
    const present = Object.hasOwn(parent, key);
    const old = Reflect.get(parent, key);
    if (op === "duplicate" && present) {
      const at = source.at(absolute, true);
      const offset = source.text
        .split(/\r\n?|\n/)
        .slice(0, at.line! - 1)
        .join("\n").length;
      const start = source.text.replace(/\r\n?/g, "\n");
      const index = offset + (at.line! > 1 ? 1 : 0) + at.column! - 1;
      return encoder.encode(
        start.slice(0, index) + JSON.stringify(key) + ":null," + start.slice(index),
      );
    }
    if (op === "move-last" && present && object(parent)) {
      if (Object.keys(parent).at(-1) === key) throw new Error("Already last " + absolute);
      delete parent[key];
      Object.defineProperty(parent, key, {
        value: structuredClone(old),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    } else if (op === "remove" && present) {
      if (Array.isArray(parent)) parent.splice(Number(key), 1);
      else delete parent[key];
    } else if (op === "set" && value !== undefined) {
      if (isDeepStrictEqual(old, value)) throw new Error("Ineffective edit " + absolute);
      Object.defineProperty(parent, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    } else if (
      (op === "copy" || op === "rename" || op === "swap") &&
      present &&
      typeof value === "string"
    ) {
      const dest = parts(target.pointer + value);
      const next = dest.pop()!;
      const container = get(copy, dest.reduce(child, ""));
      if (!object(container) || Object.hasOwn(container, next) !== (op === "swap"))
        throw new Error("Invalid edit destination " + value);
      if (op === "swap") Reflect.set(parent, key, container[next]);
      if (op === "rename") Reflect.deleteProperty(parent, key);
      Object.defineProperty(container, next, {
        value: structuredClone(old),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    } else throw new Error("Invalid edit " + JSON.stringify({ op, path, value }));
  }
  return encoder.encode(JSON.stringify(copy));
}

// Subtract a multiset. Serialization can move a field on screen, but cannot
// change which stored defect it represents.
export function delta(before: Finding[], after: Finding[]) {
  const key = (f: Finding) =>
    JSON.stringify([
      f.checkId,
      f.code,
      f.severity,
      f.at.sourceId,
      f.at.pointer,
      f.recordId,
      f.expected,
      f.actual,
      f.related?.map((l) => [l.sourceId, l.pointer]),
      f.message,
    ]);
  const left = new Map<string, number>();
  for (const f of before) left.set(key(f), (left.get(key(f)) ?? 0) + 1);
  return after.filter((f) => {
    const n = left.get(key(f)) ?? 0;
    if (!n) return true;
    left.set(key(f), n - 1);
    return false;
  });
}

export function assess(sample: Sample, recipe: Recipe, changes: Finding[]) {
  const unexpected = [...changes];
  const missed: Expected[] = [];
  const detected: Finding[] = [];
  for (const expected of recipe.expect) {
    const index = unexpected.findIndex(
      (f) =>
        f.checkId === expected.checkId &&
        f.code === expected.code &&
        f.severity === expected.severity &&
        f.at.sourceId === sample.sourceId &&
        f.at.pointer === sample.target.pointer + expected.path &&
        (expected.expected === undefined || isDeepStrictEqual(expected.expected, f.expected)) &&
        (expected.actual === undefined || isDeepStrictEqual(expected.actual, f.actual)) &&
        (!expected.related ||
          isDeepStrictEqual(
            expected.related.map((p) => sample.target.pointer + p),
            f.related?.map((l) => (l.sourceId === sample.sourceId ? l.pointer : null)),
          )),
    );
    if (index < 0) missed.push(expected);
    else detected.push(...unexpected.splice(index, 1));
  }
  return { detected, missed, unexpected };
}

export function scope(recipe: Recipe) {
  const ids = new Set([...recipe.expect.map((e) => e.checkId), ...(recipe.pass ?? [])]);
  if (!ids.size) throw new Error("Case has no expectations: " + recipe.id);
  if ([...ids].some((id) => id.startsWith("fedramp."))) ids.add("schema.validate");
  return ids;
}

export async function trial(base: Baseline, sample: Sample, recipe: Recipe) {
  const ids = scope(recipe);
  const original = base.result.inputs.find((i) => i.sourceId === sample.sourceId)!;
  for (const id of ids)
    if (!original.completed.includes(id)) throw new Error("Unavailable check " + id);
  const before = finalize(
    base.session.raw.filter((f) => f.at.sourceId === sample.sourceId && ids.has(f.checkId)),
  );
  for (const e of recipe.expect) {
    if (
      before.some(
        (f) =>
          f.checkId === e.checkId &&
          f.code === e.code &&
          f.at.pointer === sample.target.pointer + e.path,
      )
    )
      throw new Error("Pre-existing defect at " + sample.target.pointer + e.path);
  }
  const after = finalize(
    await base.session.evaluate(sample.sourceId, mutate(sample, recipe.edit), ids),
  );
  const changes = delta(before, after);
  return assess(sample, recipe, changes);
}
