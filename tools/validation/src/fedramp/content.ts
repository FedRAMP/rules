import { child } from "../core/json";
import { membership } from "./applicability";
import {
  indicatorClasses,
  type Content,
  type Entry,
  type Fields,
  type Indicator,
  type Rule,
} from "./records";

export type Effective = Readonly<{
  fields: Fields;
  pointer: string;
  origin(field: string): string | undefined;
}>;

function resolve(entry: Content, variant?: Entry): Effective {
  // Assignment replaces the entire field, including arrays and nested objects.
  const values = { ...entry.fields, ...variant?.fields };
  delete values.varies_by_class;
  delete values.applicable;
  return Object.freeze({
    fields: Object.freeze(values),
    pointer: variant?.pointer ?? entry.pointer,
    origin(field: string) {
      if (!Object.hasOwn(values, field)) return undefined;
      const parent = variant && Object.hasOwn(variant.fields, field) ? variant : entry;
      return child(parent.pointer, field);
    },
  });
}

function build(entry: Rule | Indicator) {
  // 9C requires A–D for KSI independently of declared provider downloads.
  const classes = "group" in entry ? membership(entry).classes : indicatorClasses;
  const common = resolve(entry);
  const variants = new Map(entry.variants.map((v) => [v.id, resolve(entry, v)]));
  return Object.freeze({
    common,
    classes,
    variants: Object.freeze([...variants.values()]),
    forClass(name: string) {
      return variants.get(name.toLowerCase()) ?? common;
    },
  });
}

const resolved = new WeakMap<Content, ReturnType<typeof build>>();
export function contentFor(entry: Rule | Indicator) {
  let content = resolved.get(entry);
  if (!content) {
    content = build(entry);
    resolved.set(entry, content);
  }
  return content;
}
