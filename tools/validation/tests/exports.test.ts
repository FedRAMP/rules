import { expect, test } from "bun:test";
import { document, index, rule, schema, subset } from "./fixtures";
import { requests, expected, projectionNumbers, type Profile } from "../src/outputs/profiles";
import { parse } from "../src/core/json";
import { recordsFor } from "../src/fedramp/records";
import { differences } from "../src/outputs/compare";
import { expectedEnriched } from "../src/outputs/enrichment";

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
    "consolidated-enriched",
    "20x-a-enriched",
    "20x-d-enriched",
  ]);
  expect(list.find((r) => r.name === "rev5-b")?.supported).toBe(false);
  expect(list.find((r) => r.name === "rev5-b-enriched")?.supported).toBe(false);
});

test("do not borrow another declaration's class, paths, type or audience", () => {
  const d = document();
  const shared = d.FRR.ABC.info.subsets.DEF;
  shared.applicability.profiles = { "20x": { Program: ["B"] } };
  const local = structuredClone(subset);
  local.applicability.profiles = { Rev5: { Agency: ["B"] } };
  Object.assign(d.FRR.ABC.info, { "20x": { subsets: { DEF: local } } });
  Object.assign(d.FRR.ABC, { data: { "20x": { DEF: { "ABC-DEF-ONE": { ...rule } } } } });
  expect(projection(d, a).FRR).toEqual({});
  local.applicability.profiles = { "20x": { Program: ["A"] } };
  const p = projection(d, a).FRR.ABC;
  expect(p.info.subsets).toEqual({});
  expect(p.info["20x"].subsets.DEF.applicability).toEqual({
    stakeholder: "Providers",
    profiles: { "20x": { Program: ["A"] } },
  });
  local.applicability.stakeholder = "Agency Providers";
  expect(projection(d, a).FRR).toEqual({});
  local.applicability.stakeholder = "Providers";
  local.applicability.profiles = {};
  expect(projection(d, a).FRR).toEqual({});
});

test("provider display order filters the curated sequence by class and framework", () => {
  const d = document();
  const { info, data } = d.FRR.ABC;
  const order = ["ABC-DEF-TWO", "ABC-DEF-REV", "ABC-DEF-ONE", "ABC-DEF-OPT"];
  info.subsets.DEF.display_order = order;
  info.subsets.DEF.applicability.profiles.Rev5 = { Program: ["B"] };
  Object.assign(data.all.DEF, {
    "ABC-DEF-OPT": { ...rule, varies_by_class: { a: { applicable: false } } },
  });
  Object.assign(data, {
    "20x": { DEF: { "ABC-DEF-TWO": rule } },
    rev5: { DEF: { "ABC-DEF-REV": rule } },
  });
  const records = index(d);
  const read = (out: unknown) => JSON.parse(JSON.stringify(out)).FRR.ABC.info.subsets.DEF.display_order;
  expect(read(expectedEnriched(records))).toEqual(order);
  for (const project of [expected, expectedEnriched]) {
    expect(read(project(records, a))).toEqual(["ABC-DEF-TWO", "ABC-DEF-ONE"]);
    expect(read(project(records, b))).toEqual(["ABC-DEF-REV", "ABC-DEF-ONE", "ABC-DEF-OPT"]);
  }
});

test("actual class inclusion, exclusion, replacement, dates and defaults survive projection", () => {
  const d = document();
  const member = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  d.FRR.ABC.info.subsets.DEF.applicability.profiles = { "20x": { Program: ["B"] } };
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

test("downloads preserve ordered notes and categories and replace each list in full", () => {
  const d = document();
  Object.assign(d.FRD.data.all["FRD-ONE"], { notes: ["Meaning."] });
  const notification = {
    party: "FedRAMP",
    method: "update",
    target: "Portal",
    name: "Report",
    notes: ["Contact."],
  };
  const categories = [
    { name: "Urgent", description: "Act now." },
    { name: "Routine", description: "Act within a week." },
  ];
  const local = [{ name: "Routine", description: "Act within a day." }];
  const common = {
    notes: ["First.", "Second."],
    following_categories: categories,
    varies_by_class: { b: { notes: ["Local."], following_categories: local } },
  };
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], common, { notification: [notification] });
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], common);
  expect(projection(d).FRD.data.all["FRD-ONE"].notes).toEqual(["Meaning."]);
  for (const key of ["a", "b"] as const) {
    const out = projection(d, { ...a, key });
    const rule = out.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
    expect(rule.notification).toEqual([notification]);
    for (const entry of [rule, out.KSI.ABC.indicators["KSI-ABC-ONE"]]) {
      expect(entry.notes).toEqual(key === "a" ? ["First.", "Second."] : ["Local."]);
      expect(entry.following_categories).toEqual(key === "a" ? categories : local);
      expect(entry).not.toHaveProperty("note");
    }
  }
});

test("enrichment uses the full index and only the text included in the projection", () => {
  const d = document();
  Object.assign(d.FRD.data.all["FRD-ONE"], { term: "Delivery Term", alts: ["A+B"] });
  Object.assign(d.FRD.data, {
    "20x": { "FRD-TWO": { term: "Term", alts: ["terms"] } },
    rev5: { "FRD-ALL": { term: "Act", alts: ["providers"], common: true } },
  });
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], {
    statement: "Providers MUST act on a delivery term. See KSI-ABC-ONE.",
    notes: ["TERMS, Term. ABC-DEF-ONE."],
    varies_by_class: {
      a: { statement: "A+B, see FRC-CSF-BSL.", notes: ["laterms", "Terminated"] },
    },
  });
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], {
    notes: ["ABC-DEF-ONE", "ABC-DEF-ONE"],
    varies_by_class: { b: { notes: ["A+B.", "KSI-ABC-ONE"] } },
  });
  const records = index(d);
  const read = (profile?: Profile) => {
    const out = JSON.parse(JSON.stringify(expectedEnriched(records, profile)));
    return {
      rule: out.FRR.ABC.data.all.DEF["ABC-DEF-ONE"],
      ksi: out.KSI.ABC.indicators["KSI-ABC-ONE"],
    };
  };
  const all = read();
  expect(all.rule.enriched).toEqual({
    related: ["FRC-CSF-BSL", "KSI-ABC-ONE"],
    terms: ["FRD-ONE", "FRD-TWO"],
  });
  expect(all.ksi.enriched).toEqual({ related: ["ABC-DEF-ONE"], terms: ["FRD-ONE"] });
  const first = read(a);
  expect(first.rule.enriched).toEqual({ related: ["FRC-CSF-BSL"], terms: ["FRD-ONE"] });
  expect(first.ksi.enriched).toEqual({ related: ["ABC-DEF-ONE"] });
  const second = read({ ...a, key: "b" });
  expect(second.rule.enriched).toEqual({ related: ["KSI-ABC-ONE"], terms: ["FRD-ONE", "FRD-TWO"] });
  expect(second.ksi.enriched).toEqual({ terms: ["FRD-ONE"] });
  const plain = expected(records, a);
  const wanted = expectedEnriched(records, a);
  const edited = JSON.parse(JSON.stringify(wanted));
  const entry = edited.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  delete entry.enriched.terms;
  entry.enriched.related[0] = "KSI-ABC-ONE";
  expect(differences(wanted, index(edited).source)).toMatchObject([
    {
      code: "changed",
      recordId: "ABC-DEF-ONE",
      expected: "FRC-CSF-BSL",
      actual: "KSI-ABC-ONE",
      at: { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/enriched/related/0" },
    },
    {
      code: "missing",
      recordId: "ABC-DEF-ONE",
      expected: ["FRD-ONE"],
      actual: "(absent)",
      at: { pointer: "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/enriched/terms" },
    },
  ]);
  expect(plain).toEqual(expected(records, a));
  expect(records.source.value).toEqual(JSON.parse(JSON.stringify(d)));
});

test("class-independent rules retain their common force in the consolidated inventory", () => {
  const d = document();
  d.FRR.ABC.info.subsets.DEF.applicability.profiles = {};
  const { info } = JSON.parse(JSON.stringify(expectedEnriched(index(d))));
  expect(info.enriched.index["ABC-DEF-ONE"].force).toBe("MUST");
  expect(info.enriched.summary.rules).toEqual({ total: 3, MUST: 3 });
});

test("independent crosswalks use the source lists and distinguish references outside a baseline", () => {
  const d = document();
  Object.assign(d.FRR.FRC.data.rev5.CSF["FRC-CSF-BSL"], { controls: ["ac-1.1", "ac-01.01"] });
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], { controls: ["ac-1.1"] });
  // A defective CTL flag must not change the expected crosswalk.
  d.CTL.AC["AC-01"].assess_yearly_by_class.b = false;
  const records = index(d);
  const all = JSON.parse(JSON.stringify(expectedEnriched(records))).info.enriched;
  expect(all.control_mappings["AC-01-01"]).toEqual({
    oscal_id: "ac-1.1",
    rules: ["FRC-CSF-BSL"],
    indicators: ["KSI-ABC-ONE"],
    by_class: {
      b: { baseline: false, assess_yearly: false },
      c: { baseline: true, assess_yearly: true },
      d: { baseline: true, assess_yearly: true },
    },
  });
  const wanted = expectedEnriched(records, b);
  const edited = JSON.parse(JSON.stringify(wanted));
  const { summary, index: entries, control_mappings } = edited.info.enriched;
  expect(summary.controls).toEqual({ total: 1, baseline: 1, assess_yearly: 1 });
  expect(entries["AC-01-01"]).toBeUndefined();
  expect(entries["FRC-CSF-BSL"].controls).toEqual(["AC-01-01"]);
  expect(control_mappings).toEqual({
    "AC-01": { oscal_id: "ac-1", baseline: true, assess_yearly: true },
    "AC-01-01": {
      oscal_id: "ac-1.1",
      rules: ["FRC-CSF-BSL"],
      baseline: false,
      assess_yearly: false,
    },
  });
  summary.rules.total++;
  entries["AC-01"].path = "/CTL/AC/AC-01-01";
  delete control_mappings["AC-01-01"].baseline;
  expect(differences(wanted, index(edited).source)).toMatchObject([
    { at: { pointer: "/info/enriched/summary/rules/total" }, expected: 2, actual: 3 },
    {
      recordId: "AC-01",
      at: { pointer: "/info/enriched/index/AC-01/path" },
      expected: "/CTL/AC/AC-01",
      actual: "/CTL/AC/AC-01-01",
    },
    {
      recordId: "AC-01-01",
      at: { pointer: "/info/enriched/control_mappings/AC-01-01/baseline" },
      expected: false,
      actual: "(absent)",
    },
  ]);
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

test("Rev5 exports narrow each path and include an added class on every declared path", () => {
  const d = document();
  const { info, data } = d.FRR.ABC;
  info.subsets.DEF.applicability.profiles = { Rev5: { Program: ["C"], Agency: ["B"] } };
  const read = () => projection(d, b).FRR.ABC.info.subsets.DEF.applicability;
  expect(read()).toEqual({
    stakeholder: "Providers",
    profiles: { Rev5: { Agency: ["B"] } },
  });
  Object.assign(data.all.DEF, {
    "ABC-DEF-TWO": { ...rule, varies_by_class: { b: { applicable: true } } },
  });
  expect(read()).toMatchObject({
    profiles: { Rev5: { Program: ["B"], Agency: ["B"] } },
  });
});
