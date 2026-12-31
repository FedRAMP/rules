import { expect, test } from "bun:test";

// Exercise the same plain JavaScript that is embedded in the page.
const { createModel, filterRecords, statementLists } = require("../../explore/model.js");

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

function fixture() {
  const old = { version: "33", comment: "Superseded wording" };
  const current = { version: "34", comment: "Clarified timing" };
  const common = { affects: ["Providers"], updated: [current, old], designation: "BAR" };
  const one = {
    ...common,
    notes: ["Keep this record."],
    varies_by_class: {
      a: { statement: "Submit a summary.", force: "MAY", notes: ["Short form."] },
      b: { statement: "Submit evidence.", force: "MUST" },
      c: { force: "MUST", statement: "Submit evidence." },
      d: { applicable: false, statement: "Excluded" },
    },
    enriched: { related: ["ABC-DEF-TWO", "KSI-AAA-BBB"], terms: ["FRD-BAR"] },
  };
  const two = { affects: ["Agencies"], updated: [old], force: "MUST", statement: "Read." };
  const three = { ...two, affects: ["Assessors"], statement: "Review." };
  const setInfo = {
    name: "Reporting",
    subsets: { DEF: { name: "Requests", display_order: ["ABC-DEF-TWO", "ABC-DEF-ONE"] } },
  };
  const rule = (id: string, bucket = "all") => ({
    kind: "FRR", name: id, ruleset: "ABC", subset: "DEF", path: "/FRR/ABC/data/" + bucket + "/DEF/" + id,
  });
  const index = {
    "FRD-AGE": { kind: "FRD", name: "Agency", path: "/FRD/data/rev5/FRD-AGE" },
    "FRD-BAR": { kind: "FRD", name: "Baseline", path: "/FRD/data/all/FRD-BAR" },
    "FRD-NEW": { kind: "FRD", name: "New", path: "/FRD/data/20x/FRD-NEW" },
    "ABC-DEF-ONE": rule("ABC-DEF-ONE"),
    "ABC-DEF-THR": rule("ABC-DEF-THR"),
    "ABC-DEF-TWO": rule("ABC-DEF-TWO", "rev5"),
  };
  const data = {
    info: { version: "34", enriched: { index } },
    FRD: {
      data: {
        all: { "FRD-BAR": { tag: "Rule Designation", alts: ["Alternate"], updated: [current] } },
        rev5: { "FRD-AGE": { tag: "Agency", definition: "A department.", updated: [old] } },
        "20x": { "FRD-NEW": { updated: [old] } },
      },
    },
    FRR: {
      ABC: {
        info: setInfo,
        data: {
          all: { DEF: { "ABC-DEF-ONE": one, "ABC-DEF-THR": three } },
          rev5: { DEF: { "ABC-DEF-TWO": two } },
        },
      },
    },
  };
  const manifest = {
    changelog: [
      "ABC-DEF-ONE also mentions ABC-DEF-TWO and FRD-AGE. ABC-DEF-TWO renamed.",
      "Ignore ABC-DEF-THR-EXT, FRD-NEWX and XABC-DEF-THR.",
    ],
    applicability: {
      "ABC-DEF-ONE": [
        { type: "20x", path: "Program", classes: ["A"] },
        { type: "Rev5", path: "Agency", classes: ["B", "C"] },
      ],
    },
  };
  const profile = {
    info: {
      meta: { profiles: { rev5: ["b"] } },
      enriched: { index: { "ABC-DEF-ONE": index["ABC-DEF-ONE"] } },
    },
    FRR: {
      ABC: {
        info: setInfo,
        data: { all: { DEF: { "ABC-DEF-ONE": { ...common, ...one.varies_by_class.b, enriched: one.enriched } } } },
      },
    },
  };
  return { data, manifest, profile };
}

test("explorer distinguishes updates from exact changelog mentions and keeps unlisted rules", () => {
  const { data, manifest } = fixture();
  const model = createModel(data, manifest);
  expect(ids(model.records)).toEqual([
    "FRD-BAR", "FRD-AGE", "FRD-NEW", "ABC-DEF-TWO", "ABC-DEF-ONE", "ABC-DEF-THR",
  ]);
  expect(ids(filterRecords(model, { changes: true }))).toEqual([
    "FRD-BAR", "FRD-AGE", "ABC-DEF-TWO", "ABC-DEF-ONE",
  ]);
  expect(model.byId.get("ABC-DEF-TWO")).toMatchObject({
    jsonPath: "/FRR/ABC/data/rev5/DEF/ABC-DEF-TWO", update: null, bullets: [manifest.changelog[0]],
  });
  const noLog = createModel(data, { ...manifest, changelog: null });
  expect(ids(filterRecords(noLog, { changes: true }))).toEqual(["FRD-BAR", "ABC-DEF-ONE"]);
});

test("explorer groups identical resolved content and matches path and force in the same class", () => {
  const { data, manifest } = fixture();
  const model = createModel(data, manifest);
  expect(model.byId.get("ABC-DEF-ONE").variants).toMatchObject([
    { classes: ["A"], content: { force: "MAY", notes: ["Short form."] } },
    { classes: ["B", "C"], content: { force: "MUST", notes: ["Keep this record."] } },
  ]);
  const filter = { kind: "FRR", path: "Program", audience: "Providers", designation: "BAR" };
  expect(ids(filterRecords(model, { ...filter, force: "MAY" }))).toEqual(["ABC-DEF-ONE"]);
  expect(filterRecords(model, { ...filter, force: "MUST" })).toEqual([]);
  expect(filterRecords(model, { ...filter, designation: "CAR" })).toEqual([]);
  expect(ids(filterRecords(model, { audience: "Assessors" }))).toEqual([
    "FRD-BAR", "FRD-AGE", "FRD-NEW", "ABC-DEF-THR",
  ]);
});

test("explorer keeps ordered categories with their statement and scopes only replaced lists", () => {
  const { data, manifest } = fixture();
  const rule = data.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  const categories = [
    { name: "Urgent", description: "Within hours" },
    { name: "Routine", description: "Within days" },
  ];
  Object.assign(rule, { following_information: ["Send evidence."], following_categories: categories });
  Object.assign(rule.varies_by_class.a, rule.varies_by_class.b, { following_categories: [categories[1]] });
  Object.assign(rule.varies_by_class.c, {
    notes: ["Other metadata."],
    following_categories: categories.map(({ name, description }) => ({ description, name })),
  });
  const model = createModel(data, manifest);
  expect(statementLists(model.byId.get("ABC-DEF-ONE").variants)).toEqual([
    { key: "following_information", label: "Supporting list", classes: [], items: ["Send evidence."] },
    { key: "following_categories", label: "Categories", classes: ["A"], items: [categories[1]] },
    { key: "following_categories", label: "Categories", classes: ["B", "C"], items: categories },
  ]);
  expect(ids(filterRecords(model, { query: "urgent hours" }))).toEqual(["ABC-DEF-ONE"]);
});

test("explorer searches current text and metadata without older or inapplicable wording", () => {
  const { data, manifest } = fixture();
  const model = createModel(data, manifest);
  const search = (query: string) => ids(filterRecords(model, { query }));
  expect(search("  reporting  EVIDENCE  timing ")).toEqual(["ABC-DEF-ONE"]);
  expect(search("alternate")).toEqual(["FRD-BAR"]);
  expect(search("department")).toEqual(["FRD-AGE"]);
  expect(search("renamed")).toEqual(["FRD-AGE", "ABC-DEF-TWO", "ABC-DEF-ONE"]);
  expect(search("superseded")).toEqual([]);
  expect(search("excluded")).toEqual([]);
});

test("explorer scopes rules and definition buckets, keeping different links to the same term", () => {
  const { data, manifest, profile } = fixture();
  const source = "ABC-DEF-ONE";
  const target = "FRD-BAR";
  const links = [{ source, target, type: "term" }, { source, target, type: "designation" }];
  expect(createModel(data, manifest).edges).toEqual([
    { source, target: "ABC-DEF-TWO", type: "citation" }, ...links,
  ]);
  const model = createModel(data, manifest, profile);
  expect(ids(model.records)).toEqual(["FRD-BAR", "FRD-AGE", source]);
  expect(model.edges).toEqual(links);
  expect(model.byId.get(source)).toMatchObject({
    paths: [{ type: "Rev5", path: "Agency", classes: ["B"] }],
    variants: [{ classes: ["B"], content: { statement: "Submit evidence." } }],
    update: { version: "34" },
  });
  expect(filterRecords(model, { query: "summary" })).toEqual([]);
});
