import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { FORMS, Ring, SEASON, YEARS, drawCells, drawSolid, makeForms } from "../site/logo.js";
import { weatherForLogo } from "./lib/logoWeather.mjs";

const at = (path) => new URL(path, import.meta.url);
const run = (ring, seconds) => {
  for (let t = 0; t < seconds; t += 1 / 60) ring.step(1 / 60);
};

test("the logo draws the temperatures in the Varna record", async () => {
  const { hourly } = JSON.parse(await readFile(at("../projects/varna-weather-galaxy/data/varna-weather-2015-2025.json"), "utf8"));
  assert.deepEqual({ YEARS, SEASON }, weatherForLogo(hourly));
});

test("every form has the same cells, so any one can become any other", () => {
  for (const [sectors, rows] of [[48, 6], [24, 3]]) {
    const forms = makeForms(sectors, rows);
    assert.deepEqual(Object.keys(forms), ["solid", ...FORMS]);
    for (const [name, cells] of Object.entries(forms)) {
      assert.equal(cells.length, sectors * rows, name);
      assert.ok(cells.flat().every(Number.isFinite), name);
      assert.doesNotMatch(drawCells(cells), /NaN|undefined/, name);
    }
  }
});

test("playing spins the ring without changing its tilt", () => {
  const ring = new Ring(24, 3);
  const tilt = ring.tilt;
  ring.play();
  run(ring, 3);
  assert.equal(ring.tilt, tilt);
  assert.ok(ring.spin > 1);
});

test("playing goes through every form in turn", () => {
  const ring = new Ring(24, 3);
  const seen = [];
  ring.play(1);
  for (let i = 0; i < 4 * 60; i++) {
    ring.step(1 / 60);
    if (seen.at(-1) !== ring.form) seen.push(ring.form);
  }
  assert.deepEqual(seen.slice(0, 4), FORMS);
});

test("letting go lifts the ring, then it rests as the solid ring", () => {
  const ring = new Ring(24, 3);
  const start = ring.path();
  ring.play();
  run(ring, 2);
  ring.release();
  let highest = 0;
  for (let i = 0; i < 5 * 60 && !ring.resting; i++) {
    ring.step(1 / 60);
    highest = Math.max(highest, ring.tilt);
  }
  assert.ok(highest > 0.7, "it opens on the way");
  assert.ok(ring.resting, "it comes to rest");
  assert.equal(ring.path(), start);
});

test("the opening run ends within five seconds", () => {
  const ring = new Ring(48, 6);
  ring.play(0.65);
  run(ring, 0.65 * FORMS.length);
  ring.release();
  run(ring, 5 - 0.65 * FORMS.length);
  assert.ok(ring.resting);
});

test("without motion, each press shows the next form and ends on the solid ring", () => {
  const ring = new Ring(24, 3);
  const seen = Array.from({ length: FORMS.length + 1 }, () => (ring.skip(), ring.form));
  assert.deepEqual(seen, [...FORMS, "solid"]);
  assert.equal(ring.spin, 0);
});

test("the home page starts with the same ring the script draws", async () => {
  const html = await readFile(at("../site/index.html"), "utf8");
  assert.equal(html.split(drawSolid()).length - 1, 2);
});
