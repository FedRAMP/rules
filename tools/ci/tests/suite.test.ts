import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { unregistered } from "../../validation/tests/registration";
import { offlineChecks } from "./offline";
import "./enrichment.test";
import "./explore-build.test";
import "./explore-model.test";
import "./integration.test";
import "./links.test";
import "./full.test";
import "./release.test";
import "./reports.test";

// The validator sets RULES_TEST_CONFIG on its child suites and runs the
// other checks itself. Direct Bun discovery needs those checks here.
if (!process.env.RULES_TEST_CONFIG) describe("offline", offlineChecks);

test("every host test is statically imported in ci/tests/suite.test.ts", () => {
  expect(unregistered(resolve(import.meta.dir, "../.."), import.meta.path, ["validation"])).toEqual(
    [],
  );
});
