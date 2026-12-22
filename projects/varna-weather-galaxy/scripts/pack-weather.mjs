// Packs data/varna-weather-2015-2025.json into the file the page loads, public/data/varna-weather.bin.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { encodeRecord } from "../../../shared/weatherRecord.js";

const at = (path) => new URL(path, import.meta.url);
const { hourly } = JSON.parse(await readFile(at("../data/varna-weather-2015-2025.json"), "utf8"));
const buffer = encodeRecord(hourly);
await mkdir(at("../public/data/"), { recursive: true });
await writeFile(at("../public/data/varna-weather.bin"), Buffer.from(buffer));
console.log(`${hourly.time.length.toLocaleString()} hours, ${(buffer.byteLength / 1024).toFixed(0)} KB`);
