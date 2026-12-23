import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

import type { RulesRepoConfig } from "./types";

const SOURCE_DIR = dirname(fileURLToPath(import.meta.url));
const TOOLS_DIR = dirname(SOURCE_DIR);
const CONFIG_PATH = resolve(TOOLS_DIR, "fedramp-rules.config.json");

export function getResolvedPaths() {
  const config = JSON.parse(readFileSync(CONFIG_PATH, "utf-8")) as RulesRepoConfig;
  return {
    rulesPath: resolve(TOOLS_DIR, config.rulesFile),
    schemaPath: resolve(TOOLS_DIR, config.schemaFile),
  };
}
