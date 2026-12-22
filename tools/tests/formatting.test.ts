import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { test } from "bun:test";
import { check } from "prettier";
import { getResolvedPaths } from "../src/config";
import { rulesTest } from "./rules-test";

async function checkFormatting(path: string) {
  if (!(await check(await readFile(path, "utf8"), { filepath: path }))) {
    throw new Error(`Format ${basename(path)} with Prettier.`);
  }
}

rulesTest("rules files are formatted with Prettier", (_, path) =>
  checkFormatting(path),
);

const { schemaPath } = getResolvedPaths();
test(`${basename(schemaPath)} is formatted with Prettier`, () =>
  checkFormatting(schemaPath));
