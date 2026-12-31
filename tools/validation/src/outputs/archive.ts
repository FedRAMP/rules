import { readFileSync, statSync } from "node:fs";
import * as zlib from "node:zlib";
import type { Request } from "./profiles";

export const base = "fedramp-consolidated-rules";
export const rulesFile = base + ".json";
export const schemaFile = base + ".schema.json";
export const maxArchive = 200 * 1024 * 1024;
const maxFile = 50 * 1024 * 1024;

export function downloadName({ profile, enriched }: Request) {
  if (!profile && !enriched) return "fedramp-definitions.json";
  const stem = profile
    ? `${profile.framework}/fedramp-providers-${profile.framework}-class-${profile.key}-rules`
    : base;
  return enriched ? "enriched/" + stem + "-enriched.json" : stem + ".json";
}

export const compactName = (name: string) => name.slice(0, -5) + ".min.json";

// Preserve every number token and escape, including values outside JS precision.
// Only remove JSON whitespace outside strings. The shared verifier parses both.
export function compact(bytes: Buffer) {
  return Buffer.from(
    bytes
      .toString()
      .replace(/"(?:[^"\\]|\\.)*"|[ \t\r\n]+/g, (s) =>
        s.startsWith('"') ? s : "",
      ),
  );
}

function requireZip() {
  if (typeof zlib.createZipArchiveSync !== "function")
    throw new Error(
      "ZIP support requires Bun >=1.5.0 (createZipArchiveSync). Run mise exec -- bun run test:outputs from tools/.",
    );
}

export function makeArchive(version: string, readable: Map<string, Buffer>) {
  requireZip();
  const prefix = "fcr-" + version + "/";
  const entries: zlib.ZipEntry[] = [];
  const add = (name: string, data: Buffer) => {
    entries.push(
      zlib.ZipEntry.createSync(prefix + name, data, {
        method: "store",
        mode: 0o644,
        modified: new Date(1980, 0, 1),
      }),
    );
  };
  for (const [name, data] of readable) {
    add(name, data);
    add(compactName(name), compact(data));
  }
  return Buffer.concat([...zlib.createZipArchiveSync(entries)]);
}

// ZipBuffer indexes by name (collapsing duplicates) and treats some special
// Unix modes as regular files. Check those fields before using its native CRC
// and bounded decompression. Release archives are small, single-disk ZIPs.
export function readArchive(bytes: Buffer, allowDirectories = false) {
  requireZip();
  if (bytes.length > maxArchive) throw new Error("Oversized ZIP input.");
  let end = bytes.length - 22;
  const min = Math.max(0, end - 65535);
  while (
    end >= min &&
    (bytes.readUInt32LE(end) !== 0x06054b50 ||
      end + 22 + bytes.readUInt16LE(end + 20) !== bytes.length)
  )
    end--;
  if (end < min || bytes.readUInt32LE(end + 4) !== 0)
    throw new Error("Invalid ZIP end record.");
  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  if (
    bytes.readUInt16LE(end + 8) !== count ||
    offset + bytes.readUInt32LE(end + 12) !== end
  )
    throw new Error("Inconsistent ZIP directory.");
  const zip = new zlib.ZipBuffer(bytes);
  if (zip.size !== count) throw new Error("Duplicate or missing ZIP member.");
  let remaining = maxArchive;
  const result = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || bytes.readUInt32LE(offset) !== 0x02014b50)
      throw new Error("Invalid ZIP directory entry.");
    const length = bytes.readUInt16LE(offset + 28);
    const raw = bytes.subarray(offset + 46, offset + 46 + length);
    const name = new TextDecoder("utf8", { fatal: true }).decode(raw);
    const mode = bytes.readUInt16LE(offset + 40) & 0o170000;
    const local = bytes.readUInt32LE(offset + 42);
    const entry = zip.get(name);
    const directory =
      allowDirectories &&
      entry?.isDirectory &&
      entry.size === 0 &&
      name.endsWith("/");
    if (
      !entry ||
      (!entry.isFile && !directory) ||
      entry.isSymlink ||
      (mode !== 0 && mode !== (directory ? 0o040000 : 0o100000)) ||
      result.has(name) ||
      /[\\:\x00-\x1f]/.test(name) ||
      (directory ? name.slice(0, -1) : name)
        .split("/")
        .some((p) => !p || p === "." || p === "..") ||
      bytes.readUInt32LE(local) !== 0x04034b50 ||
      bytes.readUInt16LE(local + 26) !== length ||
      !bytes.subarray(local + 30, local + 30 + length).equals(raw)
    )
      throw new Error("Unsafe or ambiguous ZIP member " + name);
    remaining -= entry.size;
    if (remaining < 0 || entry.size > maxFile)
      throw new Error("Oversized ZIP member " + name);
    if (!directory)
      result.set(name, entry.contentSync({ maxSize: maxFile, verify: true }));
    offset +=
      46 +
      length +
      bytes.readUInt16LE(offset + 30) +
      bytes.readUInt16LE(offset + 32);
  }
  if (offset !== end) throw new Error("Unexpected ZIP directory data.");
  return result;
}

export function archive(file: string) {
  if (statSync(file).size > maxArchive) throw new Error("Oversized ZIP input.");
  return readArchive(readFileSync(file), true);
}
