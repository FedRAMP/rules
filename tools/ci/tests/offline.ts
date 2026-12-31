import { expect, test } from "bun:test";
import { resolve } from "node:path";
import settings from "../../configs/validation.json";
import { renderText } from "../../validation/src/core/render";
import { renderOutputs, verifyOutputs } from "../../validation/src/suites/outputs";
import { openRules } from "../../validation/src/suites/rules";
import { renderTools, runCatalog } from "../../validation/src/suites/tools";
import { compilerPlan, executeJob } from "../../validation/src/testing/jobs";

export function offlineChecks() {
  const config = resolve(import.meta.dir, "../../configs/validation.json");
  const project = resolve(import.meta.dir, "../../configs", settings.toolsProject);
  const validator = resolve(import.meta.dir, "../../validation");
  // Share one snapshot even when Bun filters or reorders these tests.
  let loaded: ReturnType<typeof openRules> | undefined;
  const sources = () => (loaded ??= openRules(config));

  for (const [id, command] of compilerPlan(project)) {
    const name = id === "tools.typecheck" ? "validator" : "repository tools";
    test(`TypeScript checks the ${name}`, () => {
      const job = executeJob(id, command, validator);
      expect(job.status, job.summary).toBe(0);
    }, 60_000);
  }

  test("consolidated rules and all overlays pass source validation", async () => {
    const report = await sources();
    const diagnostics = renderText(report);
    if (diagnostics) process.stderr.write(diagnostics + "\n");
    expect(report.result.status).toBe(0);
  });

  test("the validator handles catalog and generated cases", async () => {
    const report = await runCatalog(config, await sources());
    if (report.result.status) process.stderr.write(renderTools(report) + "\n");
    expect(report.result.status).toBe(0);
  }, 60_000);

  test("exports and release files agree with the consolidated rules", async () => {
    const report = await verifyOutputs(config, "outputs", {}, await sources());
    if (report.result.status) process.stderr.write(renderOutputs(report) + "\n");
    expect(report.result.status).toBe(0);
  }, 60_000);
}
