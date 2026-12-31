import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  base,
  distributionFiles,
  generator,
  history,
  maxArchive,
  prepareDistribution,
  rulesFile,
  schemaFile,
  sha,
  strictJSON,
} from "fedramp-rules-validation/distribution";
import { releaseName } from "../rules/version";
import type { RulesDocument } from "../rules/types";

export const project = resolve(import.meta.dir, "../..");
const configName = "tools/configs/validation.json";
const rulesConfig = "tools/configs/rules.json";
export const config = join(project, configName);

function directory(path: string) {
  if (!lstatSync(path).isDirectory()) throw new Error("Expected a directory, not a link: " + path);
}

function read(root: string, name: string) {
  const path = join(root, name);
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > maxArchive) throw new Error("Invalid file " + name);
  return readFileSync(path);
}

// A stable, sorted project-relative inventory, independent of the install path.
function inputs() {
  const paths = [
    "schemas/" + schemaFile,
    "tools/scripts/setup-validation.sh",
    "mise.toml",
    generator,
    rulesConfig,
    "tools/tsconfig.json",
    "tools/validation/tsconfig.json",
    "tools/validation/data/order-config.json",
    "tools/package.json",
    "tools/validation/package.json",
    "tools/bun.lock",
    "tools/validation/bun.lock",
    ".github/workflows/release.yml",
  ];
  for (const dir of [
    "tools/ci",
    "tools/rules",
    "tools/validation/src",
    "tools/release",
    ".github/actions",
  ]) {
    const folder = join(project, dir);
    directory(folder);
    for (const path of readdirSync(folder, { recursive: true, encoding: "utf8" }))
      if (/\.(?:ts|yml|sh)$/.test(path)) paths.push(dir + "/" + path);
  }
  const hashes = Object.fromEntries(paths.sort().map((name) => [name, sha(read(project, name))]));
  // Bind only configuration and history used to produce this distribution.
  const { schema, ordering, sources } = strictJSON(configName, read(project, configName)).value as {
    schema: string;
    ordering: string;
    sources: { id: string; role: string; path: string }[];
  };
  const selected = sources.filter((s) => s.role === "consolidated");
  if (
    resolve(project, "tools/configs", ordering) !==
      join(project, "tools/validation/data/order-config.json") ||
    selected.length !== 1 ||
    selected[0]!.id !== "consolidated" ||
    resolve(project, "tools/configs", selected[0]!.path) !== join(project, rulesFile) ||
    resolve(project, "tools/configs", schema) !== join(project, "schemas", schemaFile)
  )
    throw new Error("Validation configuration does not match the release inputs.");
  hashes[configName] = sha(JSON.stringify({ schema, ordering, sources: selected }));
  const bytes = read(project, rulesFile);
  hashes[rulesFile] = sha(bytes);
  const source = strictJSON(rulesFile, bytes);
  const entries = history(project, source);
  hashes["CHANGELOG.yml"] = sha(JSON.stringify({ [base]: entries }));
  return { hashes, source, current: entries[0]! };
}

function identity(dir: string, commit: string, original?: ReturnType<typeof inputs>) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error("Invalid commit SHA.");
  directory(dir);
  directory(join(dir, "tools"));
  const { hashes: current, source, current: entry } = inputs();
  const version = releaseName((source.value as RulesDocument).info);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*\.v[0-9]{2}$/.test(version))
    throw new Error("Invalid release version.");
  const asset = base + "-" + version + ".zip";
  const payload = [asset, "manifest.json", "release-notes.md", "evidence.json", generator];
  if (readdirSync(dir).length !== payload.length || readdirSync(join(dir, "tools")).length !== 1)
    throw new Error("Unexpected candidate files.");
  const files = new Map(payload.map((name) => [name, read(dir, name)]));
  const json = (name: string) =>
    strictJSON(name, files.get(name)!).value as Record<string, unknown>;
  const manifest = json("manifest.json"),
    evidence = json("evidence.json");
  if (original && JSON.stringify(current) !== JSON.stringify(original.hashes))
    throw new Error("Inputs changed during preparation.");
  if (
    manifest.version !== version ||
    manifest.commit !== commit ||
    manifest.asset !== asset ||
    evidence.asset !== asset ||
    evidence.release !== true ||
    evidence.changelog !== current["CHANGELOG.yml"] ||
    evidence.source !== current[rulesFile] ||
    evidence.schema !== current["schemas/" + schemaFile] ||
    evidence.generator !== current[generator] ||
    evidence.generator !== sha(files.get(generator)!)
  )
    throw new Error("Candidate input, generator or manifest mismatch.");
  const hashes = Object.fromEntries(payload.map((name) => [name, sha(files.get(name)!)]));
  const digest = sha(JSON.stringify([commit, current, hashes]));
  return {
    version,
    asset,
    commit,
    digest,
    eligible: entry.release,
    dir,
    zip: files.get(asset)!,
    notes: files.get("release-notes.md")!.toString(),
    zipHash: hashes[asset]!,
  };
}

export async function prepare(dir: string, commit: string) {
  const before = inputs();
  const exporter = strictJSON("exporter config", read(project, rulesConfig)).value as Record<
    string,
    string
  >;
  if (
    resolve(project, "tools/configs", exporter.rulesFile!) !== join(project, rulesFile) ||
    resolve(project, "tools/configs", exporter.schemaFile!) !== join(project, "schemas", schemaFile)
  )
    throw new Error("Exporter configuration does not match the release inputs.");
  await prepareDistribution(project, dir, commit);
  return identity(dir, commit, before);
}

export function check(dir: string, commit: string, digest: string) {
  const value = identity(dir, commit);
  if (value.digest !== digest) throw new Error("Candidate SHA-256 mismatch.");
  return value;
}

export type Candidate = ReturnType<typeof check>;

export function inspect(candidate: Candidate, publish = false) {
  if (publish && !candidate.eligible) throw new Error("Publication requires release: true.");
  const members = distributionFiles(candidate.zip, candidate.version);
  for (const file of [rulesFile, schemaFile]) {
    const path = file === schemaFile ? "schemas/" + file : file;
    if (!members.get("fcr-" + candidate.version + "/" + file)?.equals(read(project, path)))
      throw new Error("Mismatched release input " + file);
  }
  return members;
}
