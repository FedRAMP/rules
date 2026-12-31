import { resolve } from "node:path";
import { readConfig } from "../src/core/config";

// The tools job supplies the caller's config. A focused bun test in the
// development checkout can still run directly.
export const config =
  process.env.RULES_TEST_CONFIG ?? resolve(import.meta.dir, "../../configs/validation.json");
const repo = readConfig(config);
export const schemaPath = repo.schema;
export const orderingPath = repo.ordering ?? resolve(import.meta.dir, "../data/order-config.json");
export const sources = repo.sources;
