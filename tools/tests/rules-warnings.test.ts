import { getRepoRoot } from "../src/config";
import {
  collectFrrSubsetForceOrderWarnings,
  collectFrrUnusedSubsetWarnings,
} from "../src/consistency";
import {
  collectMetadataFreshnessWarnings,
  collectVersionIncrementWarnings,
  latestCommitMetadata,
} from "../src/metadata-freshness";
import { rulesTest, warn } from "./rules-test";

const commit = latestCommitMetadata();
rulesTest("report metadata and subset warnings", (document, rulesPath) => {
  const metadata = [
    ...collectMetadataFreshnessWarnings(document, commit),
    ...collectVersionIncrementWarnings(document, {
      repoRoot: getRepoRoot(),
      rulesPath,
    }),
  ];
  for (const { message } of metadata) warn(rulesPath, message);
  for (const { location, message } of collectFrrSubsetForceOrderWarnings(
    document,
  )) {
    warn(rulesPath, `${location} — Reorder the rule groups. ${message}`);
  }
  for (const { location, message } of collectFrrUnusedSubsetWarnings(
    document,
  )) {
    warn(
      rulesPath,
      `${location} — ${message} Add rules or remove the unused declaration.`,
    );
  }
});
