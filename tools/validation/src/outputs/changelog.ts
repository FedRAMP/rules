import { isAlias, isMap, isNode, isScalar, isSeq, LineCounter, parseDocument } from "yaml";
import { child, type Snapshot } from "../core/json";
import { compile } from "../core/schema";
import type { Diagnostic, Location } from "../core/types";
import { fields } from "../fedramp/records";

import { qualified, versionKey, compareVersions } from "./history";
export const section = "fedramp-consolidated-rules";
const notes = { type: "array", items: { type: "string", pattern: "\\S" } };
const contract = {
  type: "object",
  required: [section],
  properties: {
    [section]: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["version", "last_updated", "release", "rules", "schema"],
        additionalProperties: false,
        properties: {
          version: {
            type: "string",
            pattern:
              "^(?:(?:[A-Za-z0-9][A-Za-z0-9_-]*\\.v)?[0-9]{2}|2026\\.[0-9]{2}\\.[0-9]{2}(?:\\.[0-9]{2,})?)$",
          },
          last_updated: {
            type: "string",
            format: "date",
            pattern: "^(?!0000-)",
          },
          release: { type: "boolean" },
          rules: notes,
          schema: notes,
          tooling: notes,
          contributors: {
            type: "array",
            items: { type: "string", pattern: "^@[a-zA-Z0-9][a-zA-Z0-9-]*$" },
          },
          commit: { type: "string", pattern: "^[a-f0-9]{40}$" },
        },
      },
    },
  },
};

// Inspect only the selected YAML nodes before conversion to plain JS. This
// preserves both positions of a repeated key and never imports another series.
export function changelog(bytes: Uint8Array, onCompile: () => void) {
  const issues: Diagnostic[] = [];
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    issues.push({
      at: { sourceId: "changelog", pointer: "" },
      code: "invalid-utf8",
      severity: "error",
      message: "Invalid UTF-8.",
      correction: "Save the changelog as UTF-8.",
    });
    return { issues };
  }
  const lines = new LineCounter();
  const doc = parseDocument(text, {
    version: "1.1",
    schema: "yaml-1.1",
    merge: false,
    lineCounter: lines,
    uniqueKeys: false,
    prettyErrors: false,
  });
  const locations = new Map<string, Location>();
  const keys = new Map<string, Location>();
  function location(pointer: string, offset = 0) {
    const { line, col: column } = lines.linePos(offset);
    return { sourceId: "changelog", pointer, line, column };
  }
  function invalid(at: Location, code: string, message: string, first?: Location) {
    issues.push({
      at,
      code,
      message,
      severity: "error",
      related: first && [first],
      correction: "Correct the changelog entry and rerun verification.",
    });
  }
  for (const error of doc.errors) invalid(location("", error.pos[0]), "yaml", error.message);
  // Check the original YAML stream before JSON serialization can escape an
  // illegal character and make the local rollup accept a different input.
  for (const match of text.matchAll(
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\ufffe\uffff]/gu,
  ))
    invalid(location("", match.index), "yaml", "Non-printable character in YAML source.");
  function read(node: unknown, path: string): unknown {
    const at = location(path, isNode(node) ? node.range?.[0] : 0);
    locations.set(path, at);
    if (isNode(node) && node.tag) {
      const kind = isSeq(node)
        ? "seq"
        : isMap(node)
          ? "map"
          : isScalar(node) && typeof node.value === "boolean"
            ? "bool"
            : "str";
      if (node.tag !== "tag:yaml.org,2002:" + kind)
        invalid(at, "yaml-tag", "Invalid field tag " + node.tag + ".");
    }
    if (isSeq(node)) return node.items.map((item, i) => read(item, child(path, i)));
    if (isMap(node)) {
      const values = new Map<string, unknown>();
      for (const { key: written, value } of node.items) {
        // An alias can repeat the selected key even at the document root.
        // Preserve its own location and never traverse unrelated values.
        const key = isAlias(written) ? written.resolve(doc) : written;
        if (!path && (!isScalar(key) || key.value !== section)) continue;
        if (!isScalar(key) || typeof key.value !== "string") {
          invalid(at, "yaml-key", "Expected a string field name.");
          continue;
        }
        const pointer = child(path, key.value);
        const here = location(pointer, isAlias(written) ? written.range?.[0] : key.range?.[0]);
        if (key.tag && key.tag !== "tag:yaml.org,2002:str")
          invalid(here, "yaml-tag", "Unsupported field tag " + key.tag + ".");
        const first = keys.get(pointer);
        if (first) {
          invalid(here, "duplicate-key", "Repeated changelog key " + key.value + ".", first);
          continue;
        }
        keys.set(pointer, here);
        values.set(key.value, read(value, pointer));
      }
      return Object.fromEntries(values);
    }
    if (isScalar(node)) {
      // Keep PyYAML's timestamp and number handling, but require actual
      // true/false flags. A plain YAML date is not a quoted string.
      if (
        path.endsWith("/release") &&
        typeof node.value === "boolean" &&
        !/^(true|false)$/i.test(node.source ?? "")
      )
        invalid(at, "boolean", "Use true or false for boolean flags. Quote prose strings.");
      return node.value;
    }
    if (node) invalid(at, "yaml-value", "Use explicit values in the consolidated section.");
    return null;
  }
  if (issues.length) return { issues };
  const value = read(doc.contents, "");
  if (issues.some((i) => i.code === "duplicate-key")) return { issues };
  const snapshot: Snapshot = {
    text,
    value,
    containers: [],
    strings: [],
    at: (pointer, key) =>
      (key && keys.get(pointer)) || locations.get(pointer) || location(pointer),
  };
  issues.push(...compile(contract, onCompile)(snapshot));
  return { issues, snapshot };
}

export function agreement(log: Snapshot, source: Snapshot) {
  const prefix = "/" + section;
  const issues: Diagnostic[] = [];
  const info = fields(fields(source.value).info);
  const baseline = fields(info.meta).baseline;
  const entries = fields(log.value)[section];
  if (!Array.isArray(entries) || !entries.length || typeof baseline !== "string")
    return { issues };
  const seen = new Map<string, Location>();
  const pending: string[] = [];
  let previous: string | undefined;
  let boundary = false;
  let usable = true;
  for (const [index, entry] of entries.entries()) {
    const row = fields(entry);
    const path = child(prefix, index);
    const at = log.at(path + "/version");
    const version =
      typeof row.version === "string" ? qualified(baseline, row.version) : row.version;
    if (!index) {
      for (const [field, expected, actual] of [
        ["version", baseline + ".v" + info.version, version],
        ["last_updated", info.last_updated, row.last_updated],
      ] as const) {
        if (typeof actual === "string" && expected !== actual)
          issues.push({
            at: log.at(path + "/" + field),
            related: [source.at("/info/" + field)],
            severity: "error",
            code: "current-" + field,
            expected,
            actual,
            message: "Newest changelog entry disagrees with the dataset source.",
            correction: "Reconcile the release name and date with dataset metadata.",
          });
      }
    }
    if (typeof row.release !== "boolean") usable = false;
    if (index && row.release === true) boundary = true;
    try {
      if (typeof version !== "string") throw new Error("Expected a release name.");
      const key = versionKey(version);
      if (key.baseline === "20xP4" || (key.date && key.date !== row.last_updated))
        throw new Error("Wrong dataset or date for " + version);
    } catch (error) {
      usable = false;
      issues.push({
        at,
        severity: "error",
        code: "history-version",
        actual: version,
        message: String(error),
        correction: "Use the correct dataset and date.",
      });
      continue;
    }
    if (typeof version !== "string") continue;
    if (!boundary) pending.push(version);
    const earlier = seen.get(version);
    if (earlier || (previous && compareVersions(previous, version) <= 0)) {
      issues.push({
        at,
        related: [earlier ?? seen.get(previous!)!],
        severity: "error",
        code: earlier ? "duplicate-version" : "version-order",
        actual: version,
        expected: earlier ? "unique version" : "older than " + previous,
        message: "Versions must be unique and newest first.",
        correction: "Combine duplicate entries and order versions newest first.",
      });
    }
    if (!earlier) seen.set(version, at);
    previous = version;
  }
  return { issues, pending: usable ? pending : undefined };
}

export function boundaries(pending: string[], manifest: Snapshot): Diagnostic[] {
  const actual = fields(manifest.value).included_versions;
  if (
    Array.isArray(actual) &&
    actual.length === pending.length &&
    actual.every((name, i) => name === pending[i])
  )
    return [];
  return [
    {
      at: manifest.at(actual === undefined ? "" : "/included_versions"),
      severity: "error",
      expected: pending,
      actual: actual ?? "(absent)",
      code: "pending-versions",
      message: "Included versions do not match the consolidated release boundary.",
      correction:
        "Include the newest entry and consecutive older drafts up to the preceding release.",
    },
  ];
}
