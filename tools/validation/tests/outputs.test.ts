import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runOutputs } from "../src";
import { outcomes } from "../src/outputs/artifacts";
import { sha } from "../src/outputs/build";
import { requests } from "../src/outputs/profiles";
import { document, index, schema } from "./fixtures";

import { supplied } from "./downloads";

test("supplied outputs use the same source and generator and expose independent defects", async () => {
  const dir = mkdtempSync(join(tmpdir(), "supplied-"));
  try {
    const source = JSON.stringify(document());
    const contract = JSON.stringify(schema);
    const { definition, evidence, write } = supplied(dir, sha(source), sha(contract));
    write("rules.json", document());
    write("schema.json", schema);
    write("config.json", {
      schema: "schema.json",
      sources: [
        { role: "consolidated", id: "build", path: "rules.json" },
        // Even an alias to the primary file is outside output-only configuration.
        { role: "overlay", base: "build", id: "pilot", path: "rules.json" },
      ],
    });
    const run = async () =>
      (await runOutputs(join(dir, "config.json"), "exports", { build: ".", project: "." })).result;
    const clean = await run();
    expect(clean.status).toBe(0);
    expect(clean.builds).toBe(0);
    expect(clean.completed.sort()).toEqual(clean.selected.sort());
    expect(clean.baseline.inputs.map((i) => i.sourceId)).toEqual(["config", "schema", "build"]);
    expect(clean.inputs.every((i) => i.reads === 1 && i.parses === 1)).toBe(true);
    const enriched = "exports/20x-a-enriched.json";
    const edited = JSON.parse(readFileSync(join(dir, enriched), "utf8"));
    const entry = edited.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
    entry.enriched = {};
    entry.terms = ["FRD-ONE"];
    write(enriched, edited);
    const invalid = await run();
    expect(invalid.status).toBe(1);
    expect(invalid.findings).toMatchObject([
      {
        checkId: "exports.enriched",
        recordId: "ABC-DEF-ONE",
        at: { sourceId: enriched, pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/enriched" },
        expected: "(absent)",
        actual: {},
      },
      {
        checkId: "exports.enriched",
        recordId: "ABC-DEF-ONE",
        at: { sourceId: enriched, pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/terms" },
        expected: "(absent)",
        actual: ["FRD-ONE"],
      },
    ]);
    rmSync(join(dir, enriched));
    const incomplete = await run();
    expect(incomplete.status).toBe(2);
    expect(incomplete.unavailable.map((r) => r.checkId)).toEqual(["exports.enriched"]);
    delete entry.enriched;
    delete entry.terms;
    write(enriched, edited);
    write("exports/definitions.json", { ...definition, KSI: {} });
    write("exports/extra.json", {});
    const rejected = evidence.calls.find((c) => c.exit === 1)!;
    rejected.bytes++;
    write("evidence.json", evidence);
    const wrong = await run();
    expect(wrong.status).toBe(1);
    expect(wrong.findings.map((f) => f.code).sort()).toEqual([
      "unexpected",
      "unexpected-download",
      "unsupported-output",
    ]);
    write("tools/export-profile.ts", "different");
    const missing = await run();
    expect(missing.status).toBe(2);
    expect(missing.unavailable[0]?.checkId).toBe("exports.generator");
    expect(missing.findings).toEqual(wrong.findings);
    for (const key of ["source", "schema"]) {
      write("evidence.json", { ...evidence, [key]: "stale" });
      const stale = await run();
      expect(stale.status).toBe(2);
      expect(stale.failures[0]?.message).toContain(key + " revision");
      expect(stale.completed).toEqual([]);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed export cannot count as a successful local release build", () => {
  const plan = requests(document(), schema);
  const calls = plan
    .filter((r) => r.supported)
    .map(({ name }) => ({ name, bytes: 100, exit: 0, stderr: "" }));
  expect(outcomes(plan, index({ calls }).source)).toEqual([]);
  expect(() => outcomes(plan, index({ calls }).source, [])).toThrow("Unverified request");
  Object.assign(calls[0]!, { bytes: 0, exit: 1, stderr: "Exporter failed" });
  expect(outcomes(plan, index({ calls }).source)).toMatchObject([
    { code: "export-failed", at: { pointer: "/calls/0" } },
  ]);
});

test("nested configs keep relative build paths and the default project rooted at the host", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nested-config-"));
  try {
    const { write } = supplied(dir, sha(JSON.stringify(document())), sha(JSON.stringify(schema)));
    mkdirSync(join(dir, "tools/configs"));
    write("rules.json", document());
    write("schema.json", schema);
    const path = "tools/configs/validation.json";
    const settings = {
      schema: "../../schema.json",
      sources: [{ role: "consolidated", id: "source", path: "../../rules.json" }],
    };
    const run = async () => (await runOutputs(join(dir, path), "exports", { build: ".." })).result;
    write(path, { ...settings, outputBase: ".." });
    const result = await run();
    expect(result.status).toBe(0);
    expect(result.builds).toBe(0);
    expect(result.completed).toContain("exports.generator");
    write(path, { ...settings, outputBase: " " });
    expect((await run()).baseline.failures[0]?.at.pointer).toBe("/outputBase");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a runtime without native ZIP support points to the pinned Bun command", () => {
  const child = Bun.spawnSync(
    [
      process.execPath,
      "--no-install",
      "--no-env-file",
      "-e",
      `
    require("node:zlib").createZipArchiveSync = undefined;
    const { makeArchive } = await import("./archive");
    makeArchive("example", new Map());
  `,
    ],
    { cwd: join(import.meta.dir, "../src/outputs") },
  );
  expect(child.exitCode).toBe(1);
  expect(child.stderr.toString()).toContain("Bun >=1.5.0");
  expect(child.stderr.toString()).toContain("mise exec --");
});
