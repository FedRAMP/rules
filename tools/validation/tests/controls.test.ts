import { expect, test } from "bun:test";
import { controls } from "../src/checks/controls";
import { check, document, index, schema } from "./fixtures";

const verify = controls(schema);
const validate = (d: ReturnType<typeof document>) => verify(index(d));
const lists = (d: ReturnType<typeof document>) => ({
  baseline: d.FRR.FRC.data.rev5.CSF["FRC-CSF-BSL"].varies_by_class,
  annual: d.FRR.IVV.data.rev5.CSF["IVV-CSF-AIA"].varies_by_class,
});
const baselinePath = "/FRR/FRC/data/rev5/CSF/FRC-CSF-BSL/varies_by_class";
const annualPath = "/FRR/IVV/data/rev5/CSF/IVV-CSF-AIA/varies_by_class";

test("removing an enhancement from both lists exposes both stale fields", () => {
  const d = document();
  const { baseline, annual } = lists(d);
  annual.c.rev5_controls_list.AC.unshift("AC-01");
  d.CTL.AC["AC-01"].assess_yearly_by_class.c = true;
  expect(validate(d)).toEqual([]);
  baseline.c.rev5_controls_list.AC.pop();
  annual.c.rev5_controls_list.AC.pop();
  expect(validate(d).map((i) => [i.code, i.at.pointer, i.expected])).toEqual([
    ["control-force", "/CTL/AC/AC-01-01/varies_by_class/c/force", "MAY"],
    ["annual-flag", "/CTL/AC/AC-01-01/assess_yearly_by_class/c", false],
  ]);
});

test("require both sources and CTL together and independently, on consolidated data only", async () => {
  const d = document();
  expect((await check(d)).result.findings).toEqual([]);
  Reflect.deleteProperty(d, "CTL");
  expect(validate(d)).toMatchObject([{ code: "missing-controls", at: { pointer: "" } }]);
  Reflect.deleteProperty(d.FRR, "FRC");
  Reflect.deleteProperty(d.FRR, "IVV");
  expect(
    (
      await check(d, { ...d, info: { ...d.info, meta: { ...d.info.meta, overlay: true } } })
    ).result.findings.map((f) => [f.at.sourceId, f.code, f.expected]),
  ).toEqual([
    ["main", "missing-controls", "CTL"],
    ["main", "missing-control-source", "/FRR/FRC/data/rev5/CSF/FRC-CSF-BSL"],
    ["main", "missing-control-source", "/FRR/IVV/data/rev5/CSF/IVV-CSF-AIA"],
  ]);
  const empty = document();
  Object.assign(empty, { CTL: {} });
  expect(validate(empty)).toMatchObject([{ code: "missing-controls", at: { pointer: "/CTL" } }]);
});

test("each class list is required at the exact source and unavailable evidence cannot imply absence", () => {
  for (const cls of ["b", "c", "d"] as const)
    for (const kind of ["baseline", "annual"] as const) {
      const d = document();
      expect(validate(d)).toEqual([]);
      const variant = lists(d)[kind][cls];
      Reflect.deleteProperty(variant, "rev5_controls_list");
      const pointer = (kind === "baseline" ? baselinePath : annualPath) + "/" + cls;
      expect(validate(d)).toMatchObject([
        {
          code: "missing-control-list",
          at: { pointer },
          expected: pointer + "/rev5_controls_list",
        },
      ]);
    }
  const d = document();
  Reflect.deleteProperty(d.FRR, "IVV");
  d.CTL.AC["AC-01"].varies_by_class.c.force = "MAY";
  expect(validate(d).map((f) => f.code)).toEqual(["missing-control-source", "control-force"]);
});

test("class forces and flags track independent lists for the parent and enhancement", () => {
  for (const cls of ["b", "c", "d"] as const) {
    const d = document();
    expect(validate(d)).toEqual([]);
    for (const item of Object.values(d.CTL.AC)) {
      item.varies_by_class[cls].force = "MAY";
      item.assess_yearly_by_class[cls] = !item.assess_yearly_by_class[cls];
    }
    if (cls === "b") d.CTL.AC["AC-01-01"].varies_by_class.b.force = "MUST";
    const issues = validate(d);
    expect(issues.map((i) => [i.code, i.at.pointer, i.expected])).toEqual([
      ["control-force", "/CTL/AC/AC-01/varies_by_class/" + cls + "/force", "MUST"],
      ["annual-flag", "/CTL/AC/AC-01/assess_yearly_by_class/" + cls, cls === "b"],
      [
        "control-force",
        "/CTL/AC/AC-01-01/varies_by_class/" + cls + "/force",
        cls === "b" ? "MAY" : "MUST",
      ],
      ["annual-flag", "/CTL/AC/AC-01-01/assess_yearly_by_class/" + cls, cls !== "b"],
    ]);
  }
});

test("a deleted enhancement groups every citation but never parent references", async () => {
  const d = document();
  Reflect.deleteProperty(d.CTL.AC, "AC-01-01");
  const result = (await check(d)).result;
  expect(result.findings).toMatchObject([
    {
      checkId: "fedramp.rev5-controls",
      code: "missing-control",
      expected: "/CTL/AC/AC-01-01",
      recordId: "AC-01-01",
    },
  ]);
  expect(result.findings[0]!.related?.map((r) => r.pointer)).toEqual([
    baselinePath + "/c/rev5_controls_list/AC/1",
    baselinePath + "/d/rev5_controls_list/AC/1",
    annualPath + "/c/rev5_controls_list/AC/0",
    annualPath + "/d/rev5_controls_list/AC/0",
  ]);
});

test("an annual control outside its own baseline fails even when both fields agree", () => {
  const d = document();
  lists(d).baseline.c.rev5_controls_list.AC.pop();
  d.CTL.AC["AC-01-01"].varies_by_class.c.force = "MAY";
  expect(validate(d)).toMatchObject([
    {
      code: "annual-outside-baseline",
      actual: "AC-01-01",
      at: { pointer: annualPath + "/c/rev5_controls_list/AC/0" },
      related: [{ pointer: baselinePath + "/c/rev5_controls_list" }],
    },
  ]);
});

test("wrong families fail separately in lists and CTL, exact duplicates belong to Ajv", async () => {
  const d = document();
  const b = lists(d).baseline.b;
  Object.assign(b, { rev5_controls_list: { AU: ["AC-01"] } });
  expect((await check(d)).result.findings).toMatchObject([
    {
      code: "list-family",
      actual: "AU",
      expected: "AC",
      at: { pointer: baselinePath + "/b/rev5_controls_list/AU/0" },
    },
  ]);
  Object.assign(b, { rev5_controls_list: { AC: ["AC-01", "AC-01"] } });
  expect((await check(d)).result.findings).toMatchObject([
    { code: "uniqueItems", checkId: "schema.validate" },
  ]);
  b.rev5_controls_list.AC.pop();
  Object.assign(d.CTL, { AU: { "AC-01": d.CTL.AC["AC-01"] } });
  const issues = (await check(d)).result.findings;
  expect(issues.map((f) => f.checkId)).toEqual(["fedramp.unique-ids", "fedramp.id-placement"]);
  expect(issues[1]?.at.pointer).toBe("/CTL/AU/AC-01");
});

test("malformed ancestors and keys stay with the schema without hiding other families", async () => {
  for (const field of ["FRR", "varies_by_class", "b", "AC"]) {
    const d = document();
    const r = d.FRR.FRC.data.rev5.CSF["FRC-CSF-BSL"];
    const item =
      field === "FRR"
        ? d
        : field === "varies_by_class"
          ? r
          : field === "b"
            ? r.varies_by_class
            : d.CTL;
    Object.assign(item, { [field]: null });
    expect(validate(d)).toEqual([]);
  }
  expect(verify(index(null))).toEqual([]);
  const d = document();
  const group = d.CTL.AC;
  Object.assign(group, { "AC-1": group["AC-01"] });
  Reflect.deleteProperty(group, "AC-01");
  expect(validate(d).map((f) => f.code)).toEqual(["missing-control"]);
  const copy = document();
  Object.assign(lists(copy).baseline.b.rev5_controls_list, { AU: [null] });
  copy.CTL.AC["AC-01-01"].varies_by_class.b.force = "MUST";
  expect((await check(copy)).result.findings.map((f) => f.code)).toEqual(["control-force", "type"]);
  lists(copy).annual.b.rev5_controls_list.AC.push("AC-01 (01)");
  expect(validate(copy).map((f) => f.code)).toEqual([
    "annual-outside-baseline",
    "control-force",
    "annual-flag",
  ]);
});
