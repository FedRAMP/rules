import type { Check, Diagnostic, Location } from "./types";

export function child(pointer: string, key: string | number) {
  return pointer + "/" + String(key).replaceAll("~", "~0").replaceAll("/", "~1");
}

export function parts(pointer: string) {
  return pointer
    .split("/")
    .slice(1)
    .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
}

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export type TextField = Readonly<{ pointer: string; value: string }>;
export type Container = Readonly<{
  pointer: string;
  value: Record<string, unknown> | readonly unknown[];
  keys: readonly string[];
}>;

export interface Snapshot {
  readonly strings: readonly TextField[];
  readonly containers: readonly Container[];
  readonly text: string;
  readonly value: unknown;
  at(pointer: string, key?: boolean): Location;
  numberToken?(pointer: string): string | undefined;
}

interface ParseResult {
  snapshot?: Snapshot;
  errors: Diagnostic[];
  duplicates: Diagnostic[];
  scanned: boolean;
}

export const parseCheck: Check<ParseResult> = {
  id: "json.parse",
  scope: "input",
  requires: ["bytes"],
  decisions: ["1A", "6A"],
  run: (parsed) => parsed.errors,
};

export const duplicateCheck: Check<ParseResult> = {
  id: "json.duplicate-key",
  scope: "input",
  requires: ["tokens"],
  decisions: ["6A"],
  run: (parsed) => parsed.duplicates,
};

// One strict JSON pass. Decode escaped string tokens with the runtime, never
// hand an object to JSON.parse where a repeated member would disappear.
export function parse(sourceId: string, bytes: Uint8Array): ParseResult {
  const result: ParseResult = { errors: [], duplicates: [], scanned: false };
  // Keep the written order (including integer-like keys) and stored strings
  // during parsing so later checks can share these views without rescanning.
  const strings: TextField[] = [];
  const containers: Container[] = [];
  const keys = new Map<string, Location>();
  const values = new Map<string, Location>();
  const numbers = new Map<string, string>();
  let offset = 0,
    line = 1,
    lineStart = 0;
  let pointer = "";
  const here = (): Location => ({ sourceId, pointer, line, column: offset - lineStart + 1 });
  const at = (path: string, key = false) =>
    (key && keys.get(path)) || values.get(path) || { sourceId, pointer: path };

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    result.errors.push({
      code: "invalid-utf8",
      severity: "error",
      at: { sourceId, pointer },
      message: "Invalid UTF-8.",
      correction: "Save the document as UTF-8.",
    });
    return result;
  }

  function space() {
    while (offset < text.length) {
      const c = text[offset];
      if (c === " " || c === "\t") offset++;
      else if (c === "\n" || c === "\r") {
        offset += text.startsWith("\r\n", offset) ? 2 : 1;
        lineStart = offset;
        line++;
      } else break;
    }
  }

  function take(c: string) {
    if (text[offset] !== c) return false;
    offset++;
    space();
    return true;
  }

  const stringToken = /"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"/y;
  const literal = /true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  function token(pattern: RegExp, expected: string) {
    pattern.lastIndex = offset;
    const match = pattern.exec(text);
    if (!match) throw new SyntaxError("Expected " + expected + ".");
    offset = pattern.lastIndex;
    space();
    return match[0];
  }
  function string() {
    const raw = token(stringToken, "a quoted JSON string");
    return raw.includes("\\") ? (JSON.parse(raw) as string) : raw.slice(1, -1);
  }

  function read(path: string): unknown {
    pointer = path;
    values.set(path, Object.freeze(here()));
    if (take("{")) {
      const data: Record<string, unknown> = {};
      const names: string[] = [];
      containers.push(Object.freeze({ pointer: path, value: data, keys: names }));
      const first = new Map<string, Location>();
      if (!take("}")) {
        do {
          const position = here();
          const name = string();
          const field = child(path, name);
          position.pointer = field;
          const original = first.get(name);
          if (original) {
            result.duplicates.push({
              code: "duplicate-key",
              severity: "error",
              at: position,
              related: [original],
              actual: name,
              message: `Repeated key ${JSON.stringify(name)} in ${path || "the root object"}.`,
              correction: "Merge the entries or give each key a distinct name.",
            });
          } else {
            names.push(name);
            first.set(name, position);
            keys.set(field, Object.freeze(position));
          }
          pointer = field;
          if (!take(":")) throw new SyntaxError("Expected ':' after the property name.");
          const value = read(field);
          // Match native JSON objects, including an own "__proto__" property.
          if (!original) Object.defineProperty(data, name, { value, enumerable: true });
          pointer = path;
        } while (take(","));
        if (!take("}")) throw new SyntaxError("Expected ',' or '}'.");
      }
      Object.freeze(names);
      return Object.freeze(data);
    }
    if (take("[")) {
      const data: unknown[] = [];
      containers.push(Object.freeze({ pointer: path, value: data, keys: Object.freeze([]) }));
      if (!take("]")) {
        do {
          data.push(read(child(path, data.length)));
          pointer = path;
        } while (take(","));
        if (!take("]")) throw new SyntaxError("Expected ',' or ']'.");
      }
      return Object.freeze(data);
    }
    if (text[offset] === '"') {
      const value = string();
      strings.push(Object.freeze({ pointer: path, value }));
      return value;
    }
    const raw = token(literal, "a JSON value");
    if (raw === "null") return null;
    if (raw === "true" || raw === "false") return raw === "true";
    numbers.set(path, raw);
    const number = Number(raw);
    if (!Number.isFinite(number)) {
      result.errors.push({
        code: "number-range",
        severity: "error",
        at: at(path),
        message: "Number exceeds the finite numeric range.",
        actual: raw,
        correction: "Supply a number that can be represented as a finite value.",
      });
    }
    return number;
  }

  try {
    space();
    const value = read("");
    if (offset !== text.length) throw new SyntaxError("Unexpected text after the JSON value.");
    result.scanned = true;
    if (!result.duplicates.length && !result.errors.length)
      result.snapshot = Object.freeze({
        text,
        value,
        at,
        numberToken: (pointer: string) => numbers.get(pointer),
        strings: Object.freeze(strings),
        containers: Object.freeze(containers),
      });
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    result.errors.push({
      code: "syntax",
      severity: "error",
      at: here(),
      message: error.message,
      correction: "Correct the JSON syntax at this position.",
    });
  }
  return result;
}
