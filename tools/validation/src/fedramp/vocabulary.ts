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
  const parties = list("affected_party");
  // Keep the path-specific class vocabulary with each pair. Overrides must
  // use the same constraints as the stored declaration.
  const matrix = new Map<string, Map<string, readonly string[]>>();
  const profiles = defs.frr_subset_profiles;
  if (object(profiles) && object(profiles.properties)) {
    for (const [type, node] of Object.entries(profiles.properties)) {
      if (!object(node) || !object(node.properties)) continue;
      const paths = new Map<string, readonly string[]>();
      for (const [path, array] of Object.entries(node.properties)) {
        if (!object(array) || !object(array.items) || !Array.isArray(array.items.enum)) continue;
        paths.set(
          path,
          Object.freeze(array.items.enum.filter((v): v is string => typeof v === "string")),
        );
      }
      matrix.set(type, paths);
    }
  }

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
      const profiles: ProfilePath[] = [];
      let profilesKnown = object(value.profiles);
      const byType = object(value.profiles) ? value.profiles : {};
      for (const [type, paths] of Object.entries(byType)) {
        if (!object(paths) || !Object.keys(paths).length) {
          profilesKnown = false;
          continue;
        }
        for (const [path, names] of Object.entries(paths)) {
          const allowed = matrix.get(type)?.get(path);
          if (!allowed || !Array.isArray(names) || !names.length) {
            profilesKnown = false;
            continue;
          }
          const classes = [...new Set<string>(names.filter((name) => allowed.includes(name)))];
          if (classes.length !== names.length) profilesKnown = false;
          if (classes.length)
            profiles.push(Object.freeze({ type, path, allowed, classes: Object.freeze(classes) }));
        }
      }
      return Object.freeze({
        stakeholder: parties([value.stakeholder])[0],
        profileTypes: Object.freeze(Object.keys(byType)),
        profiles: Object.freeze(profiles),
        profilesKnown,
      });
    },
  };
}

type ProfilePath = Readonly<{
  type: string;
  path: string;
  allowed: readonly string[];
  classes: readonly string[];
}>;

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
