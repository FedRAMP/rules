import { rulesTest } from "./rules-test";
import { expect } from "bun:test";

import { collectIdAlignmentIssues } from "../src/id-alignment";

rulesTest("all requirement IDs align with their parent containers", (document) => {
  const issues = collectIdAlignmentIssues(document);
  expect(issues).toEqual([]);
});
