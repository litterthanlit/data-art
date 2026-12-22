// Map-style callouts that name the regions of a sculpture. Purely visual (aria-hidden): the inspector and
// the About sheet carry the same facts.
const NEAR_POINTER_PX = 140;
const PAD = 6;
const MARGIN = 8;

export class Labels {
  // Regions come largest first: { center: [x, y, z], title, detail, count }. Below `detailZoom` every label
  // shows its detail line.
  constructor(container, regions = [], { detailZoom = 70, unit = "" } = {}) {
    this.detailZoom = detailZoom;
    this.screen = { x: 0, y: 0, w: 0 };
    this.group = document.createElement("div");
    this.items = regions.map((region) => {
      const node = element("div", "island");
      const text = element("div", "island-text");
      text.append(
        element("span", "island-title", region.title),
        element("span", "island-meta", `${region.detail} · ${region.count.toLocaleString()}${unit}`)
      );
      node.append(element("span", "island-dot"), text);
      this.group.append(node);
      return { region, node, size: null, expanded: false };
    });
    container.append(this.group);
  }

  // `presence` fades the whole set. `blocked` lists the rectangles the controls already take.
  update(scene, { presence, zoom, blocked = [] }) {
    this.group.style.opacity = presence.toFixed(3);
    this.group.hidden = presence < 0.01;
    if (this.group.hidden || !this.items.length) return;

    const { width, height } = scene.viewport;
    const projected = this.items.map((item) => {
      const { x, y, w } = scene.project(...item.region.center, this.screen);
      return { item, x, y, w };
    });
    const depths = projected.filter((p) => p.w > 0.1).map((p) => p.w);
    const near = Math.min(...depths);
    const far = Math.max(...depths);
    const nearest = nearestTo(scene.pointer, projected);

    // The largest regions claim their space first. A label that would cover another one stays hidden.
    const placed = [...blocked];
    for (const { item, x, y, w } of projected) {
      const expanded = zoom < this.detailZoom || item === nearest;
      if (expanded !== item.expanded || !item.size) {
        item.expanded = expanded;
        item.node.classList.toggle("is-expanded", expanded);
        item.size = { w: item.node.offsetWidth, h: item.node.offsetHeight };
      }
      const box = { x: x - 4, y: y - item.size.h / 2, w: item.size.w, h: item.size.h };
      const inside =
        box.x >= MARGIN && box.x + box.w <= width - MARGIN && box.y >= MARGIN && box.y + box.h <= height - MARGIN;
      if (w <= 0.1 || !inside || placed.some((other) => overlaps(box, other))) {
        item.node.style.opacity = "0";
        continue;
      }
      placed.push(box);
      const depth = far > near ? (w - near) / (far - near) : 0;
      item.node.style.opacity = (1 - depth * 0.55).toFixed(3);
      item.node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  }

  dispose() {
    this.group.remove();
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function nearestTo(pointer, projected) {
  let nearest = null;
  let best = NEAR_POINTER_PX ** 2;
  if (!pointer) return nearest;
  for (const { item, x, y, w } of projected) {
    const away = (x - pointer.x) ** 2 + (y - pointer.y) ** 2;
    if (w > 0.1 && away < best) {
      best = away;
      nearest = item;
    }
  }
  return nearest;
}

function overlaps(a, b) {
  return a.x < b.x + b.w + PAD && a.x + a.w + PAD > b.x && a.y < b.y + b.h + PAD && a.y + a.h + PAD > b.y;
}
