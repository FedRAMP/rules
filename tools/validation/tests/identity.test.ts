import { expect, test } from "bun:test";
import { placement } from "../src/checks/placement";
import { uniqueIds, uniqueNames } from "../src/checks/identity";
import { recordsFor } from "../src/fedramp/records";
import { check, document, index, indicator } from "./fixtures";

test("one immutable index per snapshot permits repeated suffixes and independent overlays", async () => {
  const data = document();
  const records = index(data);
  expect(recordsFor(records.source)).toBe(records);
  expect(index(data)).not.toBe(records);
  expect(Object.isFrozen(records.names.get("Delivery"))).toBe(true);
  expect(Object.isFrozen(records.rules)).toBe(true);
  expect(Object.isFrozen(records.source)).toBe(true);
  expect(Object.isFrozen(records.source.at("/FRR/ABC/info"))).toBe(true);
  const overlay = document();
  overlay.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].name = "Replacement";
  const { result } = await check(data, overlay);
  expect(result.findings).toEqual([]);
  expect(result.status).toBe(0);
});

test("report all local locations of an ID and an exact display name across collections", async () => {
  const data = document();
  const definition = data.FRD.data.all["FRD-ONE"];
  const buckets = {
    "20x": { "FRD-ONE": { ...definition, term: "Term 2" } },
    rev5: { "FRD-ONE": { ...definition, term: "Term 3" } },
  };
  Object.assign(data.FRD.data, buckets);
  data.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].name = definition.term;
  data.KSI.ABC.indicators["KSI-ABC-ONE"].name = definition.term;
  const { result } = await check(document(), data);
  expect(result.status).toBe(1);
  expect(result.findings.map((f) => f.code)).toEqual(["duplicate-id", "duplicate-name"]);
  for (const finding of result.findings) {
    expect(finding.at.sourceId).toBe("extra");
    expect(finding.related).toHaveLength(2);
  }
  expect(result.findings[1]!.related!.map((l) => l.pointer)).toEqual([
    "/FRR/ABC/data/all/DEF/ABC-DEF-ONE/name",
    "/KSI/ABC/indicators/KSI-ABC-ONE/name",
  ]);
  data.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].name = "term";
  data.KSI.ABC.indicators["KSI-ABC-ONE"].name = "TERM";
  expect(uniqueNames(index(data))).toEqual([]);
});

test("process and theme metadata, indicator prefix and theme come from containers", () => {
  const data = document();
  expect(placement(index(data))).toEqual([]);
  data.FRD.info.short_name = "XXX";
  data.FRR.ABC.info.short_name = "YYY";
  data.KSI.ABC.id = "KSI-DEF";
  data.KSI.ABC.short_name = "DEF";
  Object.assign(data.KSI.ABC.indicators, { "FRR-ABC-TWO": indicator, "KSI-DEF-ONE": indicator });
  const issues = placement(index(data));
  expect(issues.filter((i) => i.code === "container-identity").map((i) => i.at.pointer)).toEqual([
    "/FRD/info/short_name",
    "/FRR/ABC/info/short_name",
    "/KSI/ABC/short_name",
    "/KSI/ABC/id",
  ]);
  expect(issues[4]).toMatchObject({ code: "misplaced-indicator", actual: "FRR-ABC-TWO" });
  expect(issues[5]).toMatchObject({
    code: "occupied-target",
    related: [{ pointer: "/KSI/ABC/indicators/KSI-ABC-ONE" }],
  });
});

test("a control enhancement is distinct from its parent and family checks include unlisted keys", () => {
  const family = { "AC-02": {}, "AC-02-01": {} };
  const valid = index({ CTL: { AC: family } });
  expect(placement(valid)).toEqual([]);
  expect(uniqueIds(valid)).toEqual([]);
  const misplaced = index({ CTL: { AC: family, AU: { "AC-02": {}, "AC-99": {} } } });
  expect(placement(misplaced).map((f) => f.at.pointer)).toEqual(["/CTL/AU/AC-02", "/CTL/AU/AC-99"]);
  expect(uniqueIds(misplaced)[0]).toMatchObject({
    at: { pointer: "/CTL/AC/AC-02" },
    related: [{ pointer: "/CTL/AU/AC-02" }],
  });
});

test("a KSI prefix defect is counted once while independent key errors survive", async () => {
  const d = document();
  const group = d.KSI.ABC.indicators;
  Reflect.deleteProperty(group, "KSI-ABC-ONE");
  Object.assign(group, {
    "FOO-ABC-ONE": indicator,
    "FOO-DEF-long": { ...indicator, name: "Other" },
  });
  const { result } = await check(d);
  expect(result.findings.map((f) => [f.recordId, f.code])).toEqual([
    ["FOO-ABC-ONE", "misplaced-indicator"],
    ["FOO-DEF-long", "misplaced-indicator"],
    ["FOO-DEF-long", "pattern"],
  ]);
});
