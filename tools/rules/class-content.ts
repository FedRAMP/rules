import type {
  ClassContent,
  ClassKey,
  ClassName,
  CertificationPath,
  CertificationType,
  FrrSubsetDefinition,
  Requirement,
  RulesDocument,
} from "./types";

/** Each supplied field replaces its entire inherited value, including objects. */
export function resolveClassContent<
  T extends ClassContent & {
    varies_by_class?: Partial<Record<ClassKey, ClassContent>>;
  },
>(
  entry: T,
  classKey: ClassKey,
): Omit<T, "varies_by_class" | keyof ClassContent> & ClassContent {
  const { varies_by_class, ...common } = entry;
  const variant = varies_by_class?.[classKey];
  const resolved = { ...common, ...variant };
  // Applicability is a selector, never part of effective rule content.
  Reflect.deleteProperty(resolved, "applicable");
  return resolved as Omit<T, "varies_by_class" | keyof ClassContent> &
    ClassContent;
}

export function getRuleScope(
  document: Pick<RulesDocument, "FRR">,
  location: string,
) {
  const [, sectionKey, , bucket, subsetKey] = location.split(".");
  const info = document.FRR[sectionKey!]!.info;
  const scope =
    bucket === "rev5" || bucket === "20x" || bucket === "A-130"
      ? bucket
      : undefined;
  const type: CertificationType | undefined = scope === "rev5" ? "Rev5" : scope;
  const subsets = [
    info.subsets?.[subsetKey!],
    scope && info[scope]?.subsets?.[subsetKey!],
  ].filter((entry): entry is FrrSubsetDefinition => entry !== undefined);
  return { type, subsets };
}

// A rule can add a class only to paths the subset already declares.
const validClasses: Record<CertificationType, readonly ClassName[]> = {
  "20x": ["A", "B", "C", "D"],
  Rev5: ["B", "C", "D"],
  "A-130": ["G"],
};

export function resolveSubsetProfiles(
  requirement: Requirement,
  subset: FrrSubsetDefinition,
  type: CertificationType,
) {
  const paths: Partial<Record<CertificationPath, ClassName[]>> | undefined =
    subset.applicability.profiles[type];
  if (!paths) return [];
  return Object.entries(paths).flatMap(([path, inherited]) => {
    const classes = validClasses[type].filter((name) => {
      const key = name.toLowerCase() as ClassKey;
      return (
        requirement.varies_by_class?.[key]?.applicable ??
        inherited.includes(name)
      );
    });
    return classes.length ? [{ path: path as CertificationPath, classes }] : [];
  });
}

export function getApplicableClasses(
  requirement: Requirement,
  { type, subsets }: ReturnType<typeof getRuleScope>,
): Set<ClassName> {
  const types = type
    ? [type]
    : (Object.keys(validClasses) as CertificationType[]);
  const profiles = subsets.flatMap((subset) =>
    types.flatMap((target) =>
      resolveSubsetProfiles(requirement, subset, target),
    ),
  );
  return new Set(profiles.flatMap((profile) => profile.classes));
}
