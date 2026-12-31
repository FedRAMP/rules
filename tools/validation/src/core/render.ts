import { object } from "./json";
import type { Finding, RunResult } from "./types";
import { count, position, safe, terminal, valueText, type TextOptions } from "./terminal";

type Report = { result: RunResult; files: ReadonlyMap<string, string> };

const titles = new Map([
  ["duplicate-name", "Duplicate names"],
  ["duplicate-id", "Duplicate record IDs"],
  ["repeated-space", "Extra spaces"],
  ["missing-timeframe", "Missing timeframe fields"],
  ["review-timeframe", "Timing to review"],
  ["id-order", "ID order"],
  ["property-order", "Field order"],
  ["subset-identity", "Conflicting subset declarations"],
  ["required", "Missing required fields"],
  ["additionalProperties", "Unexpected fields"],
  ["syntax", "Invalid JSON"],
]);

function orderRow(f: Finding): [string, string, string, string, string] | undefined {
  if (!Array.isArray(f.actual) || !Array.isArray(f.expected) || f.related?.length) return;
  const expected = f.expected;
  const slot = f.actual.findIndex((v, i) => expected[i] !== v);
  if (slot < 0 || typeof f.actual[slot] !== "string" || typeof expected[slot] !== "string") return;
  return [
    position(f.at),
    safe(f.at.pointer || "(root)"),
    String(slot + 1),
    safe(f.actual[slot]),
    safe(expected[slot]),
  ];
}

// Center a long quotation on an unambiguous time word. Never infer metadata
// from the excerpt. Ranges, competing expressions and unfamiliar wording need
// the full quote. The unabridged diagnostic stays available in JSON.
function timeframe(f: Finding) {
  const quote = /^(.*?) “(.*)”(.*)$/s.exec(f.message);
  if (!quote || !object(f.actual)) return;
  const secondary = quote[1]!.endsWith("(secondary obligation)");
  const reason = safe(quote[3]!.replace(/^ — /, ""));
  let phrase = safe(quote[2]!);
  if (phrase.length > 80 && object(f.expected) && typeof f.expected.timeframe_num === "number") {
    const anchors = [
      ...phrase.matchAll(
        /\b(?:hours?|days?|weeks?|months?|quarters?|years?|hourly|daily|weekly|monthly|quarterly|annual(?:ly)?|yearly)\b/gi,
      ),
    ];
    if (anchors.length === 1) {
      const anchor = anchors[0]!;
      const before = phrase.slice(0, anchor.index).split(" ");
      const after = phrase.slice(anchor.index).split(" ");
      const prefix = before.slice(-7).join(" ");
      const suffix = after.slice(0, 4).join(" ");
      phrase = (before.length > 7 ? "…" : "") + prefix + suffix + (after.length > 4 ? "…" : "");
    }
  }
  return { phrase, secondary, reason };
}

// On warnings, describe the possible duration without prescribing a change.
function duration(value: unknown) {
  if (value === undefined) return "";
  if (!object(value) || typeof value.timeframe_type !== "string") return valueText(value);
  const amount = value.timeframe_num ?? value.timeframe_num_min + "–" + value.timeframe_num_max;
  const unit = value.timeframe_type === "bizdays" ? "business days" : safe(value.timeframe_type);
  return safe(String(amount)) + " " + (amount === 1 ? unit.replace(/s$/, "") : unit);
}

// Only the standalone rules command reports a clean run. Other suites embed
// renderText as a diagnostics section and omit it when there are no findings.
export function renderRules(report: Report, elapsedMs: number, options: TextOptions = {}) {
  const { result, files } = report;
  if (result.status !== 0 || result.findings.length) return renderText(report, options);

  const { lines, summary, line, action, file, dim } = terminal(files, options);
  const sources = result.inputs.filter((i) => i.role === "consolidated" || i.role === "overlay");
  const ms = Math.round(elapsedMs);
  summary([
    action("Rules validation passed"),
    count(sources.length, "source"),
    "0 errors",
    "0 warnings",
    ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(2) + " s",
  ]);
  for (const source of sources) {
    const checks = source.completed.length + "/" + count(result.selected.length, "check");
    line(2, checks + "  " + file(source.sourceId));
  }
  line(2, dim("Checked JSON, schema, IDs, rules, citations, controls, history and formatting."));
  return lines.join("\n");
}

export function renderText({ result, files }: Report, options: TextOptions = {}) {
  const {
    lines,
    line,
    paint,
    bold,
    dim,
    location,
    action,
    error,
    warn,
    file,
    site,
    columns,
    summary,
  } = terminal(files, options);

  // Paragraph spacing alone shouldn't trigger a long-report summary.
  let paragraphGaps = 0;
  function paragraph() {
    lines.push("");
    paragraphGaps++;
  }

  function ordering(items: Finding[]) {
    const rows = items.map(orderRow).filter((row) => row !== undefined);
    if (rows.length !== items.length) return false;
    const headings = ["Line:col", "Group", "Position", "Found", "Expected"];
    line(
      4,
      action("Fix") + "  " + safe(items[0]!.correction) + " See each group’s first mismatch.",
    );
    paragraph();
    const row = columns(headings, rows, [0, 2]);
    let previous: string | undefined;
    for (const [pos, path, slot, actual, expected] of rows) {
      // Keep adjacent table rows for one process together. Stacked entries
      // on narrow terminals each have their own location and comparison.
      const section = path.split("/", 3).join("/");
      if (previous !== undefined && (!row || section !== previous)) paragraph();
      previous = section;
      if (row) row([location(pos), path, slot, actual, paint("32", expected)]);
      else {
        line(4, location(pos) + "  " + path);
        line(6, "Position " + slot + "  Found " + actual + "  Expected " + action(expected));
      }
    }
    return true;
  }

  function detail(f: Finding) {
    if (f.code === "repeated-space" && typeof f.actual === "string") {
      const text = safe(f.actual.trim());
      for (const m of text.matchAll(/ {2,}/g)) {
        const before = Bun.sliceAnsi(text.slice(0, m.index), -32, undefined, "…").replace(
          /^…\S* /,
          "…",
        );
        const after = Bun.sliceAnsi(text.slice(m.index + m[0].length), 0, 26, "…").replace(
          / \S*…$/,
          "…",
        );
        const spaces = m[0].length;
        line(
          8,
          "“" +
            before +
            warn(spaces > 8 ? "[" + spaces + " spaces]" : "·".repeat(spaces)) +
            after +
            "”",
        );
      }
      return;
    }
    if (f.checkId === "fedramp.subset-identity" && object(f.actual)) {
      line(6, safe(f.message));
      for (const [field, values] of Object.entries(f.actual)) {
        if (!Array.isArray(values)) continue;
        const total = values.reduce((n, v) => n + v.count, 0);
        for (const item of values) {
          line(
            6,
            bold(safe(field)) + " (" + item.count + "/" + total + ")  " + valueText(item.value),
          );
          line(8, item.paths.map(safe).join(", "));
        }
      }
      return;
    }
    line(6, safe(f.message));
    for (const issue of f.schemaErrors ?? []) {
      line(6, bold("Schema") + "  " + site(issue.at) + "  " + safe(issue.message));
      if (issue.expected !== undefined)
        line(8, action("Expected") + "  " + valueText(issue.expected));
    }
    if (f.expected !== undefined) line(6, action("Expected") + "  " + valueText(f.expected));
    if (f.actual !== undefined) line(6, bold("Found") + "     " + valueText(f.actual));
  }

  function timings(items: Finding[]) {
    const review = items[0]!.code === "review-timeframe";
    const empty = items.every((f) => object(f.actual) && Object.keys(f.actual).length === 0);
    if (review) {
      if (empty)
        line(4, "No timeframe fields are set. Check whether each phrase sets a requirement.");
      else line(4, safe(items[0]!.correction));
    }
    // Class variants may share an explanation. Keep each location and count.
    const rows = items.map((f) => ({ f, text: timeframe(f) }));
    for (const group of Map.groupBy(rows, ({ f, text }) =>
      !text || !f.recordId || f.related?.length
        ? f
        : JSON.stringify([f.recordId, text, f.expected, f.actual]),
    ).values()) {
      if (review || group[0] !== rows[0]) paragraph();
      for (const { f } of group) line(4, site(f.at, f.recordId));
      const { f, text } = group[0]!;
      if (!text) {
        detail(f);
        line(6, safe(f.correction));
      } else {
        const secondary = text.secondary ? bold("Secondary obligation") + "  " : "";
        line(8, secondary + "“" + text.phrase + "”");
        if (review) {
          const amount = duration(f.expected);
          line(
            8,
            warn("Review") +
              "  " +
              text.reason.replace(/\.$/, "") +
              (amount ? "  ·  " + bold(amount) : ""),
          );
          if (!empty)
            line(
              8,
              "Stored  " +
                (object(f.actual) && !Object.keys(f.actual).length
                  ? "No timeframe fields"
                  : valueText(f.actual)),
            );
        } else line(8, action("Add") + "  " + valueText(f.expected));
      }
      related(f);
    }
  }

  function related(f: Finding) {
    for (const at of f.related ?? [])
      line(
        6,
        dim("Related") +
          "  " +
          (at.sourceId === f.at.sourceId ? "" : file(at.sourceId) + "  ") +
          site(at),
      );
  }

  function group(items: Finding[]) {
    const first = items[0]!;
    const code = safe(first.code);
    const title = titles.get(code) ?? code.replaceAll("-", " ").replace(/([a-z])([A-Z])/g, "$1 $2");
    const name = title.charAt(0).toUpperCase() + title.slice(1);
    lines.push("");
    line(4, bold(name + " (" + items.length + ")") + "  " + dim("[" + code + "]"));
    if (first.checkId === "fedramp.layout" && ordering(items)) return;
    if (
      first.checkId === "fedramp.timeframes" &&
      (code === "missing-timeframe" || code === "review-timeframe")
    )
      return timings(items);
    const common = items.every((f) => f.correction === first.correction);
    const sharedFix = code === "repeated-space" || (common && items.length > 1);
    const fix = first.severity === "warning" ? warn("Review") : action("Fix");
    if (code === "repeated-space")
      line(4, action("Fix") + "  Replace each run of spaces (··) with one space.");
    else if (common && items.length > 1) line(4, fix + "  " + safe(first.correction));

    for (const f of items) {
      if (sharedFix || f !== first) paragraph();
      if ((code === "duplicate-name" || code === "duplicate-id") && typeof f.actual === "string") {
        line(6, bold(valueText(f.actual)));
        for (const at of [f.at, ...(f.related ?? [])])
          line(6, (at.sourceId === f.at.sourceId ? "" : file(at.sourceId) + "  ") + site(at));
      } else {
        line(4, site(f.at, f.recordId));
        detail(f);
        related(f);
      }
      if (!sharedFix) line(6, fix + "  " + safe(f.correction));
    }
  }

  const errors = result.findings.filter((f) => f.severity === "error");
  const warnings = result.findings.filter((f) => f.severity === "warning");
  const errorCounts = new Map<string, number>();
  for (const findings of [errors, warnings]) {
    if (!findings.length) continue;
    if (lines.length) lines.push("");
    const isError = findings === errors;
    lines.push(
      isError
        ? error("Errors (" + findings.length + ")")
        : warn("Warnings (" + findings.length + ")"),
    );
    for (const [id, items] of Map.groupBy(findings, (f) => f.at.sourceId)) {
      lines.push("");
      const label = file(id);
      const showId = label !== id && !(id.startsWith("zip:") && label.endsWith("/" + id.slice(4)));
      line(
        2,
        paint("1;4", label) +
          (showId ? "  " + dim("[" + safe(id) + "]") : "") +
          "  " +
          count(items.length, isError ? "error" : "warning"),
      );
      // Order only the display copy. The canonical result keeps its comparison order.
      items.sort(
        (a, b) =>
          Number(a.checkId === "fedramp.layout") - Number(b.checkId === "fedramp.layout") ||
          (a.at.line ?? 0) - (b.at.line ?? 0) ||
          (a.at.column ?? 0) - (b.at.column ?? 0),
      );
      for (const same of Map.groupBy(items, (f) => f.checkId + "/" + f.code).values()) {
        const code = same[0]!.code;
        if (isError) errorCounts.set(code, (errorCounts.get(code) ?? 0) + same.length);
        group(same);
      }
    }
  }

  if (result.status === 2) {
    if (lines.length) lines.push("");
    lines.push(error("Incomplete validation"));
  }
  for (const f of result.failures) {
    paragraph();
    line(
      2,
      bold(file(f.at.sourceId)) + "  " + site(f.at) + (f.checkId ? "  " + safe(f.checkId) : ""),
    );
    line(4, safe(f.message));
    line(4, action("Fix") + "  " + safe(f.correction));
  }
  for (const input of result.inputs) {
    for (const [reason, skips] of Map.groupBy(input.unavailable, (u) => u.reason)) {
      paragraph();
      line(
        2,
        bold(safe(input.sourceId)) +
          "  " +
          count(skips.length, "check") +
          " unavailable. " +
          safe(reason),
      );
      line(4, skips.map((s) => safe(s.checkId)).join(", "));
    }
  }
  if (lines.length - paragraphGaps > 20) {
    const totals = [];
    if (result.status === 2) totals.push(error("Incomplete"));
    if (errors.length) totals.push(error(count(errors.length, "error")) + " to fix");
    if (warnings.length) totals.push(warn(count(warnings.length, "warning")) + " to review");
    if (totals.length) {
      lines.push("");
      summary(totals);
      if (errorCounts.size > 1 && errorCounts.size <= 6) {
        const parts = [...errorCounts].map(
          ([code, n]) => (titles.get(code) ?? safe(code)) + " " + bold("(" + n + ")"),
        );
        summary(parts);
      }
      if (result.suite === "rules" && errors.some((f) => f.checkId === "fedramp.layout"))
        line(0, dim("Use --format json for complete lists and original statements."));
    }
  }
  return lines.join("\n");
}
