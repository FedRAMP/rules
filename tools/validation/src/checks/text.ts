import type { Diagnostic } from "../core/types";
import { fields, type RecordCheck } from "../fedramp/records";
import { enumeration, escapePattern } from "../fedramp/vocabulary";

// Punctuation inside URLs and email addresses is part of the address.
export function prose(value: string) {
  return value.replace(/(?:[a-z][a-z\d+.-]*:\/\/|mailto:)\S+|[^\s@]+@[^\s@]+/gi, (literal) =>
    "\uFFFC".repeat(literal.length),
  );
}

export const textQuality: RecordCheck = ({ source }) => {
  const issues: Diagnostic[] = [];
  for (const { pointer, value } of source.strings) {
    function issue(
      code: string,
      actual: string,
      correction: string,
      severity: "error" | "warning" = "error",
      offset?: number,
    ) {
      issues.push({
        at: source.at(pointer),
        code,
        severity,
        actual,
        message: `Check ${code.replaceAll("-", " ")} in this string${offset === undefined ? "" : ` at character ${offset + 1}`}.`,
        correction,
      });
    }
    if (!value.trim()) {
      issue("blank-string", value, "Supply meaningful text.");
      continue;
    }
    if (value.trim() !== value)
      issue("surrounding-whitespace", value, "Remove leading and trailing whitespace.");
    if (/\p{Cc}/u.test(value))
      issue(
        "control-character",
        value,
        "Remove control characters, including tabs and line breaks.",
      );
    if (/ {2,}/.test(value.trim()))
      issue("repeated-space", value, "Use a single space between words or after punctuation.");
    if (
      /\/(?:url|reference_url|referenceurl|issue|web_name|parameterId|controls|rev5_controls_list)(?:\/|$)/.test(
        pointer,
      )
    )
      continue;
    const text = prose(value);
    for (const match of text.matchAll(/\.{2,}|([,;:!?])\1+/g))
      if (match[0] !== "...")
        issue(
          "doubled-punctuation",
          value,
          "Remove accidental punctuation. Use three periods for an ellipsis.",
          "error",
          match.index,
        );
    for (const match of text.matchAll(/(?<![\p{L}\p{N}_])([\p{L}]+) +\1(?![\p{L}\p{N}_])/giu))
      issue(
        "repeated-word",
        match[0],
        "Review the adjacent words and remove any unintended repetition.",
        "warning",
        match.index,
      );
  }
  return issues;
};

export function classMentions(schema: unknown): RecordCheck {
  const names = enumeration(schema, "class_name").map(escapePattern).join("|");
  const pattern = new RegExp(
    String.raw`\bclass(?:es)?\s+((?:${names})\b(?:(?:,\s*|\s+(?:or|and|through|to)\s+|,\s*(?:or|and)\s+|\s*[-–—/&]\s*)(?:${names})\b)*)`,
    "gi",
  );
  return ({ source, rules, indicators }) => {
    const issues: Diagnostic[] = [];
    for (const entry of [...rules, ...indicators])
      for (const variant of entry.variants) {
        function inspect(statement: unknown, path: string) {
          if (typeof statement !== "string") return;
          const expected = variant.id.toUpperCase();
          const wrong = [...statement.matchAll(pattern)]
            // A lone lowercase article in "give each class a deadline" is ambiguous.
            .filter(
              (m) =>
                m[1] !== "a" ||
                /^\s+(?:MUST|SHOULD|MAY)\b/.test(statement.slice(m.index + m[0].length)),
            )
            .flatMap((m) => m[1]!.toUpperCase().split(/[,\s–—/&\-]+/))
            .filter((name) => name && !["OR", "AND", "THROUGH", "TO", expected].includes(name));
          if (wrong.length)
            issues.push({
              at: source.at(variant.pointer + path),
              code: "wrong-class",
              severity: "error",
              actual: [...new Set(wrong)],
              expected,
              message: `${entry.id} mentions another class in “${statement}”.`,
              correction: `Describe only Class ${expected} in this override.`,
            });
        }
        inspect(variant.fields.statement, "/statement");
        for (const key of ["notes", "following_information"]) {
          const list = variant.fields[key];
          if (Array.isArray(list)) list.forEach((text, i) => inspect(text, "/" + key + "/" + i));
        }
        const categories = variant.fields.following_categories;
        if (Array.isArray(categories))
          categories.forEach((category, i) => {
            const { name, description } = fields(category);
            inspect(name, `/following_categories/${i}/name`);
            inspect(description, `/following_categories/${i}/description`);
          });
      }
    return issues;
  };
}
