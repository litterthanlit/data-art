// Packs the hourly Varna record from Varna Weather Galaxy into public/data/inner-weather.bin.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeRecord, encodeRecord } from "../../../shared/weatherRecord.js";
import { composeDays, dateOf } from "../src/world/almanac.js";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, "../../varna-weather-galaxy/data/varna-weather-2015-2025.json");
const out = resolve(here, "../public/data/inner-weather.bin");

const { hourly } = JSON.parse(await readFile(source, "utf8"));
const buffer = encodeRecord(hourly);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, Buffer.from(buffer));

const { days } = composeDays(decodeRecord(buffer));
const tallest = days.reduce((best, day, i) => (day.height > days[best].height ? i : best), 0);
console.log(`${hourly.time.length} hours, ${days.length} days, ${(buffer.byteLength / 1024).toFixed(0)} KB`);
console.log(`tallest figure: ${dateOf(tallest).toISOString().slice(0, 10)}, ${days[tallest].height.toFixed(0)} m`);
