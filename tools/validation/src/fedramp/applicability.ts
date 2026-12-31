import type { Declaration, Rule } from "./records";

export function framework(scope: string) {
  return scope === "rev5" ? "Rev5" : scope;
}

export function wrongScope(declaration: Declaration) {
  const { scope, dimensions } = declaration;
  return scope !== "all" && dimensions.profileTypes.some((type) => type !== framework(scope));
}

export function covers(declaration: Declaration, bucket: string) {
  const { profileTypes } = declaration.dimensions;
  return (
    !wrongScope(declaration) &&
    (bucket === "all" || !profileTypes.length || profileTypes.includes(framework(bucket)))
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

  // Keep the declaration even when it is class independent or exclusions
  // remove every path. Audience and completeness still need that evidence.
  const choices = declarations
    .filter((d) => covers(d, bucket))
    .map((declaration) => {
      const paths = declaration.dimensions.profiles.filter(
        (p) => bucket === "all" || p.type === framework(bucket),
      );
      const inherited = [...new Set(paths.flatMap((p) => p.classes))];
      const profiles = paths.flatMap(({ type, path, classes, allowed }) => {
        const selected = new Set(classes);
        for (const name of added) if (allowed.includes(name)) selected.add(name);
        for (const name of excluded) selected.delete(name);
        return selected.size
          ? [Object.freeze({ declaration, type, path, classes: Object.freeze([...selected]) })]
          : [];
      });
      return Object.freeze({
        declaration,
        inherited: Object.freeze(inherited),
        profiles: Object.freeze(profiles),
      });
    });

  const inherited = [...new Set(choices.flatMap((c) => c.inherited))];
  const profiles = choices.flatMap((c) => c.profiles);
  const classes = [...new Set(profiles.flatMap((p) => p.classes))];
  const { parties } = rule;
  const agreement =
    parties.length === 1 &&
    choices.every(({ declaration }) => declaration.dimensions.stakeholder === parties[0]);

  // An inclusion is redundant only if every resulting combination was
  // already supplied by a covering declaration on that exact type and path.
  const redundant = [...added].filter(
    (name) =>
      inherited.includes(name) &&
      profiles.every(
        ({ type, path, classes }) =>
          !classes.includes(name) ||
          choices.some(({ declaration }) =>
            declaration.dimensions.profiles.some(
              (p) => p.type === type && p.path === path && p.classes.includes(name),
            ),
          ),
      ),
  );
  return Object.freeze({
    choices: Object.freeze(choices),
    inherited: Object.freeze(inherited),
    redundant: Object.freeze(redundant),
    classes: Object.freeze(classes),
    profiles: Object.freeze(agreement ? profiles : []),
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
