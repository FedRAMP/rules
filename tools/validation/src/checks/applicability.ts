import type { Diagnostic, Location } from "../core/types";
import { object } from "../core/json";
import { covers, membership } from "../fedramp/applicability";
import { fields, type RecordCheck } from "../fedramp/records";

export const audience: RecordCheck = ({ source, declarations, rules }) => {
  const issues: Diagnostic[] = [];
  for (const d of declarations) {
    const { affects } = d.dimensions;
    if (affects.length === 1) continue;
    const app = d.fields.applicability;
    if (!object(app)) continue;
    const members = rules.filter(
      ({ group }) => group.declarations.includes(d) && covers(d, group.bucket),
    );
    // 8C, 22B. Retain the member evidence on the structural error. It
    // informs the editor but never authorizes copying a union into affects.
    if (!affects.length) {
      if (app.affects !== undefined && (!Array.isArray(app.affects) || app.affects.length))
        continue;
      const known = members.filter((m) => m.parties.length);
      const parties = [...new Set(known.flatMap((m) => m.parties))];
      if (!parties.length) continue;
      issues.push({
        code: "missing-audience",
        severity: "error",
        at: source.at(d.pointer + "/applicability" + (app.affects === undefined ? "" : "/affects")),
        related: known.map((m) => source.at(m.pointer + "/affects")),
        message: `Subset ${d.id} needs one stakeholder. Member rules list ${JSON.stringify(parties)}.`,
        correction:
          "Supply one matching stakeholder in affects or move conflicting rules to separate subsets.",
      });
      continue;
    }
    issues.push({
      code: "mixed-audience",
      severity: "error",
      at: source.at(d.pointer + "/applicability/affects"),
      related: members.map((m) =>
        source.at(m.fields.affects === undefined ? m.pointer : m.pointer + "/affects"),
      ),
      actual: affects,
      expected: "one stakeholder",
      message: `Subset ${d.id} lists several stakeholders.`,
      correction: "Use one stakeholder per declaration and move other rules to a separate subset.",
    });
  }
  for (const rule of rules) {
    const { parties, choices } = membership(rule);
    const declared = choices.filter((c) => c.affects.length === 1).map((c) => c.declaration);
    const conflicts = declared.filter(
      (d) => d.dimensions.affects[0] !== parties[0] || parties.length !== 1,
    );
    if (!parties.length || (!conflicts.length && parties.length === 1)) continue;
    issues.push({
      code: "rule-audience",
      severity: "error",
      at: source.at(rule.pointer + "/affects"),
      related: conflicts.map((d) => source.at(d.pointer + "/applicability/affects")),
      actual: parties,
      expected: declared.length
        ? [...new Set(declared.map((d) => d.dimensions.affects[0]))]
        : "one stakeholder",
      message: `${rule.id} must have the same single stakeholder as its subset.`,
      correction: "Check the rule's audience and placement or create a separate subset.",
    });
  }
  return issues;
};

export const applicability: RecordCheck = ({ source, rules }) => {
  const issues: Diagnostic[] = [];
  const shared = new Map<string, Diagnostic & { related: Location[] }>();
  for (const rule of rules) {
    const { inherited, redundant, choices, profiles, agreement, parties } = membership(rule);
    const exclusions: Location[] = [];
    for (const variant of rule.variants) {
      const name = variant.id.toUpperCase();
      if (!inherited.includes(name)) continue;
      const at = source.at(variant.pointer + "/applicable");
      if (
        variant.fields.applicable === false &&
        choices.some((c) => c.inherited.includes(name) && !c.classes.length)
      )
        exclusions.push(at);
      if (redundant.includes(name))
        issues.push({
          code: "redundant-inclusion",
          severity: "error",
          at,
          actual: true,
          expected: "omitted",
          related: choices
            .filter((c) => c.inherited.includes(name))
            .map((c) => source.at(c.declaration.pointer + "/applicability/classes")),
          message: `Class ${name} already belongs to the subset.`,
          correction:
            "Remove the redundant applicable flag. Retain other overrides or remove the empty class entry.",
        });
    }
    // A missing declaration, wrong framework or audience has its own diagnostic.
    if (
      !choices.length ||
      !agreement ||
      profiles.length ||
      (parties[0] !== "Providers" && parties[0] !== "Agency Providers")
    )
      continue;
    // A missing or malformed array is a schema failure at the stored parent.
    // Here we report only present lists that resolve to empty dimensions.
    const missing = choices.map((c) =>
      (["types", "paths", "classes"] as const).filter((key) => {
        const raw = fields(c.declaration.fields.applicability)[key];
        return (
          !c[key].length &&
          Array.isArray(raw) &&
          (!raw.length || (key === "classes" && c.inherited.length > 0))
        );
      }),
    );
    if (missing.every((keys) => !keys.length)) continue;
    const causes = choices.flatMap((c, i) =>
      missing[i]!.map((key) => source.at(c.declaration.pointer + "/applicability/" + key)),
    );
    const at = exclusions[0] ?? causes[0]!;
    const key = JSON.stringify([at.pointer, causes.map((c) => c.pointer), missing]);
    let issue = shared.get(key);
    if (!issue) {
      issue = {
        code: "incomplete-applicability",
        severity: "error",
        at,
        related: [...causes, ...exclusions].filter((location) => location.pointer !== at.pointer),
        expected: "a type, path and effective class together in one declaration",
        actual: choices.map((c, i) => ({
          declaration: c.declaration.pointer,
          missing: missing[i],
        })),
        message: `No declaration supplies complete applicability for ${parties[0]} after class overrides.`,
        correction:
          "Check the declaration's types, paths and classes and review rule-level exclusions.",
      };
      shared.set(key, issue);
      issues.push(issue);
    }
    issue.related.push(source.at(rule.pointer, true));
  }
  return issues;
};
