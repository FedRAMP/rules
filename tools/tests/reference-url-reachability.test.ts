import { test } from "bun:test";
import { basename, resolve } from "node:path";
import {
  hasRecentReferenceUrlCheck,
  recordReferenceUrlCheck,
  referenceUrlHash,
} from "../src/reference-url-cache";
import {
  collectReferenceUrls,
  collectReferenceUrlIssues,
} from "../src/reference-urls";
import { loadRulesDocument } from "../src/rules";

import { rulesFiles } from "./rules-test";

// Inspect one combined tree so identical URLs share one request and cache.
const readErrors: string[] = [];
const rulesDocument = Object.fromEntries(
  rulesFiles.map((path) => {
    try {
      return [basename(path), loadRulesDocument(path)];
    } catch (error) {
      // The rules-file tests report read and parse failures. Check reachable
      // inputs even when another document cannot be loaded.
      readErrors.push(
        `${basename(path)}: ${error instanceof Error ? error.message : error}`,
      );
      return [basename(path), {}];
    }
  }),
);
const targets = collectReferenceUrls(rulesDocument);
const targetCount = targets.length;
const cachePath = resolve(
  import.meta.dir,
  "../node_modules/.cache/reference-url-check",
);
const urlHash = referenceUrlHash(targets);
const recentlyChecked =
  !readErrors.length &&
  !process.env.FEDRAMP_FRESH_URL_CHECK &&
  hasRecentReferenceUrlCheck(cachePath, urlHash);
const requestTimeoutMs = 10_000;

(recentlyChecked ? test.skip : test)(
  `check ${targetCount} reference and notification target URLs and warn about reachability issues${recentlyChecked ? " (unchanged URLs checked within the last hour)" : ""}`,
  async () => {
    const issues = await collectReferenceUrlIssues(rulesDocument, {
      timeoutMs: requestTimeoutMs,
    });
    if (issues.length > 0) {
      console.warn(
        issues
          .map((issue) => {
            const location = issue.location.replace(".json.", ".json: ");
            return `${location}: ${issue.message.replace(/\n\s*/g, " ")}`;
          })
          .join("\n"),
      );
    }
    if (readErrors.length) throw new Error(readErrors.join("\n"));
    recordReferenceUrlCheck(cachePath, urlHash);
  },
  // Allow every request its full deadline, plus runner overhead. Requests are
  // concurrent and deduplicated, so this is a conservative upper bound.
  targetCount * requestTimeoutMs + 5_000,
);
