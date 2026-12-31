import { readFileSync } from "node:fs";
import { parse } from "../core/json";
import type { Finding } from "../core/types";
import {
  bind,
  get,
  scope,
  trial,
  type Baseline,
  type Expected,
  type Recipe,
  type Edit,
} from "./cases";
import { generation } from "./fuzz";
import { selections } from "./select";

export function resource<T>(name: string): T {
  const file = new URL("../../data/" + name, import.meta.url);
  const parsed = parse(name, readFileSync(file));
  if (!parsed.snapshot)
    throw new Error(
      "Invalid catalog resource " +
        name +
        " " +
        JSON.stringify([...parsed.errors, ...parsed.duplicates]),
    );
  return parsed.snapshot.value as T;
}

export function independent() {
  return resource<Recipe[]>("test-failures.json");
}

export type Options = { seed: number; budget: number; only?: string };
export type Evidence = {
  id: string;
  select: string;
  sourceId?: string;
  pointer?: string;
  edit?: Edit[];
  detected: number;
  missed?: Expected[];
  unexpected?: Finding[];
  gap?: string;
  failure?: string;
};
export function failed(item: Evidence) {
  return !!(item.missed?.length || item.unexpected?.length || item.gap || item.failure);
}

export async function catalog(base: Baseline, recipes: Recipe[], options: Options) {
  const choose = selections(base);
  const cases: Evidence[] = [];
  const ids = new Set<string>();
  const { seed, budget, only } = options;
  async function run(recipe: Recipe, pick?: number) {
    if (!/^[a-z0-9-]+$/.test(recipe.id) || ids.has(recipe.id))
      throw new Error("Invalid or duplicate case ID " + recipe.id);
    ids.add(recipe.id);
    if (only && recipe.id !== only) return;
    const evidence: Evidence = { id: recipe.id, select: recipe.select, detected: 0 };
    cases.push(evidence);
    try {
      for (const id of scope(recipe))
        if (!base.result.selected.includes(id)) throw new Error("Unknown check " + id);
      const candidates = choose(recipe);
      const sample = candidates[(pick ?? 0) % candidates.length];
      if (!sample) {
        evidence.gap =
          "No clean input matches " + recipe.select + ". Review the selector and source.";
        return;
      }
      const bound = bind(recipe, sample.target);
      evidence.sourceId = sample.sourceId;
      evidence.pointer = sample.target.pointer;
      evidence.edit = bound.edit;
      // A random valid boundary can already be the current value. Keep the
      // known-valid bytes in that case rather than claiming an injected fault.
      const edit = bound.edit[0];
      if (
        pick !== undefined &&
        !bound.expect.length &&
        edit?.op === "set" &&
        get(sample.source.value, sample.target.pointer + edit.path) === edit.value
      ) {
        bound.edit = evidence.edit = [];
      }
      const { detected, missed, unexpected } = await trial(base, sample, bound);
      evidence.detected = detected.length;
      if (missed.length) evidence.missed = missed;
      if (unexpected.length) evidence.unexpected = unexpected;
    } catch (err) {
      evidence.failure = String(err);
    }
  }
  for (const recipe of recipes) await run(recipe);
  const generate = generation(recipes);
  for (let i = 0; i < budget; i++) {
    const { recipe, pick } = generate(seed, i);
    await run(recipe, pick);
  }
  if (only && !cases.length) throw new Error("Unknown case or outside generation budget: " + only);
  const counts = {
    detected: 0,
    missed: 0,
    unexpected: 0,
    falsePositives: 0,
    gaps: 0,
    failures: 0,
    valid: 0,
  };
  for (const item of cases) {
    counts.detected += item.detected;
    counts.missed += item.missed?.length ?? 0;
    if (item.gap) counts.gaps++;
    if (item.failure) counts.failures++;
    if (item.detected || item.missed) counts.unexpected += item.unexpected?.length ?? 0;
    else if (item.unexpected) counts.falsePositives += item.unexpected.length;
    else if (!failed(item)) counts.valid++;
  }
  return { seed, budget, counts, cases };
}
