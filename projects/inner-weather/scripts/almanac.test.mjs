import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { decodeRecord, encodeRecord } from "../../../shared/weatherRecord.js";
import * as almanac from "../src/world/almanac.js";

const file = await readFile(new URL("../public/data/inner-weather.bin", import.meta.url));
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
const record = decodeRecord(buffer);
const { days, path } = almanac.composeDays(record);

function steady(speed, from) {
  const fill = (value) => Array(24).fill(value);
  return decodeRecord(
    encodeRecord({
      temperature: fill(-3.4),
      pressure: fill(1012.5),
      windSpeed: fill(speed),
      windDirection: fill(from),
      humidity: fill(80),
      rain: fill(0.3),
    }),
  );
}

test("the packed record keeps the source values", async () => {
  const url = new URL("../../varna-weather-galaxy/data/varna-weather-2015-2025.json", import.meta.url);
  const { hourly } = JSON.parse(await readFile(url, "utf8"));
  assert.equal(record.count, hourly.time.length);
  for (let i = 0; i < record.count; i += 1) {
    assert.ok(Math.abs(record.temperature[i] / 10 - hourly.temperature[i]) < 0.051);
    assert.ok(Math.abs(record.pressure[i] / 10 - hourly.pressure[i]) < 0.051);
    assert.ok(Math.abs(record.windSpeed[i] / 10 - hourly.windSpeed[i]) < 0.051);
    assert.equal(record.windFrom[i], Math.round(hourly.windDirection[i]));
    assert.ok(Math.abs(record.rain[i] / 10 - hourly.rain[i]) < 0.051);
  }
});

test("a truncated record is refused", () => {
  assert.throws(() => decodeRecord(buffer.slice(0, -10)), /damaged/);
});

test("every day can be found again from its place", () => {
  for (let day = 0; day < days.length; day += 1) {
    const { x, z } = almanac.placeOf(day);
    assert.equal(almanac.dayAt(x, z), day);
  }
});

test("walking outward keeps the date and changes the year, across leap years too", () => {
  const last = almanac.dayIndexOf(almanac.FIRST_YEAR + almanac.YEARS - 1, 1, 1);
  for (let day = 0; day < last; day += 1) {
    const here = almanac.placeOf(day);
    const step = (here.radius + almanac.YEAR_GAP) / here.radius;
    const from = almanac.dateOf(day);
    const to = almanac.dateOf(almanac.dayAt(here.x * step, here.z * step));
    assert.equal(to.getUTCFullYear(), from.getUTCFullYear() + 1);
    if (from.getUTCMonth() === 1 && from.getUTCDate() === 29) continue;
    assert.equal(to.toISOString().slice(5, 10), from.toISOString().slice(5, 10));
  }
});

test("a north wind carries the day south, in a straight line", () => {
  const { path: spine, days: [day] } = almanac.composeDays(steady(20, 0));
  const last = 23 * 4;
  assert.ok(Math.abs(spine[last]) < 1e-3);
  assert.ok(spine[last + 2] > 10);
  assert.equal(spine[last + 3], 0);
  assert.ok(Math.abs(Math.hypot(day.netX, day.netZ) - day.run) < 1e-6);
});

test("the November 2023 storm is the tallest figure in the world", () => {
  const tallest = days.indexOf(days.reduce((a, b) => (b.height > a.height ? b : a)));
  assert.equal(almanac.dateOf(tallest).toISOString().slice(0, 10), "2023-11-19");
});

test("every spine starts under the water and stays finite", () => {
  assert.ok(path.every(Number.isFinite));
  for (let day = 0; day < days.length; day += 1) assert.ok(path[day * 96 + 1] < 0);
});

test("the days around a place are exactly those within range", () => {
  for (const day of [0, 364, 1700, days.length - 1]) {
    const { x, z } = days[day];
    const found = almanac.daysAround(days, x, z, 150).map((entry) => entry.day);
    const expected = days.flatMap((d, i) => (Math.hypot(d.x - x, d.z - z) <= 150 ? [i] : []));
    assert.equal(new Set(found).size, found.length);
    for (const i of expected) assert.ok(found.includes(i), `day ${i} is missing around ${day}`);
    assert.equal(found[0], day);
  }
});

test("the sun is high at midsummer noon, low at midwinter noon and down at midnight", () => {
  const degrees = (dayOfYear, clock) => (Math.asin(almanac.sunDirection(dayOfYear, clock).y) * 180) / Math.PI;
  assert.ok(Math.abs(degrees(172, 13.15) - 70.2) < 1);
  assert.ok(Math.abs(degrees(355, 13.15) - 23.3) < 1);
  assert.ok(degrees(172, 1) < 0);
  assert.ok(almanac.sunDirection(80, 8).x > 0, "the morning sun is in the east");
});
