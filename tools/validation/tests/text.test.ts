import { expect, test } from "bun:test";
import { classMentions, textQuality } from "../src/checks/text";
import { titles } from "../src/checks/glossary";
import { check, document, index, schema } from "./fixtures";

test("all stored strings get basic hygiene, punctuation and repeated words are prose only", () => {
  const values = ["", " ", " left", "right ", "one\ttwo", "one\ntwo", "a  b", "Also.  Extra."];
  const issues = textQuality(index({ values }));
  expect(issues.map((i) => i.code)).toEqual([
    "blank-string",
    "blank-string",
    "surrounding-whitespace",
    "surrounding-whitespace",
    "control-character",
    "control-character",
    "repeated-space",
    "repeated-space",
  ]);
  expect(issues.map((i) => i.at.pointer)).toEqual(values.map((_, i) => "/values/" + i));
  expect(
    textQuality(
      index({
        notes: ["Use [...] or ... or …"],
        url: "https://example.org/a..b",
        target: "a!!@example.org",
        statement: "Visit https://example.org/a..b now.",
      }),
    ),
  ).toEqual([]);
  for (const mark of ["..", "....", "!!", ",,", ";;", "::", "??"])
    expect(textQuality(index({ notes: ["Check" + mark] }))).toMatchObject([
      { code: "doubled-punctuation", actual: "Check" + mark, severity: "error" },
    ]);
  expect(textQuality(index({ notes: ["They had Had time."] }))).toMatchObject([
    { code: "repeated-word", actual: "had Had", severity: "warning" },
  ]);
});

test("empty strings do not duplicate schema and wording findings", async () => {
  const d = document();
  d.info.meta.source = "";
  d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].statement = "  ";
  expect((await check(d)).result.findings.map((f) => [f.code, f.at.pointer])).toEqual([
    ["blank-string", "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/statement"],
    ["blank-string", "/info/meta/source"],
  ]);
});

test("class-specific statements must refer exclusively to their own class", () => {
  const d = document();
  const check = classMentions(schema);
  const rule = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  rule.statement = "Class A and Class B MUST act.";
  Object.assign(rule, {
    varies_by_class: { b: { statement: "Class B MUST act.", notes: ["Class B"] } },
  });
  expect(check(index(d))).toEqual([]);
  Object.assign(rule, {
    varies_by_class: { b: { statement: "Providers MUST give each class a deadline." } },
  });
  expect(check(index(d))).toEqual([]);
  for (const mention of [
    "CLASS G",
    "Classes B & G",
    "CLASSES B/G",
    "CLASSES B AND G",
    "class g",
    "classes b through g",
  ]) {
    Object.assign(rule, { varies_by_class: { b: { statement: mention + " MUST act." } } });
    expect(check(index(d))).toMatchObject([{ code: "wrong-class", actual: ["G"], expected: "B" }]);
  }
  Object.assign(rule, { varies_by_class: { b: { statement: "class a MUST act." } } });
  expect(check(index(d))).toMatchObject([{ code: "wrong-class", actual: ["A"], expected: "B" }]);
  for (const item of [rule, d.KSI.ABC.indicators["KSI-ABC-ONE"]])
    Object.assign(item, { varies_by_class: { b: { statement: "Classes B, C, and G MUST act." } } });
  expect(check(index(d)).map((i) => [i.code, i.actual, i.expected])).toEqual(
    Array(2).fill(["wrong-class", ["C", "G"], "B"]),
  );
});

test("definition titles preserve acronyms and approved spellings and suggest a correction", () => {
  const d = document();
  const term = d.FRD.data.all["FRD-ONE"];
  const expected = "FedRAMP Third-Party IdP OAuth API";
  term.term = expected;
  expect(titles(index(d))).toEqual([]);
  term.term = "Provider’s Assessment Of FedRAMP's Controls";
  expect(titles(index(d))).toEqual([]);
  term.term = "Fedramp third-party Idp Oauth API";
  expect(titles(index(d))).toMatchObject([
    { code: "definition-title", expected, actual: term.term },
  ]);
});

test("definitions accept an optional common boolean and reject both legacy flags", async () => {
  const d = document();
  const def = d.FRD.data.all["FRD-ONE"];
  for (const common of [undefined, false, true]) {
    Object.assign(def, { common });
    expect((await check(d)).result.findings).toEqual([]);
  }
  Object.assign(def, { common: "true", do_not_link: true, ignore_in_terms: true });
  const { result } = await check(d);
  expect(result.findings.map((f) => [f.code, f.at.pointer])).toEqual([
    ["type", "/FRD/data/all/FRD-ONE/common"],
    ["additionalProperties", "/FRD/data/all/FRD-ONE/do_not_link"],
    ["additionalProperties", "/FRD/data/all/FRD-ONE/ignore_in_terms"],
  ]);
});

test("only exact repeats within one alts array point back to the first alias", async () => {
  const base = document(),
    overlay = document(true);
  for (const source of [base, overlay])
    Object.assign(source.FRD.data.all["FRD-ONE"], { alts: ["Term", "term"] });
  expect((await check(base, overlay)).result.findings).toEqual([]);

  Object.assign(overlay.FRD.data.all["FRD-ONE"], { alts: ["Term", "term", "Term", "Term"] });
  const { result } = await check(base, overlay);
  const path = "/FRD/data/all/FRD-ONE/alts/";
  expect(result.findings).toMatchObject(
    [2, 3].map((i) => ({
      checkId: "fedramp.glossary",
      code: "duplicate-alias",
      severity: "error",
      recordId: "FRD-ONE",
      at: { sourceId: "extra", pointer: path + i },
      related: [{ sourceId: "extra", pointer: path + 0 }],
      actual: "Term",
    })),
  );
});

test("common terms still participate in alias lookup and overlay ambiguity checks", async () => {
  const base = document(),
    overlay = document(true);
  const def = base.FRD.data.all["FRD-ONE"];
  Object.assign(def, { alts: ["impact level", "Impact Level"], common: true });
  const other = { ...def, term: "Impact Level", alts: [] };
  Object.assign(overlay.FRD.data.all, { "FRD-TWO": other });
  expect((await check(base, overlay)).result.findings).toEqual([]);
  Reflect.deleteProperty(overlay.FRD.data.all, "FRD-ONE");
  const report = await check(base, overlay);
  expect(report.result.findings).toMatchObject([
    {
      code: "ambiguous-definition",
      at: { sourceId: "extra", pointer: "/FRD/data/all/FRD-TWO/term" },
      related: [
        { sourceId: "main", pointer: "/FRD/data/all/FRD-ONE/alts/0" },
        { sourceId: "main", pointer: "/FRD/data/all/FRD-ONE/alts/1" },
      ],
    },
  ]);
  Object.assign(base.FRD.data.all, { "FRD-TWO": other });
  const empty = document(true);
  Reflect.deleteProperty(empty.FRD.data.all, "FRD-ONE");
  expect((await check(base, empty)).result.findings).toMatchObject([
    { code: "ambiguous-definition", at: { sourceId: "main" } },
  ]);
  Object.assign(other, { term: "Other", alts: [" IMPACT LEVEL "] });
  expect((await check(base)).result.findings.map((f) => f.code)).toEqual([
    "ambiguous-definition",
    "surrounding-whitespace",
  ]);
});

test("duplicate labels, blank constrained strings and distinct punctuation positions", async () => {
  const d = document();
  Object.assign(d.FRD.data.all, { "FRD-TWO": d.FRD.data.all["FRD-ONE"] });
  d.info.last_updated = "";
  d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].force = "";
  expect((await check(d)).result.findings.map((f) => f.code)).toEqual([
    "duplicate-name",
    "blank-string",
    "blank-string",
  ]);
  const prose = textQuality(
    index({ notes: ["End.. Go!!"], other: "See https://example.org See the report." }),
  );
  expect(new Set(prose.map((f) => f.message)).size).toBe(2);
  expect(prose.map((f) => f.code)).toEqual(["doubled-punctuation", "doubled-punctuation"]);
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], {
    varies_by_class: { b: { statement: "Providers in Classes B–D MUST act." } },
  });
  expect(classMentions(schema)(index(d))).toMatchObject([{ code: "wrong-class", actual: ["D"] }]);
});

test("class references in supporting arrays identify the exact element, even without a statement", () => {
  const d = document();
  const prose = ["Class B only.", "Class A only."];
  const categories = [
    { name: "Class B", description: "Class A only." },
    { name: "Class A", description: "Class B only." },
  ];
  for (const item of [d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], d.KSI.ABC.indicators["KSI-ABC-ONE"]])
    Object.assign(item, {
      notes: prose,
      following_categories: categories,
      varies_by_class: {
        b: { notes: prose, following_information: prose, following_categories: categories },
      },
    });
  expect(classMentions(schema)(index(d)).map((i) => i.at.pointer)).toEqual(
    ["/FRR/ABC/data/all/DEF/ABC-DEF-ONE", "/KSI/ABC/indicators/KSI-ABC-ONE"].flatMap((p) =>
      [
        "notes/1",
        "following_information/1",
        "following_categories/0/description",
        "following_categories/1/name",
      ].map((path) => p + "/varies_by_class/b/" + path),
    ),
  );
});
