const BASE = import.meta.env?.BASE_URL ?? "/";

export async function loadTags({ signal, onProgress = () => {} } = {}) {
  const [points, words] = await Promise.all(["bin", "json"].map((kind) => fetch(`${BASE}data/fat-cap.${kind}`, { signal })));
  if (!points.ok || !words.ok) throw new Error(`the tags answered ${points.status}/${words.status}`);
  const [buffer, meta] = await Promise.all([points.arrayBuffer(), words.json()]);
  onProgress(1);
  return parseTags(buffer, meta);
}

// `lines[i]` holds x, y, seconds, speed and whether a stroke starts there, five numbers a point.
export function parseTags(buffer, meta) {
  const view = new DataView(buffer);
  if (view.getUint32(0) !== 0x46434150) throw new Error("the file holds no tags");
  const count = view.getUint32(4, true);
  if (count !== meta.count) throw new Error("the points and the words disagree");
  let at = 12;
  const lines = meta.points.map((length) => {
    const line = new Float32Array(length * 5);
    for (let i = 0; i < length; i += 1, at += 8) {
      const speed = view.getInt16(at + 6, true) / 1000;
      line.set([view.getInt16(at, true) / 8000, view.getInt16(at + 2, true) / 8000, view.getInt16(at + 4, true) / 300, Math.abs(speed), speed < 0 ? 1 : 0], i * 5);
    }
    return line;
  });
  const ends = lines.map((line) => line.reduce((most, value, i) => (i % 5 === 2 ? Math.max(most, value) : most), 0.001));
  return { count, lines, ends, ranks: ranksOf(meta.pace), meta };
}

// Each value's place among the others, 0 to 1.
export function ranksOf(values) {
  const out = new Float32Array(values.length);
  values
    .map((value, i) => [value, i])
    .sort((a, b) => a[0] - b[0])
    .forEach(([, i], place) => (out[i] = values.length > 1 ? place / (values.length - 1) : 0));
  return out;
}

export function describe(tags, i) {
  const { meta } = tags;
  return {
    name: meta.by[i] || "Writer not named",
    year: meta.year[i],
    seconds: meta.seconds[i],
    strokes: meta.strokes[i],
    link: `${meta.source}/data/${meta.id[i]}`,
    code: `Tag ${meta.id[i]}`,
  };
}
