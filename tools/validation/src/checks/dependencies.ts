import { object } from "../core/json";
import { compileTarget } from "../core/schema";
import type { Diagnostic } from "../core/types";
import { contentFor } from "../fedramp/content";
import type { RecordCheck } from "../fedramp/records";

// The root validator owns stored field types. The effective target adds
// cross-field constraints that can only be checked after inheritance.
export function dependencies(schema: unknown, onCompile: () => void): RecordCheck {
  if (!object(schema) || !object(schema.$defs) || !object(schema.$defs.effective_rule_content))
    throw new Error("The schema must define $defs.effective_rule_content.");
  const target = schema.$defs.effective_rule_content;
  const amounts = Object.keys(target.dependentRequired ?? {});
  const keys = [...new Set([...amounts, ...Object.keys(target.dependentSchemas ?? {})])];
  const validate = compileTarget(
    { $defs: schema.$defs, $ref: "#/$defs/effective_rule_content" },
    onCompile,
  );
  return ({ source, rules, indicators }) => {
    const issues: Diagnostic[] = [];
    for (const record of [...rules, ...indicators]) {
      if (!record.isObject) continue;
      const { classes, common, variants, forClass } = contentFor(record);
      // An incomplete common pattern can be completed by every applicable
      // variant. Check it alone only where it is actually inherited unchanged.
      const views = new Set(classes.map(forClass));
      if (!classes.length) views.add(common);
      for (const variant of variants) {
        if (keys.some((key) => variant.origin(key)?.startsWith(variant.pointer + "/")))
          views.add(variant);
      }
      const seen = new Set<string>();
      const defects = new Map<string, { issue: Diagnostic; paths: Set<string> }>();
      for (const view of views) {
        const present = keys.filter((key) => view.origin(key) !== undefined);
        if (!present.length) continue;
        const paths = present.map((key) => view.origin(key)!);
        const identity = JSON.stringify(paths);
        if (seen.has(identity)) continue;
        seen.add(identity);
        if (validate(view.fields)) continue;
        const errors = (validate.errors ?? []).filter(
          (error) =>
            error.instancePath === "" &&
            (error.keyword === "dependentRequired" || error.keyword === "oneOf"),
        );
        if (!errors.length) continue;
        // A different unit doesn't move a common unpaired bound. Use the
        // source of the triggering amounts, or the lone unit if none exist.
        const triggers = errors
          .filter((e) => e.keyword === "dependentRequired")
          .map((e) => String(e.params.property));
        const supplied = present.filter((k) => amounts.includes(k));
        const causes = triggers.length
          ? [...new Set(triggers)]
          : supplied.length
            ? supplied
            : present;
        const origins = causes.map((key) => view.origin(key)!);
        const key = JSON.stringify([
          origins,
          errors.map((e) => [e.keyword, e.params.missingProperty]),
        ]);
        const prior = defects.get(key);
        if (prior) {
          for (const path of paths) prior.paths.add(path);
          continue;
        }
        const primary = origins.find((path) => path.startsWith(view.pointer + "/")) ?? origins[0]!;
        const missing = [
          ...new Set(
            errors
              .filter((e) => e.keyword === "dependentRequired")
              .map((e) => String(e.params.missingProperty)),
          ),
        ];
        defects.set(key, {
          paths: new Set(paths),
          issue: {
            code: "content-dependency",
            severity: "error",
            recordId: record.id,
            at: source.at(primary),
            actual: Object.fromEntries(causes.map((key) => [key, view.fields[key]])),
            expected: missing.length ? missing : "one amount or both range bounds",
            message: missing.length
              ? `${record.id} lacks ${missing.join(" and ")} after inheritance.`
              : `${record.id} has an incomplete or conflicting effective timeframe.`,
            correction:
              "Supply a unit and either one amount or both range bounds after inheritance.",
          },
        });
      }
      for (const { issue, paths } of defects.values()) {
        paths.delete(issue.at.pointer);
        issue.related = [...paths].map((path) => source.at(path));
        issues.push(issue);
      }
    }
    return issues;
  };
}
