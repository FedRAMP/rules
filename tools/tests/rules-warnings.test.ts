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
import { labelFindings, rulesTest } from "./rules-test";

const commit = latestCommitMetadata();
rulesTest("report metadata and subset warnings", (document, rulesPath) => {
  const metadata = [
    ...collectMetadataFreshnessWarnings(document, commit),
    ...collectVersionIncrementWarnings(document, {
      repoRoot: getRepoRoot(),
      rulesPath,
    }),
  ];
  const warnings = [
    ...metadata.map((w) => `${w.field}: ${w.message}`),
    ...collectFrrSubsetForceOrderWarnings(document).map(
      (w) => `${w.location}: ${w.message}`,
    ),
    ...collectFrrUnusedSubsetWarnings(document).map(
      (w) => `${w.location}: ${w.message}`,
    ),
  ];
  if (warnings.length)
    console.warn(labelFindings(rulesPath, warnings.join("\n")));
});
