import { fileURLToPath } from "node:url";
import { openRules } from "./rules";
import { renderText } from "../core/render";
import type { TextOptions } from "../core/terminal";
import type { catalog, Evidence } from "../testing/catalog";
import type { Job } from "../testing/jobs";

import type { OutputOptions, verifyOutputs } from "./outputs";
import type { derive } from "../testing/schema";

const defaultSeed = 20261222;
const shortBudget = 16;
export const extendedBudget = 48;
export type Selection = "tools" | "all" | "catalog" | "fuzz" | "schema";
export type ToolOptions = OutputOptions & {
  seed?: number;
  budget?: number;
  only?: string;
};

export function options(selection: Selection, options: ToolOptions) {
  if (!["tools", "all", "catalog", "fuzz", "schema"].includes(selection))
    throw new Error("Unknown suite " + selection);
  if (
    selection !== "all" &&
    [options.project, options.build, options.keepBuild].some((v) => v !== undefined)
  )
    throw new Error("Build options require an output suite or all.");
  const { only } = options;
  const seed = options.seed ?? defaultSeed;
  const budget = options.budget ?? (selection === "fuzz" ? extendedBudget : shortBudget);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error("Use an unsigned 32-bit seed.");
  if (!Number.isSafeInteger(budget) || budget < 0 || budget > 10000)
    throw new Error("Use a budget of 0–10000.");
  if (
    (selection === "schema" && (options.budget !== undefined || options.seed !== undefined)) ||
    (selection !== "catalog" &&
      selection !== "fuzz" &&
      (only !== undefined || options.budget !== undefined)) ||
    (only !== undefined && !/^[a-z0-9-]+$/.test(only))
  )
    throw new Error("Use --case or --budget only with catalog or fuzz.");
  return { seed, budget, only };
}

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

export async function runTools(
  configPath: string,
  selection: Selection = "tools",
  input: ToolOptions = {},
) {
  const opts = options(selection, input);
  return runShared(configPath, selection, input, opts, await openRules(configPath));
}

// Native Bun tests already run the two test suites. Reuse their source
// session for the catalog without launching either test process again.
export function runCatalog(configPath: string, sources: Awaited<ReturnType<typeof openRules>>) {
  return runShared(configPath, "catalog", {}, options("catalog", {}), sources);
}

// The host's full suite uses the same session, jobs, catalog and output build.
export function runExtended(
  configPath: string,
  keepBuild: string,
  sources: Awaited<ReturnType<typeof openRules>>,
) {
  const input = { keepBuild };
  const opts = { ...options("all", input), budget: extendedBudget };
  return runShared(configPath, "all", input, opts, sources);
}

async function runShared(
  configPath: string,
  selection: Selection,
  input: ToolOptions,
  opts: ReturnType<typeof options>,
  { session, result: baseline, files }: Awaited<ReturnType<typeof openRules>>,
) {
  const jobs: Job[] = [];
  const problems: string[] = [];
  let checks: Awaited<ReturnType<typeof catalog>> | undefined;
  let schema: { current: string; cases: ReturnType<typeof derive> } | undefined;
  let review: string[] = [];
  const combined = selection === "tools" || selection === "all";
  let broken: Evidence[] = [];
  try {
    if (!session?.schema) throw new Error("Schema unavailable. Restore the input and rerun.");
    const { catalog, independent, failed } = await import("../testing/catalog");
    const { derive } = await import("../testing/schema");
    const derived = derive(session.schema.value);
    const manual = independent();
    if (!manual.length || !derived.length) throw new Error("Missing required catalog cases.");
    if (selection === "schema") {
      const current = baseline.inputs.find((i) => i.role === "schema")!.sha256!;
      schema = { current, cases: derived };
    }
    checks = await catalog({ session, result: baseline }, [...manual, ...derived], opts);
    broken = checks.cases.filter(failed);
    if (schema) {
      const ids = new Set(manual.map((r) => r.id));
      review = checks.cases
        .filter((c) => (ids.has(c.id) || c.id.startsWith("fuzz-")) && failed(c))
        .map((c) => c.id);
    }
  } catch (error) {
    problems.push("Catalog or schema operation incomplete. " + String(error));
  }
  if (combined) {
    try {
      const { toolJobs } = await import("../testing/jobs");
      jobs.push(...toolJobs(configPath, session?.toolsProject, session?.toolsTests));
    } catch (error) {
      problems.push("Tools jobs unavailable. " + String(error));
    }
  }
  let outputs: Awaited<ReturnType<typeof verifyOutputs>>["result"] | undefined;
  let outputText: string | undefined;
  if (selection === "all") {
    try {
      const { verifyOutputs, outputOptions, renderOutputs } = await import("./outputs");
      outputOptions("outputs", input);
      const report = await verifyOutputs(configPath, "outputs", input, {
        result: baseline,
        session,
        files,
      });
      outputs = report.result;
      outputText = renderOutputs(report);
    } catch (error) {
      problems.push("Output suites unavailable. " + String(error));
    }
  }
  const replay = broken.map((c) => ({
    id: c.id,
    command:
      selection === "schema"
        ? `bun ${quote(resolveCli())} schema --config ${quote(configPath)} --format json`
        : `bun ${quote(resolveCli())} catalog --config ${quote(configPath)} --seed ${opts.seed} --budget ${opts.budget} --case ${c.id} --format json`,
  }));
  const incomplete =
    outputs?.status === 2 ||
    baseline.status === 2 ||
    problems.length ||
    jobs.some((j) => j.status === 2) ||
    checks?.counts.failures;
  const failure =
    outputs?.status === 1 ||
    broken.length ||
    jobs.some((j) => j.status === 1) ||
    (selection === "all" && baseline.status === 1);
  const status = incomplete ? 2 : failure ? 1 : 0;
  const result = {
    version: baseline.version,
    suite: selection,
    status,
    baseline,
    jobs,
    outputs,
    problems,
    schema,
    review,
    checks,
    replay,
  };
  return { result, files, outputText };
}

function resolveCli() {
  return fileURLToPath(new URL("../cli.ts", import.meta.url));
}

export function renderTools(
  { result: r, files, outputText }: Awaited<ReturnType<typeof runTools>>,
  options?: TextOptions,
) {
  const lines: string[] = [];
  for (const job of r.jobs) lines.push(job.status ? job.summary : job.id + " passed.");
  if (r.schema) {
    lines.push("Schema SHA-256 " + r.schema.current);
    lines.push("Derived schema cases " + r.schema.cases.length);
    lines.push("Independent cases requiring review " + (r.review.join(", ") || "none"));
  }
  const c = r.checks;
  if (c) {
    const n = c.counts;
    lines.push(
      `Validator cases ${c.cases.length} · seed ${c.seed} · budget ${c.budget}`,
      `${n.detected} detected, ${n.valid} valid, ${n.missed} missed, ${n.unexpected} unexpected, ${n.falsePositives} false positives, ${n.gaps} coverage gaps, ${n.failures} tool failures.`,
    );
    for (const item of c.cases.filter((item) => r.replay.some((p) => p.id === item.id))) {
      lines.push(
        `${item.id} [${item.sourceId ?? item.select}] ${item.pointer ?? ""} ${item.gap ?? item.failure ?? ""}`,
      );
      if (item.edit) lines.push("  Edit " + JSON.stringify(item.edit));
      for (const missing of item.missed ?? []) lines.push("  Missed " + JSON.stringify(missing));
      for (const issue of item.unexpected ?? [])
        lines.push("  Unexpected " + JSON.stringify(issue));
      lines.push("  Replay " + r.replay.find((p) => p.id === item.id)!.command);
    }
    if (r.replay.length)
      lines.push(
        `Version ${r.version}`,
        ...r.baseline.inputs
          .filter((i) => i.sha256)
          .map((i) => `${i.sourceId} SHA-256 ${i.sha256}`),
      );
  }
  lines.push(...r.problems);
  if (outputText) lines.push(outputText);
  const baseline = renderText({ result: r.baseline, files }, options);
  if (baseline)
    lines.push("Original source findings (rules status " + r.baseline.status + ")", baseline);
  return lines.join("\n");
}
