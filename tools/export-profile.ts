import { resolveClassContent } from "./rules/class-content";
import { collectControlMetadataIssues } from "./rules/control-metadata";
import { enrich } from "./rules/enrichment";
import { collectProfile, type SelectedPaths } from "./rules/profile";
import { loadRulesDocument } from "./rules/load";
import { validateSchema } from "./rules/schema-validation";
import type {
  CertificationPath,
  ClassName,
  ContentClassKey,
  DatasetMeta,
  FrrSubsetDefinition,
  RulesDocument,
} from "./rules/types";

const usage =
  "Usage: bun export-profile.ts <definitions | (20x A-C | rev5 B-D) [--enriched] | consolidated --enriched>";

function scopedSubsets(
  subsets: Record<string, FrrSubsetDefinition> | undefined,
  selected: SelectedPaths,
  ids: ReadonlySet<string>,
  type: "20x" | "Rev5",
  className: ClassName,
) {
  if (!subsets) return {};
  const scoped: Record<string, FrrSubsetDefinition> = {};
  for (const [id, subset] of Object.entries(subsets)) {
    const selectedPaths = selected.get(subset);
    if (!selectedPaths) continue;
    const { stakeholder, profiles } = subset.applicability;
    // A later rule can add a path. Keep the declaration's order.
    const declared = Object.keys(profiles[type]!) as CertificationPath[];
    const paths = declared.filter((path) => selectedPaths.has(path));
    const narrowed = Object.fromEntries(paths.map((path) => [path, [className]]));
    scoped[id] = {
      ...subset,
      applicability: {
        stakeholder,
        profiles: { [type]: narrowed },
      },
      display_order: subset.display_order.filter((rule) => ids.has(rule)),
    };
  }
  return { subsets: scoped };
}

function providerRules(
  document: RulesDocument,
  type: "20x" | "Rev5",
  key: ContentClassKey,
) {
  const className = key.toUpperCase() as ClassName;
  const selected: SelectedPaths = new Map();
  const ids = new Set(
    collectProfile(document, type, className, selected).map((rule) => rule.id),
  );
  const framework = type === "Rev5" ? "rev5" : "20x";
  const result = [];
  for (const [id, ruleset] of Object.entries(document.FRR)) {
    const data: typeof ruleset.data = {};
    for (const scope of ["all", framework] as const) {
      for (const [subset, rules] of Object.entries(ruleset.data[scope] ?? {})) {
        for (const [ruleId, rule] of Object.entries(rules)) {
          if (!ids.has(ruleId)) continue;
          const bucket = (data[scope] ??= {});
          (bucket[subset] ??= {})[ruleId] = resolveClassContent(rule, key);
        }
      }
    }
    if (!Object.keys(data).length) continue;
    const { "20x": twentyX, rev5, "A-130": pilot, ...common } = ruleset.info;
    const specific = type === "Rev5" ? rev5 : twentyX;
    const info = {
      ...common,
      ...scopedSubsets(common.subsets, selected, ids, type, className),
      ...(specific && {
        [framework]: {
          ...specific,
          ...scopedSubsets(specific.subsets, selected, ids, type, className),
        },
      }),
    };
    result.push([id, { info, data }]);
  }
  return Object.fromEntries(result);
}

function profileControls(
  document: RulesDocument,
  key: Exclude<ContentClassKey, "a">,
) {
  const families = [];
  for (const [family, controls] of Object.entries(document.CTL ?? {})) {
    const entries = Object.entries(controls)
      .filter(([, control]) => control.varies_by_class[key].force === "MUST")
      .map(([id, control]) => [
        id,
        {
          ...control,
          varies_by_class: { [key]: control.varies_by_class[key] },
          assess_yearly_by_class: {
            [key]: control.assess_yearly_by_class[key],
          },
        },
      ]);
    if (entries.length) families.push([family, Object.fromEntries(entries)]);
  }
  return Object.fromEntries(families);
}

function loadValidatedRules() {
  const document = loadRulesDocument();
  const validation = validateSchema(document);
  if (!validation.valid)
    throw new Error(validation.humanReadableErrors.join("\n"));
  const issues = collectControlMetadataIssues(document);
  if (issues.length)
    throw new Error(
      issues.map((issue) => issue.location + ": " + issue.message).join("\n"),
    );
  return document;
}

function generatedMetadata(
  info: RulesDocument["info"],
  profiles: DatasetMeta["profiles"],
) {
  const { default_artifacts, ...metadata } = info;
  metadata.meta = {
    ...metadata.meta,
    generated: true,
    source: "tools/export-profile.ts",
    profiles,
  };
  return metadata;
}

function exportProfile(args: string[]) {
  const options = args.map((value) => value.toLowerCase());
  const flag = options.indexOf("--enriched");
  const enriched = flag !== -1;
  if (enriched) options.splice(flag, 1);
  const [type, key] = options;
  if (type === "definitions" && options.length === 1 && !enriched) {
    const { info, FRD } = loadValidatedRules();
    return { info: generatedMetadata(info, {}), FRD };
  }
  if (type === "consolidated" && options.length === 1 && enriched) {
    const document = loadValidatedRules();
    const { info } = document;
    return enrich(document, {
      ...document,
      info: { ...info, ...generatedMetadata(info, info.meta.profiles) },
    });
  }
  if (
    options.length !== 2 ||
    (type !== "20x" && type !== "rev5") ||
    (key !== "a" && key !== "b" && key !== "c" && key !== "d") ||
    (type === "rev5" && key === "a") ||
    (type === "20x" && key === "d")
  )
    throw new Error(usage);

  const document = loadValidatedRules();
  if (!document.info.meta.profiles[type]?.some((value) => value.toLowerCase() === key))
    throw new Error(
      `The source does not contain a ${type} Class ${key.toUpperCase()} profile.`,
    );
  const { default_artifacts } = document.info;
  const info = {
    ...generatedMetadata(document.info, { [type]: [key] }),
    ...(default_artifacts && {
      default_artifacts:
        type === "20x" ? default_artifacts : { FRR: default_artifacts.FRR },
    }),
  };
  const FRR = providerRules(document, type === "rev5" ? "Rev5" : "20x", key);
  if (type === "rev5" && key !== "a") {
    const profile = { info, FRR, CTL: profileControls(document, key) };
    return enriched ? enrich(document, profile) : profile;
  }

  const KSI = Object.fromEntries(
    Object.entries(document.KSI).map(([id, theme]) => [
      id,
      {
        ...theme,
        indicators: Object.fromEntries(
          Object.entries(theme.indicators).map(([indicatorId, indicator]) => [
            indicatorId,
            resolveClassContent(indicator, key),
          ]),
        ),
      },
    ]),
  );
  const profile = { info, FRR, KSI };
  return enriched ? enrich(document, profile) : profile;
}

try {
  console.log(JSON.stringify(exportProfile(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
