import { readFileSync } from "node:fs";

import { getResolvedPaths } from "./config";
import type { RulesDocument } from "./types";

export function loadRulesDocument(): RulesDocument {
  const { rulesPath } = getResolvedPaths();
  return JSON.parse(readFileSync(rulesPath, "utf-8")) as RulesDocument;
}

export function loadSchemaDocument(): unknown {
  const { schemaPath } = getResolvedPaths();
  return JSON.parse(readFileSync(schemaPath, "utf-8")) as unknown;
}
