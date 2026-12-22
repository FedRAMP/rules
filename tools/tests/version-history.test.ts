import { expect, test } from "bun:test";
import Ajv2020 from "ajv/dist/2020";
import { collectAuditHistoryIssues } from "../src/consistency";
import { loadRulesDocument, loadSchemaDocument } from "../src/rules";
import {
  compareVersions,
  recordUpdate,
  versionForDate,
  versionOrder,
} from "../src/version-history";
import history from "../version-history.json";

test("each dataset records unique versions with dates and full commit hashes", () => {
  const schema = loadSchemaDocument() as { $defs: Record<string, unknown> };
  const validate = new Ajv2020().compile({
    $defs: schema.$defs,
    $ref: "#/$defs/history_version",
  });
  for (const releases of Object.values(history)) {
    expect(releases.length).toBeGreaterThan(0);
    expect(new Set(releases.map((r) => r.version)).size).toBe(releases.length);
    for (const { version, last_updated, commit } of releases) {
      expect(validate(version)).toBe(true);
      expect(new Date(last_updated).toISOString().slice(0, 10)).toBe(
        last_updated,
      );
      expect(commit).toMatch(/^[a-f0-9]{40}$/);
    }
  }
});

test("migration uses the first date on or after an update within its own dataset", () => {
  const match = (date: string) =>
    versionForDate("consolidated", date, () => true);
  expect(match("2026-05-04")).toBe("2026.05.04.01-preview");
  expect(match("2026-06-24")).toBe("2026.06.24.01");
  expect(match("2026-10-31")).toBe("2026.11.02.01");
  expect(match("2026-11-14")).toBe("33");
  expect(match("2026-12-08")).toBe("34");
  expect(versionForDate("overlay", "2026-12-08", () => true)).toBe("01");
  expect(() => match("9999-12-31")).toThrow("No consolidated version");
});

test("same-day ties use the first snapshot containing the update or fail", () => {
  const date = "2026-09-13";
  expect(versionForDate("consolidated", date, () => true)).toBe(
    "2026.09.13.01",
  );
  expect(
    versionForDate("consolidated", date, (r) => r.commit.startsWith("58487bd")),
  ).toBe("2026.09.13.02");
  expect(() => versionForDate("consolidated", date, () => false)).toThrow(
    "Cannot resolve",
  );
});

test("history order uses release dates, Git order for ties and the working version", () => {
  const document = loadRulesDocument();
  document.info.version = "99";
  const order = versionOrder(document);
  const versions = [
    "99",
    "2026.09.13.02",
    "33",
    "2026.09.13.01",
    "2026.0.1.1-wip-preview",
    "2026.05.04.01-preview",
  ];
  expect(versions.sort((a, b) => compareVersions(order, a, b))).toEqual([
    "2026.05.04.01-preview",
    "2026.0.1.1-wip-preview",
    "2026.09.13.01",
    "2026.09.13.02",
    "33",
    "99",
  ]);
});

test("CTL histories detect duplicate versions and reject pilot-only versions", () => {
  const document = loadRulesDocument();
  const control = document.CTL!.IA!["IA-05"]!;
  control.updated = [
    { version: "01", comment: "First" },
    { version: "01", comment: "Second" },
  ];
  const issues = collectAuditHistoryIssues(document);
  expect(issues.map((i) => i.location)).toEqual([
    "CTL.IA.IA-05.updated[0].version",
    "CTL.IA.IA-05.updated[1].version",
    "CTL.IA.IA-05.updated",
  ]);
  expect(issues[2]!.message).toContain("duplicate versions");
});

test("adding the same fix twice preserves existing text and issue links", () => {
  const entity = {
    updated: [
      { version: "34", comment: "Original.", issue: "https://example.com/1" },
    ],
  };
  recordUpdate(entity, "34", "Fixed.");
  recordUpdate(entity, "34", "Fixed.");
  expect(entity.updated).toEqual([
    {
      version: "34",
      comment: "Original. Fixed.",
      issue: "https://example.com/1",
    },
  ]);
});
