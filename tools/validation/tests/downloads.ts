import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha } from "../src/outputs/build";
import { requests } from "../src/outputs/profiles";
import { document, schema } from "./fixtures";

// Hand-specified downloads for the small fixture. No exporter, selector,
// resolver or projection helper supplies the expected contents.
export function supplied(dir: string, source: string, contract: string) {
  const d = document();
  const write = (path: string, value: unknown) =>
    writeFileSync(join(dir, path), JSON.stringify(value));
  mkdirSync(join(dir, "tools"));
  mkdirSync(join(dir, "exports"));
  const path = "tools/export-profile.ts";
  const generator = 'throw new Error("A supplied build must never execute its generator.");';
  writeFileSync(join(dir, path), generator);
  const info = (profiles: object) => ({
    ...d.info,
    meta: { baseline: d.info.meta.baseline, profiles, generated: true, source: path },
  });
  const definition = { info: info({}), FRD: d.FRD };
  write("exports/definitions.json", definition);
  for (const key of ["a", "b"]) {
    const ABC = structuredClone(d.FRR.ABC);
    ABC.info.subsets.DEF.applicability.classes = [key.toUpperCase()];
    write("exports/20x-" + key + ".json", {
      info: info({ "20x": [key] }),
      FRR: { ABC },
      KSI: d.KSI,
    });
  }
  const calls = requests(d, schema).map(({ name }) => {
    const success = ["definitions", "20x-a", "20x-b"].includes(name);
    return {
      name,
      exit: success ? 0 : 1,
      bytes: success ? statSync(join(dir, "exports", name + ".json")).size : 0,
      stderr: success ? "" : "Unsupported profile.",
    };
  });
  const evidence = { source, schema: contract, generator: sha(generator), calls, release: false };
  write("evidence.json", evidence);
  return { definition, evidence, write };
}
