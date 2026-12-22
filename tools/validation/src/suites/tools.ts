import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { openRules } from "./rules";
import { renderText } from "../core/render";
import type { TextOptions } from "../core/terminal";
import type { catalog, Evidence } from "../testing/catalog";
import type { Job } from "../testing/jobs";

import type { OutputOptions, verifyOutputs } from "./outputs";
import type { preview } from "../testing/schema";

const defaultSeed = 20261222;
const shortBudget = 16;
export type Selection = "tools" | "all" | "catalog" | "fuzz" | "schema";
export type ToolOptions = OutputOptions & {
  seed?: number;
  budget?: number;
  only?: string;
  approve?: string;
};

export function options(selection: Selection, options: ToolOptions) {
  if (!["tools", "all", "catalog", "fuzz", "schema"].includes(selection))
    throw new Error("Unknown suite " + selection);
  if (
    selection !== "all" &&
    [options.project, options.build, options.keepBuild].some((v) => v !== undefined)
  )
    throw new Error("Build options require an output suite or all.");
  const { only, approve } = options;
  const seed = options.seed ?? defaultSeed;
  const budget = options.budget ?? (selection === "fuzz" ? 256 : shortBudget);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error("Use an unsigned 32-bit seed.");
  if (!Number.isSafeInteger(budget) || budget < 0 || budget > 10000)
    throw new Error("Use a budget of 0–10000.");
  if (
    (selection === "schema" && (options.budget !== undefined || options.seed !== undefined)) ||
    (selection !== "schema" && approve !== undefined) ||
    (selection !== "catalog" &&
      selection !== "fuzz" &&
      (only !== undefined || options.budget !== undefined)) ||
    (only !== undefined && !/^[a-z0-9-]+$/.test(only))
  )
    throw new Error(
      "Use --accept only with schema, and --case or --budget only with catalog or fuzz.",
    );
  return { seed, budget, only, approve };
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
  const { session, result: baseline, files } = await openRules(configPath);
  const jobs: Job[] = [];
  const problems: string[] = [];
  let checks: Awaited<ReturnType<typeof catalog>> | undefined;
  let schema: ReturnType<typeof preview> | undefined;
  let accepted: boolean | undefined;
  let review: string[] = [];
  const combined = selection === "tools" || selection === "all";
  let drift = false;
  let broken: Evidence[] = [];
  try {
    if (!session?.schema) throw new Error("Schema unavailable. Restore the input and rerun.");
    const { catalog, independent, failed } = await import("../testing/catalog");
    const { derive, golden, preview, accept } = await import("../testing/schema");
    const hash = baseline.inputs.find((i) => i.role === "schema")!.sha256!;
    const approved = golden();
    const next = derive(session.schema.value, hash);
    drift = !isDeepStrictEqual(approved, next);
    if (selection === "schema" || drift) schema = preview(approved, next);
    const manual = independent();
    if (!manual.length || !approved.cases.length || !next.cases.length)
      throw new Error("Missing required catalog cases.");
    const derived = selection === "schema" ? next.cases : approved.cases;
    checks = await catalog({ session, result: baseline }, [...manual, ...derived], opts);
    broken = checks.cases.filter(failed);
    if (schema) {
      const ids = new Set(manual.map((r) => r.id));
      review = checks.cases
        .filter((c) => (ids.has(c.id) || c.id.startsWith("fuzz-")) && failed(c))
        .map((c) => c.id);
    }
    if (opts.approve !== undefined) {
      if (baseline.status === 2 || checks.counts.failures)
        throw new Error("Cannot approve an incomplete schema, source or catalog run.");
      accepted = accept(next, opts.approve);
      drift = false;
    }
  } catch (error) {
    problems.push("Catalog or schema operation incomplete. " + String(error));
  }
  if (combined) {
    try {
      const { toolJobs } = await import("../testing/jobs");
      jobs.push(...toolJobs(configPath, session?.toolsProject));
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
    (selection === "all" && baseline.status === 1) ||
    (drift && selection !== "schema");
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
    drift,
    accepted,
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
    lines.push(`Schema SHA-256 ${r.schema.previous} → ${r.schema.current}`);
    for (const diff of r.schema.changes)
      lines.push(
        `${diff.kind} ${diff.path}  ${JSON.stringify(diff.before)} → ${JSON.stringify(diff.after)}`,
      );
    lines.push("Affected schema cases " + (r.schema.affected.join(", ") || "none"));
    lines.push("Independent cases requiring review " + (r.review.join(", ") || "none"));
    if (r.accepted !== undefined)
      lines.push(r.accepted ? "Accepted schema baseline." : "No baseline change.");
    else if (r.drift)
      lines.push(
        "Unapproved schema change. Review the schema preview before using schema --accept <SHA-256>.",
      );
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
