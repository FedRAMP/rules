import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { compareFindings, type Session } from "../core/runner";
import { renderText } from "../core/render";
import type { TextOptions } from "../core/terminal";
import type { Diagnostic, RunResult } from "../core/types";
import { fields, recordsFor } from "../fedramp/records";
import { artifacts, checkGenerator, outcomes } from "../outputs/artifacts";
import { build, sha } from "../outputs/build";
import { differences } from "../outputs/compare";
import { expectedEnriched } from "../outputs/enrichment";
import { expected, projectionNumbers, requests, type Request } from "../outputs/profiles";
import type { Entry } from "../outputs/history";
import type { agreement, changelog } from "../outputs/changelog";
import { openOutputInputs, openRules } from "./rules";

export type OutputSuite = "exports" | "release" | "outputs";
export type OutputOptions = { project?: string; build?: string; keepBuild?: string };

const checks = {
  "exports.requests": ["20A", "21C"],
  "exports.generator": ["20I"],
  "exports.definitions": ["20H", "20I"],
  "exports.providers": ["9A", "20B", "20C", "20D", "20E", "20F", "20G", "20I", "20J"],
  "exports.enriched": ["20I"],
  "release.changelog": ["25A", "25C", "25D"],
  "release.agreement": ["25C", "26B"],
  "release.boundaries": ["25B"],
  "release.pairs": ["26C", "27A", "27B", "27C", "27D"],
};
type Id = keyof typeof checks;
export const outputCheckIds = Object.keys(checks) as Id[];
type Report = RunResult & {
  completed: string[];
  unavailable: { checkId: string; reason: string }[];
  builds: number;
  fingerprints: Record<string, string>;
  requests: { name: string; supported: boolean }[];
  pending?: string[];
  pairs: { readable: string; compact: string }[];
};

type Baseline = { result: RunResult; session?: Session; files: Map<string, string> };
export async function verifyOutputs(
  configPath: string,
  suite: OutputSuite,
  options: OutputOptions,
  baseline: Baseline,
) {
  // Keep project and build paths stable when a host groups its configs in a subdirectory.
  const base = baseline.session?.outputBase ?? dirname(resolve(configPath));
  const project = resolve(base, options.project ?? "..");
  const release = suite !== "exports";
  const exports = suite !== "release";
  const files = new Map<string, string>();
  files.set("changelog", join(project, "CHANGELOG.yml"));
  files.set("build", "Local build");
  const selected = outputCheckIds.filter(
    (id) => suite === "outputs" || id.startsWith(suite + "."),
  );
  const result: Report = {
    version: baseline.result.version,
    suite,
    status: 0,
    selected,
    completed: [],
    unavailable: [],
    builds: 0,
    inputs: [],
    schemaCompiles: 0,
    findings: [],
    failures: [],
    fingerprints: {},
    requests: [],
    pairs: [],
  };
  function report(checkId: Id, issues: Diagnostic[]) {
    for (const issue of issues) result.findings.push({ ...issue, checkId });
  }
  function block(checkId: Id, reason: string) {
    if (!result.unavailable.some((i) => i.checkId === checkId))
      result.unavailable.push({ checkId, reason });
  }
  function failure(error: unknown, checkId?: Id, sourceId = "build") {
    const e = error as NodeJS.ErrnoException;
    const message = e.code
      ? [e.code, e.path && e.path.split("/").at(-1)].filter(Boolean).join(" ")
      : String(error);
    result.failures.push({
      checkId,
      at: { sourceId, pointer: "" },
      message,
      correction:
        "Check the configured inputs, local tools and matching build evidence, then rerun.",
    });
    if (checkId) block(checkId, message);
  }
  function attempt<T>(id: Id, work: () => T) {
    try {
      return work();
    } catch (error) {
      failure(error, id);
    }
  }
  function complete(id: Id) {
    if (!result.unavailable.some((item) => item.checkId === id)) result.completed.push(id);
  }
  let cleanup: (() => void) | undefined;
  try {
    let consolidated: Entry[] | undefined;
    let log: ReturnType<typeof changelog> | undefined;
    let history: ReturnType<typeof agreement> | undefined;
    if (release) {
      try {
        const { changelog, section } = await import("../outputs/changelog");
        const logBytes = readFileSync(files.get("changelog")!);
        log = changelog(logBytes, () => result.schemaCompiles++);
        // Report the file hash, but tie reuse only to the section passed to the rollup (25A).
        if (log.snapshot && !log.issues.length) {
          consolidated = fields(log.snapshot.value)[section] as Entry[];
          result.fingerprints.changelog = sha(JSON.stringify(log.snapshot.value));
        }
        result.inputs.push({
          sourceId: "changelog",
          role: "changelog",
          reads: 1,
          parses: 1,
          sha256: sha(logBytes),
          completed: ["release.changelog"],
          unavailable: [],
        });
        report("release.changelog", log.issues);
        complete("release.changelog");
      } catch (error) {
        failure(error, "release.changelog", "changelog");
      }
    }
    const inputs = baseline.result.inputs.filter((i) => i.role === "consolidated");
    const input = inputs[0];
    const source = input && baseline.session?.sources.get(input.sourceId);
    const schema = baseline.session?.schema;
    if (
      inputs.length !== 1 ||
      !input ||
      !source ||
      !schema ||
      !input.completed.includes("schema.validate") ||
      baseline.session!.raw.some(
        (i) => i.at.sourceId === input.sourceId && i.checkId === "schema.validate",
      )
    )
      throw new Error("Supply one readable, schema-valid consolidated source.");
    result.fingerprints.source = input.sha256!;
    result.fingerprints.schema = sha(schema.text);
    const plan = requests(source.value, schema.value);
    result.requests = plan.map(({ name, supported }) => ({ name, supported }));
    if (log?.snapshot) {
      const { agreement } = await import("../outputs/changelog");
      history = agreement(log.snapshot, source);
      report("release.agreement", history.issues);
      result.pending = history.pending;
      complete("release.agreement");
    }
    let dir: string;
    if (options.build) dir = resolve(base, options.build);
    else {
      result.builds++;
      const local = await build(
        {
          project,
          source,
          schema,
          requests: plan,
          release,
          consolidated: history?.issues.length ? undefined : consolidated,
        },
        options.keepBuild && resolve(base, options.keepBuild),
      );
      cleanup = local.cleanup;
      dir = local.dir;
    }
    const data = artifacts(dir, files, result);
    const evidence = data.read("evidence.json");
    if (!evidence) throw new Error("Cannot read build evidence.");
    const info = fields(evidence.value);
    if (typeof info.release !== "boolean")
      throw new Error("Missing or invalid release build marker.");
    const problems = fields(info.problems);
    for (const id of ["source", "schema"]) {
      if (info[id] !== result.fingerprints[id])
        throw new Error("Different " + id + " revision in supplied build.");
    }
    let checkedCalls: Diagnostic[] | undefined;
    if (exports) {
      attempt("exports.generator", () => {
        checkGenerator(dir, evidence, options.build ? project : undefined);
        complete("exports.generator");
      });
      const downloads = attempt("exports.requests", () =>
        data.downloads(info.release === true && !problems.archive),
      );
      if (downloads) {
        attempt("exports.requests", () => {
          checkedCalls = outcomes(plan, evidence, downloads.names);
          report("exports.requests", checkedCalls);
          complete("exports.requests");
        });
        const records = recordsFor(source, schema.value);
        function compare(request: Request) {
          const id = request.enriched
            ? "exports.enriched"
            : request.profile
              ? "exports.providers"
              : "exports.definitions";
          attempt(id, () => {
            const actual = downloads!.get(request.name);
            if (!actual) return block(id, "Invalid JSON for " + request.name);
            report(
              id,
              differences(
                request.enriched
                  ? expectedEnriched(records, request.profile)
                  : expected(records, request.profile),
                actual,
                projectionNumbers(records.source, request.profile),
              ),
            );
          });
        }
        for (const request of plan) if (request.supported) compare(request);
        complete("exports.providers");
        complete("exports.definitions");
        complete("exports.enriched");
      }
    }
    if (release) {
      if (!info.release) throw new Error("Supply a release build with manifest and archive.");
      if (history?.pending && !history.issues.length && !log?.issues.length) {
        const { boundaries } = await import("../outputs/changelog");
        attempt("release.boundaries", () => {
          if (info.changelog !== result.fingerprints.changelog)
            throw new Error("Different changelog revision in supplied build.");
          if (problems.manifest) throw new Error(String(problems.manifest));
          const manifest = data.read("manifest.json");
          if (!manifest) return block("release.boundaries", "Invalid manifest JSON.");
          report("release.boundaries", boundaries(history!.pending!, manifest));
          complete("release.boundaries");
        });
      }
      attempt("release.pairs", () => {
        if (problems.archive) throw new Error(String(problems.archive));
        // A failed command is an incomplete build, even when some pairs
        // remain available. This is independent of ZIP inventory (27B).
        attempt("release.pairs", () => {
          const failed =
            checkedCalls?.filter((i) => i.code === "export-failed") ?? outcomes(plan, evidence);
          if (!checkedCalls) report("release.pairs", failed);
          if (failed.length) block("release.pairs", "Exporter failed during release generation.");
        });
        result.pairs = data.pairs();
        if (!result.pairs.length) throw new Error("No JSON pairs available for comparison.");
        for (const { readable, compact } of result.pairs) {
          const left = data.member(readable),
            right = data.member(compact);
          if (!left || !right) block("release.pairs", "Invalid JSON in " + readable + " pair.");
          else report("release.pairs", differences(left.value, right, left));
        }
        complete("release.pairs");
      });
    }
    Object.assign(result.fingerprints, data.fingerprints);
  } catch (error) {
    failure(error);
  } finally {
    try {
      cleanup?.();
    } catch (error) {
      failure(error);
    }
  }
  for (const id of selected)
    if (!result.completed.includes(id))
      block(id, "A required input or earlier check was unavailable.");
  result.findings.sort(compareFindings);
  result.status =
    result.failures.length || result.unavailable.length ? 2 : result.findings.length ? 1 : 0;
  return { result, files };
}

export function outputOptions(suite: OutputSuite, options: OutputOptions) {
  if (
    !["exports", "release", "outputs"].includes(suite) ||
    (options.build && options.keepBuild) ||
    [options.project, options.build, options.keepBuild].some(
      (value) => value !== undefined && !value.trim(),
    )
  )
    throw new Error("Select exports, release or outputs with --build or --keep-build, never both.");
}

export async function runOutputs(
  configPath: string,
  suite: OutputSuite = "outputs",
  options: OutputOptions = {},
) {
  outputOptions(suite, options);
  const baseline =
    suite === "outputs"
      ? await openRules(configPath, true)
      : await openOutputInputs(configPath, suite === "exports");
  const { result, files } = await verifyOutputs(configPath, suite, options, baseline);
  return {
    result: {
      ...result,
      baseline: baseline.result,
      status: result.status > baseline.result.status ? result.status : baseline.result.status,
    },
    files,
    baselineFiles: baseline.files,
  };
}

export function renderOutputs(
  { result, files }: { result: Report; files: Map<string, string> },
  options?: TextOptions,
) {
  return [
    renderText({ result, files }, options),
    ...result.unavailable.map(({ checkId, reason }) => checkId + " unavailable. " + reason),
  ]
    .filter(Boolean)
    .join("\n");
}
