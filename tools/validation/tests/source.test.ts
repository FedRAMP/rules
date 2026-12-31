import { expect, test } from "bun:test";
import { controlReferences } from "../src/checks/controls";
import { destinations } from "../src/checks/destinations";
import { webNames } from "../src/checks/metadata";
import { compileTarget } from "../src/core/schema";
import { check, document, index, schema } from "./fixtures";

test("metadata follows the configured role even when a pilot has no local CTL", async () => {
  const base = document(),
    pilot = document(true);
  Reflect.deleteProperty(pilot, "CTL");
  expect((await check(base, pilot)).result.findings).toEqual([]);
  base.info.meta.generated = pilot.info.meta.generated = true;
  base.info.meta.overlay = true;
  for (const overlay of [false, undefined]) {
    Object.assign(pilot.info.meta, { overlay });
    const { result } = await check(base, pilot);
    expect(result.findings).toHaveLength(4);
    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          at: expect.objectContaining({ sourceId: "extra" }),
          code: "source-overlay",
          expected: true,
        }),
        expect.objectContaining({
          at: expect.objectContaining({ sourceId: "main" }),
          code: "source-overlay",
          expected: false,
        }),
      ]),
    );
    expect(
      result.findings.filter((f) => f.code === "source-generated").map((f) => f.at.sourceId),
    ).toEqual(["extra", "main"]);
  }
});

test("web names share one namespace per document and require lowercase slugs", () => {
  const data = document();
  data.FRD.info.web_name = data.FRR.ABC.info.web_name = data.KSI.ABC.web_name = "2026-rules";
  expect(webNames(index(data))).toMatchObject(
    ["/FRR/ABC/info/web_name", "/KSI/ABC/web_name"].map((pointer) => ({
      code: "duplicate-web-name",
      at: { pointer },
      related: [{ pointer: "/FRD/info/web_name" }],
    })),
  );
  for (const slug of ["abc-", "-abc", "a--b", "a_b", "Alpha", "a/b"]) {
    data.FRD.info.web_name = slug;
    expect(webNames(index({ FRD: data.FRD }))).toMatchObject([
      { code: "invalid-web-name", actual: slug },
    ]);
  }
});

test("control references allow families outside CTL and parameter IDs are local to one array", () => {
  const d = document();
  const ids = ["pm-1", "pt-1", "ac-2.11"];
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], { controls: ids });
  Object.assign(d.KSI.ABC.indicators["KSI-ABC-ONE"], { controls: ids });
  const entry = d.CTL.AC["AC-01"];
  const parameters = [{ parameterId: "p", value: "one" }];
  for (const item of [
    entry,
    entry.varies_by_class.b,
    entry.varies_by_class.d,
    d.CTL.AC["AC-01-01"],
  ])
    Object.assign(item, { parameters: [...parameters] });
  expect(controlReferences(index(d))).toEqual([]);
  ids.push("ac-02", "au-3.01", "zz-5");
  const pair = [...parameters, { parameterId: "p", value: "two" }];
  Object.assign(entry, { parameters: pair });
  Object.assign(entry.varies_by_class.b, { parameters: pair });
  const issues = controlReferences(index(d));
  expect(issues.slice(0, 6).map((i) => i.actual)).toEqual([...ids.slice(3), ...ids.slice(3)]);
  expect(issues.slice(6)).toMatchObject(
    ["/CTL/AC/AC-01", "/CTL/AC/AC-01/varies_by_class/b"].map((p) => ({
      code: "duplicate-parameter",
      at: { pointer: p + "/parameters/1/parameterId" },
      related: [{ pointer: p + "/parameters/0/parameterId" }],
    })),
  );
});

test("each definition, rule and indicator pairs its own reference and URL", () => {
  const d = document();
  const url = "https://example.gov/source";
  const entries = [
    [d.FRD.data.all["FRD-ONE"], "/FRD/data/all/FRD-ONE"],
    [d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], "/FRR/ABC/data/all/DEF/ABC-DEF-ONE"],
    [d.KSI.ABC.indicators["KSI-ABC-ONE"], "/KSI/ABC/indicators/KSI-ABC-ONE"],
  ] as const;
  expect(destinations(index(d))).toEqual([]);
  for (const [entry, pointer] of entries) {
    Object.assign(entry, { reference: "Source" });
    expect(destinations(index(d))).toMatchObject([
      {
        code: "unpaired-reference",
        severity: "error",
        at: { pointer: pointer + "/reference" },
        expected: "reference_url",
      },
    ]);
    Object.assign(entry, { reference: undefined, reference_url: url });
    expect(destinations(index(d))).toMatchObject([
      {
        code: "unpaired-reference",
        severity: "error",
        at: { pointer: pointer + "/reference_url" },
        expected: "reference",
      },
    ]);
    Object.assign(entry, { reference: "Source" });
    expect(destinations(index(d))).toEqual([]);
  }
});

test("only definitions can pair a reference with legacy referenceurl", () => {
  const d = document();
  const definition = d.FRD.data.all["FRD-ONE"];
  const referenceurl = "https://example.gov/source";
  Object.assign(definition, { referenceurl });
  expect(destinations(index(d))).toMatchObject([
    {
      code: "unpaired-reference",
      at: { pointer: "/FRD/data/all/FRD-ONE/referenceurl" },
      expected: "reference",
    },
  ]);
  Object.assign(definition, { reference: "Source" });
  expect(destinations(index(d))).toEqual([]);
  for (const entry of [d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], d.KSI.ABC.indicators["KSI-ABC-ONE"]])
    Object.assign(entry, { reference: "Source", referenceurl });
  expect(destinations(index(d)).map((issue) => issue.at.pointer)).toEqual([
    "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/reference",
    "/KSI/ABC/indicators/KSI-ABC-ONE/reference",
  ]);
});

test("offline notification methods select the target syntax and signup links include framework blocks", () => {
  const d = document();
  const list = ["web", "form", "email", "update", "varies"].map((method, i) => ({
    method,
    target:
      ["https://example.gov", "http://example.gov/form", "user+tag@example.gov"][i] ??
      "Contact us.",
  }));
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], { notification: list });
  const effective = { signup_url: "https://example.gov/subscribe" };
  Object.assign(d.FRD.info, { effective });
  Object.assign(d.FRR.ABC.info, { "20x": { effective } });
  expect(destinations(index(d))).toEqual([]);
  effective.signup_url = "subscribe";
  list[0]!.target = "ftp://example.gov";
  list[1]!.target = "https:///bad";
  list[2]!.target = "mailto:help@example.gov";
  expect(destinations(index(d)).map((i) => i.at.pointer)).toEqual([
    ...[0, 1, 2].map((i) => "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/notification/" + i + "/target"),
    "/FRD/info/effective/signup_url",
    "/FRR/ABC/info/20x/effective/signup_url",
  ]);
});

test("the published schema validates each notification method without the source checks", () => {
  const validate = compileTarget(schema, () => {});
  const data = document();
  const rule = data.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  const item = { party: "FedRAMP", method: "web", target: "https://example.gov", name: "Notify" };
  const accepts = (notification: unknown) => {
    Object.assign(rule, { notification });
    return validate(data);
  };
  expect(validate(data)).toBe(true);
  expect(accepts([])).toBe(false);
  expect(accepts([null])).toBe(false);
  expect(accepts([item, { ...item, name: " \t" }])).toBe(false);
  expect(accepts([{ ...item, name: "" }])).toBe(false);
  for (const method of ["update", "varies"]) {
    expect(accepts([{ ...item, method, target: "Use the provider's portal." }])).toBe(true);
    for (const target of ["", " \n", null])
      expect(accepts([{ ...item, method, target }])).toBe(false);
  }
  for (const method of ["web", "form"]) {
    for (const target of ["http://example.gov", "HTTPS://example.gov:8443/a?b=c#d"])
      expect(accepts([{ ...item, method, target }])).toBe(true);
    for (const target of [
      "example.gov",
      "ftp://example.gov",
      "https:///missing-host",
      "https://user@example.gov/",
      "https://example.gov/a b",
      "https://example.gov/%zz",
    ])
      expect(accepts([{ ...item, method, target }])).toBe(false);
  }
  const email = { ...item, method: "email", target: "team+mail@example.gov" };
  expect(accepts([item, email])).toBe(true);
  for (const target of ["mailto:team@example.gov", "team..mail@example.gov", item.target])
    expect(accepts([item, { ...email, target }])).toBe(false);
});

test("signup links use the same HTTP(S) contract for common and framework effective blocks", () => {
  const validate = compileTarget(schema, () => {});
  const d = document();
  const common = { signup_url: "https://example.gov/signup" };
  const local = { signup_url: "http://example.gov" };
  Object.assign(d.FRD.info, { effective: common });
  Reflect.deleteProperty(d.FRR.ABC.info, "effective");
  Object.assign(d.FRR.ABC.info, { "20x": { effective: local }, rev5: { effective: {} } });
  expect(validate(d)).toBe(true);
  for (const block of [common, local]) {
    const saved = block.signup_url;
    for (const invalid of ["", "subscribe", "ftp://example.gov", "https://"]) {
      block.signup_url = invalid;
      expect(validate(d)).toBe(false);
    }
    block.signup_url = saved;
  }
});

test("one finding per destination or blank field retains the underlying schema errors", async () => {
  const d = document();
  const contact = { party: "FedRAMP", method: "web", target: "invalid", name: "Notify" };
  Object.assign(d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"], {
    notification: [
      contact,
      { ...contact, method: "email", target: "team..mail@example.gov" },
      { ...contact, method: "form", target: "", name: " " },
    ],
  });
  Object.assign(d.FRD.info.effective, { signup_url: "ftp://example.gov" });
  const { result } = await check(d);
  const prefix = "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/notification/";
  expect(result.findings.map((f) => [f.at.pointer, f.code]).sort()).toEqual([
    ["/FRD/info/effective/signup_url", "invalid-destination"],
    [prefix + "0/target", "invalid-destination"],
    [prefix + "1/target", "invalid-destination"],
    [prefix + "2/name", "blank-string"],
    [prefix + "2/target", "blank-string"],
  ]);
  for (const f of result.findings) {
    expect(f.schemaErrors?.length).toBeGreaterThan(0);
    for (const error of f.schemaErrors!) {
      expect(error.checkId).toBe("schema.validate");
      expect(error.at).toEqual(f.at);
    }
  }
  const web = result.findings.find((f) => f.at.pointer === prefix + "0/target");
  expect(web?.schemaErrors?.map((e) => e.code).sort()).toEqual(["format", "pattern"]);
});
