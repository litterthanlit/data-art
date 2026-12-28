// Chooses the tags and writes public/data/fat-cap.{bin,json}. Recordings are fetched once from
// #000000book and kept in scripts/cache/. Its terms: "Everything is public and free to use".
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evenOut, lengthOf, readTag, resample } from "./tags.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, "cache");
const OUT = join(HERE, "..", "public", "data");
const SOURCE = "https://000000book.com";
const YEARS = Array.from({ length: 18 }, (_, i) => 2009 + i);
const PER_YEAR = 12;
const LEAST = 0.088; // thinner lines than this cannot carry solid letters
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
  return tag.width > 1.05 && tag.width < 3.4 && tag.radius >= LEAST && tag.seconds > 0 && length / tag.width > 3.6 && length > 5.5;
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

const lines = tags.map((tag) => evenOut(resample(tag, Math.round(Math.min(560, lengthOf(tag.strokes) * 34)))));
const points = lines.reduce((sum, line) => sum + line.length, 0);
const buffer = Buffer.alloc(12 + points * 8);
buffer.write("FCAP", 0, "ascii");
buffer.writeUInt32LE(tags.length, 4);
buffer.writeUInt32LE(points, 8);
let at = 12;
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
  pace: tags.map((tag) => round(lengthOf(tag.strokes) / tag.seconds, 3)),
  points: lines.map((line) => line.length),
};
await writeFile(join(OUT, "fat-cap.bin"), buffer);
await writeFile(join(OUT, "fat-cap.json"), JSON.stringify(meta));
console.log(`${tags.length} tags, ${points} points, ${Math.round(buffer.length / 1024)} KB`);
