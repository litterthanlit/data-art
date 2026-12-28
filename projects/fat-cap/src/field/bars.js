export const FLOATS = 11; // from, to, about

export function hash(i, salt = 0) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Turns one tag's points into solid bars. A slow hand leaves a wider line, and where it lingers the paint runs.
export function barsOf(line, radius, end) {
  const out = [];
  const speeds = evened(line);
  const wide = (i) => radius * (1.13 - 0.3 * speeds[i / 5]);
  let dripped = -99;
  for (let i = 0; i < line.length; i += 5) {
    const [x, y, t] = line.subarray(i, i + 3);
    const pace = speeds[i / 5];
    const more = i + 5 < line.length && !line[i + 9];
    if (more || line[i + 4]) {
      const j = more ? i + 5 : i;
      out.push(x, y, t / end, wide(i), line[j], line[j + 1], line[j + 2] / end, wide(j), pace, speeds[j / 5], 0);
    }
    const chance = hash(i, 3);
    if (pace < 0.3 && chance < 0.2 && i - dripped > 60) {
      dripped = i;
      const long = 0.06 + 0.15 * hash(i, 7);
      out.push(x, y, t / end, radius * 0.2, x, y + radius + long, t / end, radius * 0.26, pace, pace, 1);
    }
    if (chance > 0.72) {
      const turn = hash(i, 5) * Math.PI * 2;
      const away = radius * (1.7 + 1.9 * hash(i, 9) ** 2);
      const [fx, fy] = [x + Math.cos(turn) * away, y + Math.sin(turn) * away];
      const small = radius * (0.04 + 0.13 * hash(i, 2) ** 2);
      out.push(fx, fy, t / end, small, fx, fy, t / end, small, pace, pace, 2);
    }
  }
  return new Float32Array(out);
}

// Speed from 0 to 1, evened out along each stroke so that the colour changes as slowly as an arm does.
function evened(line) {
  const count = line.length / 5;
  let speeds = Float32Array.from({ length: count }, (_, i) => Math.min(1, Math.max(0, 0.5 + 0.42 * Math.log2(Math.max(0.1, line[i * 5 + 3])))));
  for (let round = 0; round < 10; round += 1)
    speeds = speeds.map((speed, i) => {
      const before = i > 0 && !line[i * 5 + 4] ? speeds[i - 1] : speed;
      const after = i + 1 < count && !line[i * 5 + 9] ? speeds[i + 1] : speed;
      return (before + speed * 2 + after) / 4;
    });
  return speeds;
}
