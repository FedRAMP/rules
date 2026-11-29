# Rules preview

Run `bun install --frozen-lockfile` in `tools/`, then run `bun tools/static/build-simple-site.ts` from the repository root. Preview with `python3 -m http.server 8000 --directory static` and open `http://localhost:8000/`. The generated HTML goes under the ignored root `static/` directory. Keep the generator, CSS, and browser script together in `build-simple-site.ts`.

The index links to the supported 20x A–C and Rev5 B–D profiles available in the source and to a glossary covering every definition bucket. The generator loads the configured canonical document, validates its schema and effective content, and checks CTL agreement with the two FRR control lists before writing pages.

For FRR, traverse the shared and matching framework buckets. Reuse the repository subset and class helpers to check framework membership, class exceptions, and field inheritance. Include every matching audience, path, primary force, status, and effective date. The affected-party selector matches the explicit values on each rule. Keep Everyone separately selectable. The selector affects process rules only. Link each rule to its process and subset metadata for timing and path details.

Include every KSI on 20x pages and both mandatory and optional CTL entries on Rev5 pages. Keep common control data alongside the selected class variant and its annual flag. A false flag means the control is absent from the annual list. Show process rules first, followed by KSIs or controls. Group process rules by effective primary force in this order: MUST and MUST NOT together, SHOULD and SHOULD NOT together, then MAY. Sort by ID within each group and within the KSI or control section. Sort definitions by term. Preserve stable ID fragments and escape source text before inserting it into HTML.

The GitHub Pages workflow builds pull requests and publishes the contents of `static/` from main on push or manual dispatch. The repository’s Pages source is GitHub Actions. The organization Pages domain supplies `https://preview.fedramp.gov/rules/`. Put the index at the artifact root and use relative links so the same output works at either mount point.

After changes, run the generator and `bun run check` from `tools/` (use `bun static/build-simple-site.ts` there). Review a profile at desktop and phone widths, follow an ID link, switch affected parties, and check profile membership against the canonical source. The existing profile report provides an independent check for the Providers selection.
