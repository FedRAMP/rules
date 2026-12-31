import type { Diagnostic } from "../core/types";
import { fields, type RecordCheck } from "../fedramp/records";

// 14F. No register or Git lookup. Work-in-progress identifiers with no
// calendar date have no known rank. Never guess their place in the history.
function rank(version: string): number | undefined {
  if (/^\d{2}$/.test(version)) return 1e10 + Number(version);
  const date = /^(\d{4})\.(\d{2})\.(\d{2})\.(\d{2})(?:-.*)?$/.exec(version);
  if (!date) return;
  const [, year, month, day, sequence] = date;
  const iso = `${year}-${month}-${day}`;
  const time = Date.parse(iso);
  if (Number.isFinite(time) && new Date(time).toISOString().startsWith(iso))
    return Number(`${year}${month}${day}${sequence}`);
}

export const history: RecordCheck = ({ source, definitions, rules, indicators, controls }) => {
  const issues: Diagnostic[] = [];
  const current = fields(fields(source.value).info).version;
  for (const record of [...definitions, ...rules, ...indicators, ...controls]) {
    const list = record.fields.updated;
    if (!Array.isArray(list)) continue;
    const path = record.pointer + "/updated";
    const seen = new Map<string, string[]>();
    const entries: { version: string; rank: number }[] = [];
    for (const [i, entry] of list.entries()) {
      const version = fields(entry).version;
      if (typeof version !== "string") continue;
      const pointer = path + "/" + i + "/version";
      if (
        typeof current === "string" &&
        /^\d{2}$/.test(current) &&
        /^\d{2}$/.test(version) &&
        Number(version) > Number(current)
      )
        issues.push({
          code: "future-version",
          severity: "error",
          at: source.at(pointer),
          related: [source.at("/info/version")],
          expected: "version at or before " + current,
          actual: version,
          message: record.id + " has an update later than this document’s version.",
          correction: "Confirm the release of this update and correct its version.",
        });
      const sites = seen.get(version) ?? [];
      sites.push(pointer);
      seen.set(version, sites);
      const order = rank(version);
      if (order === undefined)
        issues.push({
          code: "unorderable-version",
          severity: "error",
          at: source.at(pointer),
          actual: version,
          message: `${record.id} has a legacy version without a known chronological position.`,
          correction: "Review its release identity before ordering this history.",
        });
      else entries.push({ version, rank: order });
    }
    for (const [version, sites] of seen)
      if (sites.length > 1)
        issues.push({
          code: "duplicate-version",
          severity: "error",
          at: source.at(sites[0]!),
          related: sites.slice(1).map((p) => source.at(p)),
          expected: "one entry per version",
          actual: version,
          message: `${record.id} repeats version ${version}.`,
          correction: "Combine this version’s comments and preserve the issue links.",
        });
    const partial = entries.length !== list.length;
    const actual = entries.map((e) => e.version);
    const expected = entries.toSorted((a, b) => b.rank - a.rank).map((e) => e.version);
    if (expected.some((v, i) => v !== actual[i]))
      issues.push({
        at: source.at(path),
        code: "history-order",
        severity: "error",
        expected,
        actual,
        message: `${record.id} has out-of-order updates.${partial ? " Only versions with known chronology are shown." : ""}`,
        correction:
          "Order numeric versions newest first, then legacy dates and sequences newest first.",
      });
  }
  return issues;
};
