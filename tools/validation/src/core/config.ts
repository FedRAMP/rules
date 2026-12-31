import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { child, object, parse, type Snapshot } from "./json";
import type { Failure } from "./types";

type Source = { id: string; role: "consolidated" | "overlay"; path: string; base?: string };
type Config = {
  schema: string;
  ordering?: string;
  outputBase?: string;
  toolsProject?: string;
  toolsTests?: string;
  sources: Source[];
};

function filled(value: unknown): value is string {
  return typeof value === "string" && !!value.trim();
}

// Aliases can otherwise cause two roles to pass by checking just one file.
// Leave read failures to the loader so other inputs still run.
function identity(path: string) {
  try {
    const { dev, ino } = statSync(path, { bigint: true });
    if (ino) return `${dev}:${ino}`;
  } catch {
    // A missing or inaccessible input still has a normalized path.
  }
  return path;
}

// CI and test fixtures need the same inventory as the runner, without
// loading the actual datasets or treating a report as its own proof.
export function readConfig(file: string, consolidatedOnly = false): Config {
  const { snapshot, errors, duplicates } = parse("config", readFileSync(file));
  const failures: Failure[] = [];
  const config = snapshot && configure(file, snapshot, failures, undefined, consolidatedOnly);
  if (!config || errors.length || duplicates.length)
    throw new Error(
      "Invalid validation configuration: " +
        JSON.stringify([...errors, ...duplicates, ...failures]),
    );
  return config;
}

export function configure(
  file: string,
  config: Snapshot,
  failures: Failure[],
  defaultOrdering?: string,
  consolidatedOnly = false,
): Config | undefined {
  const { value } = config;
  function invalid(path: string, message: string) {
    failures.push({
      at: config.at(path),
      message,
      correction: "Correct the validation configuration.",
    });
  }
  if (!object(value) || !Array.isArray(value.sources) || !value.sources.length) {
    invalid("", "Supply a nonempty sources array.");
    return;
  }
  for (const key of Object.keys(value)) {
    if (
      ![
        "schema",
        "ordering",
        "outputBase",
        "toolsProject",
        "toolsTests",
        "sources",
        "discoverOverlays",
      ].includes(key)
    ) {
      invalid(child("", key), `Unknown option ${key}. The rules suite has a fixed check list.`);
    }
  }
  if (!filled(value.schema)) invalid("", "Supply a schema path.");
  if (value.ordering !== undefined && !filled(value.ordering))
    invalid("/ordering", "Supply an ordering path.");
  if (value.outputBase !== undefined && !filled(value.outputBase))
    invalid("/outputBase", "Supply a base directory for relative build and project paths.");
  if (value.toolsProject !== undefined && !filled(value.toolsProject))
    invalid("/toolsProject", "Supply the host tools tsconfig path.");
  if (value.toolsTests !== undefined && !filled(value.toolsTests))
    invalid("/toolsTests", "Supply the host test entry point.");

  const paths = new Map([[identity(resolve(file)), "config"]]);
  function path(name: string, id: string, pointer: string) {
    const resolved = resolve(dirname(file), name);
    const key = identity(resolved);
    const other = paths.get(key);
    if (other) invalid(pointer, `Inputs ${other} and ${id} must refer to different files.`);
    else paths.set(key, id);
    return resolved;
  }
  const schema = filled(value.schema) ? path(value.schema, "schema", "/schema") : undefined;
  const policy = value.ordering ?? defaultOrdering;
  const ordering = filled(policy) ? path(policy, "ordering", "/ordering") : undefined;
  const ids = new Set(["config", "ordering", "schema"]);
  const sources: Source[] = [];
  for (const [index, source] of value.sources.entries()) {
    if (consolidatedOnly && object(source) && source.role === "overlay") continue;
    const pointer = child("/sources", index);
    if (
      !object(source) ||
      !filled(source.id) ||
      !filled(source.path) ||
      (source.role !== "consolidated" && source.role !== "overlay")
    ) {
      invalid(pointer, "Supply an id, path and role (consolidated or overlay).");
      continue;
    }
    for (const key of Object.keys(source)) {
      if (!["id", "role", "path", "base"].includes(key)) {
        invalid(
          child(pointer, key),
          `Unknown source option ${key}. Use id, role, path and overlay base only.`,
        );
      }
    }
    const { id, role, base } = source;
    if (ids.has(id)) invalid(pointer + "/id", `Duplicate or reserved input id ${id}.`);
    ids.add(id);
    if (role === "overlay" ? !filled(base) : base !== undefined) {
      invalid(pointer, "Set base on overlays and omit it on consolidated sources.");
      continue;
    }
    sources.push({
      id,
      role,
      path: path(source.path, id, pointer + "/path"),
      ...(filled(base) ? { base } : {}),
    });
  }
  const bases = sources.filter((s) => s.role === "consolidated");
  const overlays = sources.filter((s) => s.role === "overlay");
  // Explicit inputs retain their IDs and are still required if missing.
  // Discover by filename alone so malformed JSON reaches normal validation.
  if (!consolidatedOnly && value.discoverOverlays !== undefined) {
    const pointer = "/discoverOverlays";
    const base = bases.find((s) => s.id === value.discoverOverlays);
    if (!base) {
      invalid(pointer, "Name the consolidated source whose directory contains the overlays.");
    } else {
      const directory = dirname(base.path);
      const configured = new Set([resolve(file), schema, ordering, ...sources.map((s) => s.path)]);
      let names: string[] = [];
      try {
        names = readdirSync(directory, { withFileTypes: true })
          .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
          .map((entry) => entry.name)
          .sort();
      } catch (error) {
        invalid(
          pointer,
          `Cannot list overlays beside ${base.id} (${(error as NodeJS.ErrnoException).code}).`,
        );
      }
      for (const id of names) {
        const name = join(directory, id);
        if (configured.has(name)) continue;
        if (ids.has(id))
          invalid(pointer, `Duplicate input id ${id}. Configure this overlay explicitly.`);
        overlays.push({ id, role: "overlay", base: base.id, path: path(name, id, pointer) });
      }
    }
  }
  for (const source of overlays) {
    if (!bases.some((s) => s.id === source.base)) {
      invalid(
        "/sources",
        `Overlay ${source.id} must name a configured consolidated base, received ${source.base}.`,
      );
    }
  }
  if (failures.length || !schema) return;
  const toolsProject = filled(value.toolsProject)
    ? resolve(dirname(file), value.toolsProject)
    : undefined;
  const outputBase = filled(value.outputBase)
    ? resolve(dirname(file), value.outputBase)
    : undefined;
  const toolsTests = filled(value.toolsTests)
    ? resolve(dirname(file), value.toolsTests)
    : undefined;
  return {
    schema,
    ordering,
    outputBase,
    toolsProject,
    toolsTests,
    sources: [...bases, ...overlays],
  };
}
