import { compareVersions, versionKey } from "fedramp-rules-validation/distribution";

export function nextVersion(previous: string) {
  const { baseline, minor } = versionKey(previous);
  if (!baseline || minor >= 99n) return;
  return baseline + ".v" + String(minor + 1n).padStart(2, "0");
}

type Release = { tag_name: string; draft: boolean; prerelease: boolean };

// An identical retry or explicit replacement has already passed the release
// client's tag, metadata, immutability and asset checks before reaching here.
export function requirePublicationVersion(
  candidate: string,
  releases: Release[],
  reissue: boolean,
) {
  const published = releases
    .filter((r) => !r.draft && !r.prerelease && /^CR\d+\.v\d{2,}$/.test(r.tag_name))
    .map((r) => r.tag_name)
    .sort(compareVersions);
  const latest = published.at(-1);
  if (!latest) throw new Error("Cannot establish the latest published consolidated version.");
  if (reissue && candidate === latest) return;
  const expected = nextVersion(latest);
  if (!expected) throw new Error("Review the baseline before advancing beyond " + latest + ".");
  if (candidate !== expected)
    throw new Error("After " + latest + " publish " + expected + ". Received " + candidate + ".");
}
