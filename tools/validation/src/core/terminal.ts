import { isAbsolute, relative } from "node:path";
import { object } from "./json";
import type { Location } from "./types";

export type TextOptions = { color?: boolean; width?: number };

// Keep terminal control sequences in the renderer, never in data from a file.
export function safe(value: string) {
  return value.replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, (c) =>
    c < " "
      ? JSON.stringify(c).slice(1, -1)
      : "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}

function fileLabel(file: string) {
  const local = isAbsolute(file) ? relative(process.cwd(), file) : file;
  return safe(local && local.length < file.length ? local : file);
}

export function count(n: number, noun: string) {
  return n + " " + noun + (n === 1 ? "" : "s");
}

export function position(at: Location) {
  return at.line ? String(at.line) + (at.column ? ":" + at.column : "") : "";
}

export function valueText(value: unknown): string {
  if (object(value)) {
    const entries = Object.entries(value);
    return entries.length
      ? safe(entries.map(([key, v]) => key + " = " + JSON.stringify(v)).join(", "))
      : "{}";
  }
  if (Array.isArray(value)) return safe("[" + value.map((v) => JSON.stringify(v)).join(", ") + "]");
  return safe(JSON.stringify(value) ?? "missing");
}

// Render to a buffer so callers can write one report to their chosen stream.
// Only the CLI opts into styling and provides a terminal width.
export function terminal(files: ReadonlyMap<string, string>, options: TextOptions) {
  const width = options.width || 100;
  const lines: string[] = [];
  const paint = (code: string, text: string) =>
    options.color && text ? "\x1b[" + code + "m" + text + "\x1b[0m" : text;
  const bold = (text: string) => paint("1", text);
  const dim = (text: string) => paint("2", text);
  const location = (text: string) => paint("36", text);
  const action = (text: string) => paint("1;32", text);
  const error = (text: string) => paint("1;31", text);
  const warn = (text: string) => paint("1;33", text);
  const file = (id: string) => fileLabel(files.get(id) ?? id);

  function line(indent: number, text: string) {
    const pad = " ".repeat(indent);
    const body =
      Bun.stringWidth(text) <= width - indent
        ? text
        : Bun.wrapAnsi(text, Math.max(width - indent, 1));
    lines.push(pad + body.replaceAll("\n", "\n" + pad));
  }

  function summary(parts: string[]) {
    let row = "";
    for (const part of parts) {
      const next = row ? row + " · " + part : part;
      if (row && Bun.stringWidth(next) > width) {
        line(0, row);
        row = part;
      } else row = next;
    }
    if (row) line(0, row);
  }

  function site(at: Location, recordId?: string) {
    let path = safe(at.pointer || "(root)");
    if (recordId) {
      const id = safe(recordId);
      path = path.includes("/" + id)
        ? path.replace("/" + id, () => "/" + bold(id))
        : bold(id) + "  " + path;
    }
    const pos = position(at);
    return pos ? location(pos.padStart(8)) + "  " + path : path;
  }

  // Choose the compact or stacked view using visible widths before printing.
  function columns(headings: string[], rows: string[][], right: number[]) {
    const sizes = headings.map((s) => s.length);
    for (const row of rows)
      row.forEach((s, i) => (sizes[i] = Math.max(sizes[i]!, Bun.stringWidth(s))));
    const total = sizes.reduce((sum, n) => sum + n, 0) + 2 * (sizes.length - 1);
    if (total + 4 > width) return;
    function cells(values: string[]) {
      return values
        .map((value, i) => {
          const pad = " ".repeat(sizes[i]! - Bun.stringWidth(value));
          if (right.includes(i)) return pad + value;
          return i === values.length - 1 ? value : value + pad;
        })
        .join("  ");
    }
    line(4, dim(cells(headings)));
    return (values: string[]) => line(4, cells(values));
  }

  return {
    lines,
    line,
    paint,
    bold,
    dim,
    location,
    action,
    error,
    warn,
    file,
    site,
    columns,
    summary,
  };
}
