import { formatted } from "../checks/formatting";
import { recordProperties } from "../checks/layout";
import { timeframeKeys } from "../checks/timeframes";
import { object } from "../core/json";
import { renderText } from "../core/render";
import { count, safe, terminal, valueText, type TextOptions } from "../core/terminal";
import type { Finding } from "../core/types";
import { contentFor, type Effective } from "../fedramp/content";
import { recordsFor } from "../fedramp/records";
import { timing } from "../fedramp/time";
import { finalize, openRules } from "../suites/rules";
import { project, type TimeframeChange } from "./project";
import { writeInPlace } from "./run";

type Report = Awaited<ReturnType<typeof openRules>>;
type Decision = {
  finding: Finding;
  change?: TimeframeChange;
  outcome: "applied" | "skipped" | "manual";
};
const [unit, amount, ...bounds] = timeframeKeys;
const keys: readonly string[] = timeframeKeys;
const checks = new Set(["schema.validate", "fedramp.content-dependencies", "fedramp.timeframes"]);

export function isTimeframe(f: Finding) {
  return (
    f.checkId === "fedramp.timeframes" ||
    (checks.has(f.checkId) && keys.includes(f.at.pointer.split("/").at(-1)!))
  );
}

// Coordinates move when an earlier answer adds or removes a property. Include
// the expected value to distinguish separate mismatches at the same statement.
function identity(f: Finding) {
  return JSON.stringify([f.at.sourceId, f.at.pointer, f.checkId, f.code, f.expected]);
}

function parent(f: Finding) {
  return f.at.pointer.slice(0, f.at.pointer.lastIndexOf("/"));
}

function target({ session }: Report, finding: Finding) {
  const source = session!.sources.get(finding.at.sourceId)!;
  const records = recordsFor(source, session!.schema!.value);
  const pointer = parent(finding);
  const record = [...records.rules, ...records.indicators].find(
    (item) => item.pointer === pointer || item.variants.some((v) => v.pointer === pointer),
  );
  if (!record) return;
  const { common, variants } = contentFor(record);
  return [common, ...variants].find((v) => v.pointer === pointer);
}

function propose(view: Effective, finding: Finding): TimeframeChange | undefined {
  const { pointer } = view;
  const statement = view.fields.statement;
  // The check has already resolved class-specific wording and grouped shared
  // origins. Structural errors only describe the constraint, so use the same
  // statement parser to recover a possible duration for those cases.
  const expected =
    finding.checkId === "fedramp.timeframes" && object(finding.expected)
      ? finding.expected
      : typeof statement === "string"
        ? timing(statement)?.expected
        : undefined;
  if (!expected) return;

  // A mismatch usually describes just one field. A single answer must never
  // also approve a separate unit or amount correction for the same record.
  let fields = Object.keys(expected);
  if (finding.checkId === "schema.validate") {
    fields = [finding.at.pointer.split("/").at(-1)!];
  } else if (
    finding.code === "non-increasing-range" ||
    (finding.code === "timeframe-mismatch" && fields.length > 1)
  ) {
    fields = fields.filter((key) => key !== unit);
  }

  const set: TimeframeChange["set"] = {};
  for (const key of fields) {
    const value = expected[key];
    if (!keys.includes(key) || (typeof value !== "string" && typeof value !== "number")) return;
    if (typeof value === "number" && (!Number.isFinite(value) || value <= 0)) return;
    if (value !== view.fields[key]) set[key] = value;
  }
  const remove: string[] = [];
  if (fields.some((key) => key !== unit)) {
    const incompatible = Object.hasOwn(expected, amount) ? bounds : [amount];
    for (const key of incompatible) {
      const origin = view.origin(key);
      if (!origin) continue;
      // A local override cannot delete an inherited field from its parent.
      if (origin !== pointer + "/" + key) return;
      remove.push(key);
    }
  }
  if (Object.keys(set).length || remove.length) return { pointer, set, remove };
}

async function candidate(
  report: Report,
  finding: Finding,
  change: TimeframeChange,
  decisions: Decision[],
) {
  const { session, result } = report;
  const id = finding.at.sourceId;
  const source = session!.sources.get(id)!;
  const properties = recordProperties(session!.schema!.value, change.pointer);
  const text = await formatted(project(source, [], { ...change, properties }));
  const after = finalize(await session!.evaluate(id, new TextEncoder().encode(text), checks));
  // Check effective values for *all* classes. Refuse a change that would
  // invalidate an override, introduce a new defect, or leave this one in place.
  const before = new Set(result.findings.map(identity));
  if (after.some((f) => identity(f) === identity(finding) || !before.has(identity(f)))) return;
  // A later common edit must not silently accept a skipped class decision.
  const remaining = new Set(after.map(identity));
  if (
    decisions.some(
      (d) =>
        d.outcome === "skipped" &&
        d.finding.at.sourceId === id &&
        !remaining.has(identity(d.finding)),
    )
  )
    return;
  return text;
}

export async function reviewTimeframes(
  config: string,
  sources: string[] | undefined,
  display: TextOptions,
  ask: (question: string) => Promise<boolean | undefined>,
  print: (message: string) => void,
) {
  let report = await openRules(config);
  const decisions: Decision[] = [];
  const seen = new Set<string>();
  function pending() {
    if (report.result.status === 2) throw new Error(renderText(report, display));
    return report.result.findings
      .filter((f) => isTimeframe(f) && (!sources || sources.includes(f.at.sourceId)))
      .sort(
        (a, b) =>
          Number(a.severity === "warning") - Number(b.severity === "warning") ||
          a.at.sourceId.localeCompare(b.at.sourceId) ||
          (a.at.line ?? 0) - (b.at.line ?? 0),
      );
  }
  const initial = pending();
  if (!initial.length) return;
  const errors = initial.filter((f) => f.severity === "error").length;
  const totals = [count(errors, "error"), count(initial.length - errors, "warning")];
  const review = await ask(`Review timeframe findings (${totals.join(", ")})?`);
  while (review) {
    const { result, files } = report;
    const [first, ...rest] = pending().filter((f) => !seen.has(identity(f)));
    if (!first) break;
    // Ask about class statements first. Otherwise a common value might
    // silently resolve a separate decision or conflict with its duration.
    const prefix = parent(first) + "/varies_by_class/";
    const finding =
      rest.find((f) => f.at.sourceId === first.at.sourceId && f.at.pointer.startsWith(prefix)) ??
      first;
    seen.add(identity(finding));
    const { lines, line, site, action, warn } = terminal(files, display);
    lines.push("", renderText({ result: { ...result, findings: [finding] }, files }, display), "");
    const view = target(report, finding);
    const change = view && propose(view, finding);
    const text = change && (await candidate(report, finding, change, decisions));
    if (finding.checkId !== "fedramp.timeframes" && typeof view?.fields.statement === "string")
      line(6, "“" + safe(view.fields.statement) + "”");
    if (!change || !text) {
      line(
        4,
        warn("Manual review") +
          (change
            ? "  The proposed change conflicts with another finding or class. Review the inherited fields."
            : "  The wording and inherited fields do not establish a single safe change."),
      );
      print(lines.join("\n"));
      decisions.push({ finding, outcome: "manual" });
      continue;
    }
    const sourceId = finding.at.sourceId;
    const source = report.session!.sources.get(sourceId)!;
    line(4, action("Proposed fix") + "  " + site(source.at(change.pointer), finding.recordId));
    if (Object.keys(change.set).length) line(6, action("Set") + "  " + valueText(change.set));
    if (change.remove.length) line(6, action("Remove") + "  " + change.remove.join(", "));
    print(lines.join("\n"));
    const answer = await ask("Apply this timeframe fix?");
    if (answer === undefined) break;
    if (!answer) {
      decisions.push({ finding, change, outcome: "skipped" });
      continue;
    }
    writeInPlace(files, result.inputs, [{ sourceId }], new Map([[sourceId, text]]));
    decisions.push({ finding, change, outcome: "applied" });
    print("Updated " + safe(change.pointer));
    // Reopen the saved documents so subsequent excerpts, locations, inherited
    // fields and stale-write guards all describe the new version.
    report = await openRules(config);
  }
  const remaining = pending();
  const applied = decisions.filter((d) => d.outcome === "applied").length;
  print(
    `Applied ${applied} timeframe ${applied === 1 ? "fix" : "fixes"}. ${count(remaining.length, "finding")} left to review.`,
  );
  return { decisions, remaining };
}
