import { object, parts } from "../core/json";
import { contentFor } from "../fedramp/content";
import { fields, type Entry, type Fields, type Records } from "../fedramp/records";
import type { Profile } from "./profiles";

export function projected(output: Fields, record: Entry) {
  const value = parts(record.pointer).reduce<unknown>((node, key) => fields(node)[key], output);
  return object(value) ? value : undefined;
}

function forceFields(values: Fields) {
  const distinct = new Set(Object.values(values).filter((v) => typeof v === "string"));
  if (!distinct.size) return {};
  return distinct.size > 1 ? { force_by_class: values } : { force: [...distinct][0] };
}

// Reconstruct baseline and annual membership directly from the authoritative
// rule lists, independently of the CTL flags used by the exporter.
function controlSets(records: Records, key: string) {
  function members(id: string) {
    const rule = records.target(id);
    const variant = fields(fields(rule?.fields.varies_by_class)[key]);
    const labels = Object.values(fields(variant.rev5_controls_list)).flat();
    return new Set(labels.map((label) => String(label).replace(/ \((\d+)\)$/, "-$1")));
  }
  return { baseline: members("FRC-CSF-BSL"), assess_yearly: members("IVV-CSF-AIA") };
}

function normalize(value: string) {
  return value
    .toUpperCase()
    .replace(".", "-")
    .replace(/\d+/g, (n) => String(BigInt(n)).padStart(2, "0"));
}

export function expectedDataset(records: Records, output: Fields, profile?: Profile) {
  const included = (record: Entry) => projected(output, record) !== undefined;
  const definitions = records.definitions.filter(included);
  const rules = records.rules.filter(included);
  const indicators = records.indicators.filter(included);
  const controls = records.controls.filter(included);
  const index: Record<string, Fields> = {};
  const processes = fields(output.FRR);

  for (const { id, fields: definition, pointer } of definitions) {
    index[id] = {
      kind: "FRD",
      path: pointer,
      name: definition.term,
      ...(Boolean(definition.tag) && { category: definition.tag }),
      ...(Array.isArray(definition.alts) && definition.alts.length && { alts: definition.alts }),
    };
  }

  const ids = new Set(controls.map((control) => control.id));
  const ruleLinks: Record<string, string[]> = {};
  const indicatorLinks: Record<string, string[]> = {};
  for (const record of [...rules, ...indicators]) {
    const content = contentFor(record);
    const classes = profile ? [profile.key] : content.classes;
    const values = !classes.length
      ? { common: content.common.fields.force }
      : Object.fromEntries(
          classes.map((name) => [name.toLowerCase(), content.forClass(name).fields.force]),
        );
    const mapped = Array.isArray(record.fields.controls)
      ? [...new Set<string>(record.fields.controls.map(normalize))].sort()
      : [];
    const links = "theme" in record ? indicatorLinks : ruleLinks;
    for (const id of mapped) {
      ids.add(id);
      (links[id] ??= []).push(record.id);
    }
    const base = {
      path: record.pointer,
      name: record.fields.name,
      ...forceFields(values),
      ...(mapped.length && { controls: mapped }),
    };
    if ("theme" in record) {
      index[record.id] = { ...base, kind: "KSI", theme: record.theme };
    } else {
      const { process, subset } = record.group;
      const category = fields(fields(processes[process]).info).tag;
      index[record.id] = {
        ...base,
        kind: "FRR",
        ruleset: process,
        subset,
        ...(Boolean(category) && { category }),
      };
    }
  }
  for (const control of controls) {
    const variants = fields(projected(output, control)!.varies_by_class);
    const values = Object.fromEntries(
      Object.entries(variants).map(([k, v]) => [k, fields(v).force]),
    );
    index[control.id] = {
      kind: "CTL",
      path: control.pointer,
      family: control.family,
      ...forceFields(values),
      name:
        control.id.length === 5
          ? control.id
          : control.id.slice(0, 5) + " (" + control.id.slice(6) + ")",
    };
  }

  function totals(items: Entry[]) {
    const counts: Record<string, number> = { total: items.length };
    for (const { id } of items) {
      const item = index[id]!;
      const force = String(item.force ?? (item.force_by_class ? "varies_by_class" : "unspecified"));
      counts[force] = (counts[force] ?? 0) + 1;
    }
    return counts;
  }
  function grouped<T extends Entry>(parents: Fields, items: T[], key: (item: T) => string) {
    const groups = Object.groupBy(items, key);
    return Object.fromEntries(Object.keys(parents).map((id) => [id, totals(groups[id] ?? [])]));
  }

  const sections = rules.map((rule) => {
    const entry = projected(output, rule)!;
    return [entry, ...Object.values(fields(entry.varies_by_class)).map(fields)];
  });
  const urls = sections.map((parts) =>
    parts.flatMap((part) => (part.schema ? [fields(part.schema).url] : [])),
  );
  const keys = !output.CTL ? [] : profile ? [profile.key] : ["b", "c", "d"];
  const lists = keys.map((key) => ({ key, ...controlSets(records, key) }));
  function membership(id?: string) {
    if (!lists.length) return {};
    const values = lists.map(
      ({ key, baseline, assess_yearly }) =>
        [
          key,
          {
            baseline: id ? baseline.has(id) : baseline.size,
            assess_yearly: id ? assess_yearly.has(id) : assess_yearly.size,
          },
        ] as const,
    );
    return profile ? values[0]![1] : { by_class: Object.fromEntries(values) };
  }
  const control_mappings: Record<string, Fields> = {};
  for (const id of ids) {
    const [family, number, enhancement] = id.split("-");
    control_mappings[id] = {
      oscal_id:
        family!.toLowerCase() +
        "-" +
        BigInt(number!) +
        (enhancement ? "." + BigInt(enhancement) : ""),
      ...(ruleLinks[id] && { rules: ruleLinks[id].sort() }),
      ...(indicatorLinks[id] && { indicators: indicatorLinks[id].sort() }),
      ...membership(id),
    };
  }
  const summary = {
    definitions: definitions.length,
    rulesets: Object.keys(processes).length,
    rules: totals(rules),
    themes: Object.keys(fields(output.KSI)).length,
    indicators: totals(indicators),
    controls: { total: controls.length, ...membership() },
    rules_with_artifacts: sections.filter((parts) =>
      parts.some((part) => Object.values(fields(part.artifacts)).flat().length > 0),
    ).length,
    rules_with_notifications: rules.filter(
      ({ fields: rule }) => Array.isArray(rule.notification) && rule.notification.length,
    ).length,
    rules_with_schemas: urls.filter((list) => list.length).length,
    distinct_schemas: new Set(urls.flat()).size,
    by_ruleset: grouped(processes, rules, (rule) => rule.group.process),
    by_theme: grouped(fields(output.KSI), indicators, (indicator) => indicator.theme),
  };
  return { summary, index, control_mappings };
}
