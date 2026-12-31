import { child, object } from "../core/json";
import { fields, recordsFor, type Records } from "../fedramp/records";
import { bind, get, scope, type Baseline, type Recipe, type Sample, type Target } from "./cases";

// Select on stored shapes. Never call the force, timing, membership, history
// or citation algorithms to predict the correct answer.
function targets(records: Records, schema: unknown, base?: Records) {
  const found = new Map<string, Target[]>();
  function add(name: string, pointer: string, bindings?: Target["bindings"]) {
    const list = found.get(name) ?? [];
    list.push({ pointer, bindings });
    found.set(name, list);
  }
  const { source, rules, definitions, indicators, declarations, groups } = records;
  const root = source.value;
  const legacy = get(schema, "/$defs/history_version/anyOf/1/enum");
  const undated =
    Array.isArray(legacy) && legacy.find((id) => typeof id === "string" && id.includes("wip"));
  let n = 0;
  let unknown: string;
  do {
    unknown = "ZZZ-XXX-" + (n++).toString(36).toUpperCase().padStart(3, "0");
  } while (records.ids.get(unknown) || base?.ids.get(unknown));
  const has = (path: string) => get(root, path) !== undefined;
  add("document", "");
  if (has("/info/version")) add("metadata", "/info");
  if (has("/FRD/info")) add("definition-header", "/FRD/info");
  const slug = get(root, "/FRD/info/web_name");
  const process = Object.keys(fields(fields(root).FRR))[0];
  if (slug && process) add("web-name-pair", child("/FRR", process) + "/info", { slug });
  const uniqueRule = rules.find(
    (r) => typeof r.fields.name === "string" && records.names.get(r.fields.name)?.length === 1,
  );
  if (uniqueRule) {
    for (const d of definitions) add("definition-citation", d.pointer, { id: uniqueRule.id });
    for (const item of indicators) add("indicator-citation", item.pointer, { id: uniqueRule.id });
  }
  for (const theme of Object.keys(fields(fields(root).KSI))) {
    const pointer = child("/KSI", theme) + "/indicators";
    const keys = Object.keys(fields(get(root, pointer)));
    if (keys.length > 1 && keys.every((key, i) => !i || keys[i - 1]! < key))
      add("sorted-indicators", pointer, { key: keys[0] });
  }
  for (const [i, d] of definitions.entries()) {
    if (typeof d.fields.term !== "string") continue;
    add("definition", d.pointer);
    const other = definitions
      .slice(i + 1)
      .find((o) => typeof o.fields.term === "string" && d.fields.term !== o.fields.term);
    if (other) add("alias-pair", d.pointer, { other: other.fields.term });
    if (d.fields.reference_url) add("link", d.pointer);
    if (uniqueRule && records.names.get(d.fields.term)?.length === 1)
      add("distinct-labels", "", {
        term: d.pointer + "/term",
        name: uniqueRule.pointer + "/name",
        label: d.fields.term,
      });
  }
  for (const d of declarations) {
    const app = d.pointer + "/applicability";
    if (!object(d.fields.applicability)) continue;
    add("subset", d.pointer);
    if (!d.id.endsWith("X")) add("profile-map", app + "/profiles");
    const order = d.fields.display_order;
    if (Array.isArray(order) && order.length > 1) {
      add("display-order", d.pointer, {
        first: order[0],
        reversed: order.toReversed(),
        extra: [unknown, ...order],
        unknown,
      });
    }
    if (d.id.endsWith("X")) add("x-subset", d.pointer);
    if (d.scope === "rev5" && !d.id.endsWith("X")) add("local-rev5", d.pointer);
    const same = declarations.filter((o) => o.id === d.id);
    if (same.length > 1 && same[0] === d) add("shared-subset", d.pointer);
    const uses = groups.filter((g) => g.declarations.includes(d) && g.members.length);
    if (uses.length === 1 && uses[0]!.declarations.length === 1) {
      const group = uses[0]!;
      add("single-group", "", { declaration: d.pointer, group: group.pointer });
      if (
        d.scope === "all" &&
        group.bucket === "all" &&
        d.dimensions.stakeholder === "Providers" &&
        d.dimensions.profiles.length
      )
        add("provider", app);
    }
    const common = uses.find((g) => g.bucket === "20x" && g.declarations.length === 1);
    if (d.scope === "all" && common && uses.some((g) => g.bucket === "rev5"))
      add("shared-frameworks", "", { profiles: app + "/profiles", group: common.pointer });
    add("subset-map", d.pointer.slice(0, d.pointer.lastIndexOf("/")), { key: d.id });
  }
  for (const group of groups)
    add("data-map", group.pointer.slice(0, group.pointer.lastIndexOf("/")), { key: group.subset });
  // Prefer inherited names when an overlay is present. A standalone
  // consolidated file can still exercise local citation resolution.
  const owner = base ?? records;
  const visible = owner.rules.find(
    (o) => (!base || !records.ids.get(o.id)) && o.fields.name && owner.ids.get(o.id)?.length === 1,
  );
  for (const rule of rules) {
    const { fields: f, pointer: p, group, variants } = rule;
    if (typeof f.name !== "string") continue;
    add("rule", p);
    if (rule.parties.length === 1) {
      if (rule.parties[0] === "Providers") add("provider-rule", p);
      if (rule.parties[0] === "Agencies") add("agency-rule", p);
    }
    if (visible)
      add("visible-citation", p, {
        citation: visible.id + " (" + visible.fields.name + ")",
        id: visible.id,
      });
    if (Array.isArray(f.notification) && f.notification.length)
      add("notification", p + "/notification/0");
    if (object(f.schema) && f.schema.url) add("schema-link", p + "/schema");
    if (Array.isArray(f.updated) && f.updated.length) {
      add("history", p);
      if (undated) add("undated-history", p, { undated });
      if (f.updated.length > 1) add("ordered-history", p, { first: f.updated[0] });
    }
    const declaration = group.declarations[0];
    if (group.declarations.length === 1 && declaration) {
      const classes = declaration.dimensions.profiles
        .filter(
          (p) =>
            group.bucket === "all" || p.type === (group.bucket === "rev5" ? "Rev5" : group.bucket),
        )
        .flatMap((p) => p.classes);
      if (!variants.length && typeof f.statement === "string" && typeof f.force === "string") {
        const common = { unknown, otherForce: f.force === "MAY" ? "MUST" : "MAY", force: f.force };
        add("common", p, common);
        if (!classes.length) add("independent", p, common);
        if (!classes.length && !f.timeframe_type) add("independent-untimed", p, common);
        if (classes.length && !f.timeframe_type) {
          add("untimed", p, common);
          if (classes.includes("A")) {
            add("includes-a", p);
            if (classes.some((name) => name !== "A")) add("excludable-a", p);
          }
        }
      }
      for (const v of variants) {
        if (!classes.includes(v.id.toUpperCase()) || v.fields.applicable === false) continue;
        if (!f.force && v.fields.force && v.fields.statement)
          add("variant-force", p, { key: v.id, cls: v.id.toUpperCase() });
        if (typeof v.fields.statement === "string" && v.id !== "a")
          add("class-statement", v.pointer, { cross: v.fields.statement + " See Class A." });
      }
    }
    if (group.bucket !== "all" && !f.artifacts)
      add("restricted", p, { scope: group.bucket, valid: { [group.bucket]: ["Report"] } });
    if (
      f.timeframe_type === "bizdays" &&
      typeof f.timeframe_num_min === "number" &&
      f.timeframe_num_min > 1 &&
      typeof f.timeframe_num_max === "number" &&
      f.timeframe_num_max > f.timeframe_num_min &&
      typeof f.statement === "string" &&
      f.statement.includes(f.timeframe_num_min + " business days") &&
      f.statement.includes(f.timeframe_num_max + " business days")
    )
      add("range", p, {
        lower: f.timeframe_num_min,
        smaller: f.timeframe_num_min - 1,
        upper: f.timeframe_num_max,
      });
    if (
      f.timeframe_type &&
      !f.timeframe_num &&
      variants.length > 1 &&
      variants.every(
        (v) =>
          typeof v.fields.timeframe_num === "number" &&
          !v.fields.timeframe_type &&
          v.fields.statement,
      )
    )
      add("inherited-unit", p, {
        unit: f.timeframe_type,
        wrongUnit: f.timeframe_type === "days" ? "months" : "days",
        amount: variants[0]!.fields.timeframe_num,
        key: variants[0]!.id,
        related: variants.flatMap((v) => [
          "/varies_by_class/" + v.id + "/statement",
          "/varies_by_class/" + v.id + "/timeframe_num",
        ]),
      });
    if (Array.isArray(f.notes))
      for (const [i, text] of f.notes.entries()) {
        if (typeof text !== "string") continue;
        for (const match of text.matchAll(/\b([A-Z]{3}-[A-Z]{3}-[A-Z0-9]{3}) \(([^()]+)\)/g)) {
          const target = records.target(match[1]!) ?? base?.target(match[1]!);
          if (!target || target.fields.name !== match[2] || match[2] === "Old Name") continue;
          add("named-citation", p, {
            notePath: "/notes/" + i,
            phrase: match[0],
            stale: text.replace(match[0], match[1] + " (Old Name)"),
            extra: text.replace(match[0], match[0] + " (Old Name)"),
          });
        }
      }
    if (
      group.members.length === 1 &&
      rule.id.startsWith(group.process + "-" + group.subset + "-")
    ) {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      for (let i = 0; i < 26 ** 3; i++) {
        const subset = [Math.floor(i / 676), Math.floor(i / 26) % 26, i % 26]
          .map((n) => alphabet[n])
          .join("");
        const replacement = group.process + "-" + subset + "-" + rule.id.slice(-3);
        if (!records.ids.get(replacement)) {
          add("aligned-rule", group.pointer, { key: rule.id, replacement });
          break;
        }
      }
    }
    if (
      group.members.length > 1 &&
      group.members[0]!.id === rule.id &&
      group.members.every((r, i) => i === 0 || group.members[i - 1]!.id < r.id)
    )
      add("sorted-group", group.pointer, { key: rule.id });
  }
  for (const item of indicators) {
    add("indicator", item.pointer);
    const other = indicators.find(
      (o) => o.theme !== item.theme && !records.ids.get("KSI-" + o.theme + "-" + item.id.slice(-3)),
    );
    if (other) {
      const key = "KSI-" + other.theme + "-" + item.id.slice(-3);
      add("aligned-indicator", item.pointer.slice(0, item.pointer.lastIndexOf("/")), {
        key: item.id,
        replacement: key,
      });
    }
    if (
      item.fields.statement &&
      !item.fields.force &&
      item.variants.some((v) => v.id === "a" && v.fields.force)
    )
      add("indicator-force", item.pointer);
  }
  if (!base) controlTargets(records, add);
  return found;
}

function controlTargets(
  { source, controls, rules, ids }: Records,
  add: (name: string, pointer: string, bindings?: Target["bindings"]) => void,
) {
  if (controls.length) add("controls", "");
  const baseline = rules.find((r) => r.id === "FRC-CSF-BSL");
  const annual = rules.find((r) => r.id === "IVV-CSF-AIA");
  for (const rule of [baseline, annual]) {
    if (!rule) continue;
    add("control-source", rule.group.pointer, { key: rule.id });
    for (const v of rule.variants) {
      const list = fields(v.fields.rev5_controls_list);
      if (!Object.keys(list).length) continue;
      add("list-parent", v.pointer);
      for (const [family, entries] of Object.entries(list)) {
        if (!Array.isArray(entries) || !entries.length) continue;
        const path = v.pointer + "/rev5_controls_list";
        const wrong = Object.keys(list).find((k) => k !== family && Array.isArray(list[k]));
        if (wrong)
          add("list", path, {
            family,
            wrong,
            index: (list[wrong] as unknown[]).length,
            first: entries[0],
            end: entries.length,
          });
        if (rule === annual && baseline) {
          const b = baseline.pointer + "/varies_by_class/" + v.id + "/rev5_controls_list/" + family;
          const required = get(source.value, b);
          if (Array.isArray(required) && required.length > 1 && required.includes(entries[0]))
            add("annual-member", "", {
              remove: b + "/" + required.indexOf(entries[0]),
              annual: path + "/" + family + "/0",
              control:
                "/CTL/" +
                family +
                "/" +
                String(entries[0]).replace(/ \((\d+)\)$/, "-$1") +
                "/varies_by_class/" +
                v.id +
                "/force",
            });
        }
      }
    }
  }
  const families = Object.keys(fields(fields(source.value).CTL));
  for (const c of controls) {
    const force = get(c.fields, "/varies_by_class/b/force");
    const flag = get(c.fields, "/assess_yearly_by_class/b");
    if (typeof flag === "boolean" && force)
      add("control", c.pointer, { flag: !flag, force: force === "MUST" ? "MAY" : "MUST" });
    const other = families[families.indexOf(c.family) + 1];
    if (other && ids.get(c.id)?.length === 1)
      add("control-pair", "/CTL", {
        family: c.family,
        key: "/" + c.family + "/" + c.id,
        copy: "/" + other + "/" + c.id,
      });
    if (c.id.split("-").length !== 3) continue;
    const sites: string[] = [];
    const notation = c.id.replace(/-(\d+)$/, " ($1)");
    for (const r of [baseline, annual])
      for (const v of r?.variants ?? []) {
        const path = v.pointer + "/rev5_controls_list/" + c.family;
        const list = get(source.value, path);
        if (Array.isArray(list) && list.includes(notation))
          sites.push(child(path, list.indexOf(notation)));
      }
    if (sites.length > 1) add("listed-enhancement", "", { key: c.pointer, sites });
  }
}

export function selections(base: Baseline) {
  const index = new Map<string, Sample[]>();
  for (const [sourceId, source] of base.session.sources) {
    const input = base.result.inputs.find((i) => i.sourceId === sourceId)!;
    const parent = input.base && base.session.sources.get(input.base);
    const schema = base.session.schema?.value;
    for (const [name, list] of targets(
      recordsFor(source, schema),
      schema,
      parent ? recordsFor(parent, schema) : undefined,
    )) {
      const samples = index.get(name) ?? [];
      const added = list.map((target) => ({ sourceId, source, target }));
      if (name === "visible-citation" && parent) samples.unshift(...added);
      else samples.push(...added);
      index.set(name, samples);
    }
  }
  return (recipe: Recipe) => {
    const ids = scope(recipe);
    const inherited =
      recipe.select === "visible-citation" && base.result.inputs.some((i) => i.role === "overlay");
    return (index.get(recipe.select) ?? []).filter(
      ({ sourceId, target }) =>
        (!inherited ||
          base.result.inputs.some((i) => i.role === "overlay" && i.sourceId === sourceId)) &&
        !base.session.raw.some(
          (f) =>
            ids.has(f.checkId) &&
            [f.at, ...(f.related ?? [])].some(
              (l) =>
                l.sourceId === sourceId &&
                (l.pointer === target.pointer ||
                  ((target.pointer || recipe.select === "document") &&
                    l.pointer.startsWith(target.pointer + "/"))),
            ),
        ) &&
        (target.pointer !== "" ||
          !bind(recipe, target).expect.some((e) =>
            base.session.raw.some(
              (f) =>
                f.at.sourceId === sourceId &&
                e.checkId === f.checkId &&
                e.code === f.code &&
                e.path === f.at.pointer,
            ),
          )),
    );
  };
}
