import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { enrich } from "../../rules/enrichment";
import { resolveClassContent } from "../../rules/class-content";
import type { Requirement, RulesDocument } from "../../rules/types";

function fixture() {
  const info = { name: "Example", web_name: "example", purpose: "Test", effective: {} };
  const definition = { definition: "Meaning.", updated: [], alts: [] };
  const rule: Requirement = {
    name: "Ignore A+B",
    statement: "See KSI-ABC-A01, ABC-DEF-TWO and ABC-DEF-ONE. Accepted VULNERABILITIES.",
    notes: ["a+b (A+B) and KSI-ABC-A01.", "Providers MUST act."],
    varies_by_class: {
      a: { statement: "For ABC-DEF-TWO.", notes: ["Machine-readable."] },
      b: { notes: ["See ABC-DEF-TWO."] },
    },
    affects: ["Providers"],
    updated: [],
  };
  const source = {
    info: {
      title: "Example",
      description: "Example.",
      version: "01",
      last_updated: "2026-01-01",
      meta: { generated: false, baseline: "Example", source: "local", profiles: {} },
    },
    FRD: {
      info,
      data: {
        all: {
          "FRD-VUL": { ...definition, term: "Vulnerability", alts: ["vulnerabilities"] },
          "FRD-ACV": {
            ...definition,
            term: "Accepted Vulnerability",
            alts: ["accepted vulnerabilities"],
          },
          "FRD-PRV": { ...definition, term: "Provider", alts: ["providers"], common: true },
          "FRD-MST": { ...definition, term: "MUST", common: true },
        },
        "20x": { "FRD-ABC": { ...definition, term: "A+B", common: false } },
        rev5: {
          "FRD-MRD": { ...definition, term: "Machine-Readable", alts: ["machine readable"] },
        },
      },
    },
    FRR: {
      ABC: {
        info,
        data: {
          all: {
            DEF: {
              "ABC-DEF-ONE": rule,
              "ABC-DEF-TWO": {
                name: "A+B",
                statement: "Unknown ABC-DEF-XXX, xABC-DEF-ONE, ABC-DEF-ONE-EXT or ksi-abc-a01.",
                notes: [
                  "AAB, X_A+B, A+B2, évulnerability, vulnerability名.",
                  "Machine",
                  "Readable",
                ],
                following_information: ["Vulnerability."],
                notification: [
                  {
                    party: "FedRAMP",
                    name: "Test",
                    method: "update",
                    target: "Portal",
                    notes: ["ABC-DEF-ONE, A+B"],
                  },
                ],
                affects: ["FedRAMP"],
                updated: [{ version: "01", comment: "ABC-DEF-ONE. A+B." }],
              },
            },
          },
        },
      },
    },
    KSI: {
      ABC: {
        name: "Test",
        web_name: "test",
        indicators: {
          "KSI-ABC-A01": {
            name: "Example",
            controls: [],
            updated: [],
            statement: "KSI-ABC-A01 and ABC-DEF-ONE.",
            varies_by_class: { b: { notes: ["(vulnerability)."] } },
          },
        },
      },
    },
  } satisfies RulesDocument;
  return source;
}

test("enrichment combines common and class text only on the consolidated parent", () => {
  const source = fixture();
  const original = structuredClone(source);
  const result = enrich(source, source);
  const rules = result.FRR.ABC.data.all.DEF;
  expect(rules["ABC-DEF-ONE"]).toEqual({
    ...original.FRR.ABC.data.all.DEF["ABC-DEF-ONE"],
    enriched: {
      related: ["ABC-DEF-TWO", "KSI-ABC-A01"],
      terms: ["FRD-ABC", "FRD-ACV", "FRD-MRD", "FRD-VUL"],
    },
  });
  expect(rules["ABC-DEF-TWO"]).toEqual(original.FRR.ABC.data.all.DEF["ABC-DEF-TWO"]);
  expect(result.KSI.ABC.indicators["KSI-ABC-A01"]).toEqual({
    ...original.KSI.ABC.indicators["KSI-ABC-A01"],
    enriched: { related: ["ABC-DEF-ONE"], terms: ["FRD-VUL"] },
  });
  expect(source).toEqual(original);
});

test("a resolved provider rule can cite an omitted rule without carrying other class matches", () => {
  const source = fixture();
  const { info, data } = source.FRR.ABC;
  const project = (key: "a" | "b") => {
    const resolved = resolveClassContent(data.all.DEF["ABC-DEF-ONE"], key);
    const DEF = { "ABC-DEF-ONE": resolved };
    const result = enrich(source, {
      info: { ...source.info, meta: { ...source.info.meta, profiles: { "20x": [key] } } },
      FRR: { ABC: { info, data: { all: { DEF } } } },
    });
    expect(Object.keys(result.info.enriched.index)).toEqual(["ABC-DEF-ONE"]);
    return result.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  };
  expect(project("a").enriched).toEqual({ related: ["ABC-DEF-TWO"], terms: ["FRD-MRD"] });
  expect(project("b").enriched).toEqual({
    related: ["ABC-DEF-TWO", "KSI-ABC-A01"],
    terms: ["FRD-ACV", "FRD-VUL"],
  });
});

test("the inventory resolves applicable forces and counts each record and schema once", () => {
  const source: RulesDocument = fixture();
  const process = source.FRR.ABC!;
  process.info.tag = "assurance";
  process.info.subsets = {
    DEF: {
      name: "Delivery",
      description: "Test",
      applicability: {
        stakeholder: "Providers",
        profiles: { "20x": { Program: ["A", "B"] } },
      },
      display_order: ["ABC-DEF-ONE", "ABC-DEF-TWO"],
    },
  };
  const schema = { name: "Example", url: "https://example.org/schema" };
  const group = process.data.all!.DEF!;
  Object.assign(group["ABC-DEF-ONE"]!, {
    force: "MAY",
    varies_by_class: {
      a: { applicable: false },
      b: { schema, artifacts: { all: ["report"] } },
      c: { applicable: true, force: "MUST", schema },
    },
  });
  Object.assign(group["ABC-DEF-TWO"]!, { force: "MUST", schema });
  const ksi = source.KSI.ABC!.indicators["KSI-ABC-A01"]!;
  ksi.force = "SHOULD";
  ksi.varies_by_class = { b: { force: "MUST" } };
  const { index, summary } = enrich(source, source).info.enriched;
  expect(Object.keys(index)).toHaveLength(9);
  expect(index["FRD-PRV"]).toEqual({
    kind: "FRD",
    name: "Provider",
    alts: ["providers"],
    path: "/FRD/data/all/FRD-PRV",
  });
  expect(index["ABC-DEF-ONE"]).toEqual({
    kind: "FRR",
    name: "Ignore A+B",
    path: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE",
    ruleset: "ABC",
    subset: "DEF",
    category: "assurance",
    force_by_class: { b: "MAY", c: "MUST" },
  });
  expect(index["KSI-ABC-A01"]).toEqual({
    kind: "KSI",
    name: "Example",
    path: "/KSI/ABC/indicators/KSI-ABC-A01",
    theme: "ABC",
    force_by_class: { a: "SHOULD", b: "MUST", c: "SHOULD", d: "SHOULD" },
  });
  expect(summary).toEqual({
    definitions: 6,
    rulesets: 1,
    rules: { total: 2, MUST: 1, varies_by_class: 1 },
    themes: 1,
    indicators: { total: 1, varies_by_class: 1 },
    controls: { total: 0 },
    rules_with_artifacts: 1,
    rules_with_notifications: 1,
    rules_with_schemas: 2,
    distinct_schemas: 1,
    by_ruleset: { ABC: { total: 2, MUST: 1, varies_by_class: 1 } },
    by_theme: { ABC: { total: 1, varies_by_class: 1 } },
  });
});

test("crosswalks keep distinct enhancements and include only the exported records", () => {
  const source: RulesDocument = fixture();
  const group = source.FRR.ABC!.data.all!.DEF!;
  group["ABC-DEF-ONE"]!.controls = ["ca-07", "ac-17.3", "ac-017.03", "ac-17"];
  group["ABC-DEF-TWO"]!.controls = ["ca-7"];
  source.KSI.ABC!.indicators["KSI-ABC-A01"]!.controls = ["ac-17.03", "ca-7"];
  const profile = { info: source.info, FRR: source.FRR, KSI: source.KSI };
  const { index, control_mappings } = enrich(source, profile).info.enriched;
  expect(index["ABC-DEF-ONE"]!.controls).toEqual(["AC-17", "AC-17-03", "CA-07"]);
  expect(control_mappings).toEqual({
    "AC-17": { oscal_id: "ac-17", rules: ["ABC-DEF-ONE"] },
    "AC-17-03": { oscal_id: "ac-17.3", rules: ["ABC-DEF-ONE"], indicators: ["KSI-ABC-A01"] },
    "CA-07": {
      oscal_id: "ca-7",
      rules: ["ABC-DEF-ONE", "ABC-DEF-TWO"],
      indicators: ["KSI-ABC-A01"],
    },
  });
  expect(group["ABC-DEF-ONE"]!.controls).toEqual(["ca-07", "ac-17.3", "ac-017.03", "ac-17"]);
});

test("the CLI rejects invalid enrichment requests without writing JSON", () => {
  const script = resolve(import.meta.dir, "../../export-profile.ts");
  for (const args of [
    ["definitions", "--enriched"],
    ["consolidated"],
    ["20x", "A", "--enriched", "--enriched"],
    ["rev5", "A", "--enriched"],
    ["20x", "D"],
    ["A-130", "G"],
    ["--enriched"],
  ]) {
    const result = Bun.spawnSync([
      process.execPath,
      "--no-install",
      "--no-env-file",
      script,
      ...args,
    ]);
    expect(result.exitCode).toBe(1);
    expect(result.stdout.length).toBe(0);
    expect(result.stderr.toString()).toContain("Usage");
  }
});

test("provider CLI emits the selected class and its actual paths in both formats", () => {
  const script = resolve(import.meta.dir, "../../export-profile.ts");
  function read(type: string, name: string, enriched: boolean) {
    const result = Bun.spawnSync([
      process.execPath,
      "--no-install",
      "--no-env-file",
      script,
      type,
      name,
      ...(enriched ? ["--enriched"] : []),
    ]);
    expect(result.exitCode).toBe(0);
    expect(result.stderr.length).toBe(0);
    return JSON.parse(result.stdout.toString()).FRR;
  }
  for (const enriched of [false, true]) {
    const a = read("20x", "A", enriched);
    const expected = {
      stakeholder: "Providers",
      profiles: { "20x": { Program: ["A"] } },
    };
    expect(a.AFC.info.subsets.CSO.applicability).toEqual(expected);
    expect(Object.keys(a.AFC.info.subsets.CSO.applicability)).toEqual(Object.keys(expected));
    // This declaration needs a rule-level inclusion to reach Class A.
    expect(a.CCM.info.subsets.OCR.applicability).toEqual(expected);
    const b = read("rev5", "B", enriched).FRC.info.subsets;
    expect(b.APP.applicability).toEqual({
      stakeholder: "Providers",
      profiles: { Rev5: { Program: ["B"], Agency: ["B"] } },
    });
    expect(b.APS.applicability).toEqual({
      ...b.APP.applicability,
      profiles: { Rev5: { Agency: ["B"] } },
    });
  }
});
