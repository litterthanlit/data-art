import { HOURS } from "../../../../shared/weatherRecord.js";
import { LENSES } from "../scene/lenses.js";
import { RANGES } from "../weather/spiral.js";

const PAD = { left: 34, right: 14, top: 14, bottom: 20 };
const RAIN_FULL = 4; // mm in an hour that fills the plate
const { ramp, ink } = LENSES.temperature;
const DARK = { ramp, rain: "rgba(124, 200, 255, 0.5)" };
const PAPER = { ramp: ink, rain: "rgba(36, 86, 214, 0.38)" };

// One day drawn hour by hour: temperature as a line in the sculpture's own colours, rain as bars, and a
// marker for the hour being read.
export class DayPlate {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.day = null;
    this.hour = null;
    this.colors = DARK;
  }

  setPaper(on) {
    this.colors = on ? PAPER : DARK;
    this.draw();
  }

  show(record, day) {
    this.record = record;
    this.day = day;
    this.hour = null;
    this.draw();
  }

  setHour(hour) {
    this.hour = hour;
    this.draw();
  }

  draw() {
    if (this.day === null) return;
    const { canvas, context: c, record, day, colors } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    c.scale(dpr, dpr);
    const glow = getComputedStyle(canvas).getPropertyValue("--glow");

    const from = day * HOURS;
    const temperature = Array.from(record.temperature.subarray(from, from + HOURS), (t) => t / 10);
    const rain = Array.from(record.rain.subarray(from, from + HOURS), (r) => r / 10);
    const low = Math.floor(Math.min(...temperature) - 1);
    const high = Math.ceil(Math.max(...temperature) + 1);
    const inner = { w: width - PAD.left - PAD.right, h: height - PAD.top - PAD.bottom };
    const base = PAD.top + inner.h;
    const x = (hour) => PAD.left + (hour / (HOURS - 1)) * inner.w;
    const y = (t) => base - ((t - low) / (high - low)) * inner.h;

    c.font = '10px "Geist Mono Variable", ui-monospace, monospace';
    c.textBaseline = "middle";
    c.textAlign = "right";
    for (const t of [low, high]) {
      c.strokeStyle = `rgb(${glow} / 0.07)`;
      c.beginPath();
      c.moveTo(PAD.left, Math.round(y(t)) + 0.5);
      c.lineTo(width - PAD.right, Math.round(y(t)) + 0.5);
      c.stroke();
      c.fillStyle = `rgb(${glow} / 0.55)`;
      c.fillText(`${t}°`.replace("-", "−"), PAD.left - 7, y(t));
    }
    c.textAlign = "center";
    for (const hour of [0, 6, 12, 18]) c.fillText(String(hour).padStart(2, "0"), x(hour), height - 9);

    c.fillStyle = colors.rain;
    rain.forEach((mm, hour) => {
      const tall = Math.min(1, Math.sqrt(mm / RAIN_FULL)) * inner.h;
      if (tall > 0) c.fillRect(x(hour) - 2, base - tall, 4, tall);
    });

    const [coldest, warmest] = RANGES.temperature;
    const paint = c.createLinearGradient(0, y(coldest), 0, y(warmest));
    colors.ramp.forEach((color, i, { length }) => paint.addColorStop(i / (length - 1), color));
    c.strokeStyle = paint;
    c.lineWidth = 2;
    c.lineJoin = "round";
    c.beginPath();
    temperature.forEach((t, hour) => c.lineTo(x(hour), y(t)));
    c.stroke();

    if (this.hour === null) return;
    const now = Math.min(HOURS - 1, this.hour);
    const step = Math.min(HOURS - 2, Math.floor(now));
    const t = temperature[step] + (temperature[step + 1] - temperature[step]) * (now - step);
    c.fillStyle = `rgb(${glow} / 0.16)`;
    c.fillRect(x(now) - 0.5, PAD.top, 1, inner.h);
    c.fillStyle = `rgb(${glow})`;
    c.beginPath();
    c.arc(x(now), y(t), 3, 0, Math.PI * 2);
    c.fill();
  }
}
