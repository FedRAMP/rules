import { object, type Snapshot } from "../core/json";
import { membership } from "../fedramp/applicability";
import { contentFor } from "../fedramp/content";
import { fields, type Declaration, type Fields, type Records } from "../fedramp/records";
import { enumeration } from "../fedramp/vocabulary";

// 20I. Resolve this repository-relative path separately at the build boundary.
export const generator = "tools/export-profile.ts";
export type Profile = {
  framework: string;
  type: string;
  key: string;
  frameworks: readonly string[];
};
// Without a provider profile, the plain request exports definitions and the
// enriched request exports the complete consolidated document.
export type Request = {
  name: string;
  profile?: Profile;
  supported: boolean;
  enriched?: boolean;
};

// The schema supplies the request vocabulary. Only the consolidated document
// can turn a request into a download (20A). Normalize case before membership.
export function requests(source: unknown, schema: unknown): Request[] {
  const meta = fields(fields(fields(source).info).meta);
  if (meta.overlay === true || meta.overlay_name !== undefined || meta.generated === true)
    throw new Error(
      "Use the original consolidated source, never an overlay or generated document.",
    );
  const profiles = fields(meta.profiles);
  const result: Request[] = [{ name: "definitions", supported: true }];
  const types = enumeration(schema, "certification_type");
  const scope = (type: string) => (type === "Rev5" ? "rev5" : type);
  const frameworks = types.map(scope);
  const classes = new Set(enumeration(schema, "class_name").map((name) => name.toLowerCase()));
  for (const type of types) {
    const framework = scope(type);
    const selected = profiles[framework];
    const declared = Array.isArray(selected)
      ? selected.map((key) => String(key).toLowerCase())
      : [];
    for (const key of classes)
      result.push({
        name: framework + "-" + key,
        profile: { framework, type, key, frameworks },
        supported: declared.includes(key),
      });
  }
  for (const [framework, keys] of Object.entries(profiles)) {
    if (
      !Array.isArray(keys) ||
      keys.some(
        (key) =>
          !result.some(
            (r) =>
              r.profile?.framework === framework && r.profile.key === String(key).toLowerCase(),
          ),
      )
    )
      throw new Error("Unrecognized profile in /info/meta/profiles/" + framework + ".");
  }
  const providers = result.filter((request) => request.profile);
  result.push({ name: "consolidated-enriched", supported: true, enriched: true });
  for (const request of providers)
    result.push({ ...request, name: request.name + "-enriched", enriched: true });
  const names = new Set<string>();
  for (const { name } of result) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name) || names.has(name))
      throw new Error("Ambiguous or unsafe request name " + name);
    names.add(name);
  }
  return result;
}

type Data = Record<string, Record<string, Record<string, Fields>>>;

function processes(records: Records, { framework, type, key, frameworks }: Profile) {
  const name = key.toUpperCase();
  const selected = new Map<string, { data: Data; used: Map<Declaration, Set<string>> }>();
  for (const rule of records.rules) {
    const { bucket, process, subset } = rule.group;
    if (bucket !== "all" && bucket !== framework) continue;
    // Validation indexes and resolvers are independent of tools/rules and the
    // exporter. Each choice retains its own audience, paths, type and class.
    const choices = membership(rule).profiles.filter(
      (choice) =>
        choice.declaration.dimensions.stakeholder === "Providers" &&
        choice.type === type &&
        choice.classes.includes(name),
    );
    if (!choices.length) continue;
    const entry = selected.get(process) ?? {
      data: {} as Data,
      used: new Map<Declaration, Set<string>>(),
    };
    for (const { declaration, path } of choices) {
      const paths = entry.used.get(declaration) ?? new Set<string>();
      paths.add(path);
      entry.used.set(declaration, paths);
    }
    const groups = (entry.data[bucket] ??= {});
    (groups[subset] ??= {})[rule.id] = contentFor(rule).forClass(name).fields;
    selected.set(process, entry);
  }

  const source = fields(fields(records.source.value).FRR);
  const output: Record<string, unknown> = {};
  for (const [process, { data, used }] of selected) {
    const info = fields(fields(source[process]).info);
    function scope(header: Fields, bucket: string) {
      if (!header.subsets) return header;
      const subsets: Record<string, unknown> = {};
      for (const [d, selectedPaths] of used) {
        if (d.scope !== bucket) continue;
        const order = d.fields.display_order;
        if (!Array.isArray(order)) throw new Error("Missing display_order at " + d.pointer);
        const { stakeholder, profiles } = d.dimensions;
        const paths = profiles
          .filter((p) => p.type === type && selectedPaths.has(p.path))
          .map((p) => p.path);
        subsets[d.id] = {
          ...d.fields,
          applicability: {
            stakeholder,
            profiles: { [type]: Object.fromEntries(paths.map((path) => [path, [name]])) },
          },
          display_order: order.filter((id) =>
            Object.values(data).some((groups) => Object.hasOwn(groups[d.id] ?? {}, id)),
          ),
        };
      }
      return { ...header, subsets };
    }
    const common = { ...info };
    for (const [field, value] of Object.entries(info)) {
      if (frameworks.includes(field)) {
        if (field === framework) common[field] = scope(fields(value), framework);
        else delete common[field];
      }
    }
    output[process] = { info: scope(common, "all"), data };
  }
  return output;
}

function indicators(records: Records, key: string) {
  const themes = fields(fields(records.source.value).KSI);
  const output = Object.fromEntries(
    Object.entries(themes).map(
      ([id, theme]) =>
        [id, { ...fields(theme), indicators: {} as Record<string, Fields> }] as const,
    ),
  );
  for (const indicator of records.indicators)
    output[indicator.theme]!.indicators[indicator.id] = contentFor(indicator).forClass(
      key.toUpperCase(),
    ).fields;
  return output;
}

function controls(records: Records, key: string) {
  // 20G. Never infer baseline membership from the exporter's MUST filter.
  const baseline = records.rules.find((r) => r.pointer === "/FRR/FRC/data/rev5/CSF/FRC-CSF-BSL");
  const list = baseline?.variants.find((v) => v.id === key)?.fields.rev5_controls_list;
  if (!object(list)) throw new Error("Missing FRC-CSF-BSL list for Class " + key.toUpperCase());
  const ctl = fields(fields(records.source.value).CTL);
  const output: Record<string, Record<string, unknown>> = {};
  for (const [family, ids] of Object.entries(list)) {
    if (!Array.isArray(ids)) throw new Error("Invalid FRC-CSF-BSL family " + family);
    for (const label of ids) {
      const id = String(label).replace(/ \((\d+)\)$/, "-$1");
      const record = fields(ctl[family])[id];
      if (!object(record)) throw new Error("Missing source control " + family + "/" + id);
      (output[family] ??= {})[id] = {
        ...record,
        varies_by_class: { [key]: fields(record.varies_by_class)[key] },
        assess_yearly_by_class: { [key]: fields(record.assess_yearly_by_class)[key] },
      };
    }
  }
  return output;
}

// Only effective FRR and KSI fields change their source pointer. Look up the
// selected override first, including numbers nested inside replacement objects.
export function projectionNumbers(source: Snapshot, profile?: Profile) {
  return (pointer: string) => {
    if (profile) {
      const record =
        /^(\/FRR\/[^/]+\/data\/[^/]+\/[^/]+\/[^/]+|\/KSI\/[^/]+\/indicators\/[^/]+)(\/.*)$/.exec(
          pointer,
        );
      if (record) {
        const override = record[1] + "/varies_by_class/" + profile.key + record[2];
        const token = source.numberToken?.(override);
        if (token !== undefined) return token;
      }
    }
    return source.numberToken?.(pointer);
  };
}

export function expected(records: Records, profile?: Profile): Fields {
  const root = fields(records.source.value);
  const { default_artifacts, ...header } = fields(root.info);
  const info: Record<string, unknown> = {
    ...header,
    meta: {
      ...fields(header.meta),
      generated: true,
      source: generator,
      profiles: profile ? { [profile.framework]: [profile.key] } : {},
    },
  };
  if (!profile) return { info, FRD: root.FRD };
  const { framework, key } = profile;
  if (object(default_artifacts))
    info.default_artifacts =
      framework === "20x" ? default_artifacts : { FRR: default_artifacts.FRR };
  const FRR = processes(records, profile);
  if (framework === "20x") return { info, FRR, KSI: indicators(records, key) };
  if (framework === "rev5") return { info, FRR, CTL: controls(records, key) };
  throw new Error("No consolidated projection contract for " + framework);
}
