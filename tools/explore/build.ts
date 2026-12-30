import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { getRuleScope, resolveSubsetProfiles } from "../rules/class-content";
import { visitRequirements } from "../rules/traversal";
import type { CertificationPath, ClassName, RulesDocument } from "../rules/types";
import { releaseName } from "../rules/version";
import { qualified } from "../validation/src/outputs/history";

const root = resolve(import.meta.dir, "../..");
const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function page() {
  let html = read("index.html");
  const script = (file: string) => read(file).replace(/^export\s+/gm, "");
  const sources = {
    STYLE: read("style.css") + "\n" + read("graph.css"),
    MODEL: script("model.js"),
    GRAPH: script("graph.js"),
    APP: script("app.js"),
  };
  for (const [name, source] of Object.entries(sources)) {
    const marker = `/* INLINE_${name} */`;
    if (!html.includes(marker)) throw new Error("Missing HTML placeholder " + marker);
    html = html.replace(marker, () => source);
  }
  return html;
}

type Coverage = { type: "20x" | "Rev5"; path: CertificationPath; classes: ClassName[] };

// Provider exports retain the union of a subset's paths. Resolve each rule
// against the original declarations before class overrides are projected away.
export function ruleApplicability(document: Pick<RulesDocument, "FRR">) {
  const result: Record<string, Coverage[]> = {};
  visitRequirements(document, ({ id, location, requirement }) => {
    const scope = getRuleScope(document, location);
    const rows: Coverage[] = [];
    for (const subset of scope.subsets) {
      if (!requirement.affects.includes(subset.applicability.stakeholder)) continue;
      for (const type of ["20x", "Rev5"] as const) {
        if (scope.type && scope.type !== type) continue;
        for (const { path, classes } of resolveSubsetProfiles(requirement, subset, type)) {
          const row = rows.find((r) => r.type === type && r.path === path);
          if (row) row.classes = [...new Set([...row.classes, ...classes])].sort();
          else rows.push({ type, path, classes });
        }
      }
    }
    result[id] = rows;
  });
  return result;
}

export function currentChangelog(text: string, baseline: string, version: string) {
  const log = Bun.YAML.parse(text) as {
    "fedramp-consolidated-rules"?: { version: string; rules: unknown }[];
  };
  const entries = log?.["fedramp-consolidated-rules"];
  const rules = entries?.find((entry) => qualified(baseline, entry.version) === version)?.rules;
  return Array.isArray(rules) && rules.every((item) => typeof item === "string") ? rules : null;
}

function enriched(...args: string[]) {
  // The public exporter checks the source schema and control metadata.
  const output = execFileSync(
    process.execPath,
    ["--no-install", "--no-env-file", "tools/export-profile.ts", ...args, "--enriched"],
    { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  return JSON.parse(output);
}

export function buildExplorer(out = join(root, "dist/explore")) {
  const html = page();
  const document: RulesDocument = enriched("consolidated");
  const { info } = document;
  const version = releaseName(info);
  const data: Record<string, unknown> = { consolidated: document };
  for (const [type, classes] of Object.entries(info.meta.profiles)) {
    for (const letter of classes) {
      const key = type + "-" + letter.toLowerCase();
      const profile = enriched(type, letter);
      if (releaseName(profile.info) !== version || profile.info.last_updated !== info.last_updated)
        throw new Error("Inconsistent explorer version for " + key);
      data[key] = profile;
    }
  }
  const log = join(root, "CHANGELOG.yml");
  const manifest = {
    version,
    date: info.last_updated,
    commit: git("rev-parse", "HEAD"),
    branch: git("branch", "--show-current") || process.env.GITHUB_REF_NAME || "HEAD",
    files: Object.fromEntries(Object.keys(data).map((key) => [key, "data/" + key + ".min.json"])),
    changelog: existsSync(log)
      ? currentChangelog(readFileSync(log, "utf8"), info.meta.baseline, version)
      : null,
    applicability: ruleApplicability(document),
  };

  mkdirSync(join(out, "data"), { recursive: true });
  for (const [key, file] of Object.entries(manifest.files))
    writeFileSync(join(out, file), JSON.stringify(data[key]));
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest));
  writeFileSync(join(out, "index.html"), html);
}

if (import.meta.main) buildExplorer();
