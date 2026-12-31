import { resolve } from "node:path";
import { version } from "../../package.json";
import { configure } from "./config";
import { createLoader, inputChecks } from "./inputs";
import { object, parse, type Snapshot } from "./json";
import type { Check, Diagnostic, Finding, InputResult, RunResult } from "./types";

type SourceContext = Readonly<{ role: "consolidated" | "overlay"; base?: Snapshot }>;
type Validate = (
  source: Snapshot,
  context: SourceContext,
) => readonly Diagnostic[] | Promise<readonly Diagnostic[]>;

export type SourceCheck = Omit<Check<Snapshot>, "run"> & {
  prepare(
    schema: Snapshot | undefined,
    onCompile: () => void,
    ordering?: Snapshot,
  ): Promise<Validate>;
};

export class InputProblem extends Error {
  constructor(
    readonly sourceId: "schema" | "ordering",
    message: string,
  ) {
    super(message);
  }
}

function explain(error: unknown) {
  if (object(error) && error.code === "ERR_MODULE_NOT_FOUND") {
    return `Cannot load validator dependency ${error.specifier}.`;
  }
  return String(error);
}

export function compareFindings(a: Finding, b: Finding) {
  for (const [left, right] of [
    [a.at.sourceId, b.at.sourceId],
    [a.at.pointer, b.at.pointer],
    [a.checkId, b.checkId],
    [a.code, b.code],
  ] as const) {
    if (left !== right) return left < right ? -1 : 1;
  }
  return (a.at.line ?? 0) - (b.at.line ?? 0) || (a.at.column ?? 0) - (b.at.column ?? 0);
}

type Prepared = Map<SourceCheck, Validate | undefined>;

async function prepare(
  checks: readonly SourceCheck[],
  schema: Snapshot | undefined,
  result: RunResult,
  ordering?: Snapshot,
  needsPolicy = false,
) {
  const prepared: Prepared = new Map();
  for (const check of checks) {
    prepared.set(check, undefined);
    try {
      if (check.requires.includes("schema") && !schema) continue;
      if (check.requires.includes("ordering") && needsPolicy && !ordering) continue;
      const validator = await check.prepare(schema, () => result.schemaCompiles++, ordering);
      if (typeof validator !== "function") throw new Error("Missing registered validator.");
      prepared.set(check, validator);
    } catch (error) {
      result.failures.push({
        at: {
          sourceId:
            error instanceof InputProblem
              ? error.sourceId
              : check.requires.includes("schema")
                ? "schema"
                : "config",
          pointer: "",
        },
        checkId: check.id,
        message: explain(error),
        correction: "Check the configured inputs and installed validator dependencies.",
      });
    }
  }
  return prepared;
}

async function execute(
  input: InputResult,
  source: Snapshot | undefined,
  prepared: Prepared,
  context: SourceContext,
  result: RunResult,
) {
  for (const [{ id: checkId, requires }, validate] of prepared) {
    if (!source || !validate) {
      input.unavailable.push({
        checkId,
        reason: !source ? "No valid JSON snapshot." : "Validator unavailable.",
      });
      continue;
    }
    try {
      for (const issue of await validate(source, context))
        result.findings.push({ checkId, ...issue });
      if (requires.includes("base") && context.role === "overlay" && !context.base)
        input.unavailable.push({
          checkId,
          reason: "Local checks ran. Inherited lookups are unverified.",
        });
      else input.completed.push(checkId);
    } catch (error) {
      const message = explain(error);
      input.unavailable.push({ checkId, reason: message });
      result.failures.push({
        at:
          error instanceof InputProblem ? { sourceId: error.sourceId, pointer: "" } : source.at(""),
        checkId,
        message,
        correction: "Check the validator and rerun.",
      });
    }
  }
}

export type Session = {
  raw: Finding[];
  toolsProject?: string;
  toolsTests?: string;
  outputBase?: string;
  schema?: Snapshot;
  ordering?: Snapshot;
  sources: Map<string, Snapshot>;
  evaluate(sourceId: string, bytes: Uint8Array, ids: ReadonlySet<string>): Promise<Finding[]>;
};

export async function run(
  configPath: string,
  suite: string,
  checks: readonly SourceCheck[],
  defaultOrdering?: string,
  consolidatedOnly = false,
) {
  const files = new Map<string, string>();
  const result: RunResult = {
    version,
    suite,
    selected: [...inputChecks, ...checks].map((c) => c.id),
    inputs: [],
    schemaCompiles: 0,
    findings: [],
    failures: [],
    status: 0,
  };
  let session: Session | undefined;
  const ids = new Set<string>();
  for (const id of result.selected) {
    if (ids.has(id)) {
      files.set("config", resolve(configPath));
      result.failures.push({
        at: { sourceId: "config", pointer: "" },
        checkId: id,
        message: "Duplicate check ID.",
        correction: "Give each registered check a unique ID.",
      });
      result.status = 2;
      return { result, files, session };
    }
    ids.add(id);
  }
  const load = createLoader(result, files);
  const { snapshot } = load("config", resolve(configPath), "config");
  const config =
    snapshot && configure(configPath, snapshot, result.failures, defaultOrdering, consolidatedOnly);
  if (config) {
    const schema = load("schema", config.schema, "schema").snapshot;
    const ordering =
      config.ordering && (!consolidatedOnly || checks.some((c) => c.requires.includes("ordering")))
        ? load("ordering", config.ordering, "ordering").snapshot
        : undefined;
    const prepared = await prepare(checks, schema, result, ordering, !!config.ordering);
    const readable = new Map<string, Snapshot>();
    // Reuse exactly the same validators and immutable bases for disposable
    // inputs. No test resources or mutations are loaded by the source suite.
    session = {
      raw: result.findings,
      toolsProject: config.toolsProject,
      toolsTests: config.toolsTests,
      outputBase: config.outputBase,
      schema,
      ordering,
      sources: readable,
      async evaluate(sourceId, bytes, ids) {
        const original = result.inputs.find((i) => i.sourceId === sourceId);
        if (!original || (original.role !== "consolidated" && original.role !== "overlay"))
          throw new Error("Unknown source " + sourceId);
        const parsed = parse(sourceId, bytes);
        const findings = inputChecks.flatMap((c) =>
          c.run(parsed).map((issue) => ({ checkId: c.id, ...issue })),
        );
        const selected = new Map([...prepared].filter(([check]) => ids.has(check.id)));
        if (!parsed.snapshot && selected.size) throw new Error("Invalid JSON for a semantic case.");
        const input = { ...original, completed: [], unavailable: [] };
        const copy: RunResult = { ...result, inputs: [input], findings, failures: [] };
        await execute(
          input,
          parsed.snapshot,
          selected,
          {
            role: original.role,
            base: original.base ? readable.get(original.base) : undefined,
          },
          copy,
        );
        if (copy.failures.length || input.unavailable.length)
          throw new Error(JSON.stringify([...copy.failures, ...input.unavailable]));
        return findings.sort(compareFindings);
      },
    };
    for (const { id, path, role, base } of config.sources) {
      const { input, snapshot: source } = load(id, path, role, base);
      if (source) readable.set(id, source);
      if (base && !readable.has(base)) {
        result.failures.push({
          at: { sourceId: id, pointer: "" },
          message: `Inherited lookups are unverified because ${base} is unavailable.`,
          correction: "Restore the base and rerun validation.",
        });
      }
      await execute(
        input,
        source,
        prepared,
        { role, base: base ? readable.get(base) : undefined },
        result,
      );
    }
  }
  result.findings.sort(compareFindings);
  const incomplete = result.failures.length || result.inputs.some((i) => i.unavailable.length);
  result.status = incomplete ? 2 : result.findings.some((f) => f.severity === "error") ? 1 : 0;
  return { result, files, session };
}
