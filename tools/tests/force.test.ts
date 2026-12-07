import { rulesTest } from "./rules-test";
import { expect } from "bun:test";

import { findForceIssues } from "../src/keywords";

rulesTest("all force values match the first normative keyword in each statement", (document) => {
  const issues = findForceIssues(document);
  expect(issues).toEqual([]);
});
