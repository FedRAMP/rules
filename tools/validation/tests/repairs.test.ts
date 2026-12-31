import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderText, runRepairs, runRules, type Operation } from "../src";
import { executeRepairs } from "../src/repairs/run";
import { reviewTimeframes } from "../src/repairs/timeframes";
import { document, pretty, schema } from "./fixtures";

const read = (path: string) => readFileSync(path, "utf8");
const old = "ABC-ZZZ-ONE";
const aligned = "ABC-DEF-ONE";
const event = "Renamed ABC-ZZZ-ONE to ABC-DEF-ONE to match the containing subset.";
const issue = "https://example.org/ABC-ZZZ-ONE";
const group = (data: ReturnType<typeof document>) => data.FRR.ABC.data.all.DEF;
function misplaced() {
  const d = document();
  const rule = group(d)[aligned];
  Object.assign(group(d), { [old]: rule });
  Reflect.deleteProperty(group(d), aligned);
  return { d, rule };
}

async function copies(
  data: unknown[],
  run: (ctx: { root: string; config: string; paths: string[]; ids: string[] }) => Promise<void>,
  ids = ["main", "pilot", "override"],
) {
  const root = mkdtempSync(join(tmpdir(), "repair-proof-"));
  try {
    const config = join(root, "config.json");
    const paths = data.map((_, i) => join(root, `input-${i}.json`));
    writeFileSync(join(root, "schema.json"), JSON.stringify(schema));
    for (const [i, item] of data.entries())
      writeFileSync(paths[i]!, typeof item === "string" ? item : await pretty(item));
    const sources = paths.map((path, i) => ({
      id: ids[i],
      path,
      ...(i ? { role: "overlay", base: ids[0] } : { role: "consolidated" }),
    }));
    writeFileSync(config, JSON.stringify({ schema: "schema.json", sources }));
    await run({ root, config, paths, ids: ids.slice(0, paths.length) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Preview and application must agree with each other AND independent expectations.
// Point only the disposable configuration at the resulting copies for pass two.
async function exercise(data: unknown[], operation: Operation, selected?: string[]) {
  let output:
    | { text: string[]; result: Awaited<ReturnType<typeof runRepairs>>["result"] }
    | undefined;
  await copies(data, async ({ root, config, paths, ids }) => {
    const sources = selected ?? ids;
    const originals = paths.map(read);
    const initial = read(config);
    const before = readdirSync(root);
    const preview = await runRepairs(config, operation, { sources });
    expect(preview.result.validation.findings).toEqual([]);
    expect(preview.result.problems).toEqual([]);
    expect(paths.map(read)).toEqual(originals);
    expect(readdirSync(root)).toEqual(before);
    const outputDir = join(root, "candidates");
    const { result } = await runRepairs(config, operation, { sources, outputDir });
    expect(result.problems).toEqual([]);
    expect({
      ...result,
      mode: "preview",
      candidates: result.candidates.map(({ output, ...file }) => file),
    }).toEqual(preview.result);
    const next = JSON.parse(initial);
    const text = [...originals];
    for (const file of result.candidates) {
      expect(Boolean(file.output)).toBe(file.changed);
      if (!file.output) continue;
      const i = ids.indexOf(file.sourceId);
      const path = join(outputDir, file.output);
      text[i] = read(path);
      next.sources[i].path = path;
    }
    expect(paths.map(read)).toEqual(originals);
    expect(read(config)).toEqual(initial);
    const nextConfig = join(root, "again.json");
    writeFileSync(nextConfig, JSON.stringify(next));
    const noop = join(root, "unused");
    const again = await runRepairs(nextConfig, operation, { sources, outputDir: noop });
    expect(again.result.validation.status).toBe(0);
    expect(again.result.problems).toEqual([]);
    expect(again.result.candidates.map((c) => [c.changed, c.edits, c.output])).toEqual(
      sources.map(() => [false, [], undefined]),
    );
    expect(existsSync(noop)).toBe(false);
    output = { text, result };
  });
  return output!;
}

test("ID candidates preserve issue links, exact historical text and manual citation IDs across files", async () => {
  const { d, rule } = misplaced();
  const history = [{ version: "01", comment: `Retired XYZ-ABC-OLD, formerly ${old}.`, issue }];
  Object.assign(rule, {
    notes: [`See ${old} (Delivery).`],
    updated: history,
  });
  const pilot = document(true);
  Reflect.deleteProperty(group(pilot), aligned);
  Object.assign(group(pilot), {
    "ABC-DEF-TWO": {
      ...rule,
      name: "Pilot",
      notes: [`${old} and ${old}.`],
      schema: { name: old, url: "https://example.org" },
    },
  });
  const override = misplaced();
  Object.assign(override.rule, { notes: [old] });
  const { result, text } = await exercise([d, pilot, override.d], "ids", ["main"]);
  expect(result.status).toBe(0);
  expect(result.candidates).toMatchObject([
    { sourceId: "main", edits: [{ kind: "rename", history: "append", event }] },
  ]);
  expect(
    result.citations.map((c) => [c.at.sourceId, c.at.pointer, c.character, c.suggestedId]),
  ).toEqual([
    ["main", "/FRR/ABC/data/all/DEF/ABC-ZZZ-ONE/notes/0", 5, aligned],
    ["pilot", "/FRR/ABC/data/all/DEF/ABC-DEF-TWO/notes/0", 1, aligned],
    ["pilot", "/FRR/ABC/data/all/DEF/ABC-DEF-TWO/notes/0", 17, aligned],
    ["pilot", "/FRR/ABC/data/all/DEF/ABC-DEF-TWO/schema/name", 1, aligned],
  ]);
  Reflect.deleteProperty(group(d), old);
  Object.assign(group(d), {
    [aligned]: {
      ...rule,
      updated: [{ ...history[0], comment: history[0]!.comment + " " + event }],
    },
  });
  expect(JSON.parse(text[0]!)).toEqual(JSON.parse(JSON.stringify(d)));
  expect(text.slice(1)).toEqual([await pretty(pilot), await pretty(override.d)]);
});

test("name repair selects local and inherited targets for full phrases and leaves literals alone", async () => {
  const d = document(),
    pilot = document(true);
  const record = group(pilot)[aligned];
  record.name = "Local (New)";
  Reflect.deleteProperty(pilot.KSI.ABC.indicators, "KSI-ABC-ONE");
  const note = "See ABC-DEF-ONE (Old Name), then KSI-ABC-ONE Timeliness.";
  const notification = [
    {
      party: "FedRAMP",
      method: "update",
      target: "Use KSI-ABC-ONE",
      name: "ABC-DEF-ONE (Old)",
      notes: ["ABC-DEF-ONE@example.com", "See KSI-ABC-ONE (Old)."],
    },
  ];
  Object.assign(record, {
    notes: [note],
    notification,
    schema: { name: note, url: "https://example.org/ABC-DEF-ONE" },
    varies_by_class: { b: { following_information: [note] } },
  });
  Object.assign(group(d)[aligned], { notes: ["See ABC-DEF-ONE."] });
  const { result, text } = await exercise([d, pilot], "display-names");
  expect(result.status).toBe(0);
  expect(result.candidates.map((c) => c.edits.length)).toEqual([1, 5]);
  const after = "See ABC-DEF-ONE (Local (New)), then KSI-ABC-ONE (Timeliness).";
  Object.assign(record, {
    notes: [after],
    varies_by_class: { b: { following_information: [after] } },
  });
  Object.assign(notification[0]!, {
    name: "ABC-DEF-ONE (Local (New))",
    target: "Use KSI-ABC-ONE (Timeliness)",
    notes: ["ABC-DEF-ONE@example.com", "See KSI-ABC-ONE (Timeliness)."],
  });
  Object.assign(group(d)[aligned], { notes: ["See ABC-DEF-ONE (Delivery)."] });
  expect(text.map((t) => JSON.parse(t))).toEqual(JSON.parse(JSON.stringify([d, pilot])));
});

test("order candidates preserve all values and unconfigured sequences across collections", async () => {
  const d = document();
  d.info.version = "11";
  Object.assign(group(d), { "ABC-DEF-AAA": { ...group(d)[aligned], name: "Second" } });
  d.FRR.ABC.info.subsets.DEF.display_order = [aligned, "ABC-DEF-AAA"];
  const definition = d.FRD.data.all["FRD-ONE"];
  Object.assign(definition, { alts: ["Zulu", "Alpha", "Zulu"] });
  const records = [
    definition,
    group(d)[aligned],
    d.KSI.ABC.indicators["KSI-ABC-ONE"],
    d.CTL.AC["AC-01"],
  ];
  const versions = [
    "2026.06.19.01-preview",
    "01",
    "11",
    "11",
    "2026.0.1.1-wip-preview",
    "2026.06.19.02-preview",
  ];
  const entries = versions.map((version, i) => ({ comment: "Entry " + i, version, issue }));
  for (const item of records) Object.assign(item, { updated: entries });
  const input = { ...d, FRR: { IVV: d.FRR.IVV, ABC: d.FRR.ABC, FRC: d.FRR.FRC } };
  const { result, text } = await exercise([input], "order");
  expect(result.review).toHaveLength(8);
  expect(result.candidates[0]?.edits.filter((e) => e.kind === "history-order")).toHaveLength(4);
  const expected = [2, 3, 1, 5, 4, 0].map((i) => ({
    version: versions[i],
    comment: "Entry " + i,
    issue,
  }));
  for (const item of records) Object.assign(item, { updated: expected });
  const actual = JSON.parse(text[0]!);
  expect(actual).toEqual(JSON.parse(JSON.stringify(d)));
  expect(Object.keys(actual.FRR)).toEqual(["ABC", "FRC", "IVV"]);
  expect(Object.keys(group(actual))).toEqual(["ABC-DEF-AAA", aligned]);
  expect(actual.FRR.ABC.info.subsets.DEF.display_order).toEqual([aligned, "ABC-DEF-AAA"]);
  expect(Object.keys(actual.CTL.AC["AC-01"].updated[0])).toEqual(["version", "comment", "issue"]);
});

test("combined repair has independently specified keys, history, prose and exclusions", async () => {
  const { d, rule } = misplaced();
  d.info.version = "08";
  d.FRD.data.all["FRD-ONE"].term = "lower case";
  const past = { version: "01", comment: `Retired ${old}.`, issue };
  const prior = { version: "06", comment: "Keep.", issue };
  const extra = { ...rule, name: "A separate rule" };
  Object.assign(rule, {
    notes: ["See KSI-ABC-ONE (Old Name)."],
    updated: [past, prior],
    affects: ["FedRAMP"],
  });
  Object.assign(group(d), { "ABC-DEF-AAA": extra });
  const { result, text } = await exercise([d], "all");
  expect(result.status).toBe(0);
  const edits = result.candidates[0]!.edits;
  expect(edits.filter((e) => e.kind === "rename")).toMatchObject([
    { before: old, after: aligned, history: "create", version: "08" },
  ]);
  expect(edits.filter((e) => e.kind === "display-name")).toMatchObject([
    { before: "See KSI-ABC-ONE (Old Name).", after: "See KSI-ABC-ONE (Timeliness)." },
  ]);
  expect(edits.filter((e) => e.kind === "id-order")).toMatchObject([
    { after: ["ABC-DEF-AAA", aligned] },
  ]);
  expect(edits.filter((e) => e.kind === "history-order")).toMatchObject([
    { after: ["08", "06", "01"] },
  ]);
  Reflect.deleteProperty(group(d), old);
  Object.assign(group(d), {
    [aligned]: {
      ...rule,
      notes: ["See KSI-ABC-ONE (Timeliness)."],
      updated: [{ version: "08", comment: event }, prior, past],
    },
  });
  const actual = JSON.parse(text[0]!);
  expect(actual).toEqual(JSON.parse(JSON.stringify(d)));
  expect(Object.keys(group(actual))).toEqual(["ABC-DEF-AAA", aligned]);
  expect(Object.keys(group(actual)[aligned])).toEqual([
    "name",
    "statement",
    "notes",
    "force",
    "affects",
    "updated",
  ]);
});

test("manual ID edits do not hide unrelated name repairs in either order", async () => {
  const { d, rule } = misplaced();
  Object.assign(rule, {
    notes: [
      old + " and KSI-ABC-ONE (Old Name).",
      "KSI-ABC-ONE (Old Name) and " + old + ".",
      old + " (KSI-ABC-ONE)",
      old + " (Old (v1) KSI-ABC-ONE)",
    ],
  });
  const { result, text } = await exercise([d], "all");
  expect(result.citations).toHaveLength(4);
  expect(result.review).toHaveLength(4);
  expect(JSON.parse(text[0]!).FRR.ABC.data.all.DEF[aligned].notes).toEqual([
    old + " and KSI-ABC-ONE (Timeliness).",
    "KSI-ABC-ONE (Timeliness) and " + old + ".",
    old + " (KSI-ABC-ONE)",
    old + " (Old (v1) KSI-ABC-ONE)",
  ]);
});

test("format only selected files on a mismatch, keep clean inputs byte-identical and skip no-op writes", async () => {
  const clean = await pretty(document());
  const compact = JSON.stringify(document());
  const { result, text } = await exercise([compact, clean, compact], "ids", ["main", "pilot"]);
  expect(result.candidates).toEqual([
    { sourceId: "main", changed: true, formattingOnly: true, edits: [], output: "1-main.json" },
    { sourceId: "pilot", changed: false, formattingOnly: false, edits: [] },
  ]);
  expect(text).toEqual([clean, clean, compact]);
});

test("collision and ambiguity are visible even when there are no safe edits", async () => {
  const { d, rule } = misplaced();
  Reflect.deleteProperty(group(d), old);
  Object.assign(group(d), {
    [aligned]: { ...rule, name: "Do not overwrite", notes: ["See KSI-ABC-ONE (Old) (Another)."] },
    [old]: rule,
  });
  const { result, text } = await exercise([d], "all");
  expect(result.status).toBe(1);
  expect(result.review.map((r) => r.message).join(" ")).toContain("collision");
  expect(result.review.map((r) => r.message).join(" ")).toContain("Ambiguous");
  expect(result.candidates[0]!.changed).toBe(false);
  expect(text).toEqual([await pretty(d)]);
});

test("no candidate from unreadable, duplicate-key, schema-invalid or unselected inputs with an unavailable base", async () => {
  const d = document();
  const invalid = { ...d, info: { ...d.info, version: "XX" } };
  for (const [source, status] of [
    ['{"a":1,"a":2}', 2],
    ["{", 2],
    [invalid, 1],
  ] as const) {
    await copies([source, JSON.stringify(d)], async ({ config, root, paths }) => {
      const originals = paths.map(read);
      const outputDir = join(root, "never");
      const { result } = await runRepairs(config, "all", { sources: ["pilot"], outputDir });
      expect(result.status).toBe(status);
      expect(result.validation.findings.length).toBeGreaterThan(0);
      expect(existsSync(outputDir)).toBe(false);
      const child = interactive(config, "yes\n");
      expect(child.exitCode).toBe(status);
      expect(child.stderr.toString()).not.toContain("[y/N]");
      expect(paths.map(read)).toEqual(originals);
    });
  }
});

test("a fresh directory is mandatory even for aliases, traversal-like IDs and long source IDs", async () => {
  const compact = JSON.stringify(document());
  const long = "../" + "x".repeat(256);
  await copies(
    [compact, compact],
    async ({ config, root, ids, paths }) => {
      const existing = join(root, "existing");
      mkdirSync(existing);
      mkdirSync(join(root, "a/b"), { recursive: true });
      symlinkSync(join(root, "a/b"), join(root, "alias"));
      for (const outputDir of [paths[0]!, existing, root + "/alias/../existing"]) {
        const { result } = await runRepairs(config, "order", { sources: ids, outputDir });
        expect(result.status).toBe(2);
        expect(result.problems[0]).toContain("EEXIST");
      }
      expect(readdirSync(existing)).toEqual([]);
      expect(paths.map(read)).toEqual([compact, compact]);
      const out = join(root, "safe");
      const { result } = await runRepairs(config, "order", { sources: ids, outputDir: out });
      expect(result.status).toBe(0);
      expect(readdirSync(out)).toHaveLength(2);
      expect(result.candidates.every((c) => c.output && !c.output.includes("/"))).toBe(true);
    },
    ["main", long],
  );
});

test("custom schema order, raw precision, escaped text, integer-like keys and procedural arrays survive", async () => {
  const d = document();
  Object.assign(d.FRR.ABC.info, {
    flows: [{ first: 7, data: "escaped", last: 0 }, "Keep", "Sequence"],
  });
  const raw = JSON.stringify(d).replace(
    '"first":7,"data":"escaped"',
    '"first":9007199254740993,"9":1.0000000000000001,"2":"\\u0061"',
  );
  await copies([raw], async ({ config, root }) => {
    const custom = structuredClone(schema);
    const properties = custom.$defs.updated_list.items.properties;
    custom.$defs.updated_list.items.properties = {
      comment: properties.comment,
      version: properties.version,
      issue: properties.issue,
    };
    writeFileSync(join(root, "schema.json"), JSON.stringify(custom));
    const outputDir = join(root, "candidate");
    const { result } = await runRepairs(config, "order", { sources: ["main"], outputDir });
    expect(result.status).toBe(0);
    const text = read(join(outputDir, result.candidates[0]!.output!));
    expect(text).toMatch(/"first": 9007199254740993,\s*"9": 1\.0000000000000001,\s*"2": "\\u0061"/);
    expect(Object.keys(JSON.parse(text).FRR.ABC.data.all.DEF[aligned].updated[0])).toEqual([
      "comment",
      "version",
    ]);
    expect(JSON.parse(text)).toEqual(JSON.parse(raw));
  });
});

test("the audit's complete stale citation is restored in a disposable record", async () => {
  const d = document();
  // Reconstruct the audited phrase without pinning the live IDs or titles.
  const rule = group(d)[aligned];
  rule.name = "Notification of Changes";
  const prose =
    "If a provider establishes a new inbox in reaction to this guidance that is different from the Security Email then they must follow the ";
  Object.assign(rule, {
    notes: ["Keep this.", prose + "AFC-CSO-NOC (Old Name) rules to notify FedRAMP."],
  });
  const { ABC, ...others } = d.FRR;
  const data = {
    ...d,
    FRR: {
      AFC: {
        info: { ...ABC.info, subsets: { CSO: ABC.info.subsets.DEF } },
        data: {
          all: {
            CSO: {
              "AFC-CSO-INB": { ...rule, name: "Inbox" },
              "AFC-CSO-NOC": { ...rule, notes: undefined },
            },
          },
        },
      },
      ...others,
    },
  };
  const { result, text } = await exercise([data], "display-names");
  expect(result.status).toBe(0);
  expect(JSON.parse(text[0]!).FRR.AFC.data.all.CSO["AFC-CSO-INB"].notes[1]).toBe(
    prose + "AFC-CSO-NOC (Notification of Changes) rules to notify FedRAMP.",
  );
});

test("combined previews locate the original fields and histories before projection", async () => {
  const { d, rule } = misplaced();
  d.info.version = "08";
  const history = [
    { comment: "One.", version: "03" },
    { comment: "Two.", version: "03" },
  ];
  Object.assign(rule, { notes: ["See KSI-ABC-ONE (Old Name)."], updated: history });
  Object.assign(d.FRR.FRC.data.rev5.CSF["FRC-CSF-BSL"], { notes: ["KSI-ABC-ONE (Old Name)"] });
  const original = await pretty(d);
  const { result } = await exercise([original], "all");
  const base = "/FRR/ABC/data/all/DEF/ABC-ZZZ-ONE";
  const names = result.candidates[0]!.edits.filter((e) => e.kind === "display-name");
  expect(names.map((e) => e.at.pointer)).toEqual([
    base + "/notes/0",
    "/FRR/FRC/data/rev5/CSF/FRC-CSF-BSL/notes/0",
  ]);
  const located = [...names.map((e) => e.at), result.review[0]!.at, ...result.review[0]!.related!];
  expect(located.slice(2).map((a) => a.pointer)).toEqual([
    base + "/updated/0/version",
    base + "/updated/1/version",
  ]);
  const lines = original.split("\n");
  for (const [i, at] of located.entries()) {
    const expected = i < names.length ? names[i]!.before : "03";
    const value = JSON.stringify(expected);
    expect(lines[at.line! - 1]!.slice(at.column! - 1, at.column! - 1 + value.length)).toBe(value);
  }
});

test("the standalone repair CLI defaults to a combined preview of every configured source", async () => {
  await copies([misplaced().d, document()], async ({ config, ids, root, paths }) => {
    const originals = paths.map(read);
    const before = readdirSync(root);
    const preview = (...args: string[]) => {
      const child = Bun.spawnSync([
        process.execPath,
        join(import.meta.dir, "../src/cli.ts"),
        "repair",
        "--config",
        config,
        "--format",
        "json",
        ...args,
      ]);
      expect(child.exitCode).toBe(0);
      return JSON.parse(child.stdout.toString());
    };
    const result = preview();
    expect(result).toEqual((await runRepairs(config, "all", { sources: ids })).result);
    expect(result.mode).toBe("preview");
    expect(result.candidates[0].edits[0].kind).toBe("rename");
    expect(preview("order")).toEqual((await runRepairs(config, "order", { sources: ids })).result);
    expect(preview("--source", "pilot").candidates).toEqual([result.candidates[1]]);
    expect(paths.map(read)).toEqual(originals);
    expect(readdirSync(root)).toEqual(before);
  });
});

function interactive(config: string, answer: string, ...args: string[]) {
  return Bun.spawnSync({
    cmd: [
      process.execPath,
      join(import.meta.dir, "../src/cli.ts"),
      "repair",
      "--interactive",
      "--config",
      config,
      ...args,
    ],
    stdin: new TextEncoder().encode(answer),
    stdout: "pipe",
    stderr: "pipe",
  });
}

test("show the proposed repairs first and require a positive answer before writing", async () => {
  const pilot = document(true);
  const { version, ...rest } = pilot.info;
  pilot.info = { version, ...rest };
  await copies([misplaced().d, pilot], async ({ config, paths, root }) => {
    const originals = paths.map(read);
    const files = readdirSync(root);
    for (const answer of ["n\n", "\n", "", "yesterday\n"]) {
      const child = interactive(config, answer);
      expect(child.exitCode).toBe(0);
      const text = child.stderr.toString();
      expect(text).toContain("Cancelled");
      const [plan, prompt] = text.split("Apply these changes in place? [y/N]");
      expect(prompt).toBeDefined();
      expect(plan).toContain(old);
      expect(plan).toContain(aligned);
      expect(plan).toContain("schema order");
      expect(paths.map(read)).toEqual(originals);
      expect(readdirSync(root)).toEqual(files);
    }
    const accepted = interactive(config, "Y\n", "--format", "both");
    expect(accepted.exitCode).toBe(0);
    const result = JSON.parse(accepted.stdout.toString());
    expect(result.mode).toBe("in-place");
    expect(result.candidates).toMatchObject([{ updated: true }, { updated: true }]);
    expect(group(JSON.parse(read(paths[0]!)))[aligned].updated[0]?.comment).toContain(event);
    expect(read(paths[1]!)).toBe(await pretty(document(true)));
    expect(readdirSync(root)).toEqual(files);
    const stats = paths.map((p) => statSync(p).ino);
    const repeat = interactive(config, "y\n");
    expect(repeat.exitCode).toBe(0);
    expect(repeat.stderr.toString()).not.toContain("[y/N]");
    expect(paths.map((p) => statSync(p).ino)).toEqual(stats);
  });
});

test("preview and candidate output bypass confirmation and source filters limit writes", async () => {
  const compact = JSON.stringify(document());
  await copies([compact, compact], async ({ config, paths, root }) => {
    for (const args of [
      ["--preview"],
      ["--format", "json"],
      ["order", "--source", "pilot", "--output-dir", join(root, "out")],
    ]) {
      const result = interactive(config, "yes\n", ...args);
      expect(result.exitCode).toBe(0);
      expect(result.stderr.toString()).not.toContain("[y/N]");
      expect(paths.map(read)).toEqual([compact, compact]);
    }
    const apply = interactive(config, "yes\n", "order", "--source", "pilot");
    expect(apply.exitCode).toBe(0);
    expect(apply.stderr.toString()).toContain("Format JSON");
    expect(paths.map(read)).toEqual([compact, read(join(root, "out/1-pilot.json"))]);
  });
});

test("an edit during confirmation prevents stale writes to either source", async () => {
  const compact = JSON.stringify(document());
  await copies([compact, compact], async ({ config, paths, root }) => {
    const files = readdirSync(root);
    const { result } = await executeRepairs(config, "all", undefined, async () => {
      writeFileSync(paths[1]!, compact + "\n");
      return true;
    });
    expect(result.status).toBe(2);
    expect(result.problems[0]).toContain("changed since the preview");
    expect(paths.map(read)).toEqual([compact, compact + "\n"]);
    expect(readdirSync(root)).toEqual(files);
  });
});

test("a linked source prevents replacing either file", async () => {
  const compact = JSON.stringify(document());
  await copies([compact, compact], async ({ config, paths, root }) => {
    const link = join(root, "link.json");
    symlinkSync(paths[1]!, link);
    const settings = JSON.parse(read(config));
    settings.sources[1].path = link;
    writeFileSync(config, JSON.stringify(settings));
    const files = readdirSync(root);
    const child = interactive(config, "y\n");
    expect(child.exitCode).toBe(2);
    expect(child.stderr.toString()).toContain("Cannot replace a linked");
    expect(paths.map(read)).toEqual([compact, compact]);
    expect(read(link)).toBe(compact);
    expect(readdirSync(root)).toEqual(files);
  });
});

test("default repairs precede an independent timeframe review with the check renderer", async () => {
  const { d, rule } = misplaced();
  rule.statement = "Providers MUST keep the past 30 days of records.";
  const pilot = document(true);
  group(pilot)[aligned].statement = "Providers MUST respond within two business days.";
  await copies([d, pilot], async ({ config, paths }) => {
    const original = paths.map(read);
    const initial = await runRules(config);
    const start = interactive(config, "y\nn\n");
    expect(start.exitCode).toBe(1);
    const text = start.stderr.toString();
    const findings = initial.result.findings.filter((f) => f.code === "misplaced-rule");
    expect(findings).toHaveLength(1);
    expect(text).toContain(renderText({ ...initial, result: { ...initial.result, findings } }));
    expect(text.indexOf("Review timeframe findings")).toBeGreaterThan(text.indexOf("Updated"));
    expect(text).not.toContain("Apply this timeframe fix?");
    expect(group(JSON.parse(read(paths[0]!)))[aligned].updated[0]?.comment).toContain(event);
    expect(read(paths[0]!)).not.toContain("timeframe_type");
    expect(read(paths[1]!)).toBe(original[1]!);

    const before = await runRules(config);
    const review = interactive(config, "yes\nn\ny\n", "--format", "both");
    expect(review.exitCode).toBe(1);
    const shown = review.stderr.toString();
    expect(shown).not.toContain("Apply these changes in place?");
    expect(shown).toContain("Review timeframe findings (1 error, 1 warning)? [y/N]");
    expect(shown.match(/Apply this timeframe fix\?/g)).toHaveLength(2);
    expect(shown.indexOf("[missing-timeframe]")).toBeLessThan(shown.indexOf("[review-timeframe]"));
    for (const f of before.result.findings.filter((f) => f.checkId === "fedramp.timeframes")) {
      expect(shown).toContain(
        renderText({ ...before, result: { ...before.result, findings: [f] } }),
      );
    }
    expect(shown).toContain('timeframe_type = "bizdays", timeframe_num = 2');
    expect(shown).toContain('timeframe_type = "days", timeframe_num = 30');
    expect(JSON.parse(review.stdout.toString()).timeframes.decisions).toMatchObject([
      { outcome: "skipped" },
      { outcome: "applied" },
    ]);
    expect(group(JSON.parse(read(paths[0]!)))[aligned]).toMatchObject({
      timeframe_type: "days",
      timeframe_num: 30,
      statement: rule.statement,
    });
    expect(read(paths[1]!)).toBe(original[1]!);
    expect((await runRules(config)).result.findings.map((f) => f.code)).toEqual([
      "missing-timeframe",
    ]);
  });
});

test("review each class separately, including mismatched inherited fields", async () => {
  const d = document();
  const base = { timeframe_type: "days", timeframe_num: 5 };
  const statement = "Providers MUST act within 8 hours.";
  Object.assign(group(d)[aligned], base, {
    statement: "Providers MUST act within 5 days.",
    varies_by_class: { a: { statement }, b: { statement: "Providers MUST act within 5 days." } },
  });
  await copies([d], async ({ config, paths }) => {
    const run = interactive(config, "y\ny\nn\n", "--format", "both");
    const { decisions, remaining } = JSON.parse(run.stdout.toString()).timeframes;
    expect(decisions.map((d: { outcome: string }) => d.outcome)).toEqual(["applied", "skipped"]);
    expect(remaining).toHaveLength(1);
    const value = JSON.parse(read(paths[0]!)).FRR.ABC.data.all.DEF[aligned];
    expect(value).toMatchObject(base);
    expect(value.varies_by_class.a).toEqual({ statement, ...decisions[0].change.set });
    expect(value.varies_by_class.b).toEqual({ statement: "Providers MUST act within 5 days." });
    const again = interactive(config, "y\ny\n");
    expect(again.exitCode).toBe(0);
    expect(JSON.parse(read(paths[0]!)).FRR.ABC.data.all.DEF[aligned].varies_by_class.a).toEqual({
      statement,
      timeframe_num: 8,
      timeframe_type: "hours",
    });
    expect((await runRules(config)).result.findings).toEqual([]);
    expect(interactive(config, "y\n").stderr.toString()).not.toContain("[y/N]");
  });
});

test("repair ranges, dependencies, and invalid units from the statement without rewriting prose", async () => {
  for (const [stored, code] of [
    [{ timeframe_type: "days", timeframe_num: 10 }, "timeframe-mismatch"],
    [
      { timeframe_type: "days", timeframe_num_min: 10, timeframe_num_max: 3 },
      "non-increasing-range",
    ],
    [{ timeframe_num_min: 3 }, "content-dependency"],
    [{ timeframe_type: "bogus", timeframe_num_min: 3, timeframe_num_max: 10 }, "enum"],
  ] as const) {
    const d = document();
    const statement = "Providers MUST wait between three and ten days.";
    Object.assign(group(d)[aligned], { statement }, stored);
    await copies([d], async ({ config, paths }) => {
      const fix = interactive(config, "y\ny\ny\n");
      expect(fix.stderr.toString()).toContain("[" + code + "]");
      expect(fix.exitCode).toBe(0);
      const value = group(JSON.parse(read(paths[0]!)))[aligned];
      expect(value).toMatchObject({
        statement,
        timeframe_type: "days",
        timeframe_num_min: 3,
        timeframe_num_max: 10,
      });
      expect(value).not.toHaveProperty("timeframe_num");
      expect((await runRules(config)).result.findings).toEqual([]);
    });
  }
});

test("timeframe review respects source selection, preview, blank answers and end of input", async () => {
  const d = document();
  const indicator = d.KSI.ABC.indicators["KSI-ABC-ONE"];
  indicator.statement = "Providers MUST check quarterly.";
  await copies([d, d], async ({ config, paths }) => {
    const before = paths.map(read);
    for (const args of [["--preview"], ["--format", "json"], ["order"]]) {
      const child = interactive(config, "y\ny\ny\n", ...args);
      expect(child.stderr.toString()).not.toContain("Review timeframe");
      expect(paths.map(read)).toEqual(before);
    }
    for (const input of ["n\n", "", "y\n", "y\n\nn\n"]) {
      interactive(config, input);
      expect(paths.map(read)).toEqual(before);
    }
    const fix = interactive(config, "y\ny\n", "--source", "pilot");
    expect(fix.exitCode).toBe(0);
    expect(fix.stderr.toString()).toContain("1 error, 0 warnings");
    expect(read(paths[0]!)).toBe(before[0]!);
    expect(JSON.parse(read(paths[1]!)).KSI.ABC.indicators["KSI-ABC-ONE"]).toEqual({
      ...indicator,
      timeframe_type: "months",
      timeframe_num: 3,
    });
  });
});

test("unclear durations and changes that would break a class require manual review", async () => {
  const d = document();
  Object.assign(group(d)[aligned], {
    statement: "Providers MUST act every week.",
    varies_by_class: { a: { statement: "Providers MUST act within 3 days." } },
  });
  d.KSI.ABC.indicators["KSI-ABC-ONE"].statement =
    "Providers MUST act every week and respond within 2 days.";
  await copies([d], async ({ config, paths }) => {
    const original = paths.map(read);
    const review = interactive(config, "y\nn\n", "--format", "both");
    expect(review.stderr.toString()).toContain("multiple time expressions");
    expect(review.stderr.toString().match(/Apply this timeframe fix\?/g)).toHaveLength(1);
    expect(JSON.parse(review.stdout.toString()).timeframes.decisions).toMatchObject([
      { outcome: "skipped" },
      { outcome: "manual" },
      { outcome: "manual" },
    ]);
    expect(paths.map(read)).toEqual(original);
    const approved = interactive(config, "y\ny\ny\n");
    expect(approved.exitCode).toBe(0);
    const record = JSON.parse(read(paths[0]!)).FRR.ABC.data.all.DEF[aligned];
    expect(record).toMatchObject({
      timeframe_type: "weeks",
      timeframe_num: 1,
      varies_by_class: { a: { timeframe_type: "days", timeframe_num: 3 } },
    });
  });
});

test("a shared duration cannot silently accept a skipped class warning", async () => {
  const d = document();
  Object.assign(group(d)[aligned], {
    statement: "Providers MUST show the past 30 days.",
    varies_by_class: { a: { statement: "Providers MUST verify the previous 30 days." } },
  });
  await copies([d], async ({ config, paths }) => {
    const original = paths.map(read);
    const review = interactive(config, "y\nn\ny\n", "--format", "both");
    expect(JSON.parse(review.stdout.toString()).timeframes.decisions).toMatchObject([
      {
        outcome: "skipped",
        change: { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/varies_by_class/a" },
      },
      { outcome: "manual" },
    ]);
    expect(paths.map(read)).toEqual(original);
  });
});

test("recheck input hashes before every accepted timeframe edit", async () => {
  const d = document();
  group(d)[aligned].statement = "Providers MUST act every week.";
  await copies([d], async ({ config, paths }) => {
    const edited = read(paths[0]!) + "\n";
    const review = reviewTimeframes(
      config,
      undefined,
      {},
      async (question) => {
        if (question.startsWith("Apply")) writeFileSync(paths[0]!, edited);
        return true;
      },
      () => {},
    );
    await expect(review).rejects.toThrow("changed since the preview");
    expect(read(paths[0]!)).toBe(edited);
  });
});

test("the CLI shows unselected citation locations and rejects implicit writes or retired repairs", async () => {
  const { d, rule } = misplaced();
  rule.updated = [{ version: "01", comment: "Previous XYZ-ABC-OLD." }];
  const source = (await pretty(d)).replace("Previous", "\\u0050revious");
  const pilot = document(true);
  Reflect.deleteProperty(group(pilot), aligned);
  Object.assign(pilot.FRR.ABC.info, { flows: [old] });
  await copies([source, pilot], async ({ config, root, paths }) => {
    const cli = (...args: string[]) =>
      Bun.spawnSync([
        process.execPath,
        join(import.meta.dir, "../src/cli.ts"),
        ...args,
        "--config",
        config,
      ]);
    const preview = cli("repair", "ids", "--source", "main");
    expect(preview.exitCode).toBe(0);
    const report = preview.stderr.toString();
    for (const part of [
      "preview",
      old,
      aligned,
      event,
      paths[1]!,
      "/FRR/ABC/info/flows/0",
      "character 1",
      "manually",
    ])
      expect(report).toContain(part);
    const output = join(root, "copies");
    for (const args of [
      ["rules"],
      ["all"],
      ["repair"],
      ["repair", "--source", "main"],
      ["repair", "ids"],
      ["repair", "terms", "--source", "main"],
      ["repair", "all", "--source", "unknown"],
    ]) {
      expect(cli(...args, "--output-dir", output).exitCode).toBe(2);
      expect(existsSync(output)).toBe(false);
    }
    expect(cli("repair", "ids", "--source", "main", "--output-dir", output).exitCode).toBe(0);
    expect(read(join(output, "1-main.json"))).toContain("\\u0050revious XYZ-ABC-OLD. " + event);
    expect(read(paths[0]!)).toBe(source);
  });
});

test("order sorts indicator IDs inside a theme and preserves the complete entries", async () => {
  const d = document();
  const one = d.KSI.ABC.indicators["KSI-ABC-ONE"];
  const two = { ...one, name: "Second" };
  Object.assign(d.KSI.ABC, { indicators: { "KSI-ABC-TWO": two, "KSI-ABC-ONE": one } });
  const { result, text } = await exercise([d], "order");
  expect(result.candidates[0]!.edits).toMatchObject([
    { kind: "id-order", at: { pointer: "/KSI/ABC/indicators" } },
  ]);
  const sorted = JSON.parse(text[0]!).KSI.ABC.indicators;
  expect(Object.keys(sorted)).toEqual(["KSI-ABC-ONE", "KSI-ABC-TWO"]);
  expect(sorted).toEqual(d.KSI.ABC.indicators);
});
