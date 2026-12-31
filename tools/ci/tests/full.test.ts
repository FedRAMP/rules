import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import * as zlib from "node:zlib";
import { readConfig } from "../../validation/src/core/config";
import {
  makeArchive,
  readArchive,
  rulesFile,
  schemaFile,
} from "../../validation/src/outputs/archive";
import { inventory, selected, type Extra } from "../full";
import { checkExtra } from "../report";

test("the repository validates every root JSON file and only releases consolidated rules", () => {
  const root = resolve(import.meta.dir, "../../..");
  const config = join(root, "tools/configs/validation.json");
  const files = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => join(root, entry.name))
    .sort();
  const { sources } = readConfig(config);
  expect(sources.map((source) => source.path).sort()).toEqual(files);
  expect(readConfig(config, true).sources).toEqual([
    { id: "consolidated", role: "consolidated", path: join(root, rulesFile) },
  ]);
  for (const source of sources.slice(1))
    expect(source).toMatchObject({ role: "overlay", base: "consolidated" });
});

test("the full ZIP must contain every expected path and exact source bytes", () => {
  const version = "CR26.v35";
  const source = JSON.stringify({
    info: { version: "35", meta: { baseline: "CR26", profiles: { "20x": ["a"] } } },
  });
  const schema = JSON.stringify({
    $defs: { certification_type: { enum: ["20x"] }, class_name: { enum: ["A"] } },
  });
  const zip = makeArchive(
    version,
    new Map([
      [rulesFile, Buffer.from(source)],
      [schemaFile, Buffer.from(schema)],
      ["fedramp-definitions.json", Buffer.from("{}")],
      ["20x/fedramp-providers-20x-class-a-rules.json", Buffer.from("{}")],
      ["enriched/fedramp-consolidated-rules-enriched.json", Buffer.from("{}")],
      ["enriched/20x/fedramp-providers-20x-class-a-rules-enriched.json", Buffer.from("{}")],
    ]),
  );
  expect(inventory(zip, version, source, schema).issues).toEqual([]);
  expect(inventory(zip, version, source + "\n", schema).issues).toHaveLength(1);
  expect(inventory(zip, version, source, schema + "\n").issues).toHaveLength(1);
  for (const mutation of ["missing", "extra", "path", "compact", "enriched", "misplaced"]) {
    const entries = readArchive(zip);
    const member = "fcr-" + version + "/fedramp-definitions.min.json";
    if (mutation === "missing" || mutation === "path") entries.delete(member);
    if (mutation === "extra" || mutation === "path") entries.set("extra.json", Buffer.from("{}"));
    if (mutation === "compact") entries.set(member, Buffer.from("[]"));
    const enriched = "fcr-" + version + "/enriched/fedramp-consolidated-rules-enriched.min.json";
    if (mutation === "enriched") entries.set(enriched, Buffer.from("[]"));
    if (mutation === "misplaced") {
      entries.set(enriched.replace("/enriched/", "/"), entries.get(enriched)!);
      entries.delete(enriched);
    }
    const edited = Buffer.concat([
      ...zlib.createZipArchiveSync(
        [...entries].map(([name, data]) => zlib.ZipEntry.createSync(name, data)),
      ),
    ]);
    expect(inventory(edited, version, source, schema).issues[0]?.code).toBe("zip-inventory");
  }
});

test("Actions rejects a missing check even if both selected and completed omit it", () => {
  const all = selected("full");
  const extra: Extra = {
    suite: "full",
    version: "test",
    status: 0,
    inputs: [],
    schemaCompiles: 0,
    selected: all,
    completed: all,
    failures: [],
    findings: [],
    evidence: {
      "integration.metadata": {
        base: "a".repeat(40),
        head: process.env.GITHUB_SHA ?? "b".repeat(40),
        date: "2026-12-23",
        event: "local",
        clock: "local",
        timestamp: "2026-12-23T12:00:00Z",
        baseSource: "a".repeat(64),
        baseSchema: "b".repeat(64),
        changed: false,
        previous: { version: "CR26.v34", date: "2027-01-05" },
        expected: "CR26.v35",
        actual: { version: "CR26.v34", date: "2027-01-05" },
      },
      "links.targets": {
        occurrences: 1,
        local: 0,
        requests: [
          {
            url: "https://example.org/",
            locations: [{ sourceId: "consolidated", pointer: "/url" }],
            warning: undefined,
          },
        ],
      },
      "actions.lint": {},
      "release.inventory": { members: ["file.json", "file.min.json"] },
    },
  };
  expect(() => checkExtra(extra, "test", 1)).not.toThrow();
  expect(() => checkExtra(extra, "test", 2)).toThrow("inventory");
  const metadata = extra.evidence["integration.metadata"]!;
  const created = {
    ...extra,
    evidence: {
      ...extra.evidence,
      "integration.metadata": { ...metadata, event: "push", base: null, previous: undefined },
    },
  };
  expect(() => checkExtra(created, "test", 1)).toThrow("comparison");
  created.findings = [
    {
      checkId: "integration.metadata",
      code: "new-branch",
      severity: "warning",
      at: { sourceId: "consolidated", pointer: "/info/version" },
      message: "New branch",
      correction: "Supply a base.",
    },
  ];
  expect(() => checkExtra(created, "test", 1)).not.toThrow();
  for (const id of all) {
    const partial = all.filter((name) => id !== name);
    expect(() =>
      checkExtra({ ...extra, selected: partial, completed: partial }, "test", 1),
    ).toThrow();
  }
});
