import { isDeepStrictEqual } from "node:util";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { child, object } from "../core/json";
import { get, type Recipe, type Edit } from "./cases";
import { resource } from "./catalog";

type Derived = Recipe & { constraint: string };
export type Golden = {
  sha256: string;
  constraints: Record<string, unknown>;
  cases: Derived[];
};
const file = "schema-golden.json";
export const golden = () => resource<Golden>(file);

// Store constraints, not validator outputs. Retain object member order under
// properties because the layout check uses that order (16A).
function constraints(schema: unknown) {
  const result: Record<string, unknown> = {};
  function walk(value: unknown, path: string) {
    if (object(value)) {
      if (!Object.keys(value).length) result[path] = {};
      for (const [key, item] of Object.entries(value)) {
        const pointer = child(path, key);
        if (key === "properties" && object(item)) result[pointer] = Object.keys(item);
        if (["const", "enum", "required"].includes(key) && !path.endsWith("/properties"))
          result[pointer] = item;
        else walk(item, pointer);
      }
    } else if (Array.isArray(value) && value.length)
      value.forEach((v, i) => walk(v, child(path, i)));
    else result[path] = value;
  }
  walk(schema, "");
  return result;
}

export function derive(schema: unknown, sha256: string): Golden {
  const cases: Derived[] = [];
  const defs = "/$defs/";
  const ctl = "/properties/CTL/additionalProperties/additionalProperties";
  const app = defs + "frr_subset_applicability";
  const rule = defs + "frr_requirement";
  const ksi = defs + "ksi_indicator";
  const list = defs + "rev5_controls_list/additionalProperties";
  const notification = rule + "/properties/notification/items";
  function add(
    constraint: string,
    id: string,
    select: string,
    edit: Edit,
    code: string,
    path = edit.path,
    expected?: unknown,
  ) {
    cases.push({
      id: "schema-" + id,
      select,
      constraint,
      edit: [edit],
      expect: [
        {
          checkId: "schema.validate",
          severity: "error",
          code,
          path,
          ...(expected === undefined ? {} : { expected }),
        },
      ],
    });
  }
  const set = (path: string, value: unknown): Edit => ({ op: "set", path, value });
  const required = [
    ["", "document", ""],
    ["/properties/info", "metadata", ""],
    ["/properties/info/properties/meta", "metadata", "/meta"],
    [defs + "updated_list/items", "history", "/updated/0"],
    [rule, "rule", ""],
    [ksi, "indicator", ""],
    [defs + "frr_subset_definition", "subset", ""],
    [app, "subset", "/applicability"],
    [notification, "notification", ""],
    [ctl, "control", ""],
    [defs + "classData", "control", "/varies_by_class/b"],
    [ctl + "/properties/assess_yearly_by_class", "control", "/assess_yearly_by_class"],
    [ctl + "/properties/varies_by_class", "control", "/varies_by_class"],
  ] as const;
  const slug = (name: string) => name.replace(/[^\w]+|_/g, "-").toLowerCase();
  for (const [node, select, path] of required) {
    const constraint = node + "/required";
    const names = get(schema, constraint);
    if (Array.isArray(names))
      for (const name of names) {
        add(
          constraint,
          "required-" + select + slug(path) + "-" + slug(name),
          select,
          { op: "remove", path: child(path, name) },
          "required",
          path,
          name,
        );
      }
  }
  for (const [def, select, path] of [
    ["affected_party", "rule", "/affects/0"],
    ["certification_type", "provider", "/types/0"],
    ["notification_method", "notification", "/method"],
    ["notification_party", "notification", "/party"],
    ["force_enum", "common", "/force"],
    ["timeframe_type", "range", "/timeframe_type"],
  ] as const) {
    const constraint = defs + def + "/enum";
    const values = get(schema, constraint);
    if (!Array.isArray(values)) continue;
    let invalid = "outside vocabulary";
    while (values.includes(invalid)) invalid += "!";
    add(constraint, "enum-" + slug(def), select, set(path, invalid), "enum", path, values);
  }
  for (const [constraint, label, select, path] of [
    [defs + "frr_data_subset_name/pattern", "subset", "subset-map", "/{key}"],
    [defs + "frr_data_subset_name/pattern", "data-subset", "data-map", "/{key}"],
    [defs + "rev5_control_id/pattern", "list", "list", "/{family}/0"],
    [
      "/properties/CTL/additionalProperties/propertyNames/pattern",
      "control",
      "control-pair",
      "$key",
    ],
    [defs + "rules_version/pattern", "version", "metadata", "/version"],
  ] as const) {
    const pattern = get(schema, constraint);
    if (typeof pattern !== "string") continue;
    const matches = new RegExp(pattern, "u");
    const invalid = ["xx", "a1", "123", "A", "ABCD", "invalid!"].find((x) => !matches.test(x));
    if (!invalid) throw new Error("Review pattern generator at " + constraint);
    if (label.endsWith("subset") || label === "control") {
      const to = (label === "control" ? "/{family}/" : "/") + invalid;
      add(
        constraint,
        "pattern-" + label,
        select,
        { op: "rename", path, value: to },
        "pattern",
        to,
        { pattern },
      );
    } else
      add(constraint, "pattern-" + label, select, set(path, invalid), "pattern", path, { pattern });
  }
  for (const [key, vocabulary] of [
    ["types", "certification_type"],
    ["paths", "certification_path"],
  ]) {
    const constraint =
      defs +
      "frr_info_subsets/patternProperties/X$/allOf/1/properties/applicability/properties/" +
      key +
      "/const";
    const allowed = get(schema, constraint);
    const choices = get(schema, defs + vocabulary + "/enum");
    if (Array.isArray(allowed) && Array.isArray(choices)) {
      const other = choices.find((v) => !allowed.includes(v));
      add(
        constraint,
        "suffix-" + key,
        "x-subset",
        set("/applicability/" + key, other ? [other] : []),
        "const",
      );
    }
  }
  for (const [node, select, path] of [
    [rule, "rule", ""],
    [defs + "class_content", "indicator-force", "/varies_by_class/a"],
    [defs + "classData", "control", "/varies_by_class/b"],
  ] as const) {
    const constraint = node + "/additionalProperties";
    if (get(schema, constraint) === false) {
      const name = path ? "applicable" : "unknown_field";
      if (!get(schema, node + "/properties/" + name))
        add(
          constraint,
          "extra-" + select,
          select,
          set(path + "/" + name, true),
          "additionalProperties",
        );
    }
  }
  const classForce = ksi + "/allOf/1/anyOf";
  const branches = get(schema, classForce);
  if (
    Array.isArray(branches) &&
    get(branches, "/0/required/0") === "force" &&
    get(branches, "/1/properties/varies_by_class/properties/a/required/0") === "force"
  )
    add(
      classForce,
      "inherited-indicator-force",
      "indicator-force",
      { op: "remove", path: "/varies_by_class/a" },
      "anyOf",
      "",
    );
  const flag = ctl + "/properties/assess_yearly_by_class/properties/b/type";
  const controlForce = defs + "classData/properties/force/enum";
  const forces = get(schema, controlForce);
  if (Array.isArray(forces)) {
    let invalid = "outside vocabulary";
    while (forces.includes(invalid)) invalid += "!";
    const path = "/varies_by_class/b/force";
    add(controlForce, "control-force", "control", set(path, invalid), "enum", path, forces);
  }
  if (get(schema, flag) === "boolean")
    add(flag, "boolean", "control", set("/assess_yearly_by_class/b", 1), "type");
  const membership = defs + "frr_requirement_level/properties/applicable/type";
  if (get(schema, membership) === "boolean")
    add(
      membership,
      "membership",
      "includes-a",
      set("/varies_by_class", { a: { applicable: 1 } }),
      "type",
      "/varies_by_class/a/applicable",
    );
  const amount = defs + "positive_number/exclusiveMinimum";
  if (typeof get(schema, amount) === "number")
    add(
      amount,
      "positive",
      "range",
      set("/timeframe_num_min", get(schema, amount)),
      "exclusiveMinimum",
    );
  const audience = app + "/properties/affects/minItems";
  if (Number(get(schema, audience)) > 0)
    add(audience, "empty-audience", "subset", set("/applicability/affects", []), "minItems");
  if (get(schema, list + "/uniqueItems") === true)
    add(
      list + "/uniqueItems",
      "duplicate-control",
      "list",
      set("/{family}/{end}", "$first"),
      "uniqueItems",
      "/{family}",
    );
  for (const [node, select, path] of [
    ["/properties/info/properties/last_updated", "metadata", "/last_updated"],
    [defs + "rule_schema/properties/url", "schema-link", "/url"],
    [defs + "frd_definition/properties/reference_url", "link", "/reference_url"],
  ] as const) {
    const format = get(schema, node + "/format");
    if (format === "uri" || format === "date")
      add(
        node + "/format",
        "format-" + select,
        select,
        set(path, format === "uri" ? "not a URI" : "2027-02-29"),
        "format",
      );
  }
  return { sha256, constraints: constraints(schema), cases };
}

function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return keys
    .filter((k) => !isDeepStrictEqual(before[k], after[k]))
    .map((path) => ({
      path,
      kind: !Object.hasOwn(before, path)
        ? "added"
        : !Object.hasOwn(after, path)
          ? "removed"
          : "changed",
      before: before[path],
      after: after[path],
    }));
}
export function preview(old: Golden, next: Golden) {
  const byId = (g: Golden) => Object.fromEntries(g.cases.map((c) => [c.id, c]));
  const changes = diff(old.constraints, next.constraints);
  const recipes = diff(byId(old), byId(next));
  const affected = new Set(recipes.map((r) => r.path));
  for (const c of [...old.cases, ...next.cases])
    if (changes.some((d) => d.path === c.constraint || d.path.startsWith(c.constraint + "/")))
      affected.add(c.id);
  return {
    previous: old.sha256,
    current: next.sha256,
    changes,
    recipes,
    affected: [...affected].sort(),
  };
}

// Acceptance is a separate explicit operation. The destination is fixed
// within the package. Replace a file atomically, never follow a write link.
export function accept(next: Golden, approved: string) {
  if (!/^[a-f0-9]{64}$/.test(approved) || next.sha256 !== approved)
    throw new Error("Preview again and approve the exact schema SHA-256.");
  const path = fileURLToPath(new URL("../../" + file, import.meta.url));
  const bytes = JSON.stringify(next, null, 2) + "\n";
  if (readFileSync(path, "utf8") === bytes) return false;
  const tmp = mkdtempSync(join(dirname(path), ".schema-"));
  try {
    const copy = join(tmp, file);
    writeFileSync(copy, bytes, { flag: "wx" });
    renameSync(copy, path);
    return true;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
