import { object } from "../core/json";
import { fields, type Records } from "../fedramp/records";
import { expectedDataset, projected } from "./dataset-enrichment";
import { expected, generator, type Profile } from "./profiles";

// Check literal occurrences independently of the exporter's compiled patterns.
// A partial match does not rule out a later standalone occurrence.
function contains(text: string, phrase: string, id = false) {
  for (let i = text.indexOf(phrase); i !== -1; i = text.indexOf(phrase, i + 1)) {
    const before = text.slice(0, i);
    const after = text.slice(i + phrase.length);
    if (id && (before.endsWith("-") || after.startsWith("-"))) continue;
    if (!/[\p{L}\p{M}\p{N}_]$/u.test(before) && !/^[\p{L}\p{M}\p{N}_]/u.test(after)) return true;
  }
  return false;
}

export function expectedEnriched(records: Records, profile?: Profile) {
  const root = fields(records.source.value);
  const info = fields(root.info);
  const meta = { ...fields(info.meta), generated: true, source: generator };
  const output = structuredClone(
    profile ? expected(records, profile) : { ...root, info: { ...info, meta } },
  );
  if (object(output.info)) output.info.enriched = expectedDataset(records, output, profile);
  const entries = [...records.rules, ...records.indicators];
  const ids = entries.map((entry) => entry.id).sort();
  const common = new Set(
    records.definitions.filter((d) => d.fields.common === true).map((d) => d.id),
  );
  const glossary = [...records.claims];
  for (const record of entries) {
    // The independent projection already resolved inheritance and membership.
    const entry = projected(output, record);
    if (!entry) continue;
    const texts: string[] = [];
    for (const part of [entry, ...Object.values(fields(entry.varies_by_class))]) {
      const { statement, notes } = fields(part);
      if (typeof statement === "string") texts.push(statement);
      if (Array.isArray(notes)) texts.push(...notes);
    }
    const related = ids.filter(
      (id) => id !== record.id && texts.some((text) => contains(text, id, true)),
    );
    const terms = new Set<string>();
    const lower = texts.map((text) => text.toLowerCase());
    for (const [phrase, claims] of glossary) {
      if (lower.some((text) => contains(text, phrase))) {
        for (const claim of claims) if (!common.has(claim.id)) terms.add(claim.id);
      }
    }
    if (related.length || terms.size) {
      entry.enriched = {
        ...(related.length && { related }),
        ...(terms.size && { terms: [...terms].sort() }),
      };
    }
  }
  return output;
}
