import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { renderText, runOutputs } from "fedramp-rules-validation";
import { renderOutputs } from "fedramp-rules-validation/distribution";
import { check, config, inspect, prepare, project } from "./candidate";

async function main() {
  const mode = process.argv[2];
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: {
      build: { type: "string" },
      out: { type: "string" },
      commit: { type: "string" },
      digest: { type: "string" },
    },
  });
  const create = mode === "build" || mode === "prepare";
  if (
    create
      ? !values.out || values.build !== undefined || values.digest !== undefined
      : !["check", "verify"].includes(mode ?? "") || !values.build || values.out !== undefined
  )
    throw new Error(
      "Use build/prepare --out <new directory> or verify/check --build <candidate> [--digest <sha256>].",
    );
  const commit =
    values.commit ??
    Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: project }).stdout.toString().trim();
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error("Supply a full --commit SHA.");
  const root = resolve((values.out ?? values.build)!);
  const dir = mode === "build" ? join(root, "candidate") : root;
  const sidecar = dir + ".sha256";
  if (mode === "build") mkdirSync(root);
  let digest = values.digest;
  if (create) {
    if (existsSync(sidecar)) throw new Error("Digest file already exists.");
    digest = (await prepare(dir, commit)).digest;
    writeFileSync(sidecar, digest + "\n", { flag: "wx" });
    if (mode === "prepare") {
      console.log(digest);
      return;
    }
  }
  if (mode === "check" && !digest) throw new Error("Restore requires an independent --digest.");
  const candidate = check(dir, commit, digest ?? readFileSync(sidecar, "utf8").trim());
  if (mode === "check") {
    console.log("Candidate SHA-256 verified", candidate.digest);
    return;
  }
  const report = await runOutputs(config, "outputs", { project, build: dir });
  try {
    const members = inspect(candidate);
    if (mode === "build" && report.result.status === 0) {
      for (const [name, data] of members) {
        const path = join(root, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, data, { flag: "wx" });
      }
    }
  } catch (error) {
    report.result.status = 2;
    report.result.failures.push({
      at: { sourceId: "build", pointer: "" },
      message: String(error),
      correction: "Check the distribution contents and output directory.",
    });
  }
  const json = JSON.stringify(report.result, null, 2) + "\n";
  const human =
    [
      renderText({ result: report.result.baseline, files: report.baselineFiles }),
      renderOutputs(report),
      "Candidate SHA-256 " + candidate.digest,
      "ZIP SHA-256 " + candidate.zipHash,
      "Output checks " +
        report.result.completed.length +
        "/" +
        report.result.selected.length +
        ", JSON pairs " +
        report.result.pairs.length +
        ", builds " +
        report.result.builds,
    ]
      .filter(Boolean)
      .join("\n") + "\n";
  process.stderr.write(human);
  if (mode === "build") {
    writeFileSync(join(root, "verification.json"), json, { flag: "wx" });
    writeFileSync(join(root, "verification.log"), human, { flag: "wx" });
  } else process.stdout.write(json);
  if (report.result.status !== 0) {
    process.exitCode = report.result.status;
    return;
  }
  if (mode === "build") console.log(join(dir, candidate.asset));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});
