import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { CheckSummary, type Finding } from "./src/check-summary";
function useColor(): boolean {
  return (
    process.stderr.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb"
  );
}

const summary = new CheckSummary();
if (process.argv.includes("--check")) {
  const types = Bun.spawnSync(
    [process.execPath, "run", "--silent", "typecheck", "--pretty", "false"],
    { cwd: import.meta.dir },
  );
  if (types.exitCode !== 0) {
    summary.typeErrors(types.stdout.toString() + types.stderr.toString());
    console.error(summary.format(types.exitCode, useColor()));
    console.error(
      "Tests did not run. Fix the TypeScript errors and rerun bun run check.\n",
    );
    process.exit(types.exitCode);
  }
}

// Approximate local suite timings, fastest first; network checks always last.
// Discover files separately so newly added suites are never silently omitted.
const suiteOrder = [
  "metadata-update",
  "schema-validation",
  "effective-dates",
  "force",
  "id-alignment",
  "artifact-applicability",
  "zz-consistency-report",
  "types",
  "reference-urls",
  "terms",
  "fix",
  "formatting",
  "property-order",
  "schema",
];
function suiteRank(path: string): number {
  if (path === "tests/reference-url-reachability.test.ts") return Infinity;
  const rank = suiteOrder.indexOf(
    path.slice("tests/".length, -".test.ts".length),
  );
  return rank === -1 ? suiteOrder.length : rank;
}
const testFiles = [
  ...new Bun.Glob("tests/**/*.test.ts").scanSync(import.meta.dir),
]
  .sort((a, b) => suiteRank(a) - suiteRank(b) || a.localeCompare(b))
  .map((path) => `./${path}`);

const testResult = Bun.spawn({
  cmd: [
    process.execPath,
    "test",
    "--preload",
    "./tests/check-preload.ts",
    ...testFiles,
  ],
  ipc(finding: Finding) {
    summary.receive(finding);
  },
  cwd: import.meta.dir,
  env: {
    ...process.env,
    FEDRAMP_CHECK_SUMMARY: "1",
    ...(useColor() ? { FORCE_COLOR: "1" } : {}),
  },
  stdout: "inherit",
  stderr: "pipe",
});
// Bun reports tests on stderr. Stream its output unchanged except for a blank
// line separating the counts from the final duration summary.
const testOutput = createInterface({
  input: Readable.fromWeb(testResult.stderr),
  crlfDelay: Infinity,
});
for await (const line of testOutput) {
  summary.readLine(line);
  if (/^Ran \d+ tests? across \d+ files?\./.test(Bun.stripANSI(line))) {
    process.stderr.write("\n");
  }
  process.stderr.write(`${line}\n`);
}
const code = await testResult.exited;
const report = summary.format(code, useColor());
if (report) process.stderr.write(report + "\n");
if (code !== 0) process.stderr.write("\n");
process.exitCode = code;
