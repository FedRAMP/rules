import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strictJSON } from "fedramp-rules-validation/distribution";
import { isPublic, probe, webURL, type Transport } from "../http";
import { checkLinks } from "../links";

const resolve = async () => ["93.184.216.34"];
const url = webURL("https://example.org/data");
const snapshot = (id: string, value: unknown) => strictJSON(id, Buffer.from(JSON.stringify(value)));

test("reference, artifact, history, notification and prose links retain every source pointer", async () => {
  const sources = new Map([
    [
      "rules",
      snapshot("rules", {
        effective: { signup_url: "broken" },
        ref: { reference_url: url.href + "#one", referenceurl: url.href },
        notification: [
          { method: "web", target: url.href },
          { method: "form", target: "broken" },
          { method: "email", target: "help@example.org" },
          { method: "update", target: "trust center" },
        ],
        artifact: { url: url.href },
        updated: [{ issue: url.href }],
        notes: [
          "See [this](" + url.href + "#two) and (" + url.href + ").",
          "See https://example.org/other.",
        ],
      }),
    ],
    ["pilot", snapshot("pilot", { info: { meta: { source: url.href } } })],
  ]);
  const calls: string[] = [];
  const result = await checkLinks(".", sources, new Map(), {
    resolve,
    async request(target, _, method) {
      calls.push(method + " " + target.href);
      return { status: target.href === url.href ? 404 : 200 };
    },
  });
  expect(calls).toHaveLength(3);
  expect(result.requests).toHaveLength(2);
  expect(result.requests[0]?.locations).toHaveLength(8);
  expect(result.issues.filter((i) => i.severity === "error").map((i) => i.at.pointer)).toEqual([
    "/effective/signup_url",
    "/notification/1/target",
  ]);
  expect(result.issues.filter((i) => i.severity === "warning")).toHaveLength(8);
  expect(result.issues.at(-1)?.at.sourceId).toBe("pilot");
});

test("HEAD fallback, redirects, bounded retry and transient failures use injected transport", async () => {
  async function run(...codes: number[]) {
    const calls: string[] = [];
    const warning = await probe(url, {
      resolve,
      async request(target, ip, method, ms) {
        calls.push(method + " " + target.pathname);
        const status = codes.shift()!;
        return { status, redirect: status === 301 ? "/moved" : undefined };
      },
    });
    return { calls, warning };
  }
  expect(await run(301, 200)).toEqual({ calls: ["HEAD /data", "HEAD /moved"], warning: undefined });
  expect(await run(405, 200)).toEqual({ calls: ["HEAD /data", "GET /data"], warning: undefined });
  expect((await run(405, 503, 200)).calls).toHaveLength(3);
  for (const status of [401, 403, 404, 410, 429, 500])
    expect((await run(status, status, status)).warning).toBe("HTTP " + status);
  expect(
    await probe(url, {
      resolve,
      request: async () => {
        throw new Error("Timeout");
      },
    }),
  ).toBe("Timeout");
  expect(
    await probe(url, { resolve, request: async () => ({ status: 301, redirect: "/loop" }) }),
  ).toContain("limit");
});

test("block unsafe requests before transport, including mixed DNS answers and redirected addresses", async () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "168.63.129.16",
    "100.64.0.1",
    "192.168.1.3",
    "172.18.0.1",
    "0.0.0.0",
    "::ffff:7f00:1",
    "::1",
    "fe80::1",
    "fc00::5",
    "2001:db8::1",
  ])
    expect(isPublic(address)).toBe(false);
  for (const value of [
    "ftp://example.org",
    "https://user@example.org",
    "http://",
    "https://example.org/%xy",
  ])
    expect(() => webURL(value)).toThrow();
  let requests = 0;
  const client: Transport = {
    resolve,
    async request() {
      requests++;
      return { status: 302, redirect: "http://127.1/private" };
    },
  };
  expect(await probe(url, client)).toContain("blocked");
  expect(
    await probe(url, { ...client, resolve: async () => ["93.184.216.34", "127.0.0.1"] }),
  ).toContain("blocked");
  expect(requests).toBe(1);
});

test("relative destinations are checked only when linked from data", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rules-links-"));
  try {
    const file = join(dir, "rules.json");
    writeFileSync(file, '{"term": true}\n');
    writeFileSync(join(dir, "guide.md"), "# Test Heading\n[b](missing-file.md)\n");
    const doc = snapshot("rules", [
      "[a](guide.md#test-heading)",
      "[b](guide.md#missing)",
      "[c](unknown.md)",
      "[d](#/term)",
      "[e](#L1)",
      "[f](#L99)",
      "[g](#/absent)",
    ]);
    const result = await checkLinks(dir, new Map([["rules", doc]]), new Map([["rules", file]]));
    expect(result.local).toBe(7);
    expect(result.issues.map((i) => i.at.pointer)).toEqual(["/1", "/2", "/5", "/6"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
