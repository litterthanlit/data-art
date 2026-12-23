// Chooses the tags, places them and writes public/data/fat-cap.{bin,json}. Recordings are fetched once from
// #000000book and kept in scripts/cache/. Its terms: "Everything is public and free to use".
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UMAP } from "umap-js";
import { groupsOf } from "./groups.mjs";
import { handOf, lengthOf, readTag, resample } from "./tags.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, "cache");
const OUT = join(HERE, "..", "public", "data");
const SOURCE = "https://000000book.com";
const YEARS = Array.from({ length: 18 }, (_, i) => 2009 + i);
const PER_YEAR = 36;
// Older recordings hold fewer that fit, so more of them are read.
const PAGES = (year) => (year >= 2010 && year <= 2014 ? [1, 3, 6, 9, 12] : [1]);
// Read by eye and left out: insults, slogans, doodles and tests, so that the piece stays about lettering.
const LEFT_OUT = new Set(JSON.parse(await readFile(join(HERE, "left-out.json"), "utf8")));

async function page(year, number) {
  const file = join(CACHE, `${year}-${number}.json`);
  if (!existsSync(file)) {
    const response = await fetch(`${SOURCE}/data.json?year=${year}&per_page=100&page=${number}`);
    if (!response.ok) throw new Error(`${SOURCE} answered ${response.status} for ${year}, page ${number}`);
    await writeFile(file, await response.text());
  }
  return JSON.parse(await readFile(file, "utf8"));
}

// Writers often record the same tag again and again. One of each run is enough.
function isRepeat(tag, kept) {
  return kept.some(
    (other) =>
      Math.abs(other.id - tag.id) < 40 &&
      Math.abs(other.width / tag.width - 1) < 0.14 &&
      Math.abs(lengthOf(other.strokes) / lengthOf(tag.strokes) - 1) < 0.14 &&
      Math.abs(other.strokes.length - tag.strokes.length) < 3
  );
}

function suits(tag) {
  if (tag.app === "TestUser" || (tag.turned && tag.app === "dustTag")) return false; // that app kept no way up
  const length = lengthOf(tag.strokes);
  return tag.width > 1.05 && tag.width < 3.4 && tag.radius > 0.05 && length / tag.width > 3.6 && length > 5.5;
}

function seeded(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

await mkdir(CACHE, { recursive: true });
await mkdir(OUT, { recursive: true });
const tags = [];
for (const year of YEARS) {
  const found = [];
  for (const number of PAGES(year)) {
    for (const record of await page(year, number)) {
      if (LEFT_OUT.has(record.id)) continue;
      const tag = readTag(record);
      if (tag && suits(tag) && !isRepeat(tag, found)) found.push(tag);
    }
  }
  // Known writers first, then evenly through what the year has.
  const named = found.filter((tag) => tag.by);
  const others = found.filter((tag) => !tag.by);
  const want = Math.max(0, PER_YEAR - named.length);
  const step = Math.max(1, others.length / want);
  const chosen = [...named, ...Array.from({ length: Math.min(want, others.length) }, (_, i) => others[Math.floor(i * step)])];
  tags.push(...chosen.sort((a, b) => a.id - b.id));
  console.log(year, `${found.length} fit, ${chosen.length} chosen`);
}

// Every measure of the hand counts the same, and its directions together count for three.
const hands = tags.map(handOf);
const single = ["round", "sharp", "lifts", "wide", "crowded", "uneven", "pace"];
const columns = [
  ...single.map((key) => [hands.map((hand) => hand[key]), key === "round" || key === "sharp" ? 1.5 : 1]),
  ...hands[0].directions.map((_, i) => [hands.map((hand) => hand.directions[i]), 0.65]),
].map(([values, weight]) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const spread = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) || 1;
  return values.map((value) => (Math.max(-2.5, Math.min(2.5, (value - mean) / spread))) * weight);
});
const features = tags.map((_, i) => columns.map((column) => column[i]));
const cloud = new UMAP({ nComponents: 3, nNeighbors: 14, minDist: 0.45, spread: 1.4, random: seeded(7) }).fit(features);
for (const axis of [0, 1, 2]) {
  const sorted = cloud.map((p) => p[axis]).sort((a, b) => a - b);
  const [low, high] = [sorted[Math.floor(sorted.length * 0.02)], sorted[Math.floor(sorted.length * 0.98)]];
  for (const p of cloud) p[axis] = Math.max(-1.12, Math.min(1.12, ((p[axis] - low) / (high - low)) * 2 - 1));
}

const lines = tags.map((tag) => resample(tag, Math.round(Math.min(120, Math.max(48, lengthOf(tag.strokes) * 3.6)))));
const points = lines.reduce((sum, line) => sum + line.length, 0);
const buffer = Buffer.alloc(12 + tags.length * 12 + points * 8);
buffer.write("FCAP", 0, "ascii");
buffer.writeUInt32LE(tags.length, 4);
buffer.writeUInt32LE(points, 8);
let at = 12;
for (const p of cloud) for (const value of p) at = buffer.writeFloatLE(value, at);
for (const line of lines)
  for (const [x, y, t, speed, starts] of line) {
    at = buffer.writeInt16LE(Math.round(x * 8000), at);
    at = buffer.writeInt16LE(Math.round(y * 8000), at);
    at = buffer.writeInt16LE(Math.round(t * 300), at);
    at = buffer.writeInt16LE(Math.round(speed * 1000) * (starts ? -1 : 1), at);
  }
const round = (value, places) => Number(value.toFixed(places));
const meta = {
  count: tags.length,
  years: [YEARS[0], YEARS.at(-1)],
  source: SOURCE,
  id: tags.map((tag) => tag.id),
  by: tags.map((tag) => tag.by),
  year: tags.map((tag) => tag.year),
  width: tags.map((tag) => round(tag.width, 4)),
  radius: tags.map((tag) => round(tag.radius, 4)),
  seconds: tags.map((tag) => round(tag.seconds, 1)),
  strokes: tags.map((tag) => tag.strokes.length),
  pace: hands.map((hand) => round(hand.pace, 3)),
  points: lines.map((line) => line.length),
  groups: groupsOf(cloud, hands, seeded(3)),
};
await writeFile(join(OUT, "fat-cap.bin"), buffer);
await writeFile(join(OUT, "fat-cap.json"), JSON.stringify(meta));
console.log(`${tags.length} tags, ${points} points, ${Math.round(buffer.length / 1024)} KB`, meta.groups.map((g) => `${g.title} ${g.count}`));
