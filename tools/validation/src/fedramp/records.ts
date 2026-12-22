import { child, object, type Snapshot } from "../core/json";
import { vocabulary, type Dimensions } from "./vocabulary";
import type { Diagnostic, Location } from "../core/types";

export type Fields = Readonly<Record<string, unknown>>;
export type Entry = Readonly<{ id: string; pointer: string; isObject: boolean; fields: Fields }>;
// 9C. KSI always covers A–D, independent of provider profile lists.
export const indicatorClasses = Object.freeze(["A", "B", "C", "D"]);
export type Declaration = Entry & {
  readonly process: string;
  readonly scope: string;
  readonly dimensions: Dimensions;
};
export type Group = Readonly<{
  process: string;
  bucket: string;
  subset: string;
  pointer: string;
  declarations: readonly Declaration[];
  members: readonly Entry[];
}>;
export type Content = Entry & {
  readonly variants: readonly Entry[];
  readonly variantKeys: readonly string[];
};
export type Rule = Content & { readonly group: Group; readonly parties: readonly string[] };
export type Indicator = Content & { readonly theme: string };
export type Control = Entry & { readonly family: string };
type Metadata = Readonly<{ pointer: string; field: string; expected: string; actual: string }>;

type Index<T> = Pick<ReadonlyMap<string, readonly T[]>, "get" | typeof Symbol.iterator>;
export type Sites = Index<Location>;
type Claim = Readonly<{ id: string; at: Location }>;

function sites<T extends object>(map: Map<string, T[]>): Index<T> {
  for (const list of map.values()) freeze(list);
  return Object.freeze({ get: map.get.bind(map), [Symbol.iterator]: map.entries.bind(map) });
}

function freeze<T extends object>(list: T[]) {
  for (const item of list) Object.freeze(item);
  return Object.freeze(list);
}

export interface Records {
  readonly source: Snapshot;
  readonly artifactScopes: readonly string[] | undefined;
  readonly ids: Sites;
  readonly names: Sites;
  readonly metadata: readonly Metadata[];
  readonly claims: Index<Claim>;
  readonly definitions: readonly Entry[];
  readonly target: (id: string) => Entry | undefined;
  readonly rules: readonly Rule[];
  readonly indicators: readonly Indicator[];
  readonly controls: readonly Control[];
  readonly declarations: readonly Declaration[];
  readonly groups: readonly Group[];
}

export type RecordCheck = (records: Records) => readonly Diagnostic[];

const empty = Object.freeze({});
export function fields(value: unknown): Fields {
  return object(value) ? value : empty;
}

export function entries(value: unknown, parent: string): Entry[] {
  return Object.entries(fields(value)).map(([id, raw]) => ({
    id,
    pointer: child(parent, id),
    isObject: object(raw),
    fields: fields(raw),
  }));
}

function add<T>(map: Map<string, T[]>, key: string, at: T) {
  const group = map.get(key);
  if (group) group.push(at);
  else map.set(key, [at]);
}

function build(source: Snapshot, schema: unknown): Records {
  const policy = vocabulary(schema);
  const root = fields(source.value);
  const ids = new Map<string, Location[]>();
  const names = new Map<string, Location[]>();
  const metadata: Metadata[] = [];
  const definitions: Entry[] = [];
  const claims = new Map<string, Claim[]>();
  const targets = new Map<string, Entry>();
  const rules: Rule[] = [];
  const indicators: Indicator[] = [];
  const controls: Control[] = [];
  const declarations: Declaration[] = [];
  const groups: Group[] = [];

  function record(item: Entry, label?: "name" | "term") {
    add(ids, item.id, source.at(item.pointer, true));
    if (label === "name") targets.set(item.id, Object.freeze(item));
    if (label === "term") {
      definitions.push(item);
      function claim(value: unknown, suffix: string) {
        if (typeof value === "string" && value.trim())
          add(claims, value.trim().toLowerCase(), {
            id: item.id,
            at: source.at(item.pointer + suffix),
          });
      }
      claim(item.fields.term, "/term");
      if (Array.isArray(item.fields.alts))
        item.fields.alts.forEach((v, i) => claim(v, "/alts/" + i));
    }
    if (label && typeof item.fields[label] === "string")
      add(names, item.fields[label], source.at(child(item.pointer, label)));
  }

  function header(data: Fields, parent: string, field: string, expected: string) {
    const actual = data[field];
    if (typeof actual === "string")
      metadata.push({ pointer: child(parent, field), field, expected, actual });
  }

  const fallbackKeys = Object.freeze(indicatorClasses.map((name) => name.toLowerCase()));
  function content(item: Entry, variantKeys: readonly string[] = fallbackKeys): Content {
    const variants = entries(item.fields.varies_by_class, item.pointer + "/varies_by_class");
    return {
      ...item,
      variantKeys,
      variants: freeze(variants.filter((v) => v.isObject && variantKeys.includes(v.id))),
    };
  }

  const frd = fields(root.FRD);
  header(fields(frd.info), "/FRD/info", "short_name", "FRD");
  for (const bucket of entries(frd.data, "/FRD/data")) {
    for (const definition of entries(bucket.fields, bucket.pointer)) record(definition, "term");
  }

  for (const process of entries(root.FRR, "/FRR")) {
    const info = fields(process.fields.info);
    const parent = process.pointer + "/info";
    header(info, parent, "short_name", process.id);

    // Keep the lookup local to this process. A framework declaration cannot
    // supply a sibling framework, another process, or the shared data bucket.
    const local = new Map<string, Declaration>();
    function declare(scope: string, subsets: unknown, pointer: string) {
      for (const entry of entries(subsets, pointer)) {
        const declaration = {
          ...entry,
          scope,
          process: process.id,
          dimensions: policy.dimensions(entry.fields.applicability),
        };
        local.set(entry.pointer, declaration);
        declarations.push(declaration);
      }
    }
    declare("all", info.subsets, parent + "/subsets");
    for (const [scope, value] of Object.entries(info)) {
      if (scope !== "subsets" && object(value) && value.subsets)
        declare(scope, value.subsets, child(parent, scope) + "/subsets");
    }

    for (const bucket of entries(process.fields.data, process.pointer + "/data")) {
      for (const subset of entries(bucket.fields, bucket.pointer)) {
        const common = local.get(child(parent + "/subsets", subset.id));
        const specific = local.get(child(child(parent, bucket.id) + "/subsets", subset.id));
        const members = entries(subset.fields, subset.pointer);
        const group: Group = {
          process: process.id,
          bucket: bucket.id,
          subset: subset.id,
          pointer: subset.pointer,
          declarations: Object.freeze([common, specific].filter((d) => d !== undefined)),
          members: freeze(members),
        };
        groups.push(group);
        for (const item of members) {
          record(item, "name");
          rules.push({
            ...content(item, policy.ruleKeys),
            group,
            parties: policy.parties(item.fields.affects),
          });
        }
      }
    }
  }

  for (const theme of entries(root.KSI, "/KSI")) {
    header(theme.fields, theme.pointer, "short_name", theme.id);
    header(theme.fields, theme.pointer, "id", "KSI-" + theme.id);
    for (const item of entries(theme.fields.indicators, theme.pointer + "/indicators")) {
      record(item, "name");
      indicators.push({ ...content(item, policy.indicatorKeys), theme: theme.id });
    }
  }
  for (const family of entries(root.CTL, "/CTL")) {
    for (const item of entries(family.fields, family.pointer)) {
      record(item);
      controls.push({ ...item, family: family.id });
    }
  }
  return Object.freeze({
    source,
    artifactScopes: policy.artifactScopes,
    ids: sites(ids),
    names: sites(names),
    metadata: freeze(metadata),
    claims: sites(claims),
    definitions: freeze(definitions),
    target: (id: string) => targets.get(id),
    rules: freeze(rules),
    indicators: freeze(indicators),
    controls: freeze(controls),
    declarations: freeze(declarations),
    groups: freeze(groups),
  });
}

// Snapshot identity is unique per input and invocation. No index is shared
// across files, including when a pilot happens to override a base record.
const bySnapshot = new WeakMap<Snapshot, Records>();
export function recordsFor(source: Snapshot, schema?: unknown): Records {
  let records = bySnapshot.get(source);
  if (!records) {
    records = build(source, schema);
    bySnapshot.set(source, records);
  }
  return records;
}
