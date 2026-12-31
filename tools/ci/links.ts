import { readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import type { Snapshot } from "../validation/src/core/json";
import type { Diagnostic, Location } from "../validation/src/core/types";
import { probe, webURL, type Transport } from "./http";

function destinations(source: Snapshot) {
  const methods = new Map<string, string>();
  for (const { pointer, value } of source.strings)
    if (/\/notification\/\d+\/method$/.test(pointer)) methods.set(pointer, value);
  const links: { at: Location; value: string; absolute: boolean }[] = [];
  for (const { pointer, value } of source.strings) {
    const at = source.at(pointer);
    const method = pointer.endsWith("/target") && methods.get(pointer.slice(0, -6) + "method");
    if (
      /\/(?:reference_url|referenceurl|url|issue|signup_url)$/.test(pointer) ||
      pointer === "/info/meta/source" ||
      method === "web" ||
      method === "form"
    ) {
      links.push({ at, value, absolute: true });
    } else if (/https?:|]\(|]\[|<\w+:/i.test(value)) {
      const add = (url: string) => {
        if (!/^mailto:/i.test(url)) links.push({ at, value: url, absolute: false });
        return "";
      };
      // The GFM parser handles balanced parentheses and prose punctuation.
      const text = Bun.markdown.render(
        value,
        {
          link: (_, meta) => add(meta.href),
          image: (_, meta) => add(meta.src),
          codespan: () => "",
          code: () => "",
        },
        { autolinks: { url: true } },
      );
      // A malformed protocol/host may have been left as plain text.
      for (const match of text.matchAll(/\bhttps?:[^\s<>()]*/gi))
        add(match[0].replace(/[.,;!?]+$/, ""));
    }
  }
  return links;
}

function localLink(project: string, from: string, target: string) {
  if (!target || target.startsWith("//") || target.includes("\\"))
    throw new Error("Invalid local link.");
  const hash = target.indexOf("#");
  const path = decodeURIComponent((hash < 0 ? target : target.slice(0, hash)).split("?")[0]!);
  const fragment = hash < 0 ? "" : decodeURIComponent(target.slice(hash + 1));
  const file = realpathSync(path ? resolve(dirname(from), path) : from);
  const name = relative(realpathSync(project), file);
  if (name === ".." || name.startsWith("../") || name.startsWith(".git/"))
    throw new Error("Link outside the project.");
  if (!fragment) return;
  if (!statSync(file).isFile()) throw new Error("Expected a file for this anchor.");
  const text = readFileSync(file, "utf8");
  const line = /^L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(fragment);
  if (line) {
    const end = Number(line[2] ?? line[1]);
    if (end >= Number(line[1]) && end <= text.trimEnd().split("\n").length) return;
  } else if (/\.md$/i.test(file)) {
    const anchors = new Set<string>();
    Bun.markdown.render(
      text,
      {
        heading: (_, meta) => {
          if (meta.id) anchors.add(meta.id);
          return "";
        },
      },
      { headings: { ids: true } },
    );
    if (anchors.has(fragment)) return;
  } else if (/\.json$/i.test(file) && fragment.startsWith("/")) {
    let item = JSON.parse(text);
    for (const part of fragment.slice(1).split("/")) {
      const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
      if (!item || typeof item !== "object" || !Object.hasOwn(item, key))
        throw new Error("Unknown JSON Pointer.");
      item = item[key];
    }
    return;
  }
  throw new Error("Unknown local anchor.");
}

export async function checkLinks(
  project: string,
  sources: ReadonlyMap<string, Snapshot>,
  files: ReadonlyMap<string, string>,
  client?: Transport,
) {
  const targets = [...sources.values()].flatMap(destinations);
  const grouped = new Map<string, typeof targets>();
  const issues: Diagnostic[] = [];
  let local = 0;
  for (const target of targets) {
    const { at, value, absolute } = target;
    try {
      if (!absolute && !/^[a-z][a-z0-9+.-]*:/i.test(value)) {
        local++;
        localLink(project, files.get(at.sourceId)!, value);
        continue;
      }
      const key = webURL(value).href;
      const group = grouped.get(key) ?? [];
      group.push(target);
      grouped.set(key, group);
    } catch {
      issues.push({
        code: "invalid-link",
        severity: "error",
        at,
        actual: value,
        expected: absolute ? "HTTP(S) URL" : "valid URL or local file and anchor",
        message: "Malformed or broken link.",
        correction: "Correct the address or repository-relative destination.",
      });
    }
  }
  const requests = [...grouped].map(([url, targets]) => ({
    url,
    locations: targets.map((t) => t.at),
    warning: undefined as string | undefined,
  }));
  let next = 0;
  async function worker() {
    while (next < requests.length) {
      const item = requests[next++]!;
      item.warning = await probe(new URL(item.url), client);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, requests.length) }, worker));
  for (const { url, warning } of requests) {
    if (!warning) continue;
    for (const { at, value } of grouped.get(url)!)
      issues.push({
        code: "link-unverified",
        severity: "warning",
        at,
        actual: value,
        expected: "HTTP 2xx",
        message: warning + ". Reachability could not be confirmed.",
        correction:
          "Open the link to confirm whether the destination has moved or access is restricted.",
      });
  }
  return { occurrences: targets.length, local, requests, issues };
}
