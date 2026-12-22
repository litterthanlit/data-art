import { GRAINS, powderOf } from "../score/powder.js";
import { formatNote } from "./readouts.js";

const SPRINKLE = 1100; // milliseconds the powder takes to fall into place
const IVORY = [255, 240, 214];
const RISE = 0.25; // of the picture, from its middle to the highest note
const LEFT = 54; // pixels, clear of the note names
const RIGHT = 24;

// The recalled score in close-up: the same powder the sculpture draws it with, sprinkled onto the card
// between the names of its lowest and highest notes.
export class Portrait {
  constructor(canvas, guides) {
    this.canvas = canvas;
    this.guides = guides; // lowest, highest
    this.context = canvas.getContext("2d");
    this.calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.work = null;
    this.playhead = -1;
    this.request = 0;
    this.step = (now) => {
      this.request = 0;
      this.draw(now);
    };
  }

  show(archive, work) {
    if (work === this.work) return;
    this.work = work;
    this.powder = powderOf(archive, work);
    this.colors = colorsOf(archive, work, this.powder);
    const { range } = this.powder;
    range.forEach(({ note, height }, i) => {
      this.guides[i].textContent = formatNote(note);
      this.guides[i].style.top = `${(0.5 - height * RISE) * 100}%`;
    });
    const [low, high] = range.map(({ note }) => formatNote(note));
    this.canvas.setAttribute("aria-label", `The tune, moving between ${low} and ${high}`);
    this.began = this.calm.matches ? -Infinity : performance.now();
    this.draw(performance.now());
  }

  setPlayhead(value) {
    this.playhead = value;
    this.redraw();
  }

  redraw() {
    if (this.work !== null && !this.request) this.request = window.requestAnimationFrame(this.step);
  }

  draw(now) {
    const { canvas, context, colors, playhead } = this;
    const { spots, drifts } = this.powder;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * scale);
    const height = Math.round(canvas.clientHeight * scale);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    if (this.image?.width !== width || this.image.height !== height) this.image = context.createImageData(width, height);
    const { data } = this.image;
    data.fill(0);

    const left = LEFT * scale;
    const length = width - left - RIGHT * scale;
    const rise = height * RISE;
    const time = (now - this.began) / SPRINKLE;
    for (let i = GRAINS - 1; i >= 0; i -= 1) {
      const [along, level, leads] = [spots[i * 3], spots[i * 3 + 1], spots[i * 3 + 2]];
      const [up, front, size, die] = [drifts[i * 4], drifts[i * 4 + 1], drifts[i * 4 + 2], drifts[i * 4 + 3]];
      const fallen = ease(time * 1.7 - along * 0.6 - size * 0.1);
      if (fallen === 0) continue;
      const beat = playhead < 0 ? 0 : Math.exp(-((along - playhead) ** 2) * 700);
      const spread = Math.min(length * 0.105, height * 0.25) * (leads ? 1 : 0.67) * (1 - 0.7 * (along * 2 - 1) ** 4) * (1 + beat * 1.5);
      const x = left + along * length + front * spread * 0.5;
      const y = height / 2 - level * rise - up * spread - (1 - fallen) * height * (0.1 + die * 0.5);
      const radius = (leads ? 0.52 : 0.44) * Math.exp((size - 0.5) * 1.5) * (1 + beat * 0.6) * scale;
      const lit = Math.min(1, beat);
      splat(data, width, height, x, y, radius, fallen, colors, i * 3, lit);
    }
    context.putImageData(this.image, 0, 0);
    if (time < 1.1) this.redraw();
  }
}

// Each grain has the colour of the harmony where it lies, palest at the heart of the top line.
function colorsOf({ colors, segments }, work, { spots, drifts }) {
  const from = work * segments * 3;
  const out = new Uint8ClampedArray(GRAINS * 3);
  for (let i = 0; i < GRAINS; i += 1) {
    const leads = spots[i * 3 + 2];
    const up = drifts[i * 4];
    const at = Math.min(segments - 1, Math.max(0, spots[i * 3] * segments - 0.5));
    const part = Math.min(segments - 2, Math.floor(at));
    const heart = leads * Math.exp(-up * up * 900);
    const light = (leads ? 1.04 : 0.7) * (1 + up * 1.2) * Math.exp((drifts[i * 4 + 3] - 0.5) * 0.6);
    for (let k = 0; k < 3; k += 1) {
      const a = colors[from + part * 3 + k];
      const color = a + (colors[from + part * 3 + 3 + k] - a) * (at - part);
      out[i * 3 + k] = (color + (IVORY[k] - color) * heart * 0.42) * light;
    }
  }
  return out;
}

// One round grain with a soft rim, laid over what is there.
function splat(data, width, height, x, y, radius, strength, colors, c, lit) {
  const reach = radius + 0.5;
  const faint = Math.min(1, radius * radius * 2.4) * strength;
  for (let py = Math.max(0, Math.ceil(y - reach)); py <= Math.min(height - 1, y + reach); py += 1) {
    for (let px = Math.max(0, Math.ceil(x - reach)); px <= Math.min(width - 1, x + reach); px += 1) {
      const cover = Math.min(1, reach - Math.hypot(px - x, py - y)) * faint;
      if (cover <= 0) continue;
      const to = (py * width + px) * 4;
      const under = data[to + 3] / 255;
      const alpha = cover + under * (1 - cover);
      const share = cover / alpha;
      for (let k = 0; k < 3; k += 1) {
        const color = colors[c + k] + (IVORY[k] - colors[c + k]) * lit;
        data[to + k] += (color - data[to + k]) * share;
      }
      data[to + 3] = alpha * 255;
    }
  }
}

function ease(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
