import { createInterface } from "node:readline";
import { Readable } from "node:stream";
function useColor(): boolean {
  return !process.env.NO_COLOR && process.env.TERM !== "dumb";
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
  cmd: [process.execPath, "test", ...testFiles],
  cwd: import.meta.dir,
  env: {
    ...process.env,
    ...(process.stderr.isTTY && useColor() ? { FORCE_COLOR: "1" } : {}),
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
  if (/^Ran \d+ tests? across \d+ files?\./.test(Bun.stripANSI(line))) {
    process.stderr.write("\n");
  }
  process.stderr.write(`${line}\n`);
}
process.exit(await testResult.exited);
