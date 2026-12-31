// Rules flank their definition targets. Keep whole rulesets together and
// preserve display order within each group, including unconnected records.
function renderGraph(container, records, edges, onSelect, selectedId) {
  const nodes = new Map(records.map(record => [record.id, { record }]));
  const links = edges.filter(e => nodes.has(e.source) && nodes.has(e.target));
  const types = { citation: "Citations", term: "Terms", designation: "Designations" };
  const visible = new Set(Object.keys(types));
  container.innerHTML = `
    <div class="graph-bar">
      <div class="graph-toggles" role="group" aria-label="Show connections"></div>
      <div class="graph-zoom" role="group" aria-label="Graph zoom">
        <button type="button" aria-label="Zoom out">−</button>
        <button type="button" aria-label="Zoom in">+</button>
        <button type="button" aria-label="Fit graph to view">Fit</button>
      </div>
    </div>
    <svg class="graph-canvas" role="group" tabindex="0" aria-label="Rule and definition network. Use arrows to pan, plus and minus to zoom, Home to fit. Tab into records, use Up and Down to navigate, then Enter to open.">
      <defs></defs><g class="graph-scene"></g>
    </svg>
    <div class="graph-hint"></div>`;
  const svg = container.querySelector("svg");
  const scene = svg.querySelector(".graph-scene");
  const hint = container.querySelector(".graph-hint");
  function draw(parent, tag, attributes, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  }
  for (const [type, title] of Object.entries(types)) {
    const marker = draw(svg.querySelector("defs"), "marker", {
      id: "graph-" + type, markerWidth: 7, markerHeight: 7, refX: 6, refY: 3, orient: "auto",
      markerUnits: "userSpaceOnUse", class: "graph-" + type,
    });
    draw(marker, "path", { d: "M0 0 L6 3 L0 6 Z", fill: "currentColor" });
    const label = document.createElement("label");
    label.className = "graph-" + type;
    label.innerHTML = '<input type="checkbox" checked><span></span>';
    label.append(title + " (" + links.filter(e => e.type === type).length + ")");
    label.firstChild.onchange = event => {
      if (event.target.checked) visible.add(type);
      else visible.delete(type);
      highlight();
    };
    container.querySelector(".graph-toggles").append(label);
  }

  const rules = records.filter(r => r.kind === "FRR");
  const definitions = records.filter(r => r.kind === "FRD");
  const columns = [[], [], []];
  const heights = [0, 0, 0];
  function place(column, items, label) {
    const start = heights[column];
    let y = start + (column === 1 ? 29 : 0);
    let subset = items[0].subset;
    for (const item of items) {
      if (item.subset !== subset) y += 6;
      subset = item.subset;
      const step = column === 1 ? 58 : 27;
      Object.assign(nodes.get(item.id), { side: column - 1, y: y + step / 2 });
      y += step;
    }
    columns[column].push({ label, start, end: y });
    heights[column] = y + 12;
  }
  // Balance the two sides by size, breaking ties in source order.
  const groups = [...Map.groupBy(rules, r => r.ruleset).values()];
  for (const group of groups.sort((a, b) => b.length - a.length))
    place(heights[0] <= heights[2] ? 0 : 2, group, group[0].ruleset);
  for (const [category, items] of Map.groupBy(definitions, r => r.subsetName))
    place(1, items, category || "Definitions");

  const height = Math.max(100, ...heights) + 20;
  let narrow, width, paths, hovered, focused, selected = selectedId;
  let tabId = nodes.has(selectedId) ? selectedId : records[0]?.id;
  for (const node of nodes.values()) node.y -= (heights[node.side + 1] - 12) / 2;

  function layout() {
    scene.replaceChildren();
    svg.classList.toggle("graph-narrow", narrow);
    const definitionWidth = narrow ? 98 : 210;
    const spread = narrow ? 140 : definitions.length ? 265 : 165;
    const sideX = Math.max(spread, height * (narrow ? .44 : .68) - (narrow ? 122 : 160));
    width = rules.length ? 2 * (sideX + (narrow ? 122 : 180)) : 270;
    for (const node of nodes.values()) node.x = node.side * sideX;
    paths = links.map(edge => {
      const a = nodes.get(edge.source), b = nodes.get(edge.target);
      const x = a.x - a.side * 7;
      const end = b.side ? b.x - b.side * 8 : a.side * (definitionWidth / 2 + 1);
      const loop = a.side === b.side;
      const bend = loop
        ? x - a.side * Math.min(sideX * .65, 40 + Math.abs(a.y - b.y) * .45)
        : (x + end) / 2;
      // Separate overlapping term and designation links to the same definition.
      const offset = edge.type === "term" ? -10 : edge.type === "designation" ? 10 : 0;
      return draw(scene, "path", {
        class: "graph-edge graph-" + edge.type, "marker-end": "url(#graph-" + edge.type + ")",
        d: `M${x},${a.y} C${bend},${a.y + offset} ${bend},${b.y + offset} ${end},${b.y + offset}`,
      });
    });
    columns.forEach((groups, index) => {
      const side = index - 1;
      const y0 = -(heights[index] - 12) / 2;
      for (const { label, start, end } of groups) {
        if (side) {
          draw(scene, "path", {
            d: `M${side * (sideX + 122)} ${y0 + start + 4} v${end - start - 8}`,
            class: "graph-bracket",
          });
        }
        draw(scene, "text", {
          class: side ? "graph-group graph-ruleset" : "graph-group graph-category",
          "text-anchor": side === 0 ? "middle" : side < 0 ? "end" : "start",
          "dominant-baseline": "middle",
          x: side * (sideX + 132), y: y0 + (side ? (start + end) / 2 : start + 14),
        }, label);
      }
    });

    for (const [id, node] of nodes) {
      const { record, x, y, side } = node;
      const name = id + " · " + record.name;
      const g = draw(scene, "g", {
        class: "graph-node " + (side ? "graph-rule" : "graph-definition"),
        transform: `translate(${x},${y})`, "data-id": id,
        tabindex: id === tabId ? 0 : -1, role: "button", "aria-label": name,
      });
      node.el = g;
      draw(g, "title", {}, name);
      if (side) {
        draw(g, "rect", { x: side < 0 ? -115 : -11, y: -12, width: 126, height: 24, rx: 4 });
        draw(g, "text", { x: side * 14, y: 4, "text-anchor": side < 0 ? "end" : "start" }, id);
        draw(g, "circle", { r: 6 });
      } else {
        draw(g, "rect", { x: -definitionWidth / 2, y: -24, width: definitionWidth, height: 48, rx: 6 });
        draw(g, "text", { y: narrow ? 5 : -3, "text-anchor": "middle" }, id);
        const title = record.name.length > 28 ? record.name.slice(0, 27) + "…" : record.name;
        draw(g, "text", { class: "graph-term-name", y: 14, "text-anchor": "middle" }, title);
      }
      g.onpointerenter = () => { if (!drag) { hovered = id; highlight(); } };
      g.onpointerleave = () => { hovered = null; highlight(); };
      g.onfocus = () => {
        nodes.get(tabId).el.setAttribute("tabindex", -1);
        g.setAttribute("tabindex", 0);
        tabId = id;
        hovered = null;
        focused = id;
        const point = g.getBoundingClientRect(), view = svg.getBoundingClientRect();
        if (point.left < view.left || point.right > view.right ||
            point.top < view.top || point.bottom > view.bottom) {
          tx = svg.clientWidth / 2 - x * scale;
          ty = svg.clientHeight / 2 - y * scale;
          transform();
        }
        highlight();
      };
      g.onblur = () => { focused = null; highlight(); };
      g.onclick = () => { select(id); onSelect(id); };
      g.onkeydown = event => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          event.stopPropagation();
          const next = records.indexOf(record) + (event.key === "ArrowUp" ? -1 : 1);
          nodes.get(records[(next + records.length) % records.length].id).el.focus();
          return;
        }
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        g.onclick();
      };
    }
  }

  function highlight() {
    const id = hovered || focused || selected;
    const active = nodes.get(id);
    const nearby = new Set();
    links.forEach(({ source, target, type }, i) => {
      const enabled = visible.has(type);
      const direct = source === id || target === id;
      if (enabled && direct) nearby.add(source === id ? target : source);
      paths[i].style.display = enabled ? "" : "none";
      paths[i].classList.toggle("graph-dim", !!active && !direct);
      paths[i].classList.toggle("graph-direct", direct);
    });
    for (const [key, node] of nodes) {
      node.el.classList.toggle("graph-dim", !!active && key !== id && !nearby.has(key));
      node.el.classList.toggle("graph-active", key === id);
      node.el.classList.toggle("graph-neighbor", nearby.has(key));
    }
    hint.textContent = active
      ? `${id} · ${active.record.name} · ${nearby.size} connected record${nearby.size === 1 ? "" : "s"}`
      : "Select a record for details. Drag to pan or use the arrow keys.";
  }
  function select(id) {
    selected = id;
    hovered = null;
    highlight();
  }

  let scale, minimum, tx, ty, drag;
  function transform() {
    scene.setAttribute("transform", `translate(${tx},${ty}) scale(${scale})`);
    svg.classList.toggle("graph-compact", scale < .5);
    svg.style.setProperty("--group-size", Math.max(12, 10 / scale) + "px");
  }
  function fit() {
    const small = rules.length > 0 && svg.clientWidth < 640;
    if (small !== narrow) {
      narrow = small;
      layout();
      highlight();
    }
    tx = svg.clientWidth / 2;
    ty = svg.clientHeight / 2;
    scale = minimum = Math.min(tx * 2 / width, ty * 2 / height, 1.35) || 1;
    transform();
  }
  function zoom(factor, x = svg.clientWidth / 2, y = svg.clientHeight / 2) {
    const next = Math.min(4, Math.max(minimum, scale * factor));
    tx = x + (tx - x) * next / scale;
    ty = y + (ty - y) * next / scale;
    scale = next;
    transform();
  }
  const [minus, plus, reset] = container.querySelectorAll(".graph-zoom button");
  minus.onclick = () => zoom(1 / 1.4);
  plus.onclick = () => zoom(1.4);
  reset.onclick = fit;
  svg.onwheel = event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const bounds = svg.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * .01), event.clientX - bounds.left, event.clientY - bounds.top);
  };
  svg.onkeydown = event => {
    switch (event.key) {
      case "ArrowLeft": tx += 48; break;
      case "ArrowRight": tx -= 48; break;
      case "ArrowUp": ty += 48; break;
      case "ArrowDown": ty -= 48; break;
      case "+": case "=": zoom(1.4); break;
      case "-": zoom(1 / 1.4); break;
      case "Home": fit(); break;
      default: return;
    }
    event.preventDefault();
    transform();
  };
  svg.onpointerdown = event => {
    if (event.button || event.target.closest(".graph-node")) return;
    svg.setPointerCapture(event.pointerId);
    drag = { x: event.clientX - tx, y: event.clientY - ty };
  };
  svg.onpointermove = event => {
    if (!drag) return;
    tx = event.clientX - drag.x;
    ty = event.clientY - drag.y;
    transform();
  };
  svg.onlostpointercapture = () => { drag = null; };
  const observer = new ResizeObserver(fit);
  observer.observe(svg);
  fit();
  return { select, destroy() { observer.disconnect(); container.replaceChildren(); } };
}
