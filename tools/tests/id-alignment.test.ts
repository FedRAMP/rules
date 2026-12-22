import { rulesTest, RulesFailure } from "./rules-test";

import { collectIdAlignmentIssues } from "../src/id-alignment";

rulesTest(
  "all requirement IDs align with their parent containers",
  (document) => {
    const issues = collectIdAlignmentIssues(document);
    if (issues.length)
      throw new RulesFailure(
        issues.map(({ path, oldKey, newKey, status }) =>
          status === "skipped_collision"
            ? `${path} — Resolve the ID conflict between ${oldKey} and ${newKey}.`
            : `${path} — Change ${oldKey} to ${newKey} to match the parent subset.`,
        ),
      );
  },
);
