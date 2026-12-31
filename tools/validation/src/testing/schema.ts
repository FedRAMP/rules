import { child, object } from "../core/json";
import { get, type Recipe, type Edit } from "./cases";

type Derived = Recipe & { constraint: string };

// Generate mutations from the active contract. Descriptive annotations never
// enter the cases, but properties named title or description remain testable.
export function derive(schema: unknown): Derived[] {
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
  for (const [def, select, path, label] of [
    ["affected_party", "rule", "/affects/0"],
    ["affected_party", "provider", "/stakeholder", "stakeholder"],
    ["frr_designation", "provider-rule", "/designation"],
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
    add(
      constraint,
      "enum-" + (label ?? slug(def)),
      select,
      set(path, invalid),
      "enum",
      path,
      values,
    );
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
  const map = defs + "frr_subset_profiles";
  const suffixMap =
    defs +
    "frr_info_subsets/patternProperties/X$/allOf/1/properties/applicability/properties/profiles";
  const at = "/applicability/profiles";
  if (get(schema, suffixMap + "/required/0") === "20x")
    add(
      suffixMap + "/required",
      "suffix-required-20x",
      "x-subset",
      set(at, {}),
      "required",
      at,
      "20x",
    );
  if (get(schema, map + "/additionalProperties") === false)
    add(
      map + "/additionalProperties",
      "profile-extra-type",
      "profile-map",
      set("/unknown", {}),
      "additionalProperties",
    );
  const types = get(schema, map + "/properties");
  const pathNames = get(schema, defs + "certification_path/enum");
  const allClasses = get(schema, defs + "class_name/enum");
  // Replace the whole type so every combination can be tested on a
  // consolidated declaration, even without an installed pilot document.
  for (const type of Object.keys(object(types) ? types : {})) {
    const node = child(map + "/properties", type);
    const target = child("", type);
    const paths = get(schema, node + "/properties");
    if (!object(paths)) continue;
    const label = "profile-" + slug(type);
    if (get(schema, node + "/minProperties") === 1)
      add(
        node + "/minProperties",
        label + "-empty",
        "profile-map",
        set(target, {}),
        "minProperties",
      );
    const [first] = Object.keys(paths);
    if (!first) continue;
    const allowed = get(schema, child(node + "/properties", first) + "/items/enum");
    if (Array.isArray(allowed) && allowed.length) {
      if (get(schema, node + "/additionalProperties") === false && Array.isArray(pathNames)) {
        const invalid = pathNames.find((p) => !Object.hasOwn(paths, p)) ?? "unknown";
        add(
          node + "/additionalProperties",
          label + "-wrong-path",
          "profile-map",
          set(target, { [invalid]: [allowed[0]] }),
          "additionalProperties",
          child(target, invalid),
        );
      }
      if (
        get(schema, suffixMap + "/additionalProperties") === false &&
        get(schema, child(suffixMap + "/properties", type)) === undefined
      )
        add(
          suffixMap + "/additionalProperties",
          "suffix-forbids-" + slug(type),
          "x-subset",
          set(at + target, { [first]: [allowed[0]] }),
          "additionalProperties",
        );
    }
    for (const path of Object.keys(paths)) {
      const array = child(node + "/properties", path);
      const values = get(schema, array + "/items/enum");
      if (!Array.isArray(values) || !values.length) continue;
      const id = label + "-" + slug(path);
      const pointer = child(target, path);
      const replace = (names: string[]) => set(target, { [path]: names });
      if (get(schema, array + "/minItems") === 1)
        add(array + "/minItems", id + "-empty", "profile-map", replace([]), "minItems", pointer);
      if (get(schema, array + "/uniqueItems") === true)
        add(
          array + "/uniqueItems",
          id + "-duplicate",
          "profile-map",
          replace([values[0], values[0]]),
          "uniqueItems",
          pointer,
        );
      const invalid =
        Array.isArray(allClasses) && allClasses.find((name) => !values.includes(name));
      add(
        array + "/items/enum",
        id + "-class",
        "profile-map",
        replace([invalid || "unknown"]),
        "enum",
        pointer + "/0",
        values,
      );
    }
  }
  for (const [node, select, path] of [
    [rule, "rule", ""],
    [app, "subset", "/applicability"],
    [defs + "class_content", "indicator-force", "/varies_by_class/a"],
    [defs + "classData", "control", "/varies_by_class/b"],
  ] as const) {
    const constraint = node + "/additionalProperties";
    if (get(schema, constraint) === false) {
      const name = path.startsWith("/varies_by_class/") ? "applicable" : "unknown_field";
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
  const notifications = rule + "/properties/notification/minItems";
  if (Number(get(schema, notifications)) > 0)
    add(notifications, "empty-notifications", "rule", set("/notification", []), "minItems");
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
  return cases;
}
