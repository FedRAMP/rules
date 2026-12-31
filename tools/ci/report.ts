// Transport checks only. Get membership from each suite's own registry.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { RunResult, runOutputs, runTools } from "fedramp-rules-validation";
import { strictJSON } from "fedramp-rules-validation/distribution";
import { readConfig } from "../validation/src/core/config";
import { selected as additionalIds, type Extra } from "./full";
import { sourceCheckIds } from "../validation/src/suites/rules";
import { outputCheckIds } from "../validation/src/suites/outputs";
import { extendedBudget } from "../validation/src/suites/tools";
import { jobPlan } from "../validation/src/testing/jobs";

type All = Awaited<ReturnType<typeof runTools>>["result"];
type Outputs = Awaited<ReturnType<typeof runOutputs>>["result"];

function requireValue(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function empty(value: unknown) {
  return Array.isArray(value) && value.length === 0;
}
function ids(values: string[]) {
  requireValue(
    Array.isArray(values) &&
      values.length &&
      values.every((v) => typeof v === "string" && v.length),
    "Missing check IDs",
  );
  const names = new Set(values);
  requireValue(names.size === values.length, "Repeated check ID");
  return names;
}
function complete(selected: Set<string>, completed: string[]) {
  const done = ids(completed);
  return done.size === selected.size && [...selected].every((id) => done.has(id));
}

function inputs(result: RunResult, version: string) {
  requireValue(
    result.version === version && result.status === 0 && empty(result.failures),
    "Inconsistent version or failed suite",
  );
  requireValue(
    result.findings.every(
      (f) => f.severity === "warning" && (f.schemaErrors === undefined || empty(f.schemaErrors)),
    ),
    "Errors reported as success",
  );
  ids(result.inputs.map((i) => i.sourceId));
  for (const item of result.inputs) {
    requireValue(empty(item.unavailable), "Unavailable input checks");
    if (item.role !== "config")
      requireValue(
        typeof item.sha256 === "string" && /^[a-f0-9]{64}$/.test(item.sha256),
        "Invalid input fingerprint",
      );
  }
  return result.inputs;
}

function tools(report: Omit<All, "suite">, config: ReturnType<typeof readConfig>) {
  const jobs = jobPlan(config.toolsProject, config.toolsTests);
  requireValue(
    complete(
      new Set(jobs.keys()),
      report.jobs.map((job) => job.id),
    ) &&
      report.jobs.every(
        (job) =>
          job.status === 0 &&
          job.exit === 0 &&
          typeof job.log === "string" &&
          (jobs.get(job.id)?.[1] !== "test" || job.log.trim()),
      ),
    "Incomplete tools jobs or logs",
  );
  requireValue(empty(report.problems) && empty(report.replay), "Unresolved tools problems");
  const checks = report.checks;
  requireValue(
    checks &&
      Number.isSafeInteger(checks.seed) &&
      Number.isSafeInteger(checks.budget) &&
      checks.budget > 0 &&
      checks.budget < checks.cases.length,
    "Missing catalog or generation evidence",
  );
  const { cases, counts } = checks;
  ids(cases.map((c) => c.id));
  requireValue(
    cases.every(
      (c) =>
        Number.isSafeInteger(c.detected) &&
        c.detected >= 0 &&
        (c.missed === undefined || empty(c.missed)) &&
        (c.unexpected === undefined || empty(c.unexpected)) &&
        !c.failure &&
        !c.gap,
    ),
    "Failed validator case",
  );
  requireValue(
    [counts.missed, counts.unexpected, counts.falsePositives, counts.gaps, counts.failures].every(
      (n) => n === 0,
    ) &&
      counts.detected === cases.reduce((n, c) => n + c.detected, 0) &&
      counts.valid === cases.filter((c) => c.detected === 0).length,
    "Inconsistent validator case counts",
  );
}

export function checkExtra(extra: Extra, version: string, pairs: number) {
  const expected = ids(additionalIds("full"));
  requireValue(
    extra.suite === "full" &&
      extra.version === version &&
      extra.status === 0 &&
      empty(extra.failures) &&
      extra.findings.every((f) => f.severity === "warning") &&
      complete(expected, extra.selected) &&
      complete(expected, extra.completed) &&
      complete(expected, Object.keys(extra.evidence)),
    "Incomplete additional checks",
  );
  const comparison = extra.evidence["integration.metadata"];
  const links = extra.evidence["links.targets"];
  const members = extra.evidence["release.inventory"]?.members;
  const warning = (code: string) =>
    extra.findings.some((f) => f.checkId === "integration.metadata" && f.code === code);
  const commit = (id: string) => /^[0-9a-f]{40}$/.test(id) && !/^0+$/.test(id);
  requireValue(
    comparison &&
      commit(comparison.head) &&
      (comparison.base === null
        ? comparison.event === "push" && warning("new-branch")
        : commit(comparison.base) && (comparison.previous || warning("invalid-base"))) &&
      /^\d{4}-\d{2}-\d{2}$/.test(comparison.date) &&
      comparison.actual.version &&
      (!process.env.GITHUB_SHA || comparison.head === process.env.GITHUB_SHA),
    "Missing comparison evidence",
  );
  requireValue(
    links &&
      links.requests.length &&
      ids(links.requests.map((request) => request.url)).size === links.requests.length &&
      links.requests.every((r) => r.locations.length) &&
      links.occurrences ===
        links.requests.reduce((n, request) => n + request.locations.length, links.local),
    "Missing link evidence",
  );
  requireValue(members && ids(members).size === pairs * 2, "Incomplete ZIP inventory");
}

export function check(bytes: Buffer, suite: string) {
  const report = strictJSON("report", bytes).value as
    | (All & { suite: "all" })
    | (Omit<All, "suite"> & { suite: "full"; extra: Extra })
    | (Outputs & { suite: "outputs" });
  const combined = suite === "all" || suite === "full";
  const { version, baseline } = report;
  requireValue(
    (combined || suite === "outputs") && report.suite === suite && report.status === 0,
    "Wrong suite or exit status",
  );
  requireValue(typeof version === "string" && version, "Missing package version");
  requireValue(baseline.suite === "rules", "Wrong source suite");
  const sources = inputs(baseline, version);
  const selected = ids(baseline.selected);
  const actual = sources.filter((s) => s.role === "consolidated" || s.role === "overlay");
  const config = readConfig(join(import.meta.dir, "../configs/validation.json"), !combined);
  const expected = config.sources;
  requireValue(
    actual.length === expected.length &&
      complete(ids(sourceCheckIds), baseline.selected) &&
      selected.has("schema.validate") &&
      actual.every(
        (s) =>
          expected.some((e) => s.sourceId === e.id && s.role === e.role && s.base === e.base) &&
          complete(selected, s.completed),
      ),
    "Incomplete source checks",
  );
  if (report.suite !== "outputs") tools(report, config);
  const out = report.suite === "outputs" ? report : report.outputs;
  requireValue(
    out?.suite === "outputs" &&
      empty(out.unavailable) &&
      complete(ids(outputCheckIds), out.selected) &&
      complete(ids(out.selected), out.completed),
    "Incomplete output checks",
  );
  const artifacts = inputs(out, version);
  const hashes = out.fingerprints;
  requireValue(
    sources.some((s) => s.role === "consolidated" && s.sha256 === hashes.source) &&
      sources.some((s) => s.role === "schema" && s.sha256 === hashes.schema) &&
      artifacts.some((a) => a.role === "changelog") &&
      artifacts.some((a) => a.role === "artifact") &&
      artifacts.every((a) => a.role !== "artifact" || hashes[a.sourceId] === a.sha256),
    "Missing or inconsistent output inputs",
  );
  requireValue(
    Array.isArray(out.pending) &&
      [out.pairs, out.requests].every((a) => Array.isArray(a) && a.length),
    "Missing release or export evidence",
  );
  requireValue(out.builds === (combined ? 1 : 0), "Unexpected build count");
  if (report.suite === "full") {
    requireValue(report.checks?.budget === extendedBudget, "Incomplete extended catalog");
    checkExtra(report.extra, version, out.pairs.length);
  }
}

function summary() {
  const env = process.env;
  const file = (name: string) => join(env.REPORT_DIR!, name);
  const code = existsSync(file("status"))
    ? readFileSync(file("status"), "utf8").trim()
    : "incomplete";
  const url =
    env.GITHUB_SERVER_URL + "/" + env.GITHUB_REPOSITORY + "/actions/runs/" + env.GITHUB_RUN_ID;
  console.log("## `bun run " + env.COMMAND + "` in tools · exit " + code + "\n");
  console.log(
    "[Complete job log](" +
      url +
      ")" +
      (env.REPORT_URL ? " · [Download complete report](" + env.REPORT_URL + ")" : "") +
      "\n",
  );
  if (!existsSync(file("check.log")))
    return console.log("No report produced. Check the setup and command logs.");
  // Literal Markdown, including embedded fences. Keep room for the links.
  const data = Buffer.from(readFileSync(file("check.log"), "utf8").replace(/^/gm, "    "));
  const limit = 1024 * 1024 - 4096;
  console.log(new TextDecoder().decode(data.subarray(0, limit), { stream: true }));
  if (data.length > limit)
    console.log("\nReport truncated. Follow the links above for the remaining diagnostics.");
}

if (import.meta.main) {
  try {
    if (process.argv[2] === "summary") summary();
    else check(readFileSync(process.argv[3]!), process.argv[4]!);
  } catch (error) {
    console.error("Missing or invalid validation report", String(error));
    process.exitCode = 2;
  }
}
