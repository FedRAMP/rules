import { expect, test } from "bun:test";
import { document, index, rule, schema, subset } from "./fixtures";
import { requests, expected, projectionNumbers, type Profile } from "../src/outputs/profiles";
import { parse } from "../src/core/json";
import { recordsFor } from "../src/fedramp/records";
import { differences } from "../src/outputs/compare";

const a: Profile = { frameworks: ["20x", "rev5"], framework: "20x", type: "20x", key: "a" };
const b: Profile = { frameworks: ["20x", "rev5"], framework: "rev5", type: "Rev5", key: "b" };
const projection = (data: unknown, profile?: Profile) =>
  JSON.parse(JSON.stringify(expected(index(data), profile)));

test("the source alone selects downloads, including upper-case class names", () => {
  const d = document();
  d.info.meta.profiles["20x"] = ["A", "d"];
  const list = requests(d, schema);
  const pilot = structuredClone(d);
  Object.assign(pilot.info.meta, { overlay: true });
  expect(() => requests(pilot, schema)).toThrow("overlay");
  expect(list.filter((r) => r.supported).map((r) => r.name)).toEqual([
    "definitions",
    "20x-a",
    "20x-d",
  ]);
  expect(list.find((r) => r.name === "rev5-b")?.supported).toBe(false);
});

test("do not borrow another declaration's class, paths, type or audience", () => {
  const d = document();
  const shared = d.FRR.ABC.info.subsets.DEF;
  shared.applicability.classes = ["B"];
  const local = structuredClone(subset);
  local.applicability.types = ["Rev5"];
  local.applicability.paths = ["Agency"];
  Object.assign(d.FRR.ABC.info, { "20x": { subsets: { DEF: local } } });
  Object.assign(d.FRR.ABC, { data: { "20x": { DEF: { "ABC-DEF-ONE": { ...rule } } } } });
  expect(projection(d, a).FRR).toEqual({});
  local.applicability.types = ["20x"];
  const p = projection(d, a).FRR.ABC;
  expect(p.info.subsets).toEqual({});
  expect(p.info["20x"].subsets.DEF.applicability).toEqual({
    types: ["20x"],
    classes: ["A"],
    paths: ["Agency"],
    affects: ["Providers"],
  });
  local.applicability.affects = ["Agency Providers"];
  expect(projection(d, a).FRR).toEqual({});
  local.applicability.affects = ["Providers"];
  local.applicability.paths = [];
  expect(projection(d, a).FRR).toEqual({});
});

test("actual class inclusion, exclusion, replacement, dates and defaults survive projection", () => {
  const d = document();
  const member = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  d.FRR.ABC.info.subsets.DEF.applicability.classes = ["B"];
  const date = {
    obtain: "2040-01-01",
    maintain: "2040-01-01",
    grace: { default: "2040-01-01", until_next_assessment: false },
  };
  Object.assign(member, {
    effective_date: { ...date, grace: { ...date.grace, expires: "2040-02-01" } },
    following_information: ["shared"],
    artifacts: { all: ["common"], "20x": ["old"] },
    varies_by_class: {
      a: {
        applicable: true,
        following_information: [],
        artifacts: { "20x": [] },
        effective_date: date,
      },
      b: { applicable: false },
    },
  });
  Object.assign(d.info, { default_artifacts: { FRR: ["rule"], KSI: ["indicator"] } });
  const out = projection(d, a);
  expect(out.info.default_artifacts).toEqual({ FRR: ["rule"], KSI: ["indicator"] });
  expect(out.FRR.ABC.data.all.DEF["ABC-DEF-ONE"]).toEqual({
    ...JSON.parse(JSON.stringify(rule)),
    following_information: [],
    artifacts: { "20x": [] },
    effective_date: date,
  });
  expect(projection(d, { ...a, key: "b" }).FRR).toEqual({});
  expect(projection(d, b).info.default_artifacts).toEqual({ FRR: ["rule"] });
  const definitions = projection(d);
  expect(Object.keys(definitions)).toEqual(["info", "FRD"]);
  expect(definitions.info.default_artifacts).toBeUndefined();
  expect(definitions.info.meta).toEqual({
    generated: true,
    baseline: "Example",
    profiles: {},
    source: "tools/export-profile.ts",
  });
});

test("downloads preserve ordered notes and replace the entire list for a class", () => {
  const d = document();
  Object.assign(d.FRD.data.all["FRD-ONE"], { notes: ["Meaning."] });
  const notification = {
    party: "FedRAMP",
    method: "update",
    target: "Portal",
    name: "Report",
    notes: ["Contact."],
  };
  const common = { notes: ["First.", "Second."], varies_by_class: { b: { notes: ["Local."] } } };
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], common, { notification: [notification] });
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], common);
  expect(projection(d).FRD.data.all["FRD-ONE"].notes).toEqual(["Meaning."]);
  for (const key of ["a", "b"] as const) {
    const out = projection(d, { ...a, key });
    const rule = out.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
    expect(rule.notification).toEqual([notification]);
    for (const entry of [rule, out.KSI.ABC.indicators["KSI-ABC-ONE"]]) {
      expect(entry.notes).toEqual(key === "a" ? ["First.", "Second."] : ["Local."]);
      expect(entry).not.toHaveProperty("note");
    }
  }
});

test("controls follow the baseline even if a MUST filter disagrees", () => {
  const d = document();
  const ctl = d.CTL.AC;
  Object.assign(ctl["AC-01"], { guidance: ["common"] });
  Object.assign(ctl["AC-01"].varies_by_class.b, { guidance: ["specific"] });
  const out = projection(d, b);
  expect(out.CTL).toEqual({
    AC: {
      "AC-01": {
        guidance: ["common"],
        varies_by_class: { b: { force: "MUST", guidance: ["specific"] } },
        assess_yearly_by_class: { b: true },
      },
    },
  });
  ctl["AC-01-01"].varies_by_class.b.force = "MUST";
  ctl["AC-01"].varies_by_class.b.force = "MAY";
  expect(Object.keys(projection(d, b).CTL.AC)).toEqual(["AC-01"]);
  expect(Object.keys(projection(d, { ...b, key: "c" }).CTL.AC)).toEqual(["AC-01", "AC-01-01"]);
});

test("wrong membership, KSI, defaults, supporting content and provenance give exact paths", () => {
  const d = document();
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], { varies_by_class: { a: { force: "MAY" } } });
  const out = projection(d, a);
  const wanted = expected(index(d), a);
  expect(out.KSI.ABC.indicators["KSI-ABC-ONE"].force).toBe("MAY");
  expect(differences(wanted, index(out).source)).toEqual([]);
  delete out.KSI.ABC.indicators["KSI-ABC-ONE"];
  out.CTL = {};
  out.info.meta.source = "old";
  out.info.default_artifacts = {};
  out.FRR.ABC.info.subsets.DEF.description = "wrong";
  out.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].notes = ["extra"];
  expect(differences(wanted, index(out).source).map((i) => [i.code, i.at.pointer])).toEqual([
    ["generator-path", "/info/meta/source"],
    ["unexpected", "/info/default_artifacts"],
    ["changed", "/FRR/ABC/info/subsets/DEF/description"],
    ["unexpected", "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/notes"],
    ["missing", "/KSI/ABC/indicators/KSI-ABC-ONE"],
    ["unexpected", "/CTL"],
  ]);
});

test("numeric changes smaller than a machine unit survive projection at common and class origins", () => {
  const d = document();
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], {
    timeframe_type: "hours",
    timeframe_num: 1,
    varies_by_class: { a: { timeframe_num: 2 } },
  });
  const read = (text: string) => parse("fixture", Buffer.from(text)).snapshot!;
  const source = read(
    JSON.stringify(d).replace('"timeframe_num":2', '"timeframe_num":2.00000000000000001'),
  );
  const records = recordsFor(source, schema);
  for (const [key, correct, changed] of [
    ["b", "1", "1.00000000000000001"],
    ["a", "2.00000000000000001", "2"],
  ] as const) {
    const profile = { ...a, key };
    const wanted = expected(records, profile);
    const token = projectionNumbers(source, profile);
    const actual = (n: string) =>
      read(JSON.stringify(wanted).replace(/"timeframe_num":[12]/, '"timeframe_num":' + n));
    expect(differences(wanted, actual(correct), token)).toEqual([]);
    expect(differences(wanted, actual(changed), token)).toMatchObject([
      {
        code: "changed",
        expected: correct,
        actual: changed,
        at: { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/timeframe_num" },
      },
    ]);
  }
});
