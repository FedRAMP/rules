// Local preparation adapter for the production release helper. Its successful
// calls are observed at generation, never synthesized from archive contents.
// Use the same request vocabulary and changelog selection as output replay.
import { readFileSync } from "node:fs";
import { sha } from "./build";
import { changelog } from "./changelog";
import { generator, requests } from "./profiles";

if (import.meta.main) {
  const [sourceFile, schemaFile] = process.argv.slice(2);
  const source = readFileSync(sourceFile!);
  const schema = readFileSync(schemaFile!);
  const log = changelog(readFileSync("CHANGELOG.yml"), () => {});
  if (!log.snapshot || log.issues.length)
    throw new Error("Cannot prepare the changelog. " + JSON.stringify(log.issues));
  const plan = requests(JSON.parse(source.toString()), JSON.parse(schema.toString()));
  console.log(
    JSON.stringify({
      source: sha(source),
      schema: sha(schema),
      generator: sha(readFileSync(generator)),
      changelog: sha(JSON.stringify(log.snapshot.value)),
      unsupported: plan
        .filter((r) => !r.supported)
        .map(({ profile }) => [profile!.framework, profile!.key]),
    }),
  );
}
