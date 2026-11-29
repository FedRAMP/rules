import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  getApplicableClasses,
  getRuleSubsets,
  resolveClassContent,
} from "../src/class-content";
import { getRepoRoot } from "../src/config";
import { collectControlMetadataIssues } from "../src/control-metadata";
import { loadRulesDocument } from "../src/rules";
import { validateSchema } from "../src/schema-validation";
import {
  getDefinitionEntries,
  visitIndicators,
  visitRequirements,
} from "../src/traversal";
import type { ClassName, ContentClassKey } from "../src/types";

const rules = loadRulesDocument();
const validation = validateSchema(rules);
if (!validation.valid)
  throw new Error(validation.humanReadableErrors.join("\n"));
const issues = collectControlMetadataIssues(rules);
if (issues.length)
  throw new Error(issues.map((i) => i.location + ": " + i.message).join("\n"));

const definitions = getDefinitionEntries(rules);
const frameworkNames = { "20x": "20x", rev5: "Rev5" } as const;
const classes = { "20x": ["a", "b", "c"], rev5: ["b", "c", "d"] } as const;
type Framework = keyof typeof classes;
const frameworks: Framework[] = ["20x", "rev5"];
const profiles = frameworks.flatMap((framework) =>
  classes[framework]
    .filter(
      (key) =>
        !rules.info.meta || rules.info.meta.profiles[framework]?.includes(key),
    )
    .map((key) => ({ framework, key })),
);

const escape = (value: unknown) => Bun.escapeHTML(String(value));
const label = (key: string) =>
  key.replace(/_/g, " ").replace(/^[a-z]/, (c) => c.toUpperCase());
function valueHtml(value: unknown): string {
  if (Array.isArray(value)) {
    if (!value.length) return "None";
    return (
      "<ul>" +
      value.map((item) => "<li>" + valueHtml(item) + "</li>").join("") +
      "</ul>"
    );
  }
  if (value && typeof value === "object") return fields(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" && /^https?:\/\/[^\s]+$/i.test(value))
    return `<a href="${escape(value)}">${escape(value)}</a>`;
  return escape(value);
}

function fields(record: object): string {
  return (
    "<dl>" +
    Object.entries(record)
      .map(
        ([key, value]) =>
          `<div><dt>${escape(label(key))}</dt><dd>${valueHtml(value)}</dd></div>`,
      )
      .join("") +
    "</dl>"
  );
}

function details(title: string, record: object, id = "") {
  return `<details${id ? ` id="${escape(id)}"` : ""}><summary>${escape(title)}</summary>${fields(record)}</details>`;
}

type Entry = {
  id: string;
  title: string;
  html: string;
  force?: string;
  audience?: string[];
};
function entry(
  id: string,
  title: string,
  content: object,
  context = "",
  audience?: string[],
): Entry {
  const {
    name,
    term,
    statement,
    definition,
    force,
    following_information,
    following_information_bullets,
    ...metadata
  } = content as Record<string, unknown>;
  const heading = audience ? "h4" : "h3";
  const summary = statement ?? definition;
  if (audience) metadata.force = force;
  const html = `<article id="${escape(id)}"${audience ? ` data-affects="${escape(audience.join("|"))}"` : ""}>
    <details class="entry-details"><summary>${title === id ? `<h3>${escape(id)}</h3>` : escape(id)}</summary>
      ${title === id ? `<a href="#${escape(id)}">Direct link to ${escape(id)}</a>` : ""}
      ${audience ? context : ""}${fields(metadata)}</details>
    ${title !== id ? `<${heading}><a href="#${escape(id)}">${escape(title)}</a></${heading}>` : ""}
    ${!audience && force ? `<p class="facts">${escape(force)}</p>` : ""}
    ${summary ? `<p>${valueHtml(summary)}</p>` : ""}
    ${[following_information, following_information_bullets].filter(Boolean).map(valueHtml).join("")}
    ${audience ? "" : context}</article>`;
  return {
    id,
    title,
    html,
    audience,
    force: typeof force === "string" ? force : undefined,
  };
}

function forceGroups(sorted: Entry[]) {
  return [["MUST", "MUST NOT"], ["SHOULD", "SHOULD NOT"], ["MAY"]]
    .map((forces) => {
      const members = sorted.filter(
        (rule) => rule.force && forces.includes(rule.force),
      );
      if (!members.length) return "";
      return `<div class="force-group"><h3>${forces.join(" / ")}</h3>${members.map((rule) => rule.html).join("")}</div>`;
    })
    .join("");
}

function section(id: string, title: string, entries: Entry[], controls = "") {
  const sortKey = id === "terms" ? "title" : "id";
  entries.sort(
    (a, b) =>
      a[sortKey].localeCompare(b[sortKey], "en") ||
      a.id.localeCompare(b.id, "en"),
  );
  return `<section id="${id}"><h2>${title} <span>${entries.length}</span></h2>${controls}${id === "rules" ? forceGroups(entries) : entries.map((e) => e.html).join("")}</section>`;
}

const styles = `
* { box-sizing:border-box }
html { color-scheme:light; scroll-padding-top:1rem }
body { margin:0; font:1rem/1.6 system-ui,sans-serif; color:#25222a; background:#faf8f4; overflow-wrap:anywhere }
a { color:#185b62; text-underline-offset:.2em }
a:hover { text-decoration:underline }
:focus-visible { outline:3px solid #d47622; outline-offset:3px }
main, header, footer { width:min(100% - 2.5rem,64rem); margin:auto }
header,footer { display:flex; justify-content:space-between; flex-wrap:wrap; gap:.6rem; padding:1.1rem 0; border-bottom:1px solid #8886 }
header,.entry-details > summary,.facts,.edition,footer,label { font:600 .82rem/1.5 ui-monospace,monospace }
header a,footer a { color:inherit }
main { padding:clamp(2rem,6vw,5rem) 0 }
h1,h2,h3,h4,p { margin:0 0 .7em }
h1 { font-size:clamp(2.6rem,7vw,5rem); line-height:1; letter-spacing:-.06em }
h2 { font-size:1.75rem; line-height:1.2; margin-top:2.5rem }
h2 span { font:normal 1rem ui-monospace,monospace; color:#62606a }
h3,h4 { font-size:1.35rem; line-height:1.3 }
.entry-details > summary { width:fit-content; padding:.25rem 0; color:#526366 }
.entry-details > summary:hover { color:#185b62; text-decoration:underline }
.entry-details > summary h3 { display:inline; font-family:system-ui,sans-serif }
nav { display:flex; flex-wrap:wrap; gap:.5rem 1.4rem }
nav a, summary { padding:.6rem 0 }
article { border-top:1px solid #bab5b2; padding:1.4rem 0; max-width:80ch }
article:target { border-top:3px solid #ad581b }
article :is(h3,h4) a { color:inherit; text-decoration:none }
article :is(h3,h4) a:hover { text-decoration:underline }
article p,dd { white-space:pre-line }
.force-group > h3 { margin-top:2rem; font:650 1rem/1.5 ui-monospace,monospace; color:#70401c }
.facts { color:#70401c }
details { max-width:80ch }
summary { cursor:pointer; color:#185b62; font-weight:600 }
dl,ul { margin:.3rem 0 .8rem }
ul { padding-left:1.35rem }
dl { border-left:2px solid #d8d4ce; padding-left:1rem }
dt { font-weight:650 }
dd { margin:0 0 .6rem }
label { display:block; margin-bottom:.25rem }
select { padding:.55rem; font:inherit; max-width:100% }
.filter { margin-bottom:1rem }
.skip { position:absolute; left:1rem; top:-10rem; background:white; color:black; padding:.5rem; z-index:2 }
.skip:focus { top:.3rem }
.home { min-height:100vh; background:#18121c; color:#fff7ed }
.home header,.home footer { color:#d6c6d1 }
.home main { padding-top:0 }
.hero { position:relative; isolation:isolate; overflow:hidden; padding:clamp(3rem,8vw,6rem) 0 2.5rem; border-bottom:1px solid #90694d }
.hero h1 { font-size:clamp(3.4rem,9vw,7.3rem); max-width:7em; margin:.2em 0; text-wrap:balance }
.edition { color:#ffcb7b; letter-spacing:.08em }
.horizon { position:absolute; inset:0 0 0 36%; z-index:-1; overflow:hidden; mask-image:linear-gradient(90deg,transparent,#000 23%); background:radial-gradient(ellipse at 70% 60%,#71402d,transparent 55%) }
.horizon::before { content:""; position:absolute; width:48%; aspect-ratio:1; top:14%; right:8%; border-radius:50%; background:repeating-linear-gradient(0deg,transparent 0 3px,#ffc679 4px 8px); mask-image:linear-gradient(#000,transparent 92%) }
.horizon::after { content:""; position:absolute; inset:52% -55% -60%; background:repeating-linear-gradient(90deg,transparent 0 52px,#71d7d880 53px 54px),repeating-linear-gradient(0deg,transparent 0 24px,#71d7d880 25px 26px),#221824; transform:perspective(170px) rotateX(48deg); border-top:2px solid #ffbc68 }
.home h2 { color:#ffcf86 }
.routes { display:grid; grid-template-columns:1fr 1fr; gap:1rem 3rem }
.routes h3 { color:#8fe8e7; margin:0 0 .45rem }
.home nav { display:grid; gap:0 }
.home nav a,.glossary { display:flex; justify-content:space-between; align-items:center; min-height:48px; border-top:1px solid #675261; color:inherit; text-decoration:none; padding:.65rem .4rem }
.home nav a::after,.glossary::after { content:"↗"; color:#8fe8e7 }
.home nav a:hover,.glossary:hover { background:#302432; color:#9ff8ef }
.glossary { margin-top:1.6rem; border-bottom:1px solid #675261; font-weight:650 }
@media(max-width:42rem) { .routes { grid-template-columns:1fr } .horizon { inset:0 0 0 56%; opacity:.65 } }
@media(prefers-reduced-motion:no-preference) { .hero h1 { animation:arrive .4s ease-out } @keyframes arrive { from { opacity:.4; transform:translateY(.15em) } } }
`;

function writePage(path: string, title: string, body: string, home = "") {
  const file = join(getRepoRoot(), "static", path, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} | FedRAMP Rules Preview</title><style>${styles}</style></head>
<body class="${home ? "reader" : "home"}"><a class="skip" href="#main">Skip to content</a>
<header><a href="${home || "https://preview.fedramp.gov/"}">${home ? "← All profiles" : "← FedRAMP Preview"}</a><span>${escape(rules.info.version)}</span></header>
<main id="main">${body}</main><footer><span>FedRAMP Rules Preview · ${escape(rules.info.last_updated)}</span><a href="#main">Back to top ↑</a></footer></body></html>\n`,
  );
}

const filterScript = `<script>
const filter = document.querySelector('#audience');
const items = Array.from(document.querySelectorAll('[data-affects]'));
function filterRules() {
  let count = 0;
  for (const item of items) {
    item.hidden = !!filter.value && !item.dataset.affects.split('|').includes(filter.value);
    if (!item.hidden) count++;
  }
  for (const group of document.querySelectorAll('.force-group')) {
    group.hidden = !group.querySelector('article:not([hidden])');
  }
  document.querySelector('#count').textContent = count + (count === 1 ? ' rule' : ' rules');
}
filter.addEventListener('change', filterRules);
filter.closest('.filter').hidden = false;
filterRules();
</script>`;

function profile(framework: Framework, key: ContentClassKey) {
  const type = frameworkNames[framework];
  const className = key.toUpperCase() as ClassName;
  const entries: Entry[] = [];
  const processes = new Map<string, Set<string>>();
  visitRequirements(rules, ({ id, requirement, location }) => {
    const [, process, , scope, subset] = location.split(".");
    if (scope !== "all" && scope !== framework) return;
    const declarations = getRuleSubsets(rules, location);
    if (!declarations.length) throw new Error("Missing subset at " + location);
    if (
      !declarations.some((d) => d.applicability.types.includes(type)) ||
      !getApplicableClasses(requirement, declarations).has(className)
    )
      return;
    const subsets = processes.get(process!) ?? new Set<string>();
    subsets.add(subset!);
    processes.set(process!, subsets);
    const resolved = resolveClassContent(requirement, key);
    const context = `<a href="#process-${escape(process)}">${escape(process)} / ${escape(subset)} · Process and applicability</a>`;
    entries.push(entry(id, resolved.name, resolved, context, resolved.affects));
  });
  const parties = [...new Set(entries.flatMap((e) => e.audience ?? []))].sort();
  const filter = `<div class="filter" hidden><label for="audience">Filter process rules by affected party</label><select id="audience"><option value="">All affected parties</option>${parties.map((p) => `<option>${escape(p)}</option>`).join("")}</select> <output id="count" aria-live="polite"></output></div>`;
  const supporting: Entry[] = [];
  let context = "";
  for (const [id, selected] of [...processes].sort()) {
    const { "20x": twentyX, rev5, ...common } = rules.FRR[id]!.info;
    const specific = framework === "20x" ? twentyX : rev5;
    const subsetInfo = (info: typeof specific) =>
      !info?.subsets
        ? info
        : {
            ...info,
            subsets: Object.fromEntries(
              Object.entries(info.subsets).filter(([s]) => selected.has(s)),
            ),
          };
    context += details(
      id + " · " + common.name,
      {
        ...subsetInfo(common),
        ...(specific && { [type]: subsetInfo(specific) }),
      },
      "process-" + id,
    );
  }
  if (framework === "20x") {
    visitIndicators(rules, ({ id, location, indicator }) => {
      const theme = location.split(".")[1]!;
      supporting.push(
        entry(
          id,
          indicator.name,
          resolveClassContent(indicator, key),
          `<a href="#theme-${escape(theme)}">Theme · ${escape(theme)}</a>`,
        ),
      );
    });
    for (const [id, { indicators, ...theme }] of Object.entries(rules.KSI))
      context += details(id + " · " + theme.name, theme, "theme-" + id);
  } else if (key !== "a") {
    for (const controls of Object.values(rules.CTL ?? {})) {
      for (const [
        id,
        { varies_by_class, assess_yearly_by_class, ...common },
      ] of Object.entries(controls)) {
        const variant = varies_by_class[key];
        supporting.push(
          entry(id, id, {
            ...common,
            force: variant.force,
            class_specific: variant,
            listed_for_annual_assessment: assess_yearly_by_class[key],
          }),
        );
      }
    }
  }
  const title = type + " · Class " + className;
  const group =
    framework === "20x" ? "Key security indicators" : "Rev5 controls";
  writePage(
    framework + "/" + key,
    title,
    `<h1>${title}</h1>
    <nav aria-label="Contents"><a href="#rules">Process rules</a><a href="#supporting">${group}</a><a href="#context">Profile metadata</a><a href="../../definitions/">Definitions ↗</a></nav>
    ${section("rules", "Process rules", entries, filter)}
    ${section("supporting", group, supporting)}<section id="context"><h2>Profile metadata</h2>${details("Dataset and default artifacts", rules.info)}${context}</section>${filterScript}`,
    "../../",
  );
}

for (const { framework, key } of profiles) profile(framework, key);
writePage(
  "definitions",
  "Definitions",
  `<h1>Definitions</h1>${details("Definitions metadata", rules.FRD.info)}
  ${section(
    "terms",
    "Terms",
    definitions.map(({ id, source, definition }) =>
      entry(id, definition.term, {
        ...definition,
        scope: source.split(".")[2],
      }),
    ),
  )}`,
  "../",
);
writePage(
  "",
  "Consolidated rules",
  `<div class="hero"><div class="horizon" aria-hidden="true"></div>
  <p class="edition">FedRAMP / 2026 preview</p><h1>Consolidated rules</h1></div>
  <h2>Choose a profile</h2><div class="routes">${frameworks
    .map(
      (f) =>
        `<div><h3>${frameworkNames[f]}</h3><nav aria-label="${frameworkNames[f]} classes">${profiles
          .filter((p) => p.framework === f)
          .map(
            ({ key }) =>
              `<a href="${f}/${key}/">Class ${key.toUpperCase()}</a>`,
          )
          .join("")}</nav></div>`,
    )
    .join("")}</div>
  <a class="glossary" href="definitions/">Browse definitions</a>`,
);
