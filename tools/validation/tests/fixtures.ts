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
  note: undefined,
  force: content.force,
  affects: ["Providers"],
  artifacts: undefined,
  schema: undefined,
  timeframe_type: undefined,
  timeframe_num: undefined,
  timeframe_num_min: undefined,
  updated,
};
export const indicator = {
  name: "Timeliness",
  statement: content.statement,
  controls: [],
  updated,
  force: content.force,
};
export const applicability = {
  types: ["20x"],
  paths: ["Program"],
  classes: ["A", "B"],
  affects: ["Providers"],
};
export const subset = {
  name: "Service",
  description: "Service requirements.",
  applicability,
};
export const header = {
  name: "Example",
  short_name: "FRD",
  web_name: "example",
  purpose: "Example.",
  status: "stable",
  effective: { is: "required" },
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

function processInfo(short_name: string) {
  return {
    name: "Controls",
    short_name,
    web_name: "controls",
    purpose: "Control lists.",
    status: "stable",
    effective: { is: "required" },
    rev5: {
      subsets: {
        CSF: {
          name: "Baseline",
          description: "Baseline controls.",
          applicability: {
            types: ["Rev5"],
            paths: ["Agency"],
            classes: ["B", "C", "D"],
            affects: ["Providers"],
          },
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
        info: processInfo("FRC"),
        data: { rev5: { CSF: { "FRC-CSF-BSL": required } } },
      },
      IVV: {
        info: processInfo("IVV"),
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

export function document() {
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
        source: "local",
        profiles: { "20x": ["a", "b"] },
      },
    },
    FRD: {
      info: { ...header, short_name: "FRD" },
      data: {
        all: {
          "FRD-ONE": {
            term: "Term",
            definition: "Meaning.",
            alts: [],
            ignore_in_terms: undefined,
            updated,
          },
        },
      },
    },
    FRR: {
      ABC: {
        info: { ...header, short_name: "ABC", subsets: { DEF: subset } },
        data: { all: { DEF: { "ABC-DEF-ONE": rule } } },
      },
      ...controls.FRR,
    },
    KSI: {
      ABC: {
        id: "KSI-ABC",
        name: "Theme",
        web_name: "theme",
        short_name: "ABC",
        status: "stable",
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
