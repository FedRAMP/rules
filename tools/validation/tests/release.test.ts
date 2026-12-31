import { expect, test } from "bun:test";
import { document } from "./fixtures";
import { agreement, boundaries, changelog, section } from "../src/outputs/changelog";
import { differences } from "../src/outputs/compare";
import { rollup, renderNotes } from "../src/outputs/history";
import { compact } from "../src/outputs/archive";
import { parse } from "../src/core/json";

const encode = (v: unknown) => Buffer.from(JSON.stringify(v));
const snapshot = (value: unknown) => parse("example", encode(value)).snapshot!;
// Keep tooling evidence independent of real changelog failures. Only the
// release suite opens the configured changelog and compares the actual rollup.
const { info } = document();
const first = {
  version: info.version,
  last_updated: info.last_updated,
  release: false,
  rules: ["A change"],
  schema: [],
};
const bytes = Buffer.from(JSON.stringify({ [section]: [first] }, null, 2));
const current = snapshot({
  info: { meta: { baseline: "Test" }, version: "04", last_updated: first.last_updated },
});
const rows = ["04", "03", "02", "01"].map((version) => ({
  ...first,
  version: "Test.v" + version,
  release: true,
}));
const log = (values: unknown[]) => changelog(encode({ [section]: values }), () => {});

test("consolidated history reaches the schema once with source positions", () => {
  let count = 0;
  const read = changelog(bytes, () => count++);
  expect(count).toBe(1);
  expect(read.issues).toEqual([]);
  expect(read.snapshot!.at("/" + section + "/0/version").line).toBeGreaterThan(1);
  expect(Object.keys(read.snapshot!.value as object)).toEqual([section]);
});

test("changelog schema catches field, type, date, credit and checkpoint errors on copies", () => {
  expect(log([first]).issues).toEqual([]);
  for (const [field, value, code] of [
    ["rules", undefined, "required"],
    ["release", "false", "type"],
    ["schema", [""], "pattern"],
    ["tooling", ["   "], "pattern"],
    ["contributors", ["no-handle"], "pattern"],
    ["commit", "a".repeat(39), "pattern"],
    ["last_updated", "2026-02-29", "format"],
    ["extra", [], "additionalProperties"],
    ["version", 2, "type"],
  ] as const) {
    const { issues } = log([{ ...first, [field]: value }]);
    expect(issues.map((i) => [i.code, i.at.pointer])).toEqual([
      [
        code,
        "/" +
          section +
          "/0" +
          (code === "required"
            ? ""
            : "/" + field + (code === "pattern" && Array.isArray(value) ? "/0" : "")),
      ],
    ]);
  }
});

test("normalized versions must be unique, descending and agree with release metadata", () => {
  expect(agreement(log(rows).snapshot!, current).issues).toEqual([]);
  const repeated = { ...first, version: "04" };
  const duplicate = agreement(log([...rows, repeated]).snapshot!, current);
  expect(duplicate.issues.map((i) => i.code)).toEqual(["duplicate-version"]);
  expect(duplicate.issues[0]!.related![0]!.pointer).toBe("/" + section + "/0/version");
  const reversed = agreement(log([...rows].reverse()).snapshot!, current);
  expect(reversed.issues.map((i) => i.code)).toContain("version-order");
  const mismatch = agreement(
    log(rows).snapshot!,
    snapshot({ info: { meta: { baseline: "different" }, version: "04", last_updated: "" } }),
  );
  expect(mismatch.issues.map((i) => i.code)).toEqual(["current-version", "current-last_updated"]);
});

test("include the current entry even when marked for release, then drafts only", () => {
  for (const end of [1, 3, rows.length]) {
    const changed = rows.map((entry, index) => ({
      ...entry,
      release: index === 0 || index === end,
    }));
    const { pending } = agreement(log(changed).snapshot!, current);
    const names = rows.slice(0, end).map((e) => e.version);
    expect(pending).toEqual(names as string[]);
    expect(boundaries(pending!, snapshot({ included_versions: names }))).toEqual([]);
    expect(boundaries(pending!, snapshot({ included_versions: names.slice(1) }))[0]?.code).toBe(
      "pending-versions",
    );
  }
});

test("pair comparison ignores key order and locates array and object differences in both inputs", () => {
  const left = snapshot({ "a~/b": [1, 2], extra: true });
  const right = snapshot({ extra: true, "a~/b": [1, 2] });
  expect(differences(left.value, right, left)).toEqual([]);
  const mismatches = differences(left.value, snapshot({ "a~/b": [2, 1] }), left);
  expect(mismatches.map((f) => f.at.pointer)).toEqual(["/a~0~1b/0", "/a~0~1b/1", "/extra"]);
  expect(mismatches.every((f) => f.related?.[0]?.pointer === f.at.pointer)).toBe(true);
});

test("decimal spellings compare exactly even beyond machine precision", () => {
  const read = (n: string) => parse("pair", Buffer.from(n)).snapshot!;
  const left = read("[9007199254740992,1.20e3,-0,0.0000000000000000000001]");
  expect(differences(left.value, read("[9007199254740992.0,1200,0,1e-22]"), left)).toEqual([]);
  const errors = differences(left.value, read("[9007199254740993,1200,0,1e-22]"), left);
  expect(errors).toMatchObject([{ at: { pointer: "/0" }, actual: "9007199254740993" }]);
});

test("reject encoding errors, unquoted dates, mistyped notes and unresolved field tags", () => {
  expect(changelog(Uint8Array.of(255), () => {}).issues[0]?.code).toBe("invalid-utf8");
  const valid = encode({ [section]: [first] }).toString();
  const control = valid.replace("A change", "A\vchange");
  expect(changelog(Buffer.from(control), () => {}).issues).toMatchObject([
    { code: "yaml", at: { line: 1, column: control.indexOf("\v") + 1 } },
  ]);
  expect(
    changelog(Buffer.from(valid.replace("A change", "A\\u000bchange")), () => {}).issues,
  ).toEqual([]);
  for (const [from, to, code] of [
    [JSON.stringify(first.last_updated), first.last_updated, "type"],
    [JSON.stringify(first.last_updated), '"0000-01-01"', "pattern"],
    [JSON.stringify(first.last_updated), '!!int "2027-01-05"', "yaml-tag"],
    [JSON.stringify(first.last_updated), '!unresolved "2027-01-01"', "yaml-tag"],
    ['"rules":[', '"rules":[on,', "type"],
    ['"rules":[', '"rules":[2026-01-01,', "type"],
  ] as const) {
    const edited = "%YAML 1.2\n---\n" + valid.replace(from, String(to));
    expect(changelog(Buffer.from(edited), () => {}).issues.map((i) => i.code)).toContain(code);
  }
});

test("only consolidated entries contribute to release notes and evidence", () => {
  const entries = [
    { ...first, version: "04", contributors: ["@Alice"], tooling: ["Internal change"] },
    { ...first, version: "03", contributors: ["@alice", "@Bob"] },
    { ...first, version: "02", release: true, rules: ["Previous release"] },
  ];
  const expected = log(entries).snapshot!.value;
  const other = { version: "20xP4.v01", rules: null, contributors: ["@Elsewhere"] };
  const result = changelog(encode({ unrelated: [other], [section]: entries }), () => {});
  expect(result.issues).toEqual([]);
  expect(result.snapshot!.value).toEqual(expected);
  const included = rollup(entries, "Test");
  expect(included.map((e) => e.version)).toEqual(["Test.v04", "Test.v03"]);
  const notes = renderNotes(included);
  expect(notes).toContain("@Alice, @Bob");
  expect(notes).not.toMatch(/Elsewhere|Previous release|Internal change|20xP4/);
});

test("compact copies preserve JSON tokens even beyond JavaScript number precision", () => {
  const text = String.raw`[ 9007199254740993, "a b \" c", 1.20e+33 ]`;
  expect(compact(Buffer.from(text)).toString()).toBe(
    String.raw`[9007199254740993,"a b \" c",1.20e+33]`,
  );
});
