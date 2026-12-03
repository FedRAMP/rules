import { releaseName, rulesVersionPattern } from "./version";
import { relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { getRepoRoot, getResolvedPaths } from "./config";
import type { RulesDocument } from "./types";

export type LatestCommitMetadata =
  | { date: string; shortHash: string }
  | { warning: string };

export interface MetadataFreshnessWarning {
  field: "info.last_updated" | "info.version" | "git";
  message: string;
}

export function latestCommitMetadata(
  cwd: string = getRepoRoot(),
): LatestCommitMetadata {
  const result = Bun.spawnSync({
    cmd: ["git", "log", "-1", "--format=%cs%n%h"],
    cwd,
  });

  if (result.exitCode !== 0) {
    return {
      warning:
        "Could not determine the most recent git commit date for metadata freshness.",
    };
  }

  const [date, shortHash] = result.stdout.toString().trim().split("\n");

  if (!date || !shortHash) {
    return {
      warning:
        "Could not parse the most recent git commit date for metadata freshness.",
    };
  }

  return { date, shortHash };
}

export function collectMetadataFreshnessWarnings(
  document: RulesDocument,
  commit: LatestCommitMetadata,
): MetadataFreshnessWarning[] {
  if ("warning" in commit) {
    return [{ field: "git", message: commit.warning }];
  }

  const warnings: MetadataFreshnessWarning[] = [];

  if (document.info.last_updated !== commit.date) {
    warnings.push({
      field: "info.last_updated",
      message: `info.last_updated is ${JSON.stringify(
        document.info.last_updated,
      )}; expected ${JSON.stringify(commit.date)} from commit ${commit.shortHash}.`,
    });
  }

  if (!rulesVersionPattern.test(document.info.version)) {
    warnings.push({
      field: "info.version",
      message: `info.version is ${JSON.stringify(
        document.info.version,
      )}; expected a two-digit string such as "33".`,
    });
  }

  return warnings;
}

function contentForVersionCheck(document: RulesDocument) {
  const { version, last_updated, ...info } = document.info;
  return { ...document, info };
}

export function collectVersionIncrementWarnings(
  document: RulesDocument,
  { repoRoot, rulesPath }: { repoRoot: string; rulesPath: string } = getResolvedPaths(),
): MetadataFreshnessWarning[] {
  // The schema reports missing baseline or invalid version fields.
  if (!document.info.meta?.baseline || !rulesVersionPattern.test(document.info.version)) return [];

  const path = relative(repoRoot, rulesPath);
  const git = (...args: string[]) =>
    Bun.spawnSync(["git", ...args], { cwd: repoRoot, maxBuffer: 32 * 1024 * 1024 });
  const historyWarning: MetadataFreshnessWarning = {
    field: "git",
    message: "Could not compare rules versions against repository history.",
  };
  const history = git("log", "-2", "--format=%H", "--", path);
  if (history.exitCode !== 0) return [historyWarning];

  const content = contentForVersionCheck(document);
  for (const hash of history.stdout.toString().trim().split("\n").filter(Boolean)) {
    const snapshot = git("show", `${hash}:${path}`);
    if (snapshot.exitCode !== 0) return [historyWarning];
    let previous: RulesDocument;
    try {
      previous = JSON.parse(snapshot.stdout.toString());
      if (!previous?.info || typeof previous.info.version !== "string") return [historyWarning];
    } catch {
      return [historyWarning];
    }
    // Git history may store the combined name or an older date-based identifier.
    const priorName = rulesVersionPattern.test(previous.info.version) && previous.info.meta
      ? releaseName(previous.info)
      : previous.info.version;
    const prefix = `${document.info.meta.baseline}.v`;
    if (!priorName.startsWith(prefix)) return [];
    const priorMinor = priorName.slice(prefix.length);
    if (!/^[0-9]+$/.test(priorMinor) || Number(document.info.version) > Number(priorMinor)) return [];
    if (priorName !== releaseName(document.info) ||
        !isDeepStrictEqual(content, contentForVersionCheck(previous))) {
      return [{
        field: "info.version",
        message: `The rules at ${hash.slice(0, 7)} already use ${priorName}. Manually increment info.version for this update.`,
      }];
    }
  }
  return [];
}
