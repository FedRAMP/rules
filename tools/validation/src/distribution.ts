// Offline boundary shared by the host's candidate CLI and workflow consumer.
// Service credentials and publication policy do not belong in the package.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "./core/json";
import { renderText } from "./core/render";
import { fields } from "./fedramp/records";
import { openRules } from "./suites/rules";
import { build } from "./outputs/build";
import { agreement, changelog, section } from "./outputs/changelog";
import { qualified, type Entry } from "./outputs/history";
import { requests } from "./outputs/profiles";
import {
  compact,
  readArchive,
  compactName,
  rulesFile,
  schemaFile,
  downloadName,
} from "./outputs/archive";

export { sha } from "./outputs/build";
export { generator } from "./outputs/profiles";
export { versionKey, compareVersions } from "./outputs/history";
export { base, rulesFile, schemaFile, maxArchive } from "./outputs/archive";
export { renderOutputs } from "./suites/outputs";

export function strictJSON(name: string, bytes: Uint8Array) {
  const { snapshot, duplicates, errors } = parse(name, bytes);
  if (!snapshot || errors.length || duplicates.length)
    throw new Error(name + ": " + JSON.stringify([...duplicates, ...errors]));
  return snapshot;
}

export function history(project: string, source: ReturnType<typeof strictJSON>) {
  const log = changelog(readFileSync(join(project, "CHANGELOG.yml")), () => {});
  if (!log.snapshot || log.issues.length)
    throw new Error("Invalid CHANGELOG.yml " + JSON.stringify(log.issues));
  const data = fields(log.snapshot.value);
  const { issues } = agreement(log.snapshot, source);
  if (issues.length) throw new Error("CHANGELOG.yml " + JSON.stringify(issues));
  return data[section] as Entry[];
}

export async function prepareDistribution(project: string, keep: string, commit: string) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error("Expected the full commit SHA.");
  const { result, session, files } = await openRules(
    join(project, "tools/configs/validation.json"),
    true,
  );
  const source = session?.sources.get("consolidated");
  if (result.status || !source || !session?.schema)
    throw new Error("Release prerequisites failed. " + renderText({ result, files }));
  const consolidated = history(project, source);
  const local = await build(
    {
      project,
      source,
      schema: session.schema,
      consolidated,
      release: true,
      commit,
      requests: requests(source.value, session.schema.value),
    },
    keep,
  );
  local.cleanup();
}

// Packaging policy lives at the production boundary, separate from 27C's
// comparison of available pairs in the ordinary output suite.
export function distributionFiles(bytes: Buffer, version: string) {
  const members = readArchive(bytes);
  const prefix = "fcr-" + version + "/";
  function read(name: string) {
    const bytes = members.get(prefix + name);
    if (!bytes) throw new Error("Missing " + prefix + name);
    return strictJSON(name, bytes);
  }
  const source = read(rulesFile),
    schema = read(schemaFile);
  const info = fields(fields(source.value).info);
  const baseline = fields(info.meta).baseline;
  if (
    typeof baseline !== "string" ||
    typeof info.version !== "string" ||
    !/^[0-9]{2}$/.test(info.version) ||
    qualified(baseline, info.version) !== version
  )
    throw new Error("Mismatched dataset metadata for " + version);
  const expected = [
    rulesFile,
    schemaFile,
    ...requests(source.value, schema.value)
      .filter((r) => r.supported)
      .map(downloadName),
  ];
  if (members.size !== expected.length * 2)
    throw new Error("Unexpected ZIP inventory for " + version);
  for (const name of expected) {
    const readable = members.get(prefix + name);
    if (!readable || !members.get(prefix + compactName(name))?.equals(compact(readable)))
      throw new Error("Inconsistent JSON pair " + name);
  }
  return members;
}
