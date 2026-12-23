import { InputProblem } from "../core/runner";
import { object, parts, type Snapshot } from "../core/json";
import type { Diagnostic } from "../core/types";
import { fields, type Fields } from "../fedramp/records";

// Project paths describe maps of IDs. The schema supplies the order of
// named properties. Arrays retain their order except for the history check.
function alphabetical(policy: unknown) {
  if (
    !object(policy) ||
    Object.keys(policy).length !== 1 ||
    !Array.isArray(policy.alphabetical) ||
    !policy.alphabetical.length ||
    !policy.alphabetical.every(
      (p) => typeof p === "string" && /^(?:\*|[\w-]+)(?:\.(?:\*|[\w-]+))*$/.test(p),
    )
  )
    throw new InputProblem(
      "ordering",
      "Supply an alphabetical array of dotted object paths, with * for a single segment.",
    );
  const paths = policy.alphabetical.map((p: string) => p.split("."));
  return (path: string[]) =>
    paths.some(
      (keys) => keys.length === path.length && keys.every((k, i) => k === "*" || k === path[i]),
    );
}

function ordering(root: Fields) {
  const cache = new WeakMap<Fields, Fields[]>();
  const pending = new Set<Fields>();
  const patterns = new Map<string, RegExp>();
  function expand(raw: unknown): Fields[] {
    if (!object(raw)) return [];
    const known = cache.get(raw);
    if (known) return known;
    if (pending.has(raw))
      throw new InputProblem("schema", "Circular schema references prevent property ordering.");
    pending.add(raw);
    try {
      const nodes = [raw];
      if (typeof raw.$ref === "string") {
        if (raw.$ref !== "#" && !raw.$ref.startsWith("#/"))
          throw new InputProblem("schema", `Unsupported ordering reference ${raw.$ref}.`);
        let pointer: string;
        try {
          pointer = decodeURIComponent(raw.$ref.slice(1));
        } catch {
          throw new InputProblem("schema", `Invalid URI escape in ${raw.$ref}.`);
        }
        const target = parts(pointer).reduce<unknown>(
          (node, key) =>
            node && typeof node === "object" && Object.hasOwn(node, key)
              ? Reflect.get(node, key)
              : undefined,
          root,
        );
        if (target === undefined)
          throw new InputProblem("schema", `Missing ordering reference ${raw.$ref}.`);
        nodes.push(...expand(target));
      }
      if (Array.isArray(raw.allOf)) for (const sub of raw.allOf) nodes.push(...expand(sub));
      cache.set(raw, nodes);
      return nodes;
    } finally {
      pending.delete(raw);
    }
  }
  function walk(parents: Fields[], key: string, array: boolean) {
    const next: Fields[] = [];
    for (const node of parents) {
      if (array) {
        next.push(...expand(node.items));
        continue;
      }
      const props = fields(node.properties);
      let matched = Object.hasOwn(props, key);
      if (matched) next.push(...expand(props[key]));
      for (const [pattern, sub] of Object.entries(fields(node.patternProperties))) {
        let regex = patterns.get(pattern);
        if (!regex) {
          try {
            regex = new RegExp(pattern, "u");
          } catch {
            throw new InputProblem("schema", `Invalid patternProperties expression ${pattern}.`);
          }
          patterns.set(pattern, regex);
        }
        if (regex.test(key)) {
          matched = true;
          next.push(...expand(sub));
        }
      }
      if (!matched) next.push(...expand(node.additionalProperties));
    }
    return next;
  }
  return { root: expand(root), walk };
}

function properties(nodes: Fields[]) {
  return new Set(nodes.flatMap((node) => Object.keys(fields(node.properties))));
}

// Rule and indicator records, including class overrides, have object parents.
export function recordProperties(schema: unknown, pointer: string) {
  if (!object(schema)) throw new Error("Supply the schema for property order.");
  const resolver = ordering(schema);
  const nodes = parts(pointer).reduce(
    (nodes, key) => resolver.walk(nodes, key, false),
    resolver.root,
  );
  return [...properties(nodes)];
}

export function layout(schema: unknown, policy: unknown) {
  const ordered = alphabetical(policy);
  if (!object(schema)) throw new Error("Supply the schema for property order.");
  const resolver = ordering(schema);
  return (source: Snapshot) => {
    const issues: Diagnostic[] = [];
    const stack: { nodes: Fields[]; array: boolean }[] = [];
    for (const { pointer, value, keys } of source.containers) {
      const path = parts(pointer);
      const parent = stack[path.length - 1];
      const nodes = parent
        ? resolver.walk(parent.nodes, path.at(-1)!, parent.array)
        : resolver.root;
      stack[path.length] = { nodes, array: Array.isArray(value) };
      if (keys.length < 2) continue;
      const byId = ordered(path);
      const names = properties(nodes);
      const actual = byId ? [...keys] : keys.filter((k) => names.has(k));
      const expected = byId ? [...keys].sort() : [...names].filter((k) => Object.hasOwn(value, k));
      if (actual.some((key, i) => key !== expected[i]))
        issues.push({
          at: source.at(pointer),
          code: byId ? "id-order" : "property-order",
          severity: "error",
          expected,
          actual,
          message: byId
            ? "The IDs in this group are out of order."
            : "The fields are out of schema order.",
          correction: byId
            ? "Sort by the full ID in ascending order."
            : "Use the property order in the supplied schema.",
        });
    }
    return issues;
  };
}
