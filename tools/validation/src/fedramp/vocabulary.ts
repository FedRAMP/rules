import { object } from "../core/json";

// Use the accepted schema's vocabulary when resolving records. Ajv reports
// unknown and repeated values. They cannot create extra members or profiles.
export function vocabulary(schema: unknown) {
  const defs = object(schema) && object(schema.$defs) ? schema.$defs : {};
  function list(definition: string) {
    const def = defs[definition];
    const allowed = object(def) && Array.isArray(def.enum) ? def.enum : undefined;
    return (raw: unknown) => {
      const values = Array.isArray(raw)
        ? raw.filter((v): v is string => typeof v === "string" && (!allowed || allowed.includes(v)))
        : [];
      return Object.freeze([...new Set(values)]);
    };
  }
  const types = list("certification_type");
  const paths = list("certification_path");
  const classes = list("class_name");
  const parties = list("affected_party");

  function propertyNames(definition: string, field?: string) {
    let def = defs[definition];
    if (field && object(def) && object(def.properties)) def = def.properties[field];
    return object(def) && object(def.properties)
      ? Object.freeze(Object.keys(def.properties))
      : undefined;
  }

  return {
    parties,
    artifactScopes: propertyNames("artifacts"),
    ruleKeys: propertyNames("frr_requirement", "varies_by_class"),
    indicatorKeys: propertyNames("ksi_indicator", "varies_by_class"),
    dimensions(raw: unknown) {
      const value = object(raw) ? raw : {};
      const inherited = classes(value.classes);
      return Object.freeze({
        types: types(value.types),
        paths: paths(value.paths),
        classes: inherited,
        affects: parties(value.affects),
        // An unrecognized class list does not establish class independence.
        classListKnown:
          Array.isArray(value.classes) && (!value.classes.length || inherited.length > 0),
      });
    },
  };
}
export type Dimensions = ReturnType<ReturnType<typeof vocabulary>["dimensions"]>;

export function enumeration(schema: unknown, name: string): string[] {
  const definition = object(schema) && object(schema.$defs) && schema.$defs[name];
  if (
    !object(definition) ||
    !Array.isArray(definition.enum) ||
    !definition.enum.length ||
    !definition.enum.every((item) => typeof item === "string" && item.length)
  )
    throw new Error(`Expected a string enum at #/$defs/${name}.`);
  return [...definition.enum];
}

export function escapePattern(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// A hyphen joining two word segments can be part of an ID such as
// ABC-DEF-MAY. Punctuation next to a standalone keyword remains legal.
export function normative(words: readonly string[], global = false) {
  const pattern = words.map((word) => escapePattern(word).replaceAll(" ", "\\s+")).join("|");
  return new RegExp(
    String.raw`(?<![\p{L}\p{N}\p{M}_]-?)(?:${pattern})(?!-?[\p{L}\p{N}\p{M}_])`,
    global ? "gu" : "u",
  );
}
