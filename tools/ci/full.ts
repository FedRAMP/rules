import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { renderText, type RunResult } from "fedramp-rules-validation";
import { distributionFiles, rulesFile, schemaFile } from "fedramp-rules-validation/distribution";
import { fields } from "../validation/src/fedramp/records";
import { finalize, openRules } from "../validation/src/suites/rules";
import { renderTools, runExtended } from "../validation/src/suites/tools";
import type { Diagnostic } from "../validation/src/core/types";
import { integrate } from "./integration";
import { checkLinks } from "./links";

const project = resolve(import.meta.dir, "../..");
const config = join(project, "tools/configs/validation.json");
type Sources = Awaited<ReturnType<typeof openRules>>;
type Suite = "full" | "integration" | "links";
type Context = Sources & { build?: string; base?: string; asOf?: string };

function consolidated({ result, session }: Sources) {
  const input = result.inputs.find((i) => i.role === "consolidated");
  const source = input && session?.sources.get(input.sourceId);
  if (
    !input ||
    !source ||
    !input.completed.includes("schema.validate") ||
    session!.raw.some((f) => f.at.sourceId === input.sourceId && f.checkId === "schema.validate")
  )
    throw new Error("A schema-valid consolidated source is required.");
  return source;
}

export function inventory(bytes: Buffer, version: string, source: string, schema: string) {
  const issues: Diagnostic[] = [];
  let members: string[] = [];
  try {
    const entries = distributionFiles(bytes, version);
    members = [...entries.keys()].sort();
    for (const [name, text] of [
      [rulesFile, source],
      [schemaFile, schema],
    ] as const)
      if (!entries.get("fcr-" + version + "/" + name)?.equals(Buffer.from(text)))
        throw new Error("Mismatched source bytes in " + name);
  } catch (error) {
    issues.push({
      at: { sourceId: "release.zip", pointer: "" },
      severity: "error",
      code: "zip-inventory",
      message: String(error),
      expected: "exact inputs and all readable and compact downloads",
      correction: "Check the distribution paths, original bytes and JSON pairs.",
    });
  }
  return { members, issues };
}

export function lint(root: string) {
  const child = Bun.spawnSync(
    [
      "mise",
      "exec",
      "--",
      "actionlint",
      "-shellcheck",
      "shellcheck",
      "-pyflakes",
      "",
      "-ignore",
      'label "ubuntu-26\\.04" is unknown',
      "-format",
      "{{json .}}",
    ],
    { cwd: root, stdout: "pipe", stderr: "pipe", timeout: 120_000 },
  );
  if (![0, 1].includes(child.exitCode!) || !child.stdout.length)
    throw new Error("Cannot run actionlint through mise. " + child.stderr);
  const errors = JSON.parse(child.stdout.toString());
  if (!Array.isArray(errors) || !!errors.length !== !!child.exitCode)
    throw new Error("Incomplete actionlint report.");
  const issues: Diagnostic[] = errors.map(({ filepath, line, column, kind, message }) => ({
    at: { sourceId: filepath, line, column, pointer: "" },
    severity: "error",
    code: "actionlint-" + kind,
    message,
    correction: "Correct the workflow and rerun actionlint.",
  }));
  return { issues };
}

// Each entry runs in the full suite. The prefix also selects focused checks.
const checks = {
  "integration.metadata": (ctx: Context) => {
    const source = consolidated(ctx);
    return integrate(project, source, ctx.files.get(source.at("").sourceId)!, ctx);
  },
  "links.targets": async (ctx: Context) => {
    if (!ctx.session?.sources.size) throw new Error("Missing link inputs.");
    const { sources, raw } = ctx.session;
    const links = await checkLinks(project, sources, ctx.files);
    // Blank targets can absorb the offline URL error in the grouped report.
    links.issues = links.issues.filter(
      (issue) =>
        issue.code !== "invalid-link" ||
        !raw.some(
          (f) =>
            f.code === "invalid-destination" &&
            f.at.sourceId === issue.at.sourceId &&
            f.at.pointer === issue.at.pointer,
        ),
    );
    return links;
  },
  "release.inventory": (ctx: Context) => {
    const source = consolidated(ctx);
    const info = fields(fields(source.value).info);
    const version = fields(info.meta).baseline + ".v" + info.version;
    return inventory(
      readFileSync(join(ctx.build!, "release.zip")),
      version,
      source.text,
      ctx.session!.schema!.text,
    );
  },
  "actions.lint": () => lint(project),
};

type Id = keyof typeof checks;
export const selected = (suite: Suite) =>
  (Object.keys(checks) as Id[]).filter((id) => suite === "full" || id.startsWith(suite + "."));
type Evidence = { [K in Id]?: Omit<Awaited<ReturnType<(typeof checks)[K]>>, "issues"> };
export type Extra = RunResult & { completed: Id[]; evidence: Evidence };

async function additional(suite: Suite, ctx: Context) {
  const extra: Extra = {
    suite,
    version: ctx.result.version,
    selected: selected(suite),
    completed: [],
    status: 0,
    inputs: [],
    schemaCompiles: 0,
    failures: [],
    findings: [],
    evidence: {},
  };
  for (const id of selected(suite)) {
    try {
      const { issues, ...evidence } = await checks[id](ctx);
      Object.assign(extra.evidence, { [id]: evidence });
      extra.findings.push(...issues.map((issue) => ({ ...issue, checkId: id })));
      extra.completed.push(id);
    } catch (error) {
      extra.failures.push({
        checkId: id,
        at: { sourceId: id, pointer: "" },
        message: String(error),
        correction: "Restore the missing prerequisites and rerun this check.",
      });
    }
  }
  extra.findings = finalize(extra.findings);
  extra.status = extra.failures.length
    ? 2
    : extra.findings.some((i) => i.severity === "error")
      ? 1
      : 0;
  return extra;
}

function summary(extra: Extra) {
  const lines = ["Additional checks " + extra.completed.length + "/" + extra.selected.length];
  const metadata = extra.evidence["integration.metadata"];
  if (metadata)
    lines.push(
      metadata.event + " · " + (metadata.base ?? "new branch") + " → " + metadata.head,
      metadata.previous
        ? "Consolidated " +
            metadata.previous.version +
            " → " +
            metadata.actual.version +
            " · " +
            (metadata.changed ? "content changed" : "content unchanged")
        : "Consolidated " + metadata.actual.version + " · comparison skipped",
      "Planned date " + metadata.actual.date + " · Eastern comparison date " + metadata.date,
    );
  const links = extra.evidence["links.targets"];
  if (links)
    lines.push(
      "Links " +
        links.occurrences +
        " occurrences · " +
        links.local +
        " local · " +
        links.requests.length +
        " unique web targets · " +
        links.requests.filter((r) => r.warning).length +
        " unverified",
    );
  const zip = extra.evidence["release.inventory"];
  if (zip) lines.push("ZIP inventory " + zip.members.length + " members");
  if (extra.evidence["actions.lint"]) lines.push("Workflow lint completed");
  return lines.join("\n");
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      base: { type: "string" },
      "as-of": { type: "string" },
      format: { type: "string", default: "text" },
    },
  });
  const [suite] = positionals;
  if (
    positionals.length !== 1 ||
    (suite !== "links" && suite !== "integration" && suite !== "full") ||
    !["text", "json", "both"].includes(values.format) ||
    (suite === "links" && (values.base !== undefined || values["as-of"] !== undefined))
  )
    throw new Error(
      "Use full|integration [--base ref] [--as-of YYYY-MM-DD] or links, with --format text|json|both.",
    );
  const sources = await openRules(config);
  const root = suite === "full" ? mkdtempSync(join(tmpdir(), "rules-full-")) : undefined;
  try {
    const build = root ? join(root, "build") : undefined;
    const shared = build ? await runExtended(config, build, sources) : undefined;
    const extra = await additional(suite, {
      ...sources,
      build,
      base: values.base,
      asOf: values["as-of"],
    });
    const base = shared
      ? shared.result
      : { baseline: sources.result, status: sources.result.status };
    const status = Math.max(base.status, extra.status);
    const result = { ...base, version: sources.result.version, suite, extra, status };
    if (values.format !== "text") console.log(JSON.stringify(result, null, 2));
    if (values.format !== "json") {
      const lines = [summary(extra)];
      if (shared) {
        const out = shared.result.outputs;
        for (const input of sources.result.inputs)
          if (input.role === "consolidated" || input.role === "overlay")
            lines.push(
              input.sourceId +
                " checks " +
                input.completed.length +
                "/" +
                sources.result.selected.length,
            );
        lines.push(
          "Output checks " + (out?.completed.length ?? 0) + "/" + (out?.selected.length ?? 0),
        );
        if (out)
          lines.push(
            "Exports " +
              out.requests
                .filter((r) => r.supported)
                .map((r) => r.name)
                .join(", "),
          );
      }
      lines.push(
        renderText({ result: extra, files: sources.files }),
        shared ? renderTools(shared) : renderText(sources),
      );
      process.stderr.write(lines.filter(Boolean).join("\n") + "\n");
    }
    process.exitCode = status;
  } finally {
    if (root) rmSync(root, { recursive: true, force: true });
  }
}

if (import.meta.main)
  main().catch((error) => {
    console.error(String(error));
    process.exitCode = 2;
  });
