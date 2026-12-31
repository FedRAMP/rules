import {
  getRuleScope,
  resolveClassContent,
  resolveSubsetProfiles,
} from "./class-content";
import { visitRequirements } from "./traversal";
import type {
  CertificationPath,
  CertificationType,
  ClassKey,
  ClassName,
  Force,
  FrrSubsetDefinition,
  RulesDocument,
} from "./types";

export interface ProfileRule {
  id: string;
  name: string;
  force: Force | "unspecified";
}

export type SelectedPaths = Map<FrrSubsetDefinition, Set<CertificationPath>>;

export function collectProfile(
  document: RulesDocument,
  type: CertificationType,
  className: ClassName,
  used?: SelectedPaths,
): ProfileRule[] {
  const classKey = className.toLowerCase() as ClassKey;
  const seen = new Set<string>();
  const results: ProfileRule[] = [];
  visitRequirements(document, ({ id, location, requirement }) => {
    if (seen.has(id))
      throw new Error(`Duplicate rule ID ${id} at ${location}.`);
    seen.add(id);
    if (!requirement.affects.includes("Providers")) return;
    const scope = getRuleScope(document, location);
    if (scope.type && scope.type !== type) return;
    if (!scope.subsets.length)
      throw new Error(`Unresolved subset declaration for ${location}.`);
    let selected = false;
    for (const entry of scope.subsets) {
      if (entry.applicability.stakeholder !== "Providers") continue;
      for (const { path, classes } of resolveSubsetProfiles(
        requirement,
        entry,
        type,
      )) {
        if (!classes.includes(className)) continue;
        selected = true;
        if (used) {
          const paths = used.get(entry) ?? new Set<CertificationPath>();
          paths.add(path);
          used.set(entry, paths);
        }
      }
    }
    if (!selected) return;
    const force =
      resolveClassContent(requirement, classKey).force ?? "unspecified";
    results.push({
      id,
      name: requirement.name,
      force,
    });
  });
  return results;
}
