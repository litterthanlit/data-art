// Reads one recording from #000000book: a hand's strokes as points of [x, y, seconds].
const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const number = (value, otherwise = 0) => (Number.isFinite(Number.parseFloat(value)) ? Number.parseFloat(value) : otherwise);
const APPS = new Set(["fattag", "dusttag", "testuser", "anon", "anonymous", "unknown"]);

export const FATTEST = 0.145; // the widest a stroke gets, as a share of the tag's height, from its centre line
const COVER = 0.62; // paint a tag may put down, as a share of the box around it, before its letters close up

// Null for a recording with too little in it. The tag comes back upright, 1 high and `width` wide, y down.
export function readTag(record) {
  const gml = record.gml?.gml ?? record.gml;
  const tag = list(gml?.tag)[0];
  if (!tag) return null;
  const environment = tag.environment ?? tag.header?.environment ?? {};
  const screen = environment.screenBounds ?? {};
  const [across, down] = [number(screen.x, 1) || 1, number(screen.y, 1) || 1];
  const turned = Math.abs(number(environment.up?.x)) > 0.5; // held sideways, and drawn upside down

  let strokes = list(list(tag.drawing)[0]?.stroke)
    .map((stroke) => list(stroke?.pt).map((p) => [number(p.x), number(p.y), number(p.time ?? p.t)]))
    .filter((stroke) => stroke.length > 1);
  const count = strokes.reduce((sum, stroke) => sum + stroke.length, 0);
  if (count < 40) return null;

  const reach = strokes.flat().reduce((most, [x, y]) => Math.max(most, x, y), 0);
  const shape = across / down;
  let aspect = reach <= 1.5 && shape > 0.2 && shape < 5 ? shape : 1;
  if (turned && reach <= 1.5) {
    aspect = Math.min(1 / 0.6, Math.max(shape, 1 / shape)); // its long side now lies across
    strokes = strokes.map((stroke) => stroke.map(([x, y, t]) => [1 - y, x, t]));
  }
  const flat = strokes.flat();
  const [left, right] = extent(flat, (p) => p[0] * aspect);
  const [top, bottom] = extent(flat, (p) => p[1]);
  const [begin, end] = extent(flat, (p) => p[2]);
  const height = bottom - top;
  if (!(height > 0) || !(right > left)) return null;
  strokes = strokes.map((stroke) =>
    stroke.map(([x, y, t]) => {
      const u = (x * aspect - left) / height;
      const v = (y - top) / height;
      return turned ? [(right - left) / height - u, 1 - v, t - begin] : [u, v, t - begin];
    })
  );

  const name = String(record.author ?? record.gml_username ?? "").trim();
  const width = (right - left) / height;
  const seconds = end - begin;
  return {
    id: record.id,
    by: APPS.has(name.toLowerCase()) || /^anon-/i.test(name) ? "" : name,
    app: String(record.gml_username ?? ""),
    turned,
    year: Number(String(record.created_at).slice(0, 4)),
    width,
    seconds: seconds >= 0.8 && seconds <= 90 ? seconds : 0, // the rest are clocks that never ran or never stopped
    strokes,
    radius: Math.min(FATTEST, (COVER * 1.7 * width) / (2 * lengthOf(strokes))),
  };
}

export function lengthOf(strokes) {
  let length = 0;
  for (const s of strokes) for (let i = 1; i < s.length; i += 1) length += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
  return length;
}

// The same strokes as `budget` or so evenly spaced points of [x, y, seconds, speed, starts]. Speed is
// relative to the hand's own median.
export function resample(tag, budget) {
  const gap = lengthOf(tag.strokes) / budget;
  const speeds = [];
  for (const s of tag.strokes)
    for (let i = 1; i < s.length; i += 1) {
      const t = s[i][2] - s[i - 1][2];
      const l = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      if (t > 0 && l > 0) speeds.push(l / t);
    }
  speeds.sort((a, b) => a - b);
  const median = tag.seconds ? speeds[speeds.length >> 1] || 1 : 0;
  const out = [];
  let run = 0;
  for (const s of tag.strokes) {
    let since = 0;
    let speed = 1;
    out.push([...s[0], 1, 1]);
    if (!median) out.at(-1)[2] = run;
    for (let i = 1; i < s.length; i += 1) {
      const [ax, ay, at] = s[i - 1];
      const [bx, by, bt] = s[i];
      const l = Math.hypot(bx - ax, by - ay);
      if (median && bt > at) speed += (Math.min(4, Math.max(0.12, l / (bt - at) / median)) - speed) * 0.35;
      for (let d = gap - since; d < l; d += gap) {
        const f = d / l;
        run += gap;
        out.push([ax + (bx - ax) * f, ay + (by - ay) * f, median ? at + (bt - at) * f : run, speed, 0]);
      }
      since = (since + l) % gap;
    }
    const last = s.at(-1);
    run += since;
    out.push([last[0], last[1], median ? last[2] : run, speed, 0]);
  }
  return out;
}

// How a hand moves, whatever word it writes: the directions it favours, how round it turns, how often it lifts.
export function handOf(tag) {
  const points = resample(tag, 160);
  const directions = new Array(8).fill(0);
  let turning = 0;
  let corners = 0;
  let steps = 0;
  let before = null;
  const speeds = [];
  for (let i = 1; i < points.length; i += 1) {
    if (points[i][4]) {
      before = null;
      continue;
    }
    const angle = Math.atan2(points[i][1] - points[i - 1][1], points[i][0] - points[i - 1][0]);
    directions[Math.floor((((angle / Math.PI) * 4 + 8.5) % 8))] += 1;
    if (before !== null) {
      const turn = Math.abs(Math.atan2(Math.sin(angle - before), Math.cos(angle - before)));
      if (turn < 0.6) turning += turn;
      if (turn > 0.9) corners += 1;
    }
    speeds.push(points[i][3]);
    before = angle;
    steps += 1;
  }
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  return {
    directions: directions.map((n) => n / steps),
    round: turning / steps,
    sharp: corners / steps,
    lifts: Math.log(tag.strokes.length),
    wide: Math.log(tag.width),
    crowded: Math.log(lengthOf(tag.strokes) / tag.width),
    uneven: Math.sqrt(speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length),
    pace: Math.log(lengthOf(tag.strokes) / (tag.seconds || 8)),
  };
}

function extent(items, of) {
  let least = Infinity;
  let most = -Infinity;
  for (const item of items) {
    const value = of(item);
    if (value < least) least = value;
    if (value > most) most = value;
  }
  return [least, most];
}
