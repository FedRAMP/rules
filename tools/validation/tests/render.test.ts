import { expect, test } from "bun:test";
import { renderText } from "../src";
import { renderRules } from "../src/core/render";
import { check, document } from "./fixtures";

test("the clean rules summary fits narrow terminals and escapes filenames", async () => {
  const report = await check(document());
  report.files.set("main", "rules\x1b[31m.json");
  const width = 48;
  const plain = renderRules(report, 1234, { width });
  expect(plain).toContain("1.23 s");
  expect(plain).toContain("rules\\u001b[31m.json");
  for (const line of plain.split("\n")) expect(Bun.stringWidth(line)).toBeLessThanOrEqual(width);
  expect(Bun.stripANSI(renderRules(report, 1234, { width, color: true }))).toBe(plain);
});

test("the human report locates every issue, even when only the first ordering difference is shown", async () => {
  const d = document();
  const term = d.FRD.data.all["FRD-ONE"];
  const rule = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  rule.name = term.term;
  rule.statement =
    "Providers MUST notify  users and SHOULD give updates at least once every 7 days.";
  Object.assign(d.FRD.data.all, {
    "FRD-ZZZ": { ...term, term: "Last" },
    "FRD-TWO": { ...term, term: "Second" },
  });
  const report = await check(d);
  const snapshot = JSON.stringify(report.result);
  const order = report.result.findings.find((f) => f.code === "id-order")!;
  expect(order.actual).toEqual(["FRD-ONE", "FRD-ZZZ", "FRD-TWO"]);
  expect(order.expected).toEqual(["FRD-ONE", "FRD-TWO", "FRD-ZZZ"]);
  for (const width of [56, 80, 120]) {
    const plain = renderText(report, { width });
    const colored = renderText(report, { width, color: true });
    expect(colored).not.toBe(plain);
    expect(Bun.stripANSI(colored)).toBe(plain);
    expect(plain).not.toContain("\x1b");
    expect(plain).not.toContain(JSON.stringify(order.actual));
    expect(plain).toMatch(/2\s+(?:Found\s+)?FRD-ZZZ\s+(?:Expected\s+)?FRD-TWO/);
    expect(plain.indexOf("duplicate-name")).toBeLessThan(plain.indexOf("id-order"));
    for (const f of report.result.findings) {
      for (const at of [f.at, ...(f.related ?? [])]) {
        expect(plain).toContain(at.pointer);
        expect(plain).toContain(at.line + ":" + at.column);
      }
    }
    for (const part of [
      "duplicate-name",
      "notify··users",
      "Secondary obligation",
      "every 7 days",
      "timeframe_num = 7",
    ])
      expect(plain).toContain(part);
  }
  expect(JSON.stringify(report.result)).toBe(snapshot);
});

test("matching timeframe warnings share evidence while preserving both class locations", async () => {
  const d = document();
  const r = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  const statement = "Providers MUST submit proof collected over the previous 7 days.";
  Object.assign(r, { varies_by_class: { a: { statement }, b: { statement } } });
  const report = await check(d);
  expect(report.result.status).toBe(0);
  const text = renderText(report);
  expect(renderRules(report, 123)).toBe(text);
  expect(text).toContain("Warnings (2)");
  expect(text).toContain("/varies_by_class/a/statement");
  expect(text).toContain("/varies_by_class/b/statement");
  const shared = text.split("\n\n").find((p) => p.includes("/varies_by_class/a/statement"));
  expect(shared).toContain("/varies_by_class/b/statement");
  expect(shared).toContain("historical window");
  expect(text.split("previous 7 days")).toHaveLength(2);
  expect(text).toContain("historical window");
  expect(text).not.toContain("Add ");
});

test("independent findings form paragraphs with their own evidence and fix", async () => {
  const d = document();
  d.info.title = "First  title";
  d.info.description = "Second  description";
  const rule = d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"];
  Object.assign(rule, {
    varies_by_class: {
      a: { statement: "Providers MUST act within 3 days." },
      b: { statement: "Providers MUST act within 7 days." },
    },
  });
  const report = await check(d);
  for (const width of [56, 100]) {
    const text = renderText(report, { width });
    expect(text).not.toContain("\n\n\n");
    expect(text).not.toContain("errors to fix");
    const paragraphs = text.split("\n\n");
    const title = paragraphs.find((p) => p.includes("/info/title"));
    expect(title).toContain("First··title");
    expect(title).not.toContain("/info/description");
    for (const [cls, days] of [
      ["a", 3],
      ["b", 7],
    ] as const) {
      const entry = paragraphs.find((p) => p.includes("/varies_by_class/" + cls + "/statement"));
      expect(entry).toContain("within " + days + " days");
      expect(entry).toContain("timeframe_num = " + days);
      expect(entry?.match(/\/varies_by_class\//g)).toHaveLength(1);
    }
  }
});

test("long ranges retain both endpoints and unrelated mentions cannot displace the obligation", async () => {
  for (const [phrase, first, last] of [
    [
      "wait at least 3 business days after the first filing and no more than 10 business days after receiving the final written notice.",
      "3 business days",
      "10 business days",
    ],
    [
      "use their business days to plan the remaining work before completing the final assessment within 12 months.",
      "business days",
      "12 months",
    ],
  ] as const) {
    const d = document();
    d.FRR.ABC.data.all.DEF["ABC-DEF-ONE"].statement = "Providers MUST " + phrase;
    const text = renderText(await check(d)).replace(/\s+/g, " ");
    expect(text).toContain(first);
    expect(text).toContain(last);
  }
});

test("control characters from the document cannot style either report", async () => {
  const d = document();
  const raw = "Hello\u001b[31m\u009b31m\u007f\u0085\u202ethere 👩‍💻";
  d.info.description = raw;
  const report = await check(d);
  const plain = renderText(report);
  expect(plain).toContain("control-character");
  expect(plain).not.toMatch(/[\x1b\x7f-\x9f\u202e]/);
  expect(plain).toContain("\\u202e");
  expect(plain).toContain("👩‍💻");
  expect(Bun.stripANSI(renderText(report, { color: true }))).toBe(plain);
  expect(report.result.findings.some((f) => f.actual === raw)).toBe(true);
});
