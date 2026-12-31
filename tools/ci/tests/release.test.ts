import { expect, test } from "bun:test";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runOutputs } from "fedramp-rules-validation";
import { prepareDistribution, rulesFile, schemaFile } from "fedramp-rules-validation/distribution";
import { sourceCheckIds } from "../../validation/src/suites/rules";
import { document, pretty, schema } from "../../validation/tests/fixtures";
import { check, config, inspect, prepare } from "../../release/candidate";
import { publication, requireFork } from "../../release/fork";
import { check as checkReport } from "../report";

const commit = "a".repeat(40);

test("prepare, verify and inspect one offline candidate and reject altered handoffs", async () => {
  const root = mkdtempSync(join(tmpdir(), "candidate-"));
  try {
    const dir = join(root, "candidate");
    const candidate = await prepare(dir, commit);
    const { digest, version } = candidate;
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    const verified = check(dir, commit, digest);
    const files = inspect(verified);
    for (const name of [rulesFile, schemaFile])
      expect(files.has("fcr-" + version + "/" + name)).toBe(true);
    expect(() => inspect({ ...verified, eligible: false }, true)).toThrow("release: true");
    expect(() => inspect({ ...verified, zip: Buffer.alloc(0) })).toThrow("ZIP");
    expect(() => check(dir, "b".repeat(40), digest)).toThrow("mismatch");
    expect(() => check(dir, commit, "0".repeat(64))).toThrow("SHA-256");

    const { result } = await runOutputs(config, "outputs", { build: dir });
    expect(result.status).toBe(0);
    expect(result.builds).toBe(0);
    expect(result.baseline.selected).toEqual(sourceCheckIds);
    expect(result.baseline.inputs.some((i) => i.role === "overlay")).toBe(false);
    const evidence = JSON.parse(readFileSync(join(dir, "evidence.json"), "utf8"));
    expect(evidence.calls.map((c: { name: string }) => c.name)).toEqual(
      result.requests.map((r) => r.name),
    );
    const validate = () => checkReport(Buffer.from(JSON.stringify(result)), "outputs");
    expect(validate).not.toThrow();
    const omit = (ids: string[]) => ids.filter((id) => id !== "fedramp.citations");
    result.baseline.selected = omit(result.baseline.selected);
    for (const input of result.baseline.inputs) input.completed = omit(input.completed);
    expect(validate).toThrow("Incomplete source checks");

    const notes = join(dir, "release-notes.md");
    appendFileSync(notes, "Unreviewed change");
    expect(() => check(dir, commit, digest)).toThrow("SHA-256 mismatch");
    writeFileSync(notes, candidate.notes);
    for (const name of ["extra.txt", "tools/extra.txt"]) {
      const extra = join(dir, name);
      writeFileSync(extra, "extra");
      expect(() => check(dir, commit, digest)).toThrow("Unexpected candidate files");
      rmSync(extra);
    }
    expect(check(dir, commit, digest).zipHash).toBe(candidate.zipHash);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);

test("candidate preparation refuses semantic defects before invoking the exporter", async () => {
  const root = mkdtempSync(join(tmpdir(), "release-inputs-"));
  try {
    const dir = join(root, "tools/configs");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "validation.json"),
      JSON.stringify({
        schema: "schema.json",
        sources: [
          { id: "consolidated", role: "consolidated", path: "source.json" },
          { id: "pilot", role: "overlay", base: "consolidated", path: "absent" },
        ],
      }),
    );
    writeFileSync(join(dir, "schema.json"), JSON.stringify(schema));
    const data = document();
    const rule = data.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
    rule.force = "MAY";
    rule.updated = [{ version: "02", comment: "Later." }];
    Object.assign(rule, {
      notes: ["ABC-DEF-ONE (Obsolete)"],
      timeframe_type: "days",
      timeframe_num: 2,
      statement: "Providers MUST act within 3 days.",
    });
    writeFileSync(join(dir, "source.json"), await pretty(data));
    const failure = await prepareDistribution(root, join(root, "candidate"), commit).catch(String);
    for (const keyword of [
      "Release prerequisites failed",
      "citation-name",
      "future-version",
      "force-mismatch",
      "timeframe-mismatch",
    ])
      expect(failure).toContain(keyword);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the fork requires both identifiers and keeps arbitrary backtick runs inside the notes fence", () => {
  const name = "FedRAMP/rules-tmp",
    id = "1508746336";
  expect(() => requireFork(name, id)).not.toThrow();
  expect(() => requireFork("FedRAMP/rules", id)).toThrow();
  expect(() => requireFork(name, "1")).toThrow();
  expect(() => requireFork(undefined, undefined)).toThrow();
  const notes = "Issue #1 @handle\n```\n`````\nStill literal";
  const release = publication("CR26.v34", commit, notes);
  expect(release.name).toBe("[FORK TEST] CR26.v34");
  expect(release.body).toContain(commit);
  expect(release.body.endsWith("\n``````markdown\n" + notes + "\n``````")).toBe(true);
  expect(publication("example", commit, "short").body).toContain("\n```markdown\nshort\n```");
});
