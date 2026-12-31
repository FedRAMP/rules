import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { RulesDocument, RulesRepoConfig } from "./types";

const configDir = resolve(import.meta.dir, "../configs");

function load(key: keyof RulesRepoConfig): unknown {
  const config = JSON.parse(
    readFileSync(resolve(configDir, "rules.json"), "utf8"),
  ) as RulesRepoConfig;
  return JSON.parse(readFileSync(resolve(configDir, config[key]), "utf8"));
}

export function loadRulesDocument(): RulesDocument {
  return load("rulesFile") as RulesDocument;
}

export function loadSchemaDocument(): unknown {
  return load("schemaFile");
}
