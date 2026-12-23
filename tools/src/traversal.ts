import type { KsiIndicator, Requirement, RulesDocument } from "./types";

interface RequirementVisit {
  id: string;
  location: string;
  requirement: Requirement;
}

interface IndicatorVisit {
  location: string;
  indicator: KsiIndicator;
}

export function visitRequirements(
  document: RulesDocument,
  visitor: (visit: RequirementVisit) => void,
): void {
  for (const [sectionKey, section] of Object.entries(document.FRR ?? {})) {
    for (const [scopeKey, bucket] of Object.entries(section.data ?? {})) {
      for (const [parentKey, requirements] of Object.entries(bucket ?? {})) {
        for (const [id, requirement] of Object.entries(requirements ?? {})) {
          visitor({
            id,
            location: `FRR.${sectionKey}.data.${scopeKey}.${parentKey}.${id}`,
            requirement,
          });
        }
      }
    }
  }
}

export function visitIndicators(
  document: RulesDocument,
  visitor: (visit: IndicatorVisit) => void,
): void {
  for (const [themeKey, theme] of Object.entries(document.KSI ?? {})) {
    for (const [id, indicator] of Object.entries(theme.indicators ?? {})) {
      visitor({
        location: `KSI.${themeKey}.indicators.${id}`,
        indicator,
      });
    }
  }
}
