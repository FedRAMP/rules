import { child, object } from "../core/json";
import type { Diagnostic, Location } from "../core/types";
import { entries, fields, type RecordCheck } from "../fedramp/records";

// 13A–I. These two local Rev5 lists are authoritative for B–D.
// Membership is always read from the input. There is no pilot fallback.
const baseline = "FRC-CSF-BSL",
  annual = "IVV-CSF-AIA";
const classes = ["b", "c", "d"] as const;
type List = { at: Location; members: Map<string, Location>; incomplete: Set<string> };

export function controls(schema: unknown): RecordCheck {
  const pattern = fields(fields(fields(schema).$defs).rev5_control_id).pattern;
  if (typeof pattern !== "string") throw new Error("Expected the Rev5 list ID pattern.");
  const valid = new RegExp(pattern, "u");
  const ctl = fields(fields(fields(schema).properties).CTL);
  const keyPattern = fields(fields(ctl.additionalProperties).propertyNames).pattern;
  const validKey = typeof keyPattern === "string" ? new RegExp(keyPattern, "u") : undefined;
  return ({ source, controls, rules }) => {
    const issues: Diagnostic[] = [];
    const references = new Map<string, Location[]>();
    if (!object(source.value)) return [];
    const root = source.value;
    const hasControls = object(root.CTL) && controls.length > 0;
    if (
      !hasControls &&
      (root.CTL === undefined || (object(root.CTL) && Object.values(root.CTL).every(object)))
    )
      issues.push({
        at: source.at(root.CTL === undefined ? "" : "/CTL"),
        code: "missing-controls",
        severity: "error",
        actual: root.CTL === undefined ? "missing" : "empty",
        expected: "CTL",
        message: "Consolidated data requires Rev5 controls.",
        correction: "Supply the CTL families and control records.",
      });

    function lists(id: string) {
      const [process, subset] = id.split("-");
      const path = `/FRR/${process}/data/rev5/${subset}/${id}`;
      const rule = rules.find((r) => r.pointer === path);
      const result = new Map<string, List>();
      function missing(expected: string, code: string) {
        // A type error at an existing ancestor does not mean every child
        // is missing. Ajv reports the malformed object once.
        let value: unknown = root;
        let pointer = "";
        for (const segment of expected.split("/").slice(1)) {
          if (!object(value)) return;
          if (!Object.hasOwn(value, segment)) break;
          value = value[segment];
          pointer = child(pointer, segment);
        }
        issues.push({
          at: source.at(pointer),
          code,
          severity: "error",
          recordId: id,
          actual: "missing",
          expected,
          message: `The required Rev5 source ${expected} is missing.`,
          correction: "Restore the local source and its class lists to verify control metadata.",
        });
      }
      if (!rule) {
        missing(path, "missing-control-source");
        return result;
      }
      if (!rule.isObject) return result;
      for (const cls of classes) {
        const variant = rule.variants.find((v) => v.id === cls);
        const list = variant?.fields.rev5_controls_list;
        const pointer = path + "/varies_by_class/" + cls + "/rev5_controls_list";
        if (list === undefined) {
          missing(pointer, "missing-control-list");
          continue;
        }
        // Malformed members belong to the schema. Positive membership is
        // still knowable, but absence from a broken list is inconclusive.
        if (!object(list) || !Object.keys(list).length) continue;
        const index: List = { at: source.at(pointer), members: new Map(), incomplete: new Set() };
        result.set(cls, index);
        for (const [family, values] of Object.entries(list)) {
          if (!Array.isArray(values) || !values.length) {
            index.incomplete.add(family);
            continue;
          }
          for (const [i, value] of values.entries()) {
            if (typeof value !== "string" || !valid.test(value)) {
              index.incomplete.add(family);
              continue;
            }
            const key = value.replace(/ \((\d+)\)$/, "-$1");
            const at = source.at(child(child(pointer, family), i));
            const sites = references.get(key) ?? [];
            sites.push(at);
            references.set(key, sites);
            const expected = key.split("-")[0]!;
            if (expected !== family)
              issues.push({
                at,
                code: "list-family",
                severity: "error",
                expected,
                actual: family,
                message: `${id} Class ${cls.toUpperCase()} lists ${value} under the wrong family.`,
                correction: `File this entry under ${expected} or correct the ID.`,
              });
            // Ajv owns exact duplicates inside the same family (13F).
            index.members.set(key, at);
          }
        }
      }
      return result;
    }
    const required = lists(baseline),
      yearly = lists(annual);
    for (const [cls, list] of yearly) {
      const base = required.get(cls);
      if (!base) continue;
      for (const [key, at] of list.members)
        if (!base.members.has(key) && !base.incomplete.has(key.split("-")[0]!))
          issues.push({
            at,
            related: [base.at],
            code: "annual-outside-baseline",
            severity: "error",
            expected: baseline,
            actual: key,
            message: `${annual} lists ${key} outside the Class ${cls.toUpperCase()} baseline.`,
            correction: "Reconcile the annual assessment list with the same class’s baseline.",
          });
    }
    if (!hasControls) return issues;
    for (const item of controls) {
      references.delete(item.id);
      if (validKey && !validKey.test(item.id)) continue;
      const family = item.id.split("-")[0]!;
      for (const cls of classes) {
        const variant = fields(fields(item.fields.varies_by_class)[cls]);
        const flag = fields(item.fields.assess_yearly_by_class)[cls];
        function compare(
          list: List | undefined,
          sourceId: string,
          value: unknown,
          pointer: string,
        ) {
          const member = list?.members.get(item.id);
          if (!list || (list.incomplete.has(family) && !member)) return;
          const force = sourceId === baseline;
          const expected = force ? (member ? "MUST" : "MAY") : !!member;
          if (
            value === expected ||
            (force ? value !== "MUST" && value !== "MAY" : typeof value !== "boolean")
          )
            return;
          issues.push({
            at: source.at(item.pointer + pointer),
            related: [member ?? list.at],
            code: force ? "control-force" : "annual-flag",
            severity: "error",
            expected,
            actual: value,
            message: `${item.id} ${member ? "is" : "is not"} listed in ${sourceId} for Class ${cls.toUpperCase()}.`,
            correction: `Reconcile this ${force ? "force" : "annual flag"} with ${sourceId}.`,
          });
        }
        compare(required.get(cls), baseline, variant.force, `/varies_by_class/${cls}/force`);
        compare(yearly.get(cls), annual, flag, `/assess_yearly_by_class/${cls}`);
      }
    }
    for (const [key, sites] of references) {
      const family = fields(root.CTL)[key.split("-")[0]!];
      if (family !== undefined && !object(family)) continue;
      issues.push({
        at: source.at("/CTL"),
        related: sites,
        recordId: key,
        code: "missing-control",
        severity: "error",
        actual: "missing",
        expected: `/CTL/${key.split("-")[0]}/${key}`,
        message: `The Rev5 lists cite missing control ${key}.`,
        correction: "Supply the control and its class metadata or correct all listed citations.",
      });
    }
    return issues;
  };
}

// NIST SP 800-53 Rev. 5, Table 1. References may extend beyond local CTL coverage.
const families = new Set("ac at au ca cm cp ia ir ma mp pe pl pm ps pt ra sa sc si sr".split(" "));

export const controlReferences: RecordCheck = ({ source, rules, indicators, controls }) => {
  const issues: Diagnostic[] = [];
  for (const record of [...rules, ...indicators]) {
    const list = record.fields.controls;
    if (!Array.isArray(list)) continue;
    for (const [i, id] of list.entries()) {
      if (typeof id !== "string") continue;
      const match = /^([a-z]{2})-(\d+)(?:\.(\d+))?$/.exec(id);
      if (!match) continue; // structural pattern is enforced by the schema
      if (families.has(match[1]!) && !match[2]!.startsWith("0") && !match[3]?.startsWith("0"))
        continue;
      issues.push({
        code: "invalid-control-reference",
        severity: "error",
        at: source.at(record.pointer + "/controls/" + i),
        actual: id,
        expected: "NIST family and unpadded positive numbers",
        message: record.id + " uses an invalid control reference.",
        correction: "Check the family, control and enhancement numbers, for example ac-2.1.",
      });
    }
  }
  for (const control of controls) {
    const variants = entries(control.fields.varies_by_class, control.pointer + "/varies_by_class");
    for (const item of [control, ...variants]) {
      const list = item.fields.parameters;
      if (!Array.isArray(list)) continue;
      const seen = new Map<string, Location>();
      for (const [i, parameter] of list.entries()) {
        const id = fields(parameter).parameterId;
        if (typeof id !== "string") continue;
        const at = source.at(item.pointer + "/parameters/" + i + "/parameterId");
        const first = seen.get(id);
        if (!first) seen.set(id, at);
        else
          issues.push({
            code: "duplicate-parameter",
            severity: "error",
            at,
            related: [first],
            expected: "one occurrence per parameters array",
            actual: id,
            message: control.id + " repeats a parameterId.",
            correction: "Review the values and keep one entry for this parameter in this array.",
          });
      }
    }
  }
  return issues;
};
