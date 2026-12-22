import { expect, test } from "bun:test";
import { citationMentions } from "../src/checks/citations";
import { impacts, planIds } from "../src/repairs/ids";
import type { Review } from "../src/repairs/names";
import { document, index, schema } from "./fixtures";

const old = "ABC-ZZZ-ONE";
const next = "ABC-DEF-ONE";
function misplaced() {
  const d = document();
  const group = d.FRR.ABC.data.all.DEF;
  const record = group[next];
  Object.assign(group, { [old]: record });
  Reflect.deleteProperty(group, next);
  return { d, group, record };
}

test("reserve IDs across the document and reject two renames to the same unoccupied target", () => {
  for (const other of [next, old, "ABC-YYY-ONE"]) {
    const { d, record } = misplaced();
    Object.assign(d.FRR.ABC.data, { rev5: { DEF: { [other]: { ...record, name: "Another" } } } });
    const review: Review[] = [];
    expect(planIds(index(d), review)).toEqual([]);
    expect(review[0]?.related?.[0]?.pointer).toBe("/FRR/ABC/data/rev5/DEF/" + other);
  }
});

test("use only the working version, keep issue links, and recognize complete recorded events", () => {
  const event = "Renamed ABC-ZZZ-ONE to ABC-DEF-ONE to match the containing subset.";
  for (const [comment, history] of [
    ["Created.", "append"],
    ["Do not mark as " + event, "append"],
    ["Created. " + event, "recorded"],
    [event + " ", "recorded"],
  ] as const) {
    const { d, record } = misplaced();
    record.updated = [{ version: "01", comment }];
    const local = index(d);
    expect(planIds(local, [])).toMatchObject([
      { before: old, after: next, version: "01", event, history },
    ]);
    d.info.version = "02";
    expect(planIds(index(d), [])[0]?.history).toBe("create");
    record.updated = [...record.updated, { version: "02", comment }, { version: "02", comment }];
    const review: Review[] = [];
    expect(planIds(index(d), review)).toEqual([]);
    expect(review[0]?.message).toContain("duplicate");
  }
});

test("include every resolved live occurrence and exclude historical and shadowed mentions", () => {
  const { d, record } = misplaced();
  Object.assign(record, {
    note: old + " and " + old,
    updated: [{ version: "01", comment: old }],
    related: [old],
    terms: [old],
  });
  const base = index(d);
  const edits = planIds(base, []);
  const scan = citationMentions(schema);
  const active = impacts(base, [...scan(base)], edits);
  expect(active.map((i) => i.character)).toEqual([1, 17]);
  expect(active.map((i) => i.suggestedId)).toEqual([next, next]);
  const overlay = document();
  Object.assign(overlay.FRR.ABC.info, { flows: [old] });
  const local = index(overlay);
  expect(impacts(local, [...scan(local, base)], [], edits)).toMatchObject([
    { at: { pointer: "/FRR/ABC/info/flows/0" }, message: expect.stringContaining("override") },
  ]);
  const override = index(misplaced().d);
  expect(impacts(override, [...scan(override, base)], [], edits)).toEqual([]);
});

test("do not vacate an occupied destination in a chain", () => {
  const { d, record } = misplaced();
  Object.assign(d.FRR.ABC.data.all, { GHI: { [next]: record } });
  const review: Review[] = [];
  expect(planIds(index(d), review)).toEqual([]);
  expect(review[0]?.message).toContain("collision");
});

test("report citations captured by a new override and newly resolved IDs", () => {
  const { d, record } = misplaced();
  Object.assign(record, { note: next + " (Delivery)" });
  const local = index(d);
  for (const base of [index(document()), undefined]) {
    const mentions = [...citationMentions(schema)(local, base)];
    const result = impacts(local, mentions, planIds(local, []));
    expect(result).toMatchObject([{ id: next, message: expect.stringContaining(old) }]);
  }
});
