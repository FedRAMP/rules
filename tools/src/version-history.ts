import { rulesVersionPattern } from "./version";
import history from "../version-history.json";
import type { RulesDocument, UpdatedEntry } from "./types";

type Release = (typeof history.consolidated)[number];

// Git first appearance breaks ties. Some early previews have dates out of order.
function chronological(entries: Release[]) {
  return entries.toSorted((a, b) =>
    a.last_updated.localeCompare(b.last_updated),
  );
}

const releases = {
  consolidated: chronological(history.consolidated),
  overlay: chronological(history.overlay),
};

export function versionForDate(
  dataset: keyof typeof releases,
  date: string,
  containsUpdate: (release: Release) => boolean,
): string {
  const candidates = releases[dataset].filter((r) => r.last_updated >= date);
  const first = candidates[0];
  if (!first) throw new Error(`No ${dataset} version on or after ${date}.`);
  const tied = candidates.filter((r) => r.last_updated === first.last_updated);
  if (tied.length === 1) return first.version;
  const match = tied.find(containsUpdate);
  if (!match)
    throw new Error(
      `Cannot resolve ${dataset} versions on ${first.last_updated}.`,
    );
  return match.version;
}

export function versionOrder(
  document: RulesDocument,
): ReadonlyMap<string, number> {
  const dataset = document.info?.meta?.overlay ? "overlay" : "consolidated";
  const order = new Map(releases[dataset].map((r, i) => [r.version, i]));
  // A new working version has no first commit until the maintainer commits it.
  const current = document.info?.version;
  const latest = releases[dataset].at(-1)!.version;
  if (current && rulesVersionPattern.test(current) && current > latest) {
    order.set(current, order.size);
  }
  return order;
}

export function compareVersions(
  order: ReadonlyMap<string, number>,
  left: string,
  right: string,
): number {
  return (order.get(left) ?? -1) - (order.get(right) ?? -1);
}

export function recordUpdate(
  entity: { updated?: UpdatedEntry[] },
  version: string,
  comment: string,
): void {
  const entries = (entity.updated ??= []);
  const existing = entries.find((entry) => entry.version === version);
  if (!existing) {
    entries.unshift({ version, comment });
  } else if (!existing.comment.includes(comment)) {
    existing.comment = [existing.comment, comment].filter(Boolean).join(" ");
  }
}
