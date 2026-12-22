import type { RecordCheck } from "../fedramp/records";
import type { Diagnostic } from "../core/types";

export const placement: RecordCheck = ({ source, ids, metadata, rules, indicators, controls }) => {
  const findings: Diagnostic[] = [];
  for (const { field, pointer, actual, expected } of metadata) {
    if (actual !== expected)
      findings.push({
        code: "container-identity",
        severity: "error",
        at: source.at(pointer),
        expected,
        actual,
        message: `${field} disagrees with the containing key.`,
        correction: `Check the container and set ${field} to ${expected} if the key is correct.`,
      });
  }
  for (const {
    id: recordId,
    group: { process, subset },
    pointer,
  } of rules) {
    const [left, middle, last, extra] = recordId.split("-");
    if (!left || !middle || !last || extra !== undefined) continue;
    if (left === process && middle === subset) continue;
    const target = `${process}-${subset}-${last}`;
    const occupied = ids.get(target);
    findings.push({
      code: occupied ? "occupied-target" : "misplaced-rule",
      severity: "error",
      at: source.at(pointer, true),
      recordId,
      ...(occupied ? { related: occupied } : {}),
      expected: { process, subset },
      actual: { process: left, subset: middle },
      message: `${recordId} disagrees with its containing process or subset.`,
      correction: occupied
        ? `${target} is occupied. Review both records before moving this rule or choosing an unused ID.`
        : `Move the rule to the intended group or correct its ID to match process ${process} and subset ${subset}.`,
    });
  }
  for (const { id, pointer, theme } of indicators) {
    const [prefix, segment, suffix, extra] = id.split("-");
    if (prefix === "KSI" && segment === theme) continue;
    const target = `KSI-${theme}-${suffix}`;
    const occupied = suffix && extra === undefined ? ids.get(target) : undefined;
    findings.push({
      ...(occupied ? { related: occupied } : {}),
      code: occupied ? "occupied-target" : "misplaced-indicator",
      severity: "error",
      recordId: id,
      at: source.at(pointer, true),
      actual: id,
      expected: `KSI-${theme}-`,
      message: "The indicator prefix or theme disagrees with its container.",
      correction: occupied
        ? `${target} is occupied. Review both records before correcting the theme or ID.`
        : "Check the theme and move the indicator or correct its ID.",
    });
  }
  for (const { id, pointer, family } of controls) {
    if (id.split("-")[0] === family) continue;
    findings.push({
      code: "misplaced-control",
      severity: "error",
      recordId: id,
      at: source.at(pointer, true),
      actual: id,
      expected: family,
      message: "The control is stored under a different family.",
      correction: "Check the family and move the control or correct its ID.",
    });
  }
  return findings;
};
