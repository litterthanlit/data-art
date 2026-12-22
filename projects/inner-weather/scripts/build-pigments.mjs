// Cuts one square of pigment from each painting into public/pigments/<slug>.webp.
// The originals come from litt.design and are cached in scripts/cache/. sharp is needed only
// here, so it is not a dependency of the piece: npm install --no-save sharp
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { PIGMENTS } from "../src/world/pigments.js";

const ORIGINALS = "https://www.litt.design/art/works/";
const SIZE = 1024;
const here = dirname(fileURLToPath(import.meta.url));
const cache = join(here, "cache");
const out = resolve(here, "../public/pigments");

await mkdir(cache, { recursive: true });
await mkdir(out, { recursive: true });

for (const { slug, file, crop } of PIGMENTS) {
  const image = sharp(await original(file));
  const { width, height } = await image.metadata();
  const short = Math.min(width, height);
  const side = Math.floor(short * crop[2]);
  const left = Math.min(width - side, Math.floor(short * crop[0]));
  const top = Math.min(height - side, Math.floor(short * crop[1]));
  const { size } = await image
    .extract({ left, top, width: side, height: side })
    .resize(SIZE, SIZE, { kernel: "lanczos3" })
    .webp({ quality: 78 })
    .toFile(join(out, `${slug}.webp`));
  console.log(`${slug}  ${side}px → ${SIZE}px  ${(size / 1024).toFixed(0)} KB`);
}

async function original(file) {
  const path = join(cache, file);
  if (existsSync(path)) return readFile(path);
  const response = await fetch(ORIGINALS + file);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(path, bytes);
  return bytes;
}
