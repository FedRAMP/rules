import type { Diagnostic } from "../core/types";
import type { Records, RecordCheck } from "../fedramp/records";

// 12A. Canonical mixed case is editorial policy. Keep acronyms intact.
const spellings = new Map(["FedRAMP", "IdP", "OAuth"].map((word) => [word.toLowerCase(), word]));
function title(text: string) {
  return text.replace(/([\p{L}\p{N}]+)(['’]s\b)?/gu, (_, word: string, possessive?: string) => {
    const preferred =
      spellings.get(word.toLowerCase()) ??
      (word.toUpperCase() === word ? word : word[0]!.toUpperCase() + word.slice(1).toLowerCase());
    return preferred + (possessive ?? "");
  });
}

export const titles: RecordCheck = ({ source, definitions }) => {
  const issues: Diagnostic[] = [];
  for (const { fields, pointer } of definitions) {
    const term = fields.term;
    if (typeof term !== "string") continue;
    const expected = title(term);
    if (term !== expected)
      issues.push({
        at: source.at(pointer + "/term"),
        code: "definition-title",
        severity: "error",
        expected,
        actual: term,
        message: "This definition title has inconsistent capitalization.",
        correction: `Review the suggested spelling “${expected}”.`,
      });
  }
  return issues;
};

// Only local phrases can introduce a new ambiguity. Ignore every inherited
// alias of an ID replaced by a local definition (2E, 12B).
export function glossary(local: Records, base?: Records) {
  const issues: Diagnostic[] = [];
  const replaced = new Set(local.definitions.map((d) => d.id));
  for (const [phrase, claims] of local.claims) {
    const inherited = base?.claims.get(phrase)?.filter((c) => !replaced.has(c.id)) ?? [];
    const group = [...claims, ...inherited];
    const ids = [...new Set(group.map((c) => c.id))];
    if (ids.length < 2) continue;
    const [at, ...related] = group.map((c) => c.at);
    issues.push({
      at: at!,
      related,
      code: "ambiguous-definition",
      severity: "error",
      actual: ids,
      expected: "one definition ID",
      message: `“${phrase}” refers to multiple definitions.`,
      correction: "Give the conflicting definitions distinct titles and aliases.",
    });
  }
  return issues;
}
