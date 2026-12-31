import { expect, test } from "bun:test";
import { strictJSON } from "fedramp-rules-validation/distribution";
import { comparison, compareBase, compareMetadata } from "../integration";
import { requirePublicationVersion } from "../versions";

const head = "a".repeat(40);
const base = "b".repeat(40);
const git = (...args: string[]) =>
  args[0] === "show" ? "2026-07-07T04:12:00Z" : args.at(-1) === "HEAD^{commit}" ? head : base;

test("merge and multi-commit push comparisons use event SHAs and stable Eastern dates", () => {
  const event = {
    name: "pull_request",
    sha: head,
    payload: {
      pull_request: {
        base: { sha: base },
        head: { sha: "c".repeat(40) },
        updated_at: "2026-12-23T04:59:59Z",
      },
    },
  };
  const result = comparison(git, {}, event);
  expect(result).toMatchObject({ base, head, date: "2026-12-22" });
  expect(comparison(git, {}, event, new Date("2027-02-01"))).toEqual(result);
  const push = {
    name: "push",
    sha: head,
    payload: {
      before: base,
      after: head,
      repository: { pushed_at: Date.parse("2026-07-07T04:00:00Z") / 1000 },
    },
  };
  expect(comparison(git, {}, push)).toMatchObject({ base, head, date: "2026-07-07" });
  expect(() => comparison(git, {}, { ...event, sha: base })).toThrow("Checkout");
  const created = { ...push, payload: { ...push.payload, before: "0".repeat(40) } };
  const context = comparison(git, {}, created);
  expect(context.base).toBeNull();
  expect(comparison(git, { base: "previous" }, created).base).toBe(base);
  expect(
    compareBase(context, source(), () => {
      throw new Error("No prior revision");
    }),
  ).toMatchObject({ previous: undefined, issues: [{ code: "new-branch", severity: "warning" }] });
  expect(() =>
    comparison(git, {}, { ...push, payload: { ...push.payload, before: "0" } }),
  ).toThrow();
});

test("dispatch on main uses its first parent, other refs and local runs use a merge base", () => {
  const calls: string[] = [];
  const record = (...args: string[]) => {
    calls.push(args.join(" "));
    return git(...args);
  };
  const event = { name: "workflow_dispatch", ref: "refs/heads/main", sha: head, payload: {} };
  expect(comparison(record, {}, event).date).toBe("2026-07-07");
  expect(calls.join(" ")).toContain("HEAD^1");
  comparison(record, {}, { ...event, ref: "refs/heads/topic" });
  comparison(record, {});
  expect(calls.filter((c) => c === "merge-base HEAD origin/main")).toHaveLength(2);
  expect(comparison(record, { base: "previous", asOf: "2026-03-07" }).date).toBe("2026-03-07");
  expect(calls.at(-1)).toContain("previous^{commit}");
  expect(() => comparison(git, { asOf: "2026-02-29" })).toThrow();
});

const date = "2027-01-05";
function source(version = "34", content = [1, 2], day = date, baseline = "CR26") {
  return strictJSON(
    "consolidated",
    Buffer.from(
      JSON.stringify({
        info: { version, last_updated: day, meta: { baseline } },
        content,
      }),
    ),
  );
}

test("version advice separates real edits from formatting, timing and metadata-only updates", () => {
  const before = source();
  const compare = (current: ReturnType<typeof source>, day = date) =>
    compareMetadata(before, current, day).issues.map((i) => i.code);
  expect(compare(before, "2026-12-23")).toEqual([]);
  expect(
    compare(
      strictJSON(
        "reordered",
        Buffer.from(
          '{ "content": [1,2], "info": {"meta":{"baseline":"CR26"},"last_updated":"2027-01-05","version":"34"}}',
        ),
      ),
    ),
  ).toEqual([]);
  expect(compare(source("35", [2, 1]))).toEqual([]);
  expect(compare(source("34", [2, 1]), "2026-12-23")).toEqual([
    "version-increment",
    "planned-release-date",
  ]);
  expect(compare(source("34", [1, 2], "2027-01-06"))).toEqual(["planned-release-date"]);
  for (const value of [source("33"), source("36"), source("01", [], date, "CR27")])
    expect(compare(value)).toEqual(["version-increment"]);
  expect(compareMetadata(source("99"), source("00"), date).issues[0]?.severity).toBe("warning");
});

test("publication advances one published version, with verified retries and latest reissues only", () => {
  const release = (tag_name: string, draft = false, prerelease = false) => ({
    tag_name,
    draft,
    prerelease,
  });
  const releases = [
    release("CR26.v34"),
    release("CR26.v35", true),
    release("CR26.v36", false, true),
    release("2026.11.02.01"),
    release("CR26.v33"),
    release("20xP4.v01"),
  ];
  const check = (next: string, reissue = false) =>
    requirePublicationVersion(next, releases, reissue);
  expect(() => check("CR26.v35")).not.toThrow();
  expect(() => check("CR26.v34", true)).not.toThrow();
  expect(() => check("CR26.v34")).toThrow();
  for (const next of ["CR26.v33", "CR26.v36", "CR27.v01"])
    expect(() => check(next, true)).toThrow("CR26.v35");
  expect(() => requirePublicationVersion("CR26.v01", [], false)).toThrow();
  expect(() => requirePublicationVersion("CR26.v00", [release("CR26.v99")], false)).toThrow();
});

test("an invalid base warns without trusting its values or swallowing missing history", () => {
  const ctx = comparison(git, {});
  const current = source();
  const result = compareBase(ctx, current, (_, name) =>
    Buffer.from(
      name.startsWith("schemas/")
        ? '{"type":"object","properties":{"info":{}},"required":["info"]}'
        : "{}",
    ),
  );
  expect(result).toMatchObject({
    base,
    previous: undefined,
    changed: undefined,
    actual: { version: "CR26.v34" },
    issues: [{ code: "invalid-base", severity: "warning" }],
    baseErrors: [{ code: "required" }],
  });
  expect(() =>
    compareBase(ctx, current, () => {
      throw new Error("missing object");
    }),
  ).toThrow("missing object");
});
