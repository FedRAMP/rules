const $ = selector => document.querySelector(selector);
const repo = "https://github.com/FedRAMP/rules-tmp";
const icons = {
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5",
  graph: "M14 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M7 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0m16 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5.5 15 10 8m3 0 5 7M7 18h10",
  down: "m6 9 6 6 6-6", close: "M5 5l14 14M19 5 5 19", external: "M6 18 18 6M7 6h11v11",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2",
  reset: "M3 11a9 9 0 1 1 2 7M3 5v6h6",
  branch: "M6 3v12m3 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0m-3 3q0 9-8 9",
  filter: "M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  link: "M9 15l6-6M8 10l-3 3a4.24 4.24 0 0 0 6 6l3-3m-4-8 3-3a4.24 4.24 0 0 1 6 6l-3 3",
};
function icon(key) {
  return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
}
document.querySelectorAll("[data-icon]").forEach(el => el.outerHTML = icon(el.dataset.icon));

let manifest, data, full, model, graph;
let results = new Set(), relations = new Map();
const profiles = new Map();
const dialog = $("dialog");
const keys = ["query", "kind", "audience", "profile", "path", "force", "designation"];
const state = { changes: true, network: false };

// Treat all dataset and search strings as text, including in generated attributes.
function h(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function external(url, label) {
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return h(label);
  return `<a href="${h(url)}" target="_blank" rel="noopener noreferrer">${h(label)}${icon("external")}</a>`;
}
function recordLink(id, label, className = "") {
  if (!full.byId.has(id)) return h(label);
  const href = new URLSearchParams(location.search);
  href.set("record", id);
  return `<a class="${className}" href="?${h(href)}" data-open="${h(id)}">${h(label)}</a>`;
}
// Only a small subset of inline Markdown occurs in the rules and changelog.
function rich(value) {
  const token = /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|https?:\/\/[^\s)]+(?<![.,;:])|`([^`\n]+)`|\*\*([^*\n]+)\*\*|\b(?:MUST NOT|SHOULD NOT|MUST|SHOULD|MAY|FRD-[A-Z]{3}|[A-Z]{3}-[A-Z]{3}-[A-Z]{3})\b/g;
  let text = "", start = 0;
  for (const match of value.matchAll(token)) {
    const [part, label, url, code, bold] = match;
    text += h(value.slice(start, match.index));
    if (url) text += external(url, label);
    else if (part.startsWith("http")) text += external(part, part);
    else if (code) text += `<code>${h(code)}</code>`;
    else if (bold || !part.includes("-")) text += `<strong>${h(bold || part)}</strong>`;
    else text += recordLink(part, part);
    start = match.index + part.length;
  }
  return text + h(value.slice(start));
}

function fieldLabel(key) {
  const names = { alts: "Aliases", schema: "JSON schema", url: "URL", reference_url: "Reference URL",
    rev5: "Rev5", timeframe_num: "Duration", timeframe_type: "Unit", rev5_controls_list: "Rev5 controls" };
  return names[key] || key[0].toUpperCase() + key.slice(1).replaceAll("_", " ");
}
function detail(value, key = "") {
  if (Array.isArray(value)) {
    const tag = key === "following_information" ? "ol" : "ul";
    return `<${tag}>${value.map(v => `<li>${detail(v)}</li>`).join("")}</${tag}>`;
  }
  if (value && typeof value === "object") {
    return "<dl>" + Object.entries(value).map(([k, v]) =>
      `<dt>${h(fieldLabel(k))}</dt><dd>${detail(v, k)}</dd>`).join("") + "</dl>";
  }
  return typeof value === "boolean" ? (value ? "Yes" : "No") : rich(String(value));
}
function classLabel(classes) {
  return (classes.length === 1 ? "Class " : "Classes ") + classes.join(", ");
}
function metadata(record) {
  const { raw, paths, variants, ruleset, subset, kind, jsonPath } = record;
  const info = ruleset ? data.FRR[ruleset].info : data.FRD.info;
  const bucket = jsonPath.split("/")[kind === "FRR" ? 4 : 3];
  const declaration = info.subsets?.[subset] ?? info[bucket]?.subsets?.[subset];
  let body = declaration ? `<p>${rich(declaration.description)}</p>` : "";
  if (kind === "FRR") {
    const scope = paths.map(p => p.type + " · " + p.path + " · " + classLabel(p.classes));
    body += `<h3>Applicability</h3>${scope.length ? detail(scope) : "Independent of certification profile"}`;
  }
  const skip = new Set(["updated", "enriched", "term", "name", "definition", "statement", "tag",
    "affects", "designation", "force", "varies_by_class", "applicable", "common",
    "following_information", "following_information_bullets"]);
  for (const { classes, content } of variants.length ? variants : [{ content: raw }]) {
    const fields = Object.entries(content).filter(([k, v]) => !skip.has(k) && (!Array.isArray(v) || v.length));
    if (!fields.length) continue;
    const label = variants.length > 1 ? classLabel(classes) : "Supporting information";
    body += `<h3>${h(label)}</h3>${detail(Object.fromEntries(fields))}`;
  }
  const dates = info.effective ?? Object.fromEntries(
    [...new Set(paths.map(p => p.type.toLowerCase()))]
      .filter(type => info[type]?.effective).map(type => [type, info[type].effective]));
  if (Object.keys(dates).length) body += `<h3>Effective dates · ${h(record.groupName)}</h3>${detail(dates)}`;
  return body + `<h3>JSON pointer</h3><code>${h(jsonPath)}</code>`;
}

// A provider projection may cite another actor. Keep those links available
// without adding records to the profile or to the filtered network.
function connections() {
  relations = new Map();
  const links = model === full ? model.edges : model.edges.concat(full.edges.filter(edge => {
    const source = model.byId.get(edge.source);
    if (!source) return true;
    if (model.byId.has(edge.target)) return false;
    const key = edge.type === "term" ? "terms" : "related";
    return source.raw.enriched?.[key]?.includes(edge.target);
  }));
  const labels = { citation: ["Cites", "Cited by"], term: ["Terms", "Used in"], designation: ["Designation", "Assigned to"] };
  function add(id, label, target) {
    if (!relations.has(id)) relations.set(id, []);
    relations.get(id).push({ label, target });
  }
  for (const { source, target, type } of links) {
    add(source, labels[type][0], target);
    add(target, labels[type][1], source);
  }
}
function connectionList(id) {
  const groups = Map.groupBy(relations.get(id) || [], link => link.label);
  return [...groups].map(([label, entries]) => {
    const links = entries.map(({ target }) => {
      const record = full.byId.get(target);
      const note = !model.byId.has(target) ? "Outside profile" : !results.has(target) ? "Outside results" : "";
      return recordLink(target, target + " · " + record.name + (note ? " (" + note + ")" : ""));
    });
    return `<h3>${label}</h3><div class="links">${links.join("")}</div>`;
  }).join("");
}
function changeNote(record) {
  const { update, bullets } = record;
  if (!update && !bullets.length) return "";
  if (!update) return `<div class="change log-only"><strong>Changelog only</strong>${bullets.map(rich).join(" ")}</div>`;
  const issue = update.issue ? external(update.issue, "Issue #" + update.issue.split("/").at(-1)) : "";
  return `<div class="change"><strong>Updated in v${h(update.version)}</strong>${rich(update.comment)} ${issue}</div>`;
}
function statements(record) {
  if (record.kind === "FRD") return `<p class="statement">${rich(record.raw.definition)}</p>`;
  const groups = Map.groupBy(record.variants, v => v.content.statement + "\n" + v.content.force);
  return [...groups.values()].map(variants => {
    const { statement, force } = variants[0].content;
    const label = classLabel(variants.flatMap(v => v.classes).sort());
    let body = (groups.size > 1 ? `<p class="classes">${h(label)} · ${h(force)}</p>` : "") +
      `<p class="statement">${rich(statement)}</p>`;
    // Keep each list with the statement it completes, even when classes
    // share a statement but replace the list.
    for (const key of ["following_information", "following_information_bullets"]) {
      const lists = Map.groupBy(variants, v => JSON.stringify(v.content[key]));
      for (const items of lists.values()) {
        const list = items[0].content[key];
        if (!list?.length) continue;
        const scope = lists.size > 1 ? classLabel(items.flatMap(v => v.classes).sort()) + " · " : "";
        body += `<details class="support"><summary>${h(scope)}Supporting list (${list.length})</summary>${detail(list, key)}</details>`;
      }
    }
    return body;
  }).join("");
}
function article(record) {
  const { id, raw, variants, bullets, update } = record;
  const force = [...new Set(variants.map(v => v.content.force))];
  const count = relations.get(id)?.length;
  const href = new URLSearchParams(location.search);
  href.set("record", id);
  function action(key, text) {
    return `<button data-extra="${key}" aria-expanded="false">${text} ${icon("down")}</button>`;
  }
  return `<article data-id="${h(id)}">
    <div class="record-top"><div class="tags">
      ${recordLink(id, id, "record-id")}
      ${force.length ? `<span class="tag force">${force.length === 1 ? h(force[0]) : "Varies by class"}</span>` : ""}
      ${raw.designation ? recordLink("FRD-" + raw.designation, raw.designation, "tag designation") : ""}
      ${raw.affects ? `<span class="tag">${h(raw.affects.join(", "))}</span>` : ""}
    </div>
    <a class="permalink" href="?${h(href)}" data-open="${h(id)}" title="Open permalink for ${h(id)}" aria-label="Open permalink for ${h(id)}">${icon("link")}</a></div>
    <h4>${h(record.name)}</h4>
    ${statements(record)}
    ${changeNote(record)}
    <div class="record-actions">
      ${action("metadata", "Details")}
      ${count ? action("relations", "Connections (" + count + ")") : ""}
      ${update && bullets.length ? action("bullets", "Changelog") : ""}
    </div>
    <div class="extra" hidden></div>
  </article>`;
}
function toggleDetails(button) {
  const row = button.closest("article");
  const record = model.byId.get(row.dataset.id) || full.byId.get(row.dataset.id);
  const expanded = button.getAttribute("aria-expanded") === "true";
  for (const other of row.querySelectorAll("[data-extra]")) {
    other.setAttribute("aria-expanded", String(other === button && !expanded));
  }
  const target = row.querySelector(".extra");
  target.hidden = expanded;
  if (!expanded) {
    target.innerHTML = button.dataset.extra === "relations" ? connectionList(record.id)
      : button.dataset.extra === "metadata" ? metadata(record) : detail(record.bullets);
  }
}

function expand(button, open) {
  button.setAttribute("aria-expanded", String(open));
  const list = button.getAttribute("aria-controls");
  if (list?.startsWith("subnav-")) document.getElementById(list).hidden = !open;
}
function renderList(records, ruleCount) {
  let outline = "", body = "", hasRules = false;
  const groups = Map.groupBy(records, r => r.ruleset || "FRD");
  for (const [code, group] of groups) {
    const name = h(group[0].groupName);
    const count = group.length;
    if (code !== "FRD" && !hasRules) {
      outline += `<p class="eyebrow">Rulesets · ${ruleCount} rule${ruleCount === 1 ? "" : "s"}</p>`;
      hasRules = true;
    }
    const first = code === groups.keys().next().value;
    const subnav = "subnav-" + code;
    outline += `<div class="nav-item">
      <button aria-expanded="${first}" aria-label="Toggle ${name}" aria-controls="${subnav}">${icon("down")}</button>
      <a href="#${code}">${code === "FRD" ? "" : `<code>${code}</code>`}${name}<span class="nav-count">${count}</span></a>
      </div><div class="subnav" id="${subnav}" ${first ? "" : "hidden"}>`;
    body += `<section id="${code}"><div class="group-title"><h2>${name}</h2><span class="count">${count}</span></div>`;
    const subsets = Map.groupBy(group, r => r.subset || r.subsetName);
    for (const [key, rows] of subsets) {
      const title = h(rows[0].subsetName);
      const id = code + "-" + encodeURIComponent(key);
      outline += `<a href="#${id}">${title}<span class="nav-count">${rows.length}</span></a>`;
      body += `<div class="subset" id="${h(decodeURIComponent(id))}">
        <h3>${code === "FRD" ? "" : `<code>${h(key)}</code>`}${title}</h3>
        ${rows.map(article).join("")}</div>`;
    }
    outline += "</div>";
    body += "</section>";
  }
  $("#groups").innerHTML = '<p class="eyebrow">On this page</p>' + outline;
  $("#content").innerHTML = body;
  followScroll();
}
let activeGroup;
function followScroll() {
  if (state.network || !model) return;
  const top = ($("#toolbar").getBoundingClientRect().bottom > 0 ? $("#toolbar").offsetHeight : 0) + 95;
  const headings = [...document.querySelectorAll(".subset")];
  const current = headings.findLast(row => row.getBoundingClientRect().top <= top) || headings[0];
  if (!current || current === activeGroup) return;
  activeGroup = current;
  const code = current.closest("section").id;
  const link = $("#groups a[href='#" + CSS.escape(code) + "']");
  const item = link.closest(".nav-item");
  if (!item.classList.contains("active")) {
    $("#groups .active")?.classList.remove("active");
    item.classList.add("active");
    expand(item.querySelector("button"), true);
  }
  $("#groups [aria-current]")?.removeAttribute("aria-current");
  const target = [...item.nextElementSibling.children].find(a => decodeURIComponent(a.hash.slice(1)) === current.id);
  target?.setAttribute("aria-current", "location");
  const rail = $("#outline");
  if (target && !item.nextElementSibling.hidden && rail.scrollHeight > rail.clientHeight) {
    if (target.offsetTop < rail.scrollTop || target.offsetTop + target.offsetHeight > rail.scrollTop + rail.clientHeight)
      rail.scrollTop = item.offsetTop - 8;
  }
}

function displayPanel(id) {
  graph?.select(id);
  if (!id) {
    dialog.close();
    return;
  }
  const record = model.byId.get(id) || full.byId.get(id);
  const panel = $("#panel");
  if (id === "changelog") {
    $("#panel-title").textContent = "Changelog · " + manifest.version;
    panel.innerHTML = "<h2>Rules and definitions</h2>" +
      (manifest.changelog?.length ? detail(manifest.changelog) : "<p>The working version’s changelog is pending.</p>");
  } else if (record) {
    $("#panel-title").textContent = [record.groupName, record.subsetName].join(" / ");
    const context = !model.byId.has(id) ? "Outside this provider profile. Showing the consolidated record."
      : !results.has(id) ? "This record is outside the current results." : "";
    panel.innerHTML = (context ? `<p class="notice">${context}</p>` : "") + article(record);
  } else {
    $("#panel-title").textContent = "Record unavailable";
    panel.innerHTML = "<p class='notice'>This ID does not appear in the working version.</p>";
  }
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $("#close").focus({ preventScroll: true });
}
function openPanel(id) {
  const url = new URL(location.href);
  if (url.searchParams.get("record") === id) return;
  url.searchParams.set("record", id);
  history.pushState({ depth: (history.state?.depth || 0) + 1 }, "", url);
  displayPanel(id);
}
function closePanel() {
  if (history.state?.depth) history.go(-history.state.depth);
  else {
    const url = new URL(location.href);
    url.searchParams.delete("record");
    history.replaceState(null, "", url);
    displayPanel(null);
  }
}

function render() {
  graph?.destroy();
  graph = null;
  const all = filterRecords(model, { ...state, changes: false });
  const updates = all.filter(r => r.changed);
  const records = state.changes ? updates : all;
  results = new Set(records.map(r => r.id));
  const ruleCount = records.filter(r => r.kind === "FRR").length;
  $("#summary").textContent = `${ruleCount} rule${ruleCount === 1 ? "" : "s"} · ${records.length - ruleCount} definition${records.length - ruleCount === 1 ? "" : "s"}`;
  $("#changes span").textContent = updates.length;
  $("#all span").textContent = all.length;
  for (const key of ["changes", "all", "list", "graph"]) {
    const active = key === (state.network ? "graph" : "list") || key === (state.changes ? "changes" : "all");
    $("#" + key).setAttribute("aria-pressed", String(active));
  }
  $("#status").hidden = true;
  $("#workspace").hidden = false;
  $("#workspace").classList.toggle("network", state.network);
  $("#outline").hidden = state.network || !records.length;
  $("#download").hidden = false;
  $("#download").href = manifest.files[state.profile || "consolidated"];
  $("#download").textContent = "Download " + (state.profile ? $("#profile").selectedOptions[0].text : "consolidated") + " JSON ↓";
  if (!records.length) {
    $("#workspace").classList.add("network");
    $("#content").innerHTML = `<div class="empty"><h2>No matching ${state.changes ? "changes" : "records"}</h2>
      <button class="inline-link" id="empty-action">${all.length ? "Show all " + all.length + " matching records" : "Clear filters"}</button></div>`;
    $("#empty-action").onclick = () => (all.length ? $("#all") : $("#reset")).click();
  } else if (state.network) {
    graph = renderGraph($("#content"), records, model.edges, openPanel);
  } else renderList(records, ruleCount);
}

async function readFile(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw Error("Could not load " + path + " (" + res.status + ").");
  return res.json();
}
async function loadData(key) {
  const dataset = await readFile(manifest.files[key] + "?rev=" + encodeURIComponent(manifest.commit));
  const { info } = dataset;
  if (!info.enriched?.index || info.meta.baseline + ".v" + info.version !== manifest.version ||
      info.last_updated !== manifest.date) throw Error("The deployed files are out of sync. Reload to try again.");
  return dataset;
}
function loadError(error) {
  $("#workspace").hidden = true;
  $("#download").hidden = true;
  $("#status").hidden = false;
  $("#status").innerHTML = `${h(error.message)} <button class="inline-link" onclick="location.reload()">Retry</button>`;
}
let renderId = 0;
async function refresh() {
  const id = ++renderId;
  const key = state.profile || "consolidated";
  try {
    if (!profiles.has(key)) {
      $("#status").hidden = false;
      $("#status").textContent = "Loading provider profile…";
      $("#workspace").hidden = true;
      $("#download").hidden = true;
      profiles.set(key, loadData(key).then(profile => createModel(data, manifest, profile)));
    }
    const next = await profiles.get(key);
    if (id !== renderId) return;
    if (next !== model) {
      model = next;
      connections();
    }
    render();
    displayPanel(new URLSearchParams(location.search).get("record"));
    if (location.hash && !dialog.open) {
      const target = [...document.querySelectorAll("#content [id]")].find(el =>
        "#" + encodeURIComponent(el.id) === location.hash);
      target?.scrollIntoView();
    }
  } catch (error) {
    profiles.delete(key);
    if (id === renderId) loadError(error);
  }
}
function syncControls() {
  if (state.profile) state.audience = "Providers";
  const programOnly = state.profile.startsWith("20x-");
  if (programOnly && state.path === "Agency") state.path = "";
  $('#path option[value="Agency"]').disabled = programOnly;
  for (const key of keys) {
    const control = $("#" + key);
    control.value = state[key];
    if (control.selectedIndex === -1) control.value = state[key] = "";
    control.classList.toggle("active", !!state[key]);
  }
  $("#filters-button").classList.toggle("active", keys.slice(1).some(k => state[k]));
  $("#reset").disabled = !keys.some(k => state[k]);
}
function restore() {
  const params = new URLSearchParams(location.search);
  const previous = JSON.stringify(state);
  for (const key of keys) state[key] = params.get(key) || "";
  state.changes = params.get("scope") !== "all";
  state.network = params.get("view") === "graph";
  syncControls();
  if (model && previous === JSON.stringify(state)) displayPanel(params.get("record"));
  else refresh();
}
function apply(replace = false) {
  syncControls();
  const params = new URLSearchParams();
  if (!state.changes) params.set("scope", "all");
  if (state.network) params.set("view", "graph");
  for (const key of keys) if (state[key]) params.set(key, state[key]);
  history[replace ? "replaceState" : "pushState"](null, "", location.pathname + (params.size ? "?" + params : ""));
  scrollTo(0, 0);
  refresh();
}
function setup() {
  const search = $("#query");
  new ResizeObserver(() => {
    search.placeholder = search.clientWidth < 340 ? "Search records" : search.getAttribute("aria-label");
  }).observe(search);
  $("#version").textContent = "Working version · " + manifest.version;
  $("#date").textContent = new Date(manifest.date + "T00:00Z").toLocaleDateString("en-US",
    { dateStyle: "medium", timeZone: "UTC" });
  $("#revision").href = repo + "/commit/" + manifest.commit;
  $("#revision").innerHTML = icon("branch") + h(manifest.branch) + " · " + h(manifest.commit.slice(0, 7)) + icon("external");
  $("#changelog").disabled = false;
  if (!manifest.changelog?.length) $("#changelog").append(" pending");
  for (const key of Object.keys(manifest.files)) {
    if (key === "consolidated") continue;
    const [type, letter] = key.split("-");
    $("#profile").add(new Option((type === "rev5" ? "Rev5" : "20x") + " Class " + letter.toUpperCase(), key));
  }
  const rules = full.records.filter(r => r.kind === "FRR");
  for (const name of [...new Set(rules.flatMap(r => r.raw.affects))].sort())
    $("#audience").add(new Option(name, name));
  for (const code of [...new Set(rules.map(r => r.raw.designation).filter(Boolean))].sort())
    $("#designation").add(new Option(code, code));
  $("#toolbar").hidden = false;
  for (const key of keys) {
    $("#" + key).addEventListener(key === "query" ? "input" : "change", event => {
      state[key] = event.target.value;
      if (key === "audience" && state.audience !== "Providers") state.profile = "";
      if (key === "profile" && !state.profile) state.audience = "";
      apply(key === "query");
    });
  }
  $("#changes").onclick = () => { state.changes = true; apply(); };
  $("#all").onclick = () => { state.changes = false; apply(); };
  $("#list").onclick = () => { state.network = false; apply(); };
  $("#graph").onclick = () => { state.network = true; apply(); };
  $("#reset").onclick = () => { for (const key of keys) state[key] = ""; apply(); };
  $("#changelog").onclick = () => openPanel("changelog");
  $("#close").onclick = closePanel;
  dialog.oncancel = event => { event.preventDefault(); closePanel(); };
  dialog.onclick = event => { if (event.clientX < dialog.getBoundingClientRect().left) closePanel(); };
  document.addEventListener("click", event => {
    const target = event.target.closest("a,button");
    if (!target) return;
    if (target.dataset.open && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault();
      openPanel(target.dataset.open);
    } else if (target.dataset.extra) toggleDetails(target);
    else if (target.hasAttribute("aria-controls")) expand(target, target.getAttribute("aria-expanded") !== "true");
    else if (target.closest("#groups")) expand($("#browse"), false);
  });
  window.onkeydown = event => {
    if (event.key === "/" && !dialog.open && !event.metaKey && !event.ctrlKey && event.target !== $("#query")) {
      event.preventDefault();
      $("#query").focus();
    }
  };
  window.onpopstate = restore;
  window.addEventListener("scroll", followScroll, { passive: true });
  restore();
}

try {
  manifest = await readFile("manifest.json");
  data = await loadData("consolidated");
  full = createModel(data, manifest);
  profiles.set("consolidated", full);
  setup();
} catch (error) {
  loadError(error);
}
