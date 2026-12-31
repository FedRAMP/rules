import { createHash } from "node:crypto";
import { get, type Recipe } from "./cases";

// Stable random access makes a trial replayable without running its prefix.
// Each generated counterexample already consists of a single field edit.
export function generation(recipes: readonly Recipe[]) {
  // Stratified so even a short pass samples all families, including successes.
  // Only sample schema constraints present in the configured contract.
  const available = new Set(recipes.map((r) => r.id));
  const names = recipes.filter((r) =>
    ["schema-required-rule-name", "schema-required-indicator-name"].includes(r.id),
  );
  // Only generate working versions from the subset of two-digit values
  // allowed by the selected contract. A schema refresh may narrow it.
  const pattern = get(
    recipes.find((r) => r.id === "schema-pattern-version"),
    "/expect/0/expected/pattern",
  );
  const versions: string[] = [];
  if (typeof pattern === "string") {
    const allowed = new RegExp(pattern, "u");
    for (let i = 0; i < 100; i++) {
      const value = String(i).padStart(2, "0");
      if (allowed.test(value)) versions.push(value);
    }
  }
  return function generate(seed: number, index: number) {
    const bytes = createHash("sha256")
      .update(seed + "/" + index)
      .digest();
    const pick = bytes.readUInt32BE(0);
    const n = bytes.readUInt32BE(4);
    const id = "fuzz-" + index;
    function change(
      select: string,
      path: string,
      value: unknown,
      checkId: string,
      code?: string,
      at = path,
      expected?: unknown,
    ): Recipe {
      return {
        id,
        select,
        edit: [value === undefined ? { op: "remove", path } : { op: "set", path, value }],
        ...(code
          ? { expect: [{ checkId, code, severity: "error", path: at, expected }] }
          : { expect: [], pass: [checkId] }),
      };
    }
    const schema = "schema.validate";
    const year = 2000 + 4 * (n % 25);
    const families = [
      names.length ? () => ({ ...names[n % names.length]!, id }) : undefined,
      available.has("schema-enum-affected-party")
        ? () => change("rule", "/affects/0", "Unknown " + n, schema, "enum")
        : undefined,
      () =>
        change(
          "untimed",
          "/notes",
          ["Read {unknown} for item " + n + "."],
          "fedramp.citations",
          "unknown-citation",
          "/notes/0",
        ),
      () =>
        change(
          "inherited-unit",
          "/varies_by_class/{key}/timeframe_num",
          10000 + n,
          "fedramp.timeframes",
          "timeframe-mismatch",
        ),
      available.has("schema-format-metadata")
        ? () => change("metadata", "/last_updated", year + "-02-29", schema)
        : undefined,
      available.has("schema-format-metadata")
        ? () => change("metadata", "/last_updated", year + 1 + "-02-29", schema, "format")
        : undefined,
      () =>
        change(
          "range",
          "/timeframe_num_max",
          10000 + n,
          "fedramp.timeframes",
          "timeframe-mismatch",
        ),
      () => change("independent", "/force", "$otherForce", "fedramp.force", "force-mismatch"),
      () => change("rule", "/notes", ["Entry " + n + "..."], "fedramp.text-quality"),
      () =>
        change(
          "untimed",
          "/notes",
          ["Review" + " ".repeat(2 + (n % 8)) + "entry."],
          "fedramp.text-quality",
          "repeated-space",
          "/notes/0",
        ),
      available.has("schema-boolean")
        ? () => change("control", "/assess_yearly_by_class/b", n, schema, "type")
        : undefined,
      versions.length
        ? () => change("metadata", "/version", versions[n % versions.length], schema)
        : undefined,
    ].filter((f) => f !== undefined);
    return { recipe: families[(index + (seed % families.length)) % families.length]!(), pick };
  };
}
