import { test } from "bun:test";
import { basename } from "node:path";
import { getResolvedPaths } from "../src/config";
import { reportFinding } from "../src/check-summary";
import { loadRulesDocument } from "../src/rules";
import type { RulesDocument } from "../src/types";

const { rulesPath, overlayPath } = getResolvedPaths();
export const rulesFiles = [rulesPath, overlayPath];

export class RulesFailure extends Error {
  constructor(
    readonly findings: string[],
    details = findings.join("\n"),
  ) {
    super(details);
  }
}

export function warn(path: string, message: string) {
  reportFinding({ level: "warning", source: basename(path), message });
}

export function labelFindings(path: string, text: string): string {
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => `${basename(path)}: ${line.trimStart()}`)
    .join("\n");
}

// Register one test per check. A failure reading or checking one input must
// still allow the same check to report findings from the other input.
export function rulesTest(
  title: string,
  check: (
    document: RulesDocument,
    path: string,
    base?: RulesDocument,
  ) => void | Promise<void>,
) {
  test(title, async () => {
    const failures: string[] = [];
    for (const path of rulesFiles) {
      try {
        await check(
          loadRulesDocument(path),
          path,
          path === rulesPath ? undefined : loadRulesDocument(rulesPath),
        );
      } catch (error) {
        const details = error instanceof Error ? error.message : String(error);
        const findings =
          error instanceof RulesFailure
            ? error.findings
            : [`${title}\n${details}`];
        for (const message of findings) {
          reportFinding({
            level: "error",
            test: title,
            source: basename(path),
            message,
          });
        }
        failures.push(labelFindings(path, details));
      }
    }
    if (failures.length) throw new Error(failures.join("\n"));
  });
}
