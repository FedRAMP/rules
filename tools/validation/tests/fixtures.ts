import { format } from "prettier";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { schemaPath } from "./project";
import { runRules } from "../src";
import { parse } from "../src/core/json";
import { recordsFor } from "../src/fedramp/records";

export const schema = await Bun.file(schemaPath).json();

export function index(value: unknown) {
  const parsed = parse("fixture", new TextEncoder().encode(JSON.stringify(value)));
  return recordsFor(parsed.snapshot!, schema);
}

export const updated = [{ version: "01", comment: "Created." }];
export const content = { statement: "Providers MUST act.", force: "MUST" };
// Reserve slots for optional fields used by the focused mutations. JSON
// omits undefined. Adding a field should introduce only the intended defect.
export const rule = {
  name: "Delivery",
  statement: content.statement,
  varies_by_class: undefined,
  following_categories: undefined,
  notes: undefined,
  force: content.force,
  affects: ["Providers"],
  designation: undefined,
  artifacts: undefined,
  schema: undefined,
  timeframe_type: undefined,
  timeframe_num: undefined,
  timeframe_num_min: undefined,
  notification: undefined,
  updated,
};
export const indicator = {
  name: "Timeliness",
  statement: content.statement,
  controls: [],
  updated,
  following_categories: undefined,
  force: content.force,
};
export type Profiles = Record<string, Record<string, string[]>>;
export const applicability = {
  stakeholder: "Providers",
  profiles: { "20x": { Program: ["A", "B"] } } as Profiles,
};
export const subset = {
  name: "Service",
  description: "Service requirements.",
  applicability,
  display_order: ["ABC-DEF-ONE"],
};
const header = {
  name: "Example",
  web_name: "example",
  purpose: "Example.",
};

// Compact independent control set. The enhancement joins in C and D,
// while the parent is required in B–D and assessed annually in B only.
function sourceRule(name: string, b: string[], c: string[], d: string[]) {
  const list = (AC: string[]) => ({ rev5_controls_list: { AC } });
  return {
    name,
    statement: "Providers MUST include these controls.",
    varies_by_class: { b: list(b), c: list(c), d: list(d) },
    force: "MUST",
    affects: ["Providers"],
    updated,
  };
}

function processInfo(web_name: string, id: string) {
  return {
    name: "Controls",
    web_name,
    purpose: "Control lists.",
    effective: {},
    rev5: {
      subsets: {
        CSF: {
          name: "Baseline",
          description: "Baseline controls.",
          applicability: {
            stakeholder: "Providers",
            profiles: { Rev5: { Agency: ["B", "C", "D"] } },
          },
          display_order: [id],
        },
      },
    },
  };
}
export function rev5() {
  const parent = "AC-01",
    child = "AC-01 (01)";
  const required = sourceRule("Required", [parent], [parent, child], [parent, child]);
  const annual = sourceRule("Annual", [parent], [child], [child]);
  return {
    FRR: {
      FRC: {
        info: processInfo("baseline", "FRC-CSF-BSL"),
        data: { rev5: { CSF: { "FRC-CSF-BSL": required } } },
      },
      IVV: {
        info: processInfo("annual", "IVV-CSF-AIA"),
        data: { rev5: { CSF: { "IVV-CSF-AIA": annual } } },
      },
    },
    CTL: {
      AC: {
        "AC-01": {
          varies_by_class: {
            b: { force: "MUST" },
            c: { force: "MUST" },
            d: { force: "MUST" },
          },
          assess_yearly_by_class: { b: true, c: false, d: false },
        },
        "AC-01-01": {
          varies_by_class: {
            b: { force: "MAY" },
            c: { force: "MUST" },
            d: { force: "MUST" },
          },
          assess_yearly_by_class: { b: false, c: true, d: true },
        },
      },
    },
  };
}

export function document(overlay = false) {
  const controls = rev5();
  return structuredClone({
    info: {
      title: "Example",
      description: "Example.",
      version: "01",
      last_updated: "2026-01-01",
      meta: {
        generated: false,
        baseline: "Example",
        overlay: overlay || undefined,
        source: "local",
        profiles: { "20x": ["a", "b"] },
      },
    },
    FRD: {
      info: { ...header, web_name: "definitions", effective: {} },
      data: {
        all: {
          "FRD-ONE": {
            term: "Term",
            definition: "Meaning.",
            notes: undefined,
            alts: [],
            common: undefined,
            updated,
          },
        },
      },
    },
    FRR: {
      ABC: {
        info: { ...header, effective: {}, subsets: { DEF: subset } },
        data: { all: { DEF: { "ABC-DEF-ONE": rule } } },
      },
      ...controls.FRR,
    },
    KSI: {
      ABC: {
        name: "Theme",
        web_name: "theme",
        indicators: { "KSI-ABC-ONE": indicator },
      },
    },
    CTL: controls.CTL,
  });
}

export const pretty = (data: unknown) => format(JSON.stringify(data), { parser: "json" });

// Exercise the real dispatcher and accepted schema, never the legacy reader.
export async function check(main: unknown, overlay?: unknown) {
  const dir = mkdtempSync(join(tmpdir(), "rules-integrity-"));
  try {
    const sources = [
      { id: "main", role: "consolidated", path: "base.json" },
      ...(overlay === undefined
        ? []
        : [{ id: "extra", role: "overlay", path: "pilot.json", base: "main" }]),
    ];
    const config = join(dir, "config.json");
    writeFileSync(config, JSON.stringify({ schema: schemaPath, sources }));
    writeFileSync(join(dir, "base.json"), await pretty(main));
    if (overlay !== undefined) writeFileSync(join(dir, "pilot.json"), await pretty(overlay));
    return await runRules(config);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
