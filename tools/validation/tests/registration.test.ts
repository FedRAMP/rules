import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { unregistered } from "./registration";

test("every validator test is statically imported in suite.test.ts", () => {
  expect(
    unregistered(resolve(import.meta.dir, ".."), join(import.meta.dir, "suite.test.ts")),
  ).toEqual([]);
});

test("a forgotten test cannot hide behind a comment or a dynamic import", () => {
  const root = mkdtempSync(join(tmpdir(), "suite-list-"));
  try {
    const entry = join(root, "suite.test.ts");
    writeFileSync(entry, 'import "./one.test";\n// import "./two.test";\nimport("./three.spec");');
    for (const name of ["one.test.ts", "two.test.ts", "three.spec.ts", "fixtures.ts"])
      writeFileSync(join(root, name), "");
    expect(unregistered(root, entry)).toEqual(["three.spec.ts", "two.test.ts"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
