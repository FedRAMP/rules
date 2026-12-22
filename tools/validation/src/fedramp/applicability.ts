import type { Declaration, Rule } from "./records";

export function framework(scope: string) {
  return scope === "rev5" ? "Rev5" : scope;
}

export function wrongScope(declaration: Declaration) {
  const { scope } = declaration;
  return scope !== "all" && declaration.dimensions.types.some((type) => type !== framework(scope));
}

export function covers(declaration: Declaration, bucket: string) {
  const { types } = declaration.dimensions;
  return (
    !wrongScope(declaration) &&
    (bucket === "all" || !types.length || types.includes(framework(bucket)))
  );
}

function resolve(rule: Rule) {
  const { bucket, declarations } = rule.group;
  const added = new Set<string>(),
    excluded = new Set<string>();
  for (const { id, fields } of rule.variants) {
    if (fields.applicable === true) added.add(id.toUpperCase());
    if (fields.applicable === false) excluded.add(id.toUpperCase());
  }

  // Preserve each declaration as a unit (20C). Only the completeness check
  // uses the union of classes. It never supplies a type, path or audience.
  const inherited = new Set<string>();
  const choices: (Declaration["dimensions"] & {
    readonly declaration: Declaration;
    readonly inherited: readonly string[];
  })[] = [];
  for (const declaration of declarations) {
    if (!covers(declaration, bucket)) continue;
    const d = declaration.dimensions;
    const types = d.types.filter((type) => bucket === "all" || type === framework(bucket));
    for (const name of d.classes) inherited.add(name);
    const classes = [...new Set([...d.classes, ...added])].filter((name) => !excluded.has(name));
    choices.push(
      Object.freeze({
        declaration,
        ...d,
        types: Object.freeze(types),
        classes: Object.freeze(classes),
        inherited: d.classes,
      }),
    );
  }
  const classes = [...new Set([...inherited, ...added])].filter((name) => !excluded.has(name));
  const { parties } = rule;
  const agreement =
    parties.length === 1 &&
    choices.every(({ affects }) => affects.length === 1 && affects[0] === parties[0]);
  // Removing a true flag must not lose a type/path/class combination, even
  // if another declaration already grants that class on a different path.
  const redundant = [...added].filter(
    (name) =>
      inherited.has(name) &&
      choices.every((c) =>
        c.types.every((type) =>
          c.paths.every((path) =>
            choices.some(
              (d) => d.types.includes(type) && d.paths.includes(path) && d.inherited.includes(name),
            ),
          ),
        ),
      ),
  );
  const profiles = choices.filter(
    (c) => agreement && c.classListKnown && c.types.length && c.paths.length && c.classes.length,
  );
  return Object.freeze({
    choices: Object.freeze(choices),
    inherited: Object.freeze([...inherited]),
    redundant: Object.freeze(redundant),
    classes: Object.freeze(classes),
    profiles: Object.freeze(profiles),
    agreement,
    parties,
  });
}

const resolved = new WeakMap<Rule, ReturnType<typeof resolve>>();
export function membership(rule: Rule) {
  let value = resolved.get(rule);
  if (!value) {
    value = resolve(rule);
    resolved.set(rule, value);
  }
  return value;
}
