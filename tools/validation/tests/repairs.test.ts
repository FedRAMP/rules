import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runRepairs, type Operation } from "../src";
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
    note: `See ${old} (Delivery).`,
    related: [old],
    terms: [old],
    updated: history,
  });
  const pilot = document();
  Reflect.deleteProperty(group(pilot), aligned);
  Object.assign(group(pilot), {
    "ABC-DEF-TWO": {
      ...rule,
      name: "Pilot",
      note: `${old} and ${old}.`,
      schema: { name: old, url: "https://example.org" },
    },
  });
  const override = misplaced();
  Object.assign(override.rule, { note: old });
  const { result, text } = await exercise([d, pilot, override.d], "ids", ["main"]);
  expect(result.status).toBe(0);
  expect(result.candidates).toMatchObject([
    { sourceId: "main", edits: [{ kind: "rename", history: "append", event }] },
  ]);
  expect(
    result.citations.map((c) => [c.at.sourceId, c.at.pointer, c.character, c.suggestedId]),
  ).toEqual([
    ["main", "/FRR/ABC/data/all/DEF/ABC-ZZZ-ONE/note", 5, aligned],
    ["pilot", "/FRR/ABC/data/all/DEF/ABC-DEF-TWO/note", 1, aligned],
    ["pilot", "/FRR/ABC/data/all/DEF/ABC-DEF-TWO/note", 17, aligned],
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
    pilot = document();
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
      note: "ABC-DEF-ONE@example.com",
    },
  ];
  Object.assign(record, {
    note,
    notification,
    schema: { name: note, url: "https://example.org/ABC-DEF-ONE" },
    varies_by_class: { b: { following_information: [note] } },
  });
  Object.assign(group(d)[aligned], { note: "See ABC-DEF-ONE." });
  const { result, text } = await exercise([d, pilot], "display-names");
  expect(result.status).toBe(0);
  expect(result.candidates.map((c) => c.edits.length)).toEqual([1, 4]);
  const after = "See ABC-DEF-ONE (Local (New)), then KSI-ABC-ONE (Timeliness).";
  Object.assign(record, {
    note: after,
    varies_by_class: { b: { following_information: [after] } },
  });
  Object.assign(notification[0]!, {
    name: "ABC-DEF-ONE (Local (New))",
    target: "Use KSI-ABC-ONE (Timeliness)",
  });
  Object.assign(group(d)[aligned], { note: "See ABC-DEF-ONE (Delivery)." });
  expect(text.map((t) => JSON.parse(t))).toEqual(JSON.parse(JSON.stringify([d, pilot])));
});

test("order candidates preserve all values and unconfigured sequences across collections", async () => {
  const d = document();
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
    note: "See KSI-ABC-ONE (Old Name).",
    updated: [past, prior],
    related: [old],
    terms: ["X", "Y"],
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
      note: "See KSI-ABC-ONE (Timeliness).",
      updated: [{ version: "08", comment: event }, prior, past],
    },
  });
  const actual = JSON.parse(text[0]!);
  expect(actual).toEqual(JSON.parse(JSON.stringify(d)));
  expect(Object.keys(group(actual))).toEqual(["ABC-DEF-AAA", aligned]);
  expect(Object.keys(group(actual)[aligned])).toEqual([
    "name",
    "statement",
    "note",
    "related",
    "force",
    "affects",
    "terms",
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
    [aligned]: { ...rule, name: "Do not overwrite", note: "See KSI-ABC-ONE (Old) (Another)." },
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
    await copies([source, JSON.stringify(d)], async ({ config, root }) => {
      const outputDir = join(root, "never");
      const { result } = await runRepairs(config, "all", { sources: ["pilot"], outputDir });
      expect(result.status).toBe(status);
      expect(result.validation.findings.length).toBeGreaterThan(0);
      expect(existsSync(outputDir)).toBe(false);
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
        info: { ...ABC.info, short_name: "AFC", subsets: { CSO: ABC.info.subsets.DEF } },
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
  Object.assign(rule, { note: "See KSI-ABC-ONE (Old Name).", updated: history });
  Object.assign(d.FRR.FRC.data.rev5.CSF["FRC-CSF-BSL"], { note: "KSI-ABC-ONE (Old Name)" });
  const original = await pretty(d);
  const { result } = await exercise([original], "all");
  const base = "/FRR/ABC/data/all/DEF/ABC-ZZZ-ONE";
  const names = result.candidates[0]!.edits.filter((e) => e.kind === "display-name");
  expect(names.map((e) => e.at.pointer)).toEqual([
    base + "/note",
    "/FRR/FRC/data/rev5/CSF/FRC-CSF-BSL/note",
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

test("the CLI shows unselected citation locations and rejects implicit or retired repair requests", async () => {
  const { d, rule } = misplaced();
  rule.updated = [{ version: "01", comment: "Previous XYZ-ABC-OLD." }];
  const source = (await pretty(d)).replace("Previous", "\\u0050revious");
  const pilot = document();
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
