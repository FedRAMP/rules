import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

// Audit membership only. Bun still executes one explicit entry point per project.
export function unregistered(root: string, entry: string, excluded: string[] = []) {
  const imports = new Bun.Transpiler({ loader: "ts" }).scanImports(readFileSync(entry, "utf8"));
  const registered = new Set(
    imports
      .filter((item) => item.kind === "import-statement")
      .map((item) => resolve(dirname(entry), item.path)),
  );
  const missing: string[] = [];
  function visit(dir: string) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (item.isDirectory()) {
        if (item.name !== "node_modules" && !excluded.includes(relative(root, path))) visit(path);
      } else if (
        path !== entry &&
        /[._-](?:test|spec)\.[cm]?[jt]sx?$/.test(item.name) &&
        !registered.has(path) &&
        !registered.has(path.replace(/\.[^.]+$/, ""))
      ) {
        missing.push(relative(root, path));
      }
    }
  }
  visit(root);
  return missing.sort();
}
