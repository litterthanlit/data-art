// Where each tag stands: a whirl for Years, a cloud for Hands, a ball for Live.
const CLOUD = 29;
const SIZE = 5.4; // the height of a tag as wide as it is high
const WHIRL = { foot: 6, crown: 31, height: 50, middle: -2.5, turns: 11.5, layers: 1.7 };
const BALL = 25;

export function hash(i, salt = 0) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Each value's place among the others, 0 to 1.
export function ranks(values) {
  const order = values.map((value, i) => [value, i]).sort((a, b) => a[0] - b[0]);
  const out = new Float32Array(values.length);
  order.forEach(([, i], place) => (out[i] = values.length > 1 ? place / (values.length - 1) : 0));
  return out;
}

// Climbs from the first tag at the narrow foot to the latest at the wide crown, evenly along its length.
export function whirl(count) {
  const { foot, crown, height, middle, turns, layers } = WHIRL;
  const grown = crown / foot - 1;
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const along = (i + 0.5) / count;
    const u = (Math.sqrt(1 + along * ((1 + grown) ** 2 - 1)) - 1) / grown;
    const radius = foot + (crown - foot) * u + ((i % 3) - 1) * layers; // neighbours cover, not cut, each other
    const turn = u * turns * Math.PI * 2;
    out.set([Math.sin(turn) * radius, middle + (u ** 0.86 - 0.5) * height, Math.cos(turn) * radius], i * 3);
  }
  return out;
}

// Evenly spaced over a ball.
export function ball(count) {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const y = ((i + 0.5) / count) * 2 - 1;
    const around = Math.sqrt(1 - y * y);
    const turn = i * 2.399963;
    const radius = BALL + ((i % 3) - 1) * WHIRL.layers;
    out.set([Math.sin(turn) * around * radius, y * radius, Math.cos(turn) * around * radius], i * 3);
  }
  return out;
}

export const spread = (cloud) => cloud.map((value, i) => value * CLOUD * (i % 3 === 1 ? 0.82 : 1));

// Slower hands made bigger tags, and all of them cover about the same width.
export const sizeOf = (width, slowness) => (SIZE * (0.78 + 0.5 * slowness)) / Math.sqrt(width);
