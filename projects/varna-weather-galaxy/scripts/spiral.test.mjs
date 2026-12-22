import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { decodeRecord } from "../../../shared/weatherRecord.js";
import { dateOf, dayCentres, extremeDays, hoursOfYear, seasonPlaces, summariseDays, windThread, yearsAt } from "../src/weather/spiral.js";

const file = await readFile(new URL("../public/data/varna-weather.bin", import.meta.url));
const record = decodeRecord(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const { hourly } = JSON.parse(await readFile(new URL("../data/varna-weather-2015-2025.json", import.meta.url), "utf8"));
const thread = windThread(record);
const days = summariseDays(record);
const dayOf = (iso) => (Date.parse(iso) - Date.UTC(2015, 0, 1)) / 86400000;

test("the packed record holds every hour of the source, in order", () => {
  assert.equal(record.count, 96432);
  for (let i = 0; i < record.count; i += 1) {
    assert.ok(Math.abs(record.temperature[i] / 10 - hourly.temperature[i]) < 0.051);
    assert.ok(Math.abs(record.rain[i] / 10 - hourly.rain[i]) < 0.051);
  }
  for (const i of [0, 24, 40000, 96431]) assert.equal(dateOf(Math.floor(i / 24)).toISOString().slice(0, 10), hourly.time[i].slice(0, 10));
});

test("one year is one full turn, leap years included", () => {
  for (let year = 2015; year <= 2025; year += 1) {
    const [first, end] = hoursOfYear(year);
    assert.equal(yearsAt(first), year - 2015);
    if (end < record.count) assert.equal(yearsAt(end), year - 2014);
  }
  assert.equal(hoursOfYear(2025)[1], record.count);
});

test("the thread never breaks", () => {
  for (const points of [thread.galaxy, thread.climb]) {
    let longest = 0;
    for (let i = 3; i < record.count * 3; i += 3) {
      longest = Math.max(longest, Math.hypot(points[i] - points[i - 3], points[i + 1] - points[i - 2], points[i + 2] - points[i - 1]));
    }
    assert.ok(longest < 3, `longest step ${longest}`);
  }
});

test("winter lies on one side of the galaxy and summer on the other", () => {
  const centres = dayCentres(thread.galaxy, days.length);
  for (let year = 2015; year <= 2025; year += 1) {
    assert.ok(centres[dayOf(`${year}-01-15`) * 3] < -8);
    assert.ok(centres[dayOf(`${year}-07-15`) * 3] > 8);
  }
});

test("a warm afternoon lies further out than the night before it", () => {
  const radius = (hour) => Math.hypot(thread.galaxy[hour * 3], thread.galaxy[hour * 3 + 2]);
  const clear = days.findIndex((d, i) => i > 200 && d.rain === 0 && d.high - d.low > 13);
  assert.ok(radius(clear * 24 + 14) > radius(clear * 24 + 4) + 0.8);
});

test("a storm drags the thread down and settled air lifts it", () => {
  const centres = dayCentres(thread.galaxy, days.length);
  const by = (score) => days.reduce((best, d, i) => (score(d) > score(days[best]) ? i : best), 0);
  assert.ok(centres[by((d) => -d.pressure) * 3 + 1] < -2);
  assert.ok(centres[by((d) => d.pressure) * 3 + 1] > 2);
});

test("the extremes are the record's own", () => {
  const [hottest, coldest, windiest] = extremeDays(days);
  assert.equal(days[hottest.day].high, Math.max(...hourly.temperature));
  assert.equal(days[coldest.day].low, Math.min(...hourly.temperature));
  assert.equal(days[windiest.day].wind, Math.max(...hourly.windSpeed));
});

test("the seasons share out every hour", () => {
  assert.equal(seasonPlaces(record).reduce((total, s) => total + s.count, 0), record.count);
});
