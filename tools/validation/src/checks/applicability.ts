import type { Diagnostic, Location } from "../core/types";
import { object } from "../core/json";
import { covers, membership } from "../fedramp/applicability";
import type { RecordCheck } from "../fedramp/records";

export const audience: RecordCheck = ({ source, declarations, rules }) => {
  const issues: Diagnostic[] = [];
  for (const d of declarations) {
    if (d.dimensions.stakeholder !== undefined || !object(d.fields.applicability)) continue;
    const members = rules.filter(
      (m) => m.parties.length && m.group.declarations.includes(d) && covers(d, m.group.bucket),
    );
    const parties = [...new Set(members.flatMap((m) => m.parties))];
    if (!parties.length) continue;
    issues.push({
      code: "missing-audience",
      severity: "error",
      at: source.at(d.pointer + "/applicability/stakeholder"),
      related: members.map((m) => source.at(m.pointer + "/affects")),
      actual: d.fields.applicability.stakeholder ?? "missing",
      expected: parties.length === 1 ? parties[0] : "one stakeholder",
      message: `Subset ${d.id} needs one stakeholder. Member rules list ${JSON.stringify(parties)}.`,
      correction: "Supply one matching stakeholder or move conflicting rules to separate subsets.",
    });
  }
  for (const rule of rules) {
    const { parties, choices } = membership(rule);
    const declared = choices.map((c) => c.declaration).filter((d) => d.dimensions.stakeholder);
    const conflicts = declared.filter(
      (d) => d.dimensions.stakeholder !== parties[0] || parties.length !== 1,
    );
    if (!parties.length || (!conflicts.length && parties.length === 1)) continue;
    issues.push({
      code: "rule-audience",
      severity: "error",
      at: source.at(rule.pointer + "/affects"),
      related: conflicts.map((d) => source.at(d.pointer + "/applicability/stakeholder")),
      actual: parties,
      expected: declared.length
        ? [...new Set(declared.map((d) => d.dimensions.stakeholder))]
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
    const { inherited, redundant, choices, profiles, agreement, parties, classes } =
      membership(rule);
    const exclusions: Location[] = [];
    for (const variant of rule.variants) {
      const name = variant.id.toUpperCase();
      const flag = variant.fields.applicable;
      const extra = Object.keys(variant.fields).filter((key) => key !== "applicable");
      if (flag === false && extra.length)
        issues.push({
          code: "excluded-override",
          severity: "error",
          at: source.at(variant.pointer),
          actual: extra,
          expected: ["applicable"],
          message: rule.id + " excludes Class " + name + " but also overrides its content.",
          correction: "Keep only the exclusion or correct the intended class membership.",
        });
      if (!inherited.includes(name)) {
        // Malformed or missing declarations already have their own diagnostics.
        if (
          !classes.includes(name) &&
          choices.length &&
          choices.every((c) => c.declaration.dimensions.profilesKnown)
        )
          issues.push({
            code: "orphaned-override",
            severity: "error",
            at: source.at(variant.pointer),
            actual: name,
            expected: inherited,
            related: choices.map((c) =>
              source.at(c.declaration.pointer + "/applicability/profiles"),
            ),
            message: rule.id + " has an override for Class " + name + " outside its subset.",
            correction: "Remove the unused entry or check which profiles can include this class.",
          });
        continue;
      }
      const at = source.at(variant.pointer + "/applicable");
      if (
        variant.fields.applicable === false &&
        choices.some((c) => c.inherited.includes(name) && !c.profiles.length)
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
            .map((c) => source.at(c.declaration.pointer + "/applicability/profiles")),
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
    // Malformed or missing profiles have structural diagnostics. A valid
    // empty map or removal of the last effective class needs a scope fix.
    if (!choices.every((c) => c.declaration.dimensions.profilesKnown)) continue;
    const causes = choices.map((c) => source.at(c.declaration.pointer + "/applicability/profiles"));
    const at = exclusions[0] ?? causes[0]!;
    const key = JSON.stringify([at.pointer, causes.map((c) => c.pointer)]);
    let issue = shared.get(key);
    if (!issue) {
      issue = {
        code: "incomplete-applicability",
        severity: "error",
        at,
        related: [...causes, ...exclusions].filter((location) => location.pointer !== at.pointer),
        expected: "a type, path and effective class together in one declaration",
        actual: choices.map((c) => ({
          declaration: c.declaration.pointer,
          profiles: c.profiles,
        })),
        message: `No declaration supplies complete applicability for ${parties[0]} after class overrides.`,
        correction: "Check the declaration's profiles and review rule-level exclusions.",
      };
      shared.set(key, issue);
      issues.push(issue);
    }
    issue.related.push(source.at(rule.pointer, true));
  }
  return issues;
};
