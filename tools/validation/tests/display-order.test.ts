import { expect, test } from "bun:test";
import { check, document, rule, subset } from "./fixtures";

const path = "/FRR/ABC/info/subsets/DEF/display_order";

test("common and framework declarations each list exactly their covered groups", async () => {
  const d = document();
  const { info, data } = d.FRR.ABC;
  const common = info.subsets.DEF;
  common.applicability.profiles.Rev5 = { Program: ["B"] };
  common.display_order = ["ABC-DEF-TWO", "ABC-DEF-ONE", "ABC-DEF-REV"];
  const local = { ...subset, display_order: ["ABC-DEF-TWO"] };
  Object.assign(info, { "20x": { subsets: { DEF: local } } });
  Object.assign(data, {
    "20x": {
      DEF: {
        "ABC-DEF-TWO": {
          ...rule,
          name: "Optional",
          statement: "Providers MAY act.",
          force: "MAY",
        },
      },
    },
    rev5: { DEF: { "ABC-DEF-REV": { ...rule, name: "Revision" } } },
  });
  // Editors may put a MAY before a MUST and interleave different buckets.
  expect((await check(d)).result.findings).toEqual([]);
  common.display_order.pop();
  local.display_order.push("ABC-DEF-ONE");
  const { result } = await check(d);
  expect(result.status).toBe(1);
  expect(result.findings).toMatchObject([
    {
      code: "unexpected-display-order-id",
      recordId: "ABC-DEF-ONE",
      at: { pointer: "/FRR/ABC/info/20x/subsets/DEF/display_order/1" },
    },
    {
      checkId: "fedramp.display-order",
      code: "missing-display-order-id",
      recordId: "ABC-DEF-REV",
      at: { pointer: path },
      related: [{ pointer: "/FRR/ABC/data/rev5/DEF/ABC-DEF-REV" }],
    },
  ]);
});

test("a base rule cannot fill a pilot subset, even with the same process and subset", async () => {
  const pilot = document(true);
  const group = pilot.FRR.ABC.data.all.DEF;
  Object.assign(group, { "ABC-DEF-TWO": group["ABC-DEF-ONE"] });
  Reflect.deleteProperty(group, "ABC-DEF-ONE");
  const { result } = await check(document(), pilot);
  expect(result.status).toBe(1);
  expect(result.findings).toMatchObject([
    {
      code: "missing-display-order-id",
      at: { sourceId: "extra", pointer: path },
      expected: "ABC-DEF-TWO",
    },
    {
      code: "unexpected-display-order-id",
      at: { sourceId: "extra", pointer: path + "/0" },
      actual: "ABC-DEF-ONE",
    },
  ]);
});

test("every declaration requires an array of unique FRR IDs", async () => {
  const d = document();
  const common = d.FRR.ABC.info.subsets.DEF;
  const local = d.FRR.IVV.info.rev5.subsets.CSF;
  Reflect.deleteProperty(common, "display_order");
  Reflect.deleteProperty(local, "display_order");
  const { result } = await check(d);
  expect(result.findings).toMatchObject(
    ["/FRR/ABC/info/subsets/DEF", "/FRR/IVV/info/rev5/subsets/CSF"].map((pointer) => ({
      checkId: "schema.validate",
      code: "required",
      expected: "display_order",
      at: { pointer },
    })),
  );
  common.display_order = [];
  local.display_order = ["IVV-CSF-AIA", "IVV-CSF-AIA"];
  expect((await check(d)).result.findings).toMatchObject([
    { code: "missing-display-order-id", expected: "ABC-DEF-ONE" },
    { checkId: "schema.validate", code: "uniqueItems" },
  ]);
  Object.assign(common, { display_order: "ABC-DEF-ONE" });
  local.display_order = ["IVV-CSF-AIA", "KSI-ABC-ONE"];
  const invalid = (await check(d)).result.findings.filter((f) => f.checkId === "schema.validate");
  expect(invalid.map((f) => f.code)).toEqual(["type", "pattern"]);
});
