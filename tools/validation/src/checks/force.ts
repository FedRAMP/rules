import type { Diagnostic } from "../core/types";
import { contentFor } from "../fedramp/content";
import type { RecordCheck } from "../fedramp/records";
import { enumeration, normative } from "../fedramp/vocabulary";

export function force(schema: unknown): RecordCheck {
  const words = enumeration(schema, "force_enum").sort((a, b) => b.length - a.length);
  const first = normative(words);
  return ({ source, rules }) => {
    const issues: Diagnostic[] = [];
    for (const rule of rules) {
      const { common, variants } = contentFor(rule);
      const conflicts = new Map<string, Diagnostic>();
      const keywords = new Map<string, string | undefined>();
      for (const view of [common, ...variants]) {
        const { statement, force } = view.fields;
        if (typeof statement !== "string") continue;
        const text = view.origin("statement")!;
        const field = view.origin("force");
        if (
          view !== common &&
          text === common.origin("statement") &&
          field === common.origin("force")
        )
          continue;
        if (!keywords.has(text)) {
          const keyword = first.exec(statement)?.[0].replace(/\s+/g, " ");
          keywords.set(text, keyword);
          if (!keyword)
            issues.push({
              code: "missing-keyword",
              severity: "error",
              at: source.at(text),
              message: `${rule.id} has no complete normative keyword.`,
              expected: words,
              actual: statement,
              correction: "State the primary obligation using an allowed keyword.",
            });
        }
        const expected = keywords.get(text);
        if (
          !expected ||
          !field ||
          typeof force !== "string" ||
          !words.includes(force) ||
          force === expected
        )
          continue;
        const localStatement = view !== common && field === common.origin("force");
        const key = JSON.stringify([field, expected]);
        const prior = conflicts.get(key);
        if (prior) {
          prior.related = [
            ...(prior.related ?? []),
            ...(prior.at.pointer === field ? [] : [prior.at]),
            source.at(text),
          ];
          prior.at = source.at(field);
          prior.related = prior.related.filter((site) => site.pointer !== field);
          continue;
        }
        conflicts.set(key, {
          code: "force-mismatch",
          severity: "error",
          at: source.at(localStatement ? text : field),
          related: [source.at(localStatement ? field : text)],
          message: `${rule.id} first uses ${expected} in “${statement}”.`,
          expected,
          actual: force,
          correction: "Match the effective force to the first obligation, including any negation.",
        });
      }
      issues.push(...conflicts.values());
    }
    return issues;
  };
}
