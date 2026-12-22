import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { citationMentions } from "../checks/citations";
import { formatted } from "../checks/formatting";
import { layout } from "../checks/layout";
import { parse } from "../core/json";
import type { Location } from "../core/types";
import { renderText } from "../core/render";
import { recordsFor, type Records } from "../fedramp/records";
import { openRepairInputs } from "../suites/rules";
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
};
type Input = { original: Records; current: Records; renames: Rename[]; base?: string };

const encode = (text: string) => new TextEncoder().encode(text);

// Only independent candidates can be written. Require a fresh directory and
// exclusive file creation, even when called through the installed API.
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

export async function runRepairs(configPath: string, operation: Operation, options: RepairOptions) {
  if (!operations.includes(operation)) throw new Error("Choose ids, display-names, order or all.");
  const { sources, outputDir } = options;
  if (!Array.isArray(sources) || !sources.length || new Set(sources).size !== sources.length)
    throw new Error("Select one or more distinct configured source IDs.");
  if (outputDir !== undefined && (typeof outputDir !== "string" || !outputDir.trim()))
    throw new Error("Supply a new output directory.");
  const selected = new Set(sources);
  const { session, result: validation, files } = await openRepairInputs(configPath);
  const candidates: Candidate[] = [];
  const review: Review[] = [];
  const citations: Impact[] = [];
  const problems: string[] = [];
  const outputs = new Map<string, string>();
  const includes = (kind: Operation) => operation === "all" || operation === kind;
  try {
    if (validation.status === 0 && session?.schema && session.ordering) {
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
    }
  } catch (error) {
    problems.push(String(error));
  }
  const status = problems.length ? 2 : validation.status || (review.length ? 1 : 0);
  const result = {
    operation,
    mode: outputDir === undefined ? "preview" : "apply",
    status,
    validation,
    candidates,
    citations,
    review,
    problems,
  };
  return { result, files };
}

export function renderRepairs({ result, files }: Awaited<ReturnType<typeof runRepairs>>) {
  const location = (at: Location) =>
    `${files.get(at.sourceId)} [${at.sourceId}] ${at.line}:${at.column} ${at.pointer || "/"}`;
  const lines = [renderText({ result: result.validation, files })];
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
  for (const { at, character, value, message } of result.citations)
    lines.push(`  ${location(at)} character ${character} — ${message} ${JSON.stringify(value)}`);
  for (const { at, message, related } of result.review) {
    lines.push(`  ${location(at)} — ${message}`);
    for (const site of related ?? []) lines.push(`    Related ${location(site)}`);
  }
  return [...lines, ...result.problems].filter(Boolean).join("\n");
}
