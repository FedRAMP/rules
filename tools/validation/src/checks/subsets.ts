import { child } from "../core/json";
import type { Diagnostic } from "../core/types";
import { covers, framework, wrongScope } from "../fedramp/applicability";
import type { Declaration, Entry, RecordCheck } from "../fedramp/records";

type Field = "id" | "name" | "description";

function value(declaration: Declaration, field: Field) {
  return field === "id" ? declaration.id : declaration.fields[field];
}

// Index each direction of the identity constraint. The frequency of a
// spelling is evidence for the editor, never an automatic choice of winner.
export const subsetIdentity: RecordCheck = ({ declarations, source }) => {
  const issues: Diagnostic[] = [];
  const reported = new Set<string>();
  for (const field of ["id", "name", "description"] as const) {
    // 7C exempts only IAS descriptions, in both directions.
    const candidates = declarations.filter((d) => field !== "description" || d.id !== "IAS");
    for (const [shared, group] of Map.groupBy(candidates, (d) => value(d, field))) {
      if (typeof shared !== "string" || group.length < 2) continue;
      const compare: Field[] =
        field !== "id" ? ["id"] : shared === "IAS" ? ["name"] : ["name", "description"];
      const conflicts: Record<string, unknown> = {};
      for (const key of compare) {
        const variants = Map.groupBy(
          group.filter((d) => typeof value(d, key) === "string"),
          (d) => value(d, key),
        );
        if (variants.size < 2) continue;
        conflicts[key] = [...variants]
          .map(([text, items]) => ({
            value: text,
            count: items.length,
            paths: items.map((d) => d.pointer),
          }))
          .sort((a, b) => b.count - a.count);
      }
      if (!Object.keys(conflicts).length) continue;
      const identity = JSON.stringify(group.map((d) => d.pointer));
      if (reported.has(identity)) continue;
      reported.add(identity);
      const sites = group.map((d) =>
        field === "id" ? source.at(d.pointer, true) : source.at(child(d.pointer, field)),
      );
      issues.push({
        code: "subset-identity",
        severity: "error",
        at: sites[0]!,
        related: sites.slice(1),
        message: `${group.length} declarations share subset ${field} ${JSON.stringify(shared)} but disagree on ${Object.keys(conflicts).join(" and ")}.`,
        actual: conflicts,
        expected: "one consistent subset identity",
        correction: "Reconcile the declarations or give distinct subsets distinct identities.",
      });
    }
  }
  return issues;
};

export const declarations: RecordCheck = ({ declarations, groups, source }) => {
  const used = new Set<Declaration>();
  const issues: Diagnostic[] = [];
  for (const group of groups) {
    const { process, bucket, subset, pointer, members } = group;
    if (!group.declarations.length) {
      const info = child("/FRR", process) + "/info";
      const expected = [child(info + "/subsets", subset)];
      if (bucket !== "all") expected.push(child(child(info, bucket) + "/subsets", subset));
      issues.push({
        code: "undeclared-subset",
        severity: "error",
        at: source.at(pointer, true),
        expected,
        actual: "missing",
        message: `No local declaration covers ${subset} in ${process} data.${bucket}.`,
        correction:
          "Declare this subset at a listed location or move its rules to a declared group.",
      });
    } else if (members.length) {
      for (const declaration of group.declarations)
        if (covers(declaration, bucket)) used.add(declaration);
      if (
        bucket !== "all" &&
        group.declarations.every((d) => d.scope === "all" && !covers(d, bucket))
      ) {
        issues.push({
          code: "uncovered-bucket",
          severity: "error",
          at: source.at(group.declarations[0]!.pointer + "/applicability/profiles"),
          related: [source.at(pointer, true)],
          message: "The common declaration does not cover the data framework.",
          expected: framework(bucket),
          actual: group.declarations[0]!.dimensions.profileTypes,
          correction: "Check the data bucket or supply a compatible declaration in this process.",
        });
      }
    }
  }
  for (const declaration of declarations) {
    const { id, pointer, scope } = declaration;
    if (wrongScope(declaration))
      issues.push({
        code: "framework-mismatch",
        severity: "error",
        at: source.at(pointer + "/applicability/profiles"),
        expected: framework(scope),
        actual: declaration.dimensions.profileTypes,
        message: `Subset ${id} declares a type outside its ${scope} scope.`,
        correction: "Correct the type or move the declaration to its matching scope.",
      });
    if (!wrongScope(declaration) && !used.has(declaration))
      issues.push({
        code: "unused-subset",
        severity: "warning",
        at: source.at(pointer, true),
        message: `Subset ${id} has no rules in its declared scope.`,
        correction: "Check whether the declaration is still needed or a rule was filed elsewhere.",
      });
  }
  return issues;
};

// A shared declaration can cover several data buckets. Use the local groups
// themselves, never ID prefixes, visible citations or the order of the keys.
export const displayOrder: RecordCheck = ({ declarations, groups, source }) => {
  const members = new Map<Declaration, Map<string, Entry>>();
  for (const d of declarations) members.set(d, new Map());
  for (const group of groups) {
    for (const d of group.declarations) {
      if (!covers(d, group.bucket)) continue;
      const expected = members.get(d)!;
      for (const rule of group.members) expected.set(rule.id, rule);
    }
  }

  const issues: Diagnostic[] = [];
  for (const [d, expected] of members) {
    const order = d.fields.display_order;
    // The schema checks presence, shape and uniqueness. A framework mismatch
    // is reported separately and leaves no reliable scope for comparison.
    if (!Array.isArray(order) || wrongScope(d)) continue;
    const pointer = d.pointer + "/display_order";
    const listed = new Set(order);
    for (const [id, rule] of expected) {
      if (!rule.isObject || listed.has(id)) continue;
      issues.push({
        code: "missing-display-order-id",
        severity: "error",
        recordId: id,
        at: source.at(pointer),
        related: [source.at(rule.pointer, true)],
        message: `The display order for ${d.process}.${d.id} omits ${id}.`,
        expected: id,
        actual: "missing",
        correction: `Add ${id} at the intended position in display_order.`,
      });
    }
    for (const [index, id] of order.entries()) {
      if (typeof id !== "string" || expected.has(id)) continue;
      issues.push({
        code: "unexpected-display-order-id",
        severity: "error",
        recordId: id,
        at: source.at(child(pointer, index)),
        message: `${id} is outside the ${d.process}.${d.id} subset covered by this declaration.`,
        expected: [...expected.keys()],
        actual: id,
        correction: "Remove this ID or correct it to match a rule in this subset.",
      });
    }
  }
  return issues;
};
