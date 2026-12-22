import { rulesTest, RulesFailure } from "./rules-test";

import { findForceIssues } from "../src/keywords";

rulesTest(
  "all force values match the first normative keyword in each statement",
  (document) => {
    const issues = findForceIssues(document);
    if (issues.length)
      throw new RulesFailure(
        issues.map(
          ({ location, message }) =>
            `${location} — Match the force to the statement. ${message}`,
        ),
      );
  },
);
