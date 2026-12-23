import type { Diagnostic } from "../core/types";
import { contentFor } from "../fedramp/content";
import type { RecordCheck } from "../fedramp/records";
import { timing, type Timing } from "../fedramp/time";

const unit = "timeframe_type",
  amount = "timeframe_num",
  min = "timeframe_num_min",
  max = "timeframe_num_max";
export const timeframeKeys = [unit, amount, min, max] as const;

export const timeframes: RecordCheck = ({ source, rules, indicators }) => {
  const issues: Diagnostic[] = [];
  for (const entry of [...rules, ...indicators]) {
    const { common, variants, classes, forClass } = contentFor(entry);
    const parsed = new Map<string, Timing | undefined>();
    const grouped = new Map<string, Diagnostic>();
    function report(issue: Diagnostic, paths: string[]) {
      const key = JSON.stringify([issue.code, issue.at.pointer, issue.expected, issue.actual]);
      const prior = grouped.get(key) ?? issue;
      const all = new Set([...(prior.related ?? []).map((l) => l.pointer), ...paths]);
      all.delete(issue.at.pointer);
      prior.related = [...all].map((path) => source.at(path));
      grouped.set(key, prior);
    }
    for (const view of [common, ...variants]) {
      const text = view.origin("statement");
      const supplied = timeframeKeys.filter((k) => view.origin(k));
      if (
        view !== common &&
        !["statement", ...supplied].some((k) => view.origin(k)?.startsWith(view.pointer + "/"))
      )
        continue;
      const paths = supplied.map((k) => view.origin(k)!);
      const actual = Object.fromEntries(supplied.map((k) => [k, view.fields[k]]));
      const lower = actual[min],
        upper = actual[max];
      const rangeError = typeof lower === "number" && typeof upper === "number" && lower >= upper;
      if (rangeError && lower > 0 && upper > 0) {
        const primary =
          view.origin(max)!.startsWith(view.pointer + "/") &&
          !view.origin(min)!.startsWith(view.pointer + "/")
            ? max
            : min;
        report(
          {
            code: "non-increasing-range",
            severity: "error",
            at: source.at(view.origin(primary)!),
            message: `${entry.id} has a minimum greater than or equal to its maximum. ${view.fields.statement ?? ""}`,
            expected: "timeframe_num_min < timeframe_num_max",
            actual: { [min]: lower, [max]: upper },
            correction: "Correct the two bounds or use one amount for equal values.",
          },
          [view.origin(min)!, view.origin(max)!, ...(text ? [text] : [])],
        );
      }
      if (!text || typeof view.fields.statement !== "string" || !view.fields.statement.trim())
        continue;
      // The effective-content schema owns incomplete or mixed shapes.
      if (
        supplied.length &&
        (typeof actual[unit] !== "string" ||
          !(
            (typeof actual[amount] === "number" && supplied.length === 2) ||
            (typeof lower === "number" && typeof upper === "number" && supplied.length === 3)
          ))
      )
        continue;
      if (!parsed.has(text)) parsed.set(text, timing(view.fields.statement));
      const match = parsed.get(text);
      if (!match && !supplied.length) continue;
      if (
        view === common &&
        !supplied.length &&
        classes.length &&
        classes.every((c) => {
          const choice = forClass(c);
          return choice.origin("statement") !== text || timeframeKeys.some((k) => choice.origin(k));
        })
      )
        continue;
      const phrase = match?.phrase ?? view.fields.statement;
      const expected = match?.expected;
      const description = `${entry.id}${match?.secondary ? " (secondary obligation)" : ""} “${phrase}”`;
      if (!expected || (match?.review && !supplied.length)) {
        report(
          {
            code: "review-timeframe",
            severity: "warning",
            at: source.at(text),
            expected,
            actual,
            message: `${description} — ${match?.review ?? "no clear amount in the wording"}.`,
            correction: "Review the timing and its role before changing the wording or metadata.",
          },
          paths,
        );
        continue;
      }
      if (!supplied.length) {
        report(
          {
            code: "missing-timeframe",
            severity: "error",
            at: source.at(text),
            expected,
            actual,
            message: `${description} gives a timeframe without metadata.`,
            correction: "Supply the matching amount and unit, or both bounds and the unit.",
          },
          [],
        );
        continue;
      }
      const distinctShape = Object.hasOwn(expected, amount) !== Object.hasOwn(actual, amount);
      const wrong = supplied.filter((k) =>
        k === unit
          ? actual[k] !== expected[k]
          : !rangeError && (distinctShape ? k !== max : actual[k] !== expected[k]),
      );
      for (const key of wrong) {
        const shape = distinctShape && key !== unit;
        const origin = view.origin(key)!;
        // If the common pair agrees, a new statement is the change to inspect.
        const at =
          view !== common &&
          common.origin(key) === origin &&
          common.origin("statement") !== text &&
          parsed.get(common.origin("statement")!)?.expected?.[key] === actual[key]
            ? text
            : origin;
        report(
          {
            code: "timeframe-mismatch",
            severity: "error",
            at: source.at(at),
            expected: shape ? expected : { [key]: expected[key] },
            actual: shape ? actual : { [key]: actual[key] },
            message: `${description} disagrees with ${shape ? "the stored amount or range" : key}.`,
            correction: "Make the effective timeframe and the statement agree.",
          },
          [text, ...paths],
        );
      }
    }
    issues.push(...grouped.values());
  }
  return issues;
};
