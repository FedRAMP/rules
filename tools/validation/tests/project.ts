import { dirname, resolve } from "node:path";

// The tools job supplies the caller's config. A focused bun test in the
// development checkout can still run directly.
export const config =
  process.env.RULES_TEST_CONFIG ?? resolve(import.meta.dir, "../../validation.config.json");
const root = dirname(config);
type Source = { id: string; path: string; role: string; base?: string };
const repo: { schema: string; ordering?: string; sources: Source[] } =
  await Bun.file(config).json();
export const schemaPath = resolve(root, repo.schema);
export const orderingPath = repo.ordering
  ? resolve(root, repo.ordering)
  : resolve(import.meta.dir, "../order-config.json");
export const sources = repo.sources
  .toSorted((a, b) => Number(a.role === "overlay") - Number(b.role === "overlay"))
  .map((s) => ({ ...s, path: resolve(root, s.path) }));
