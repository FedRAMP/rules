import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha } from "../src/outputs/build";
import { requests } from "../src/outputs/profiles";
import { document, schema } from "./fixtures";

// Hand-specified downloads for the small fixture. No exporter, selector,
// resolver or projection helper supplies the expected contents.
export function supplied(dir: string, source: string, contract: string) {
  const d = document();
  const write = (path: string, value: unknown) =>
    writeFileSync(join(dir, path), JSON.stringify(value));
  mkdirSync(join(dir, "tools"));
  mkdirSync(join(dir, "exports"));
  const path = "tools/export-profile.ts";
  const generator = 'throw new Error("A supplied build must never execute its generator.");';
  writeFileSync(join(dir, path), generator);
  const info = (profiles: object) => ({
    ...d.info,
    meta: { baseline: d.info.meta.baseline, profiles, generated: true, source: path },
  });
  const definition = { info: info({}), FRD: d.FRD };
  write("exports/definitions.json", definition);
  // No record text matches. Every enriched download still has an inventory.
  const one = { total: 1, MUST: 1 };
  const summary = {
    definitions: 0,
    rulesets: 1,
    rules: one,
    themes: 1,
    indicators: one,
    controls: { total: 0 },
    rules_with_artifacts: 0,
    rules_with_notifications: 0,
    rules_with_schemas: 0,
    distinct_schemas: 0,
    by_ruleset: { ABC: one },
    by_theme: { ABC: one },
  };
  const index = {
    "ABC-DEF-ONE": {
      kind: "FRR",
      name: "Delivery",
      path: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE",
      ruleset: "ABC",
      subset: "DEF",
      force: "MUST",
    },
    "KSI-ABC-ONE": {
      kind: "KSI",
      name: "Timeliness",
      path: "/KSI/ABC/indicators/KSI-ABC-ONE",
      theme: "ABC",
      force: "MUST",
    },
  };
  const required = { baseline: true, assess_yearly: false };
  const annual = { baseline: true, assess_yearly: true };
  const larger = { baseline: 2, assess_yearly: 1 };
  const enriched = {
    summary: {
      ...summary,
      definitions: 1,
      rulesets: 3,
      rules: { total: 3, MUST: 3 },
      by_ruleset: { ABC: one, FRC: one, IVV: one },
      controls: {
        total: 2,
        by_class: { b: { baseline: 1, assess_yearly: 1 }, c: larger, d: larger },
      },
    },
    index: {
      ...index,
      "FRD-ONE": { kind: "FRD", name: "Term", path: "/FRD/data/all/FRD-ONE" },
      "FRC-CSF-BSL": {
        kind: "FRR",
        name: "Required",
        path: "/FRR/FRC/data/rev5/CSF/FRC-CSF-BSL",
        ruleset: "FRC",
        subset: "CSF",
        force: "MUST",
      },
      "IVV-CSF-AIA": {
        kind: "FRR",
        name: "Annual",
        path: "/FRR/IVV/data/rev5/CSF/IVV-CSF-AIA",
        ruleset: "IVV",
        subset: "CSF",
        force: "MUST",
      },
      "AC-01": { kind: "CTL", name: "AC-01", path: "/CTL/AC/AC-01", family: "AC", force: "MUST" },
      "AC-01-01": {
        kind: "CTL",
        name: "AC-01 (01)",
        path: "/CTL/AC/AC-01-01",
        family: "AC",
        force_by_class: { b: "MAY", c: "MUST", d: "MUST" },
      },
    },
    control_mappings: {
      "AC-01": { oscal_id: "ac-1", by_class: { b: annual, c: required, d: required } },
      "AC-01-01": {
        oscal_id: "ac-1.1",
        by_class: { b: { baseline: false, assess_yearly: false }, c: annual, d: annual },
      },
    },
  };
  write("exports/consolidated-enriched.json", {
    ...d,
    info: { ...info(d.info.meta.profiles), enriched },
  });
  for (const key of ["a", "b"]) {
    const ABC = structuredClone(d.FRR.ABC);
    ABC.info.subsets.DEF.applicability.profiles = { "20x": { Program: [key.toUpperCase()] } };
    const profile = {
      info: info({ "20x": [key] }),
      FRR: { ABC },
      KSI: d.KSI,
    };
    write("exports/20x-" + key + ".json", profile);
    write("exports/20x-" + key + "-enriched.json", {
      ...profile,
      info: { ...profile.info, enriched: { summary, index, control_mappings: {} } },
    });
  }
  const calls = requests(d, schema).map(({ name }) => {
    const success = [
      "definitions",
      "consolidated-enriched",
      "20x-a",
      "20x-b",
      "20x-a-enriched",
      "20x-b-enriched",
    ].includes(name);
    return {
      name,
      exit: success ? 0 : 1,
      bytes: success ? statSync(join(dir, "exports", name + ".json")).size : 0,
      stderr: success ? "" : "Unsupported profile.",
    };
  });
  const evidence = { source, schema: contract, generator: sha(generator), calls, release: false };
  write("evidence.json", evidence);
  return { definition, evidence, write };
}
