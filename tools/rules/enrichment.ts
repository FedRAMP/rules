import { datasetEnrichment, type Projection } from "./dataset-enrichment";
import { visitIndicators, visitRequirements } from "./traversal";
import type { KsiIndicator, Requirement, RulesDocument } from "./types";

type Enrichment = { related?: string[]; terms?: string[] };
type Enriched<T> = T extends Requirement | KsiIndicator
  ? T & { enriched?: Enrichment }
  : { [K in keyof T]: Enriched<T[K]> };

function references(source: RulesDocument) {
  const known = new Set<string>();
  visitRequirements(source, ({ id }) => known.add(id));
  visitIndicators(source, ({ id }) => known.add(id));

  return (self: string, texts: string[]) => {
    const matches = new Set<string>();
    for (const text of texts) {
      for (const [token] of text.matchAll(/[\p{L}\p{M}\p{N}_-]+/gu)) {
        if (token !== self && known.has(token)) matches.add(token);
      }
    }
    return [...matches].sort();
  };
}

function definitions(source: RulesDocument) {
  // One matcher per definition lets overlapping phrases identify multiple terms.
  const patterns = new Map<string, RegExp>();
  for (const bucket of Object.values(source.FRD.data)) {
    for (const [id, definition] of Object.entries(bucket)) {
      if (definition.common === true) continue;
      const phrases = new Set(
        [definition.term, ...definition.alts]
          .map((phrase) => phrase.trim().toLowerCase())
          .filter(Boolean),
      );
      if (!phrases.size) continue;
      const alternatives = [...phrases].map(RegExp.escape).join("|");
      patterns.set(
        id,
        new RegExp(
          "(?<![\\p{L}\\p{M}\\p{N}_])(?:" + alternatives + ")(?![\\p{L}\\p{M}\\p{N}_])",
          "u",
        ),
      );
    }
  }
  return (texts: string[]) => {
    const lower = texts.map((text) => text.toLowerCase());
    const matches: string[] = [];
    for (const [id, pattern] of patterns) {
      if (lower.some((text) => pattern.test(text))) matches.push(id);
    }
    return matches.sort();
  };
}

// Reference and term matching uses the full source. The dataset inventory and
// control crosswalk describe only the records in this specific output.
export function enrich<T extends Projection>(source: RulesDocument, projection: T) {
  const findReferences = references(source);
  const findTerms = definitions(source);
  const output = structuredClone(projection);
  function annotate(id: string, entry: Requirement | KsiIndicator) {
    const texts: string[] = [];
    for (const part of [entry, ...Object.values(entry.varies_by_class ?? {})]) {
      if (part.statement) texts.push(part.statement);
      if (part.notes) texts.push(...part.notes);
    }
    const related = findReferences(id, texts);
    const terms = findTerms(texts);
    const metadata: Enrichment = {};
    if (related.length) metadata.related = related;
    if (terms.length) metadata.terms = terms;
    if (Object.keys(metadata).length) Object.assign(entry, { enriched: metadata });
  }
  visitRequirements(output, ({ id, requirement }) => annotate(id, requirement));
  visitIndicators(output, ({ id, indicator }) => annotate(id, indicator));
  const enriched = datasetEnrichment(output);
  Object.assign(output.info, { enriched });
  return output as Enriched<T> & { info: { enriched: typeof enriched } };
}
