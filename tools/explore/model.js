// Object property order can differ across classes. List order is significant.
function contentKey(content) {
  return JSON.stringify(content, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]))
      : value
  );
}

// The build resolves applicability per rule. Here each class replaces whole
// fields, including lists and objects. A provider export is already resolved.
function explorerVariants(raw, paths, selectedClass) {
  if (selectedClass) return [{ classes: [selectedClass], content: raw }];
  const classes = [...new Set(paths.flatMap(path => path.classes))].sort();
  const { varies_by_class, ...common } = raw;
  if (!varies_by_class || !classes.length) return [{ classes, content: common }];
  const grouped = new Map();
  for (const name of classes) {
    const { applicable, ...content } = { ...common, ...varies_by_class[name.toLowerCase()] };
    const key = contentKey(content);
    if (!grouped.has(key)) grouped.set(key, { classes: [], content });
    grouped.get(key).classes.push(name);
  }
  return [...grouped.values()];
}

const statementListLabels = { following_information: "Supporting list", following_categories: "Categories" };

// Classes can share a statement while replacing one of the lists it introduces.
export function statementLists(variants) {
  const lists = [];
  for (const [key, label] of Object.entries(statementListLabels)) {
    const groups = Map.groupBy(variants, v => contentKey(v.content[key]));
    for (const group of groups.values()) {
      const items = group[0].content[key];
      if (!items?.length) continue;
      const classes = groups.size > 1 ? group.flatMap(v => v.classes).sort() : [];
      lists.push({ key, label, classes, items });
    }
  }
  return lists;
}

// Index displayed content and the current change only. Older comments are
// available in history without making obsolete wording match a search.
function explorerText(value) {
  if (!value || typeof value !== "object") return String(value ?? "");
  return Object.entries(value)
    .filter(([key]) => key !== "updated")
    .map(([, child]) => explorerText(child))
    .join(" ");
}

export function createModel(data, manifest, profileData = null) {
  const source = profileData ?? data;
  const [framework, classes] = profileData ? Object.entries(profileData.info.meta.profiles)[0] : [];
  const selectedClass = classes?.[0].toUpperCase();
  const bulletsById = new Map();
  for (const bullet of manifest.changelog ?? []) {
    for (const id of new Set(bullet.match(/[\p{L}\p{M}\p{N}_-]+/gu))) {
      if (!data.info.enriched.index[id]) continue;
      if (!bulletsById.has(id)) bulletsById.set(id, []);
      bulletsById.get(id).push(bullet);
    }
  }

  const records = [];
  const categoryUpdates = new Map();
  function add(id, raw, item, groupName, subsetName, paths = [], order = 0) {
    const { kind, name, ruleset = "", subset = "", path: jsonPath } = item;
    const update = raw.updated?.find(entry => entry.version === data.info.version) ?? null;
    const bullets = bulletsById.get(id) ?? [];
    const changed = Boolean(update || bullets.length);
    if (kind === "FRD" && update) {
      categoryUpdates.set(subsetName, (categoryUpdates.get(subsetName) ?? 0) + 1);
    }
    const variants = kind === "FRR" ? explorerVariants(raw, paths, selectedClass) : [];
    const search = explorerText([
      id, name, groupName, subsetName, item.controls, paths, update, bullets,
      kind === "FRR" ? variants : raw,
    ]).toLowerCase();
    records.push({
      id, kind, name, ruleset, subset, groupName, subsetName, raw, update,
      bullets, changed, variants, paths, jsonPath, search, order,
    });
  }

  // Definitions live exclusively in the consolidated export.
  for (const [bucket, entries] of Object.entries(data.FRD.data)) {
    if (framework && bucket !== "all" && bucket !== framework) continue;
    for (const [id, raw] of Object.entries(entries)) {
      add(id, raw, data.info.enriched.index[id], "Definitions", raw.tag || "General");
    }
  }
  for (const [id, item] of Object.entries(source.info.enriched.index)) {
    if (item.kind !== "FRR") continue;
    const { info, data: buckets } = source.FRR[item.ruleset];
    const bucket = item.path.split("/")[4];
    const raw = buckets[bucket][item.subset][id];
    const declaration = info.subsets?.[item.subset] ?? info[bucket]?.subsets?.[item.subset];
    const position = declaration?.display_order?.indexOf(id) ?? -1;
    let paths = manifest.applicability[id] ?? [];
    if (framework) {
      paths = paths
        .filter(p => p.type.toLowerCase() === framework && p.classes.includes(selectedClass))
        .map(p => ({ ...p, classes: [selectedClass] }));
    }
    add(id, raw, item, info.name, declaration?.name ?? item.subset, paths,
      position < 0 ? Infinity : position);
  }
  // Shared subset display orders can interleave all, 20x and Rev5 records.
  // A working draft can omit IDs from the order. Keep them at the end.
  records.sort((a, b) =>
    a.kind.localeCompare(b.kind) ||
    (a.kind === "FRD"
      ? (categoryUpdates.get(b.subsetName) ?? 0) - (categoryUpdates.get(a.subsetName) ?? 0) ||
        a.subsetName.localeCompare(b.subsetName) || a.name.localeCompare(b.name)
      : a.ruleset.localeCompare(b.ruleset) || a.subset.localeCompare(b.subset) || a.order - b.order) ||
    a.id.localeCompare(b.id)
  );
  const byId = new Map(records.map(record => [record.id, record]));
  const edges = [];
  for (const { id, kind, raw } of records) {
    if (kind !== "FRR") continue;
    function link(target, type) {
      if (byId.has(target)) edges.push({ source: id, target, type });
    }
    for (const target of raw.enriched?.related ?? []) link(target, "citation");
    for (const target of raw.enriched?.terms ?? []) link(target, "term");
    if (raw.designation) link("FRD-" + raw.designation, "designation");
  }
  return { records, byId, edges };
}

export function filterRecords(model, filters) {
  const { changes, query = "", audience, path, force, designation, kind } = filters;
  const terms = query.trim().toLowerCase().split(/\s+/);
  return model.records.filter(record => {
    if (changes && !record.changed || kind && record.kind !== kind) return false;
    if (!terms.every(term => record.search.includes(term))) return false;
    if (record.kind === "FRD") return true;
    if (audience && !record.raw.affects.includes(audience)) return false;
    if (designation && record.raw.designation !== designation) return false;
    return record.variants.some(variant =>
      (!force || variant.content.force === force) &&
      (!path || record.paths.some(p =>
        p.path === path && p.classes.some(name => variant.classes.includes(name))
      ))
    );
  });
}
