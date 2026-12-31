// The producer rolls up actual entries. The independent release.boundaries
// check compares the emitted manifest to the verifier's full-history walk.
export type Entry = {
  version: string;
  last_updated: string;
  release: boolean;
  rules: string[];
  schema: string[];
  contributors?: string[];
  tooling?: string[];
  commit?: string;
};

export function qualified(baseline: string, version: string) {
  return /^[0-9]{2}$/.test(version) ? baseline + ".v" + version : version;
}

export function versionKey(version: string) {
  const current =
    /^([A-Za-z0-9][A-Za-z0-9_-]*)\.v([0-9]{2}|[1-9][0-9]{2,})$/.exec(version);
  if (current) return { baseline: current[1]!, minor: BigInt(current[2]!) };
  const dated = /^(2026\.\d\d\.\d\d)(?:\.(\d{2,}))?$/.exec(version);
  if (dated) {
    const day = dated[1]!.replaceAll(".", "-");
    if (new Date(day).toISOString().slice(0, 10) === day)
      return { baseline: "", date: day, minor: BigInt(dated[2] ?? 0) };
  }
  throw new Error("Invalid release identifier " + version);
}

export function compareVersions(a: string, b: string) {
  const x = versionKey(a),
    y = versionKey(b);
  const left = x.baseline || x.date!,
    right = y.baseline || y.date!;
  if (!!x.baseline !== !!y.baseline) return x.baseline ? 1 : -1;
  if (left !== right) return left < right ? -1 : 1;
  return x.minor < y.minor ? -1 : x.minor === y.minor ? 0 : 1;
}

export function rollup(entries: Entry[], baseline: string) {
  const boundary = entries.findIndex((entry, i) => i > 0 && entry.release);
  return entries
    .slice(0, boundary < 0 ? entries.length : boundary)
    .map((entry) => ({
      ...entry,
      version: qualified(baseline, entry.version),
    }));
}

export function renderNotes(entries: Entry[]) {
  const lines = [
    "For additional information on this release, please review the " +
      "[FedRAMP Consolidated Rules for 2026 Changelog](https://www.fedramp.gov/2026/changelog).",
    "",
  ];
  const credits = new Map<string, string>();
  for (const entry of entries) {
    lines.push("## " + entry.version, "");
    for (const [key, heading] of [
      ["rules", "Rules Changes"],
      ["schema", "Schema And Structure Changes"],
    ] as const) {
      if (entry[key].length)
        lines.push(
          "### " + heading,
          "",
          ...entry[key].map((s) => "- " + s),
          "",
        );
    }
    for (const handle of entry.contributors ?? []) {
      const key = handle.toLowerCase();
      if (!credits.has(key)) credits.set(key, handle);
    }
  }
  if (credits.size)
    lines.push("## Contributors", "", [...credits.values()].join(", "), "");
  return lines.join("\n");
}
