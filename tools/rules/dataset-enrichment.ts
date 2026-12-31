import { getApplicableClasses, getRuleScope, resolveClassContent } from "./class-content";
import { rev5Classes } from "./control-metadata";
import { visitIndicators, visitRequirements } from "./traversal";
import type {
  ClassKey,
  ControlData,
  Force,
  KsiIndicator,
  Requirement,
  RulesDocument,
} from "./types";

// Provider exports keep just one class on each control.
type ProjectedControl = {
  varies_by_class: Partial<ControlData["varies_by_class"]>;
  assess_yearly_by_class: Partial<ControlData["assess_yearly_by_class"]>;
};
export type Projection = Pick<RulesDocument, "FRR"> &
  Partial<Pick<RulesDocument, "FRD" | "KSI">> & {
    info: Pick<RulesDocument["info"], "meta">;
    CTL?: Record<string, Record<string, ProjectedControl>>;
  };

type Forces = { force?: Force; force_by_class?: Record<string, Force> };
type IndexEntry = Forces & {
  kind: "FRD" | "FRR" | "KSI" | "CTL";
  name: string;
  path: string;
  category?: string;
  alts?: string[];
  ruleset?: string;
  subset?: string;
  theme?: string;
  family?: string;
  controls?: string[];
};
type Counts = { total: number } & Partial<
  Record<Force | "varies_by_class" | "unspecified", number>
>;

function forces(values: Record<string, Force>): Forces {
  const distinct = new Set(Object.values(values));
  if (!distinct.size) return {};
  return distinct.size === 1 ? { force: Object.values(values)[0] } : { force_by_class: values };
}

function effectiveForce(entry: Requirement | KsiIndicator, classes: Iterable<string>): Forces {
  if (!entry.varies_by_class) return entry.force ? { force: entry.force } : {};
  const values: Record<string, Force> = {};
  for (const name of classes) {
    const key = name.toLowerCase() as ClassKey;
    const force = resolveClassContent(entry, key).force;
    if (force) values[key] = force;
  }
  // Some responsibilities (e.g. for assessors) have no certification classes.
  if (!Object.keys(values).length && entry.force) return { force: entry.force };
  return forces(values);
}

function count(counts: Counts, entry: Forces) {
  const key = entry.force ?? (entry.force_by_class ? "varies_by_class" : "unspecified");
  counts.total++;
  counts[key] = (counts[key] ?? 0) + 1;
}

// OSCAL ac-17.3 and CTL AC-17-03 refer to the same enhancement. Keep every
// numeric component separate, including when a mapping has no CTL record.
function unpad(n: string) {
  return n.replace(/^0+(?=\d)/, "");
}

function controlId(oscal: string) {
  const numbers = oscal
    .slice(3)
    .split(".")
    .map((n) => unpad(n).padStart(2, "0"));
  return oscal.slice(0, 2).toUpperCase() + "-" + numbers.join("-");
}

function oscalId(id: string) {
  const numbers = id.slice(3).split("-").map(unpad);
  return id.slice(0, 2).toLowerCase() + "-" + numbers.join(".");
}

function mappedControls(entry: Requirement | KsiIndicator) {
  return entry.controls?.length
    ? { controls: [...new Set(entry.controls.map(controlId))].sort() }
    : {};
}

function crosswalk(document: Projection, index: Record<string, IndexEntry>) {
  const links = new Map<string, { rules?: string[]; indicators?: string[] }>();
  for (const [id, item] of Object.entries(index)) {
    if (item.kind === "CTL" && !links.has(id)) links.set(id, {});
    for (const target of item.controls ?? []) {
      const link = links.get(target) ?? {};
      const field = item.kind === "FRR" ? "rules" : "indicators";
      (link[field] ??= []).push(id);
      links.set(target, link);
    }
  }

  // CTL has already been checked against FRC-CSF-BSL and IVV-CSF-AIA. A
  // provider projection retains only the selected baseline's CTL records.
  const consolidated = document.FRD !== undefined;
  const keys = document.CTL
    ? rev5Classes.filter((key) => consolidated || document.info.meta.profiles.rev5?.includes(key))
    : [];
  const totals = Object.fromEntries(keys.map((key) => [key, { baseline: 0, assess_yearly: 0 }]));
  function scope<T>(values: Record<string, T>) {
    if (!keys.length) return {};
    return consolidated ? { by_class: values } : values[keys[0]!]!;
  }
  const mappings = [...links.keys()].sort().map((id) => {
    const control = document.CTL?.[id.slice(0, 2)]?.[id];
    const flags = Object.fromEntries(
      keys.map((key) => {
        const baseline = control?.varies_by_class[key]?.force === "MUST";
        const assess_yearly = control?.assess_yearly_by_class[key] === true;
        if (baseline) totals[key]!.baseline++;
        if (assess_yearly) totals[key]!.assess_yearly++;
        return [key, { baseline, assess_yearly }];
      }),
    );
    return [id, { oscal_id: oscalId(id), ...links.get(id), ...scope(flags) }] as const;
  });
  return {
    controls: {
      total: Object.values(index).filter((item) => item.kind === "CTL").length,
      ...scope(totals),
    },
    control_mappings: Object.fromEntries(mappings),
  };
}

export function datasetEnrichment(document: Projection) {
  const entries = new Map<string, IndexEntry>();
  function add(id: string, item: IndexEntry) {
    if (entries.has(id)) throw new Error("Duplicate record ID " + id + " at " + item.path);
    entries.set(id, item);
  }
  const schemas = new Set<string>();
  const rules: Counts = { total: 0 };
  const indicators: Counts = { total: 0 };
  const by_ruleset: Record<string, Counts> = {};
  const by_theme: Record<string, Counts> = {};
  for (const id of Object.keys(document.FRR)) by_ruleset[id] = { total: 0 };
  for (const id of Object.keys(document.KSI ?? {})) by_theme[id] = { total: 0 };
  let definitions = 0,
    rules_with_artifacts = 0,
    rules_with_notifications = 0,
    rules_with_schemas = 0;

  for (const [bucket, group] of Object.entries(document.FRD?.data ?? {})) {
    for (const [id, definition] of Object.entries(group)) {
      definitions++;
      add(id, {
        kind: "FRD",
        name: definition.term,
        path: "/FRD/data/" + bucket + "/" + id,
        ...(definition.tag && { category: definition.tag }),
        ...(definition.alts.length && { alts: definition.alts }),
      });
    }
  }
  visitRequirements(document, ({ id, requirement, location }) => {
    const [, ruleset, , , subset] = location.split(".");
    const category = document.FRR[ruleset!]!.info.tag;
    const classes = getApplicableClasses(requirement, getRuleScope(document, location));
    const force = effectiveForce(requirement, classes);
    add(id, {
      kind: "FRR",
      name: requirement.name,
      path: "/" + location.replaceAll(".", "/"),
      ruleset,
      subset,
      ...(category && { category }),
      ...force,
      ...mappedControls(requirement),
    });
    count(rules, force);
    count(by_ruleset[ruleset!]!, force);
    const parts = [requirement, ...Object.values(requirement.varies_by_class ?? {})];
    if (parts.some((part) => Object.values(part.artifacts ?? {}).some((list) => list.length)))
      rules_with_artifacts++;
    if (requirement.notification?.length) rules_with_notifications++;
    if (parts.some((part) => part.schema)) rules_with_schemas++;
    for (const part of parts) if (part.schema) schemas.add(part.schema.url);
  });
  visitIndicators(document, ({ id, indicator, location }) => {
    const theme = location.split(".")[1]!;
    const force = effectiveForce(indicator, ["a", "b", "c", "d"]);
    add(id, {
      kind: "KSI",
      name: indicator.name,
      path: "/" + location.replaceAll(".", "/"),
      theme,
      ...force,
      ...mappedControls(indicator),
    });
    count(indicators, force);
    count(by_theme[theme]!, force);
  });
  for (const [family, group] of Object.entries(document.CTL ?? {})) {
    for (const [id, control] of Object.entries(group)) {
      const values = Object.entries(control.varies_by_class).map(([key, value]) => [
        key,
        value.force,
      ]);
      add(id, {
        kind: "CTL",
        name: id.replace(/^([A-Z]{2}-\d+)-(\d+)$/, "$1 ($2)"),
        path: "/CTL/" + family + "/" + id,
        family,
        ...forces(Object.fromEntries(values)),
      });
    }
  }
  // Sorted index traversal also orders every reverse list by record ID.
  const index = Object.fromEntries(
    [...entries.keys()].sort().map((id) => [id, entries.get(id)!] as const),
  );
  const { controls, control_mappings } = crosswalk(document, index);
  return {
    summary: {
      definitions,
      rulesets: Object.keys(by_ruleset).length,
      rules,
      themes: Object.keys(by_theme).length,
      indicators,
      controls,
      rules_with_artifacts,
      rules_with_notifications,
      rules_with_schemas,
      distinct_schemas: schemas.size,
      by_ruleset,
      by_theme,
    },
    index,
    control_mappings,
  };
}
