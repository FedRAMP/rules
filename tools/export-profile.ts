import { resolveClassContent } from "./src/class-content";
import { collectControlMetadataIssues } from "./src/control-metadata";
import { collectProfile } from "./src/reports/profile";
import { loadRulesDocument } from "./src/rules";
import { validateSchema } from "./src/schema-validation";
import type {
  CertificationType,
  ClassName,
  ContentClassKey,
  DatasetMeta,
  FrrSubsetDefinition,
  RulesDocument,
} from "./src/types";

const usage = "Usage: bun export-profile.ts <definitions | 20x A-C | rev5 B-D>";

function scopedSubsets(
  subsets: Record<string, FrrSubsetDefinition> | undefined,
  selected: Set<string>,
  type: CertificationType,
  className: ClassName,
) {
  if (!subsets) return {};
  return {
    subsets: Object.fromEntries(
      Object.entries(subsets)
        .filter(([id]) => selected.has(id))
        .map(([id, subset]) => [
          id,
          {
            ...subset,
            applicability: {
              ...subset.applicability,
              types: [type],
              classes: [className],
            },
          },
        ]),
    ),
  };
}

function providerRules(
  document: RulesDocument,
  type: CertificationType,
  key: ContentClassKey,
) {
  const className = key.toUpperCase() as ClassName;
  const ids = new Set(
    collectProfile(document, type, className).map((rule) => rule.id),
  );
  const framework = type === "Rev5" ? "rev5" : "20x";
  const result = [];
  for (const [id, ruleset] of Object.entries(document.FRR)) {
    const data: typeof ruleset.data = {};
    const selected = new Set<string>();
    for (const scope of ["all", framework] as const) {
      for (const [subset, rules] of Object.entries(ruleset.data[scope] ?? {})) {
        for (const [ruleId, rule] of Object.entries(rules)) {
          if (!ids.has(ruleId)) continue;
          const bucket = (data[scope] ??= {});
          (bucket[subset] ??= {})[ruleId] = resolveClassContent(rule, key);
          selected.add(subset);
        }
      }
    }
    if (!selected.size) continue;
    const { "20x": twentyX, rev5, ...common } = ruleset.info;
    const specific = type === "Rev5" ? rev5 : twentyX;
    const info = {
      ...common,
      ...scopedSubsets(common.subsets, selected, type, className),
      ...(specific && {
        [framework]: {
          ...specific,
          ...scopedSubsets(specific.subsets, selected, type, className),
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
  const [type, key] = args.map((value) => value.toLowerCase());
  if (type === "definitions" && args.length === 1) {
    const { info, FRD } = loadValidatedRules();
    return { info: generatedMetadata(info, {}), FRD };
  }
  if (
    args.length !== 2 ||
    (type !== "20x" && type !== "rev5") ||
    (key !== "a" && key !== "b" && key !== "c" && key !== "d") ||
    (type === "rev5" && key === "a") ||
    (type === "20x" && key === "d")
  )
    throw new Error(usage);

  const document = loadValidatedRules();
  if (!document.info.meta.profiles[type]?.includes(key))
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
  if (type === "rev5" && key !== "a")
    return { info, FRR, CTL: profileControls(document, key) };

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
  return { info, FRR, KSI };
}

try {
  console.log(JSON.stringify(exportProfile(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
