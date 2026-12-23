import { createHash } from "node:crypto";
import {
  accessSync,
  chmodSync,
  constants,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { citationMentions } from "../checks/citations";
import { formatted } from "../checks/formatting";
import { layout } from "../checks/layout";
import { parse } from "../core/json";
import type { InputResult, Location } from "../core/types";
import { renderText } from "../core/render";
import { count, safe, terminal, type TextOptions } from "../core/terminal";
import { recordsFor, type Records } from "../fedramp/records";
import { openRepairInputs, runRules } from "../suites/rules";
import { impacts, planIds, type Impact, type Rename } from "./ids";
import { planNames, type Review } from "./names";
import { planOrder } from "./order";
import { project, inputLocations, type Edit } from "./project";

export const operations = ["ids", "display-names", "order", "all"] as const;
export type Operation = (typeof operations)[number];
export type RepairOptions = { sources: string[]; outputDir?: string };
type Candidate = {
  sourceId: string;
  edits: Edit[];
  changed: boolean;
  formattingOnly: boolean;
  output?: string;
  updated?: boolean;
};
type Input = { original: Records; current: Records; renames: Rename[]; base?: string };

const encode = (text: string) => new TextEncoder().encode(text);

// Candidate export always writes to a fresh directory.
function writeCopies(dir: string, candidates: Candidate[], outputs: Map<string, string>) {
  if (!outputs.size) return;
  const root = resolve(dir);
  mkdirSync(root);
  for (const [i, file] of candidates.entries()) {
    const text = outputs.get(file.sourceId);
    if (text === undefined) continue;
    // The ordinal keeps names distinct even on case-insensitive filesystems.
    const label = file.sourceId.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 80);
    const name = `${i + 1}-${label}.json`;
    writeFileSync(join(root, name), text, { flag: "wx" });
    file.output = name;
  }
}

// Stage every changed file before replacing any of them. Each rename is
// atomic within its filesystem. Record successful writes even if a later one fails.
export function writeInPlace(
  files: Map<string, string>,
  inputs: InputResult[],
  candidates: Pick<Candidate, "sourceId" | "updated">[],
  outputs: Map<string, string>,
) {
  const staged = [];
  try {
    for (const file of candidates) {
      const text = outputs.get(file.sourceId);
      if (text === undefined) continue;
      const path = files.get(file.sourceId)!;
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.nlink !== 1)
        throw new Error(`Cannot replace a linked or non-regular file: ${path}`);
      accessSync(path, constants.W_OK);
      const dir = mkdtempSync(join(dirname(path), ".rules-repair-"));
      const temp = join(dir, "candidate");
      staged.push({ dir, temp, path, file });
      writeFileSync(temp, text, { flag: "wx" });
      chmodSync(temp, stat.mode & 0o777);
    }
    // An edit to an inherited rule can invalidate even a pilot-only plan.
    for (const input of inputs) {
      if (!input.sha256) continue;
      const path = files.get(input.sourceId)!;
      const current = createHash("sha256").update(readFileSync(path)).digest("hex");
      if (current !== input.sha256)
        throw new Error(`${path} changed since the preview. Run repair again.`);
    }
    for (const { temp, path, file } of staged) {
      renameSync(temp, path);
      file.updated = true;
    }
  } finally {
    for (const { dir } of staged) rmSync(dir, { recursive: true, force: true });
  }
}

// The public API retains its read-only preview and separate candidate export.
export function runRepairs(configPath: string, operation: Operation, options?: RepairOptions) {
  return executeRepairs(configPath, operation, options);
}

export async function executeRepairs(
  configPath: string,
  operation: Operation,
  options?: RepairOptions,
  confirm?: (plan: string) => Promise<boolean>,
  display: TextOptions = {},
) {
  if (!operations.includes(operation)) throw new Error("Choose ids, display-names, order or all.");
  const { sources, outputDir } = options ?? {};
  if (
    options !== undefined &&
    (!Array.isArray(sources) || !sources.length || new Set(sources).size !== sources.length)
  )
    throw new Error("Select one or more distinct configured source IDs.");
  if (outputDir !== undefined && (typeof outputDir !== "string" || !outputDir.trim()))
    throw new Error("Supply a new output directory.");
  const { session, result: validation, files } = await openRepairInputs(configPath);
  const candidates: Candidate[] = [];
  const review: Review[] = [];
  const citations: Impact[] = [];
  const problems: string[] = [];
  const outputs = new Map<string, string>();
  let mode = outputDir === undefined ? "preview" : "apply";
  const includes = (kind: Operation) => operation === "all" || operation === kind;
  try {
    if (validation.status === 0 && session?.schema && session.ordering) {
      const selected = new Set(sources ?? session.sources.keys());
      for (const id of selected)
        if (!session.sources.has(id))
          throw new Error(`Unknown source ${id}. Check the configuration.`);
      const schema = session.schema.value;
      const scan =
        includes("ids") || includes("display-names") ? citationMentions(schema) : undefined;
      const order = includes("order") ? layout(schema, session.ordering.value) : undefined;
      const inputs = new Map<string, Input>();
      for (const [id, source] of session.sources) {
        if (operation === "order" && !selected.has(id)) continue;
        const original = recordsFor(source, schema);
        const renames = selected.has(id) && includes("ids") ? planIds(original, review) : [];
        let current = original;
        if (operation === "all" && renames.length) {
          const snapshot = parse(id, encode(project(source, renames))).snapshot;
          if (!snapshot) throw new Error(`Invalid rename projection for ${id}.`);
          current = recordsFor(snapshot, schema);
        }
        inputs.set(id, {
          original,
          current,
          renames,
          base: validation.inputs.find((i) => i.sourceId === id)?.base,
        });
      }
      for (const [id, { original, current, renames, base }] of inputs) {
        const parent = base ? inputs.get(base) : undefined;
        if (scan && (renames.length || parent?.renames.length))
          citations.push(
            ...impacts(original, [...scan(original, parent?.original)], renames, parent?.renames),
          );
        if (!selected.has(id)) continue;
        // Resolve names and compute ordering against all projected keys, including
        // inherited changes. An affected citation's ID is always a manual edit.
        const remaining: Edit[] = [];
        const pending: Review[] = [];
        if (scan && includes("display-names"))
          remaining.push(
            ...planNames(current, [...scan(current, parent?.current)], pending, schema),
          );
        if (order) remaining.push(...planOrder(current, order, pending));
        const text = await formatted(
          project(current.source, operation === "ids" ? renames : remaining),
        );
        if (current !== original) {
          const locate = inputLocations(original.source, renames);
          for (const edit of remaining) edit.at = locate(edit.at);
          for (const item of pending) {
            item.at = locate(item.at);
            if (item.related) item.related = item.related.map(locate);
          }
        }
        review.push(...pending);
        const edits = [...renames, ...remaining];
        const changed = text !== original.source.text;
        candidates.push({ sourceId: id, edits, changed, formattingOnly: changed && !edits.length });
        if (!changed) continue;
        const errors = await session.evaluate(id, encode(text), new Set(["schema.validate"]));
        if (errors.length)
          throw new Error(`Invalid candidate for ${id}. ${JSON.stringify(errors)}`);
        outputs.set(id, text);
      }
      if (outputDir !== undefined) writeCopies(outputDir, candidates, outputs);
      else if (confirm && outputs.size) {
        const plan = describeChanges(
          await runRules(configPath),
          candidates,
          citations,
          review,
          display,
        );
        if (await confirm(plan)) {
          mode = "in-place";
          writeInPlace(files, validation.inputs, candidates, outputs);
        } else mode = "cancelled";
      }
    }
  } catch (error) {
    problems.push(String(error));
  }
  const status = problems.length ? 2 : validation.status || (review.length ? 1 : 0);
  const result = {
    operation,
    mode,
    status,
    validation,
    candidates,
    citations,
    review,
    problems,
  };
  return { result, files };
}

function describeChanges(
  { result, files }: Awaited<ReturnType<typeof runRules>>,
  candidates: Candidate[],
  citations: Impact[],
  review: Review[],
  display: TextOptions,
) {
  const { lines, line, site, file: label, bold, action } = terminal(files, display);
  const findings = result.findings.filter((finding) => {
    const file = candidates.find((c) => c.sourceId === finding.at.sourceId && c.changed);
    if (!file) return false;
    if (finding.checkId === "fedramp.formatting") return true;
    return file.edits.some((edit) => {
      const code =
        edit.kind === "rename"
          ? "misplaced-rule"
          : edit.kind === "display-name"
            ? "citation-name"
            : edit.kind;
      return finding.at.pointer === edit.at.pointer && finding.code === code;
    });
  });
  const diagnostics = renderText({ result: { ...result, findings }, files }, display);
  if (diagnostics) lines.push(diagnostics, "");
  line(0, bold("Proposed repairs"));
  line(2, "Format JSON with Prettier in each changed file.");
  for (const file of candidates) {
    if (!file.changed || file.formattingOnly) continue;
    // The check table already lists these locations. Keep the full plan for
    // edits that only appear after an ID has been projected.
    const details = file.edits.filter(
      (edit) =>
        !findings.some(
          (f) =>
            f.checkId === "fedramp.layout" &&
            f.code === edit.kind &&
            f.at.sourceId === file.sourceId &&
            f.at.pointer === edit.at.pointer,
        ),
    );
    const sorted = file.edits.filter((edit) => edit.kind === "id-order").length;
    const ordered = file.edits.filter((edit) => edit.kind === "property-order").length;
    line(2, bold(label(file.sourceId)));
    if (ordered) line(4, `Put fields in schema order in ${count(ordered, "object")}.`);
    if (sorted) line(4, `Sort IDs alphabetically in ${count(sorted, "group")}.`);
    for (const edit of details) {
      line(4, site(edit.at));
      const fix = (text: string) => line(6, action("Fix") + "  " + safe(text));
      switch (edit.kind) {
        case "property-order":
          fix(`Put fields in schema order (${edit.after.join(", ")}).`);
          break;
        case "id-order":
          fix(`Sort ${edit.after.length} IDs alphabetically.`);
          break;
        case "history-order":
          fix(`Order updates newest first (${edit.after.join(", ")}).`);
          break;
        case "display-name":
          fix(
            `Correct the citation from ${JSON.stringify(edit.before)} to ${JSON.stringify(edit.after)}.`,
          );
          break;
        case "rename":
          fix(`Rename ${edit.before} to ${edit.after}.`);
          if (edit.history !== "recorded")
            line(6, safe(`Record in the v${edit.version} history — ${edit.event}`));
          break;
      }
    }
  }
  if (citations.length || review.length)
    lines.push("\nFor manual review only", ...manualReview(files, citations, review).map(safe));
  return lines.join("\n");
}

export function renderRepairs(
  { result, files }: Awaited<ReturnType<typeof runRepairs>>,
  display: TextOptions = {},
) {
  if (result.mode === "cancelled") return "Cancelled. No files changed.";
  const { file: label } = terminal(files, display);
  if (result.mode === "in-place")
    return [
      ...result.candidates
        .filter((file) => file.changed)
        .map((file) => `${file.updated ? "Updated" : "Not written"} ${label(file.sourceId)}`),
      ...result.problems,
    ].join("\n");
  const lines = [renderText({ result: result.validation, files }, display)];
  for (const file of result.candidates) {
    lines.push(
      `${files.get(file.sourceId)} [${file.sourceId}] — ${
        file.output
          ? "wrote " + file.output
          : !file.changed
            ? "unchanged"
            : result.mode === "preview"
              ? "preview"
              : "not written"
      }`,
    );
    if (file.formattingOnly) lines.push("  Format with Prettier.");
    for (const edit of file.edits) {
      lines.push(
        `  ${edit.at.line}:${edit.at.column} ${edit.at.pointer || "/"} [${edit.kind}] ${JSON.stringify(edit.before)} → ${JSON.stringify(edit.after)}`,
      );
      if (edit.kind === "rename")
        lines.push(`    v${edit.version} (${edit.history}) ${edit.event}`);
    }
  }
  return [...lines, ...manualReview(files, result.citations, result.review), ...result.problems]
    .filter(Boolean)
    .join("\n");
}

function manualReview(files: Map<string, string>, citations: Impact[], review: Review[]) {
  const location = (at: Location) =>
    `${files.get(at.sourceId)} [${at.sourceId}] ${at.line}:${at.column} ${at.pointer || "/"}`;
  const lines = [];
  for (const { at, character, value, message } of citations)
    lines.push(`  ${location(at)} character ${character} — ${message} ${JSON.stringify(value)}`);
  for (const { at, message, related } of review) {
    lines.push(`  ${location(at)} — ${message}`);
    for (const site of related ?? []) lines.push(`    Related ${location(site)}`);
  }
  return lines;
}
