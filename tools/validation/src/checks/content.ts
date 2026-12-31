import { child, object } from "../core/json";
import type { Diagnostic } from "../core/types";
import { membership } from "../fedramp/applicability";
import { contentFor } from "../fedramp/content";
import type { RecordCheck } from "../fedramp/records";

export const completeness: RecordCheck = ({ source, rules, indicators }) => {
  const issues: Diagnostic[] = [];
  for (const record of [...rules, ...indicators]) {
    if (!record.isObject) continue;
    const content = contentFor(record);
    // Absent declarations leave applicability unknown. Do not guess which
    // classes must be supplied. Local structural checks still run.
    if (
      "group" in record &&
      !membership(record).choices.some((c) => c.declaration.dimensions.profilesKnown) &&
      !content.classes.length
    )
      continue;
    for (const name of content.classes.length ? content.classes : [undefined]) {
      const selected = name ? content.forClass(name) : content.common;
      const missing = ["statement", "force"].filter((key) => !Object.hasOwn(selected.fields, key));
      if (!missing.length) continue;
      const label = name ? `Class ${name}` : "the common rule";
      issues.push({
        code: "missing-content",
        severity: "error",
        recordId: record.id,
        at: source.at(selected.pointer),
        expected: missing,
        actual: name ? { class: name, missing } : { missing },
        message: `${record.id} lacks ${missing.join(" and ")} for ${label}. No common value is available to inherit.`,
        correction:
          name && record.variantKeys.includes(name.toLowerCase())
            ? `Supply ${missing.join(" and ")} on the record or in its Class ${name} override.`
            : `Supply ${missing.join(" and ")} on the rule itself.`,
      });
    }
  }
  return issues;
};

export const evidenceScope: RecordCheck = ({ source, rules, artifactScopes }) => {
  const issues: Diagnostic[] = [];
  for (const rule of rules) {
    const { bucket } = rule.group;
    if (bucket === "all") continue;
    for (const entry of [rule, ...rule.variants]) {
      const artifacts = entry.fields.artifacts;
      if (!object(artifacts)) continue;
      // Unknown keys are already reported by additionalProperties.
      const wrong = (artifactScopes ?? Object.keys(artifacts)).filter(
        (key) => key !== bucket && Object.hasOwn(artifacts, key),
      );
      if (!wrong.length) continue;
      const sites = wrong.map((key) => source.at(child(entry.pointer + "/artifacts", key), true));
      issues.push({
        code: "evidence-scope",
        severity: "error",
        recordId: rule.id,
        at: sites[0]!,
        related: sites.slice(1),
        expected: bucket,
        actual: wrong,
        message: `${rule.id} stores evidence outside its ${bucket} bucket.`,
        correction: `Use only ${bucket} evidence here or review the placement of the rule.`,
      });
    }
  }
  return issues;
};
