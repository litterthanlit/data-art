// Renders a 3x-DPI vertical geological cross-section (0–680 km) around the hovered earthquake,
// plotting neighbouring hypocenters along the local dipping slab and highlighting its aftershock family.

const DARK = {
  family: "rgba(248, 198, 128, 0.88)",
  ring: "rgba(255, 224, 168, 0.85)",
  held: "#fff5e4",
  depths: ["210, 214, 224", "224, 142, 68", "214, 72, 62", "164, 58, 126"],
};
const PAPER = {
  family: "rgba(179, 79, 23, 0.9)",
  ring: "rgba(23, 22, 15, 0.8)",
  held: "#17160f",
  depths: ["107, 116, 133", "201, 114, 44", "196, 43, 51", "122, 38, 130"],
};

export class SlabProfilePlate {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.catalog = null;
    this.index = null;
    this.colors = DARK;
  }

  setPaper(on) {
    this.colors = on ? PAPER : DARK;
    this.draw();
  }

  show(catalog, index) {
    this.catalog = catalog;
    this.index = index;
    this.draw();
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx || !this.catalog || this.index === null) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = this.canvas.clientWidth || 288;
    const height = this.canvas.clientHeight || 124;
    if (this.canvas.width !== Math.round(width * dpr) || this.canvas.height !== Math.round(height * dpr)) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    const { colors } = this;
    const glow = getComputedStyle(this.canvas).getPropertyValue("--glow");

    const { count, mantle, depths, mags, families } = this.catalog;
    const idx = this.index;
    const cx = mantle[idx * 3];
    const cy = mantle[idx * 3 + 1];
    const cz = mantle[idx * 3 + 2];
    const fam = families[idx];

    const padL = 34;
    const padR = 12;
    const padT = 12;
    const padB = 14;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;
    const maxD = 680;
    const yFor = (d) => padT + (Math.min(maxD, Math.max(0, d)) / maxD) * innerH;

    // Subtle geothermal strata horizon lines (50 km crust, 300 km upper mantle, 660 km transition zone)
    ctx.font = '10px "Geist Mono Variable", ui-monospace, monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const [km, label] of [[0, "0"], [150, "150"], [350, "350"], [660, "660"]]) {
      const y = Math.round(yFor(km)) + 0.5;
      ctx.strokeStyle = `rgb(${glow} / 0.06)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - padR, y);
      ctx.stroke();
      ctx.fillStyle = `rgb(${glow} / 0.55)`;
      ctx.fillText(label, padL - 6, y);
    }

    // Gather local slab column neighbours within 9.5 world units to plot the actual dipping slab profile.
    // Project horizontally by signed tangent distance from the hovered event.
    const radLen = Math.hypot(cx, cy, cz) || 1;
    const rx = cx / radLen;
    const ry = cy / radLen;
    const rz = cz / radLen;
    // Construct an orthogonal horizontal axis perpendicular to radial vector
    let hx = -rz;
    let hy = 0;
    let hz = rx;
    const hLen = Math.hypot(hx, hy, hz) || 1;
    hx /= hLen;
    hz /= hLen;

    const range = 9.5;
    const range2 = range * range;
    for (let i = 0; i < count; i += 1) {
      const i3 = i * 3;
      const dx = mantle[i3] - cx;
      const dy = mantle[i3 + 1] - cy;
      const dz = mantle[i3 + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const isFam = fam >= 0 && families[i] === fam;
      if (!isFam && d2 > range2) continue;

      const proj = dx * hx + dy * hy + dz * hz;
      const u = 0.5 + proj / (range * 2);
      if (u < 0 || u > 1) continue;
      const x = padL + u * innerW;
      const y = yFor(depths[i]);
      const r = isFam ? 2.1 : 1.15 + Math.max(0, mags[i] - 5.2) * 0.4;

      ctx.fillStyle = isFam ? colors.family : depthCss(colors.depths, depths[i]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Highlight exact hovered/held rupture reticle
    const hxPx = padL + innerW * 0.5;
    const hyPx = yFor(depths[idx]);
    const magR = 3.2 + Math.max(0, mags[idx] - 5.0) * 1.1;

    ctx.strokeStyle = colors.ring;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(hxPx, hyPx, magR + 2.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = colors.held;
    ctx.beginPath();
    ctx.arc(hxPx, hyPx, Math.min(3.5, magR * 0.65), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function depthCss([crust, upper, middle, deep], km) {
  const d = Math.max(0, km) / 680;
  const color = d < 0.22 ? crust : d < 0.52 ? upper : d < 0.78 ? middle : deep;
  return `rgba(${color}, 0.52)`;
}
