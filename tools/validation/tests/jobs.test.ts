import { test, expect } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { executeJob } from "../src/testing/jobs";

test("plain job summaries retain assertion evidence, compiler locations, imports and unexplained exits", () => {
  const cwd = mkdtempSync(join(tmpdir(), "validation-jobs-"));
  const bun = process.execPath;
  const check = (text: string) => {
    writeFileSync(join(cwd, "probe.test.ts"), text);
    return executeJob("tools.tests", [bun, "test", "./probe.test.ts"], cwd);
  };
  try {
    const assertion = check(
      'import {expect,test} from "bun:test"; test("class force",()=>expect("MAY").toBe("MUST"));',
    );
    expect(assertion.status).toBe(1);
    for (const part of ["class force", "MUST", "MAY"]) expect(assertion.summary).toContain(part);
    expect(assertion.summary).not.toMatch(/\x1b|^\s*at /m);
    expect(assertion.log).toContain("expect()");
    const crash = 'test("crash",()=>{throw new Error("tool unavailable")});';
    expect(check('import {test} from "bun:test";' + crash).status).toBe(2);
    expect(
      check('import {test,expect} from "bun:test";test("wrong",()=>expect(1).toBe(2));' + crash)
        .status,
    ).toBe(2);
    expect(
      check('import {test,expect} from "bun:test";test("wrong",()=>expect(1,"custom").toBe(2));')
        .status,
    ).toBe(1);
    const missing = check('import "./absent";');
    expect(missing.status).toBe(2);
    expect(missing.summary).toContain("absent");
    expect(check('import {test} from "bun:test";test.skip("required",()=>{});').status).toBe(2);
    const focused = check(
      'import {test} from "bun:test";test.only("one",()=>{});test("two",()=>{});',
    );
    expect(focused.status).toBe(2);
    expect(focused.summary).toContain(".only");
    expect(check('import {test} from "bun:test";test.todo("pending");').status).toBe(2);
    expect(
      check('import {test} from "bun:test";test("dynamic",async()=>await import("./absent"));')
        .status,
    ).toBe(2);
    writeFileSync(join(cwd, "child.ts"), 'throw new Error("Broken import");');
    const thrown = check('import "./child";');
    expect(thrown.status).toBe(2);
    expect(thrown.summary).toMatch(/child.ts:1:\d+/);
    expect(thrown.summary).not.toMatch(/^\s*at |^\s*\^+$/m);
    const stopped = executeJob("tool", [bun, "-e", "process.exit(19)"], cwd);
    expect(stopped.status).toBe(2);
    expect(stopped.summary).toContain("19");
    expect(stopped.summary).toContain("No diagnostics");
    expect(check("process.exit(0);").status).toBe(2);
    writeFileSync(join(cwd, "probe.ts"), "const entry: { force: string } = { force: 5 };");
    const compiler = resolve(import.meta.dir, "../node_modules/typescript/bin/tsc");
    const types = executeJob(
      "tools.typecheck",
      [bun, compiler, "--noEmit", "--pretty", "false", "--skipLibCheck", "probe.ts"],
      cwd,
    );
    expect(types.status).toBe(2);
    expect(types.summary).toMatch(/probe.ts\(1,\d+\).*TS2322/);
    expect(types.summary).toContain("number");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
