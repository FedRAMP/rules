import { resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";

export type Job = {
  id: string;
  status: 0 | 1 | 2;
  exit: number | null;
  summary: string;
  log: string;
};

// Bun marks assertions, thrown exceptions and setup failures alike as
// "(fail)". Only a completed run of diagnosed assertions is a test failure.
// Unknown exits and mixed failures must retain incomplete status (23A).
function assertionsOnly(log: string) {
  const count = Number(/^\s*(\d+) fail$/m.exec(log)?.[1]);
  if (!count || /^# Unhandled error|^\s*\d+ errors?$/m.test(log)) return false;
  const sections = log.split(/^\(fail\) .+$/m);
  if (sections.length <= count) return false;
  return sections
    .slice(0, count)
    .every(
      (section) =>
        /^error: expect\(|^AssertionError\b/m.test(section) ||
        (/^Expected(?: to|:)/m.test(section) && /^Received(?: |:)/m.test(section)),
    );
}

export function executeJob(id: string, cmd: string[], cwd: string, config?: string): Job {
  try {
    const child = Bun.spawnSync(cmd, {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      // Bun otherwise silently drops unselected tests when .only is left
      // behind locally. Enforce the same refusal on every tools run.
      env: {
        ...process.env,
        ...(config && { RULES_TEST_CONFIG: resolve(config) }),
        CI: "true",
        NO_COLOR: "1",
        FORCE_COLOR: "0",
      },
    });
    const log = child.stdout.toString() + child.stderr.toString();
    const plain = stripVTControlCharacters(log);
    const exit = child.exitCode;
    const skipped = /^\s*[1-9]\d* (skip|todo)$/m.test(plain);
    const tests = id === "tools.tests" || id === "tools.project-tests";
    const complete = !tests || (!skipped && /Ran [1-9]\d* tests? across /.test(plain));
    const clean = exit === 0 && complete;
    const assertion = tests && exit === 1 && complete && assertionsOnly(plain);
    const lines: string[] = [];
    let frame = false;
    for (const line of plain.split(/\r?\n/)) {
      if (!line.trim() || /^\(pass\)|^\s*\d+ \||^[-]+$|^bun test |^\s*\^+$/.test(line)) continue;
      if (/^\s*at /.test(line)) {
        const location = /([^()]+:\d+:\d+)\)?$/.exec(line.trim().replace(/^at /, ""))?.[1];
        if (!frame && location) {
          lines.push("Location " + location);
          frame = true;
        }
        continue;
      }
      frame = false;
      lines.push(line);
    }
    const summary = lines.join("\n");
    const message = skipped
      ? "Required tests skipped or pending.\n" + summary
      : !complete && exit === 0
        ? "No completed test run. Check the explicit test entry point."
        : summary || "No diagnostics. Run the command directly to investigate.";
    return {
      id,
      status: clean ? 0 : assertion ? 1 : 2,
      exit,
      log,
      summary: clean ? "" : `${id} exited ${child.signalCode ?? exit}.\n${message}`,
    };
  } catch (error) {
    return {
      id,
      status: 2,
      exit: null,
      log: String(error),
      summary: `Cannot start ${id}. ${error}`,
    };
  }
}

// Compiler and Bun tests have independent outcomes. Neither gates loading
// sources or the mutation pass. No shell scripts, globs or test discovery.
export function compilerPlan(toolsProject?: string) {
  const compiler = [
    process.execPath,
    "--no-install",
    "./node_modules/typescript/bin/tsc",
    "--noEmit",
    "--pretty",
    "false",
  ];
  const plan = new Map<string, string[]>([["tools.typecheck", compiler]]);
  // 23A. A package-only compiler misses the host exporter and reports.
  // Other consumers need no sibling checkout or host project.
  if (toolsProject) plan.set("tools.project-typecheck", [...compiler, "--project", toolsProject]);
  return plan;
}

export function jobPlan(toolsProject?: string, toolsTests?: string) {
  const plan = compilerPlan(toolsProject);
  plan.set("tools.tests", [process.execPath, "test", "./tests/suite.test.ts"]);
  if (toolsTests) plan.set("tools.project-tests", [process.execPath, "test", toolsTests]);
  return plan;
}

export function toolJobs(config: string, toolsProject?: string, toolsTests?: string) {
  const cwd = resolve(import.meta.dir, "../..");
  return [...jobPlan(toolsProject, toolsTests)].map(([id, cmd]) =>
    executeJob(id, cmd, cwd, cmd[1] === "test" ? config : undefined),
  );
}
