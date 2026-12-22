import assert from "node:assert/strict";
import { test } from "node:test";
import { eraStops, formatSpan } from "./eras.js";

const years = [...Array.from({ length: 100 }, (_, i) => -3000 + i * 40), ...Array.from({ length: 900 }, (_, i) => 1000 + i)];

test("the first stop shows every era", () => {
  let era = "unset";
  const range = eraStops(years, (value) => (era = value));
  range.set(0);
  assert.equal(era, null);
  assert.equal(range.text(0), "All eras");
});

test("the stops run from the oldest work to the newest", () => {
  const eras = [];
  const range = eraStops(years, (value) => eras.push(value));
  for (let stop = 1; stop <= range.stops; stop += 1) range.set(stop);
  assert.equal(eras[0][0], -3000);
  assert.equal(eras.at(-1)[1], 1899);
  for (let i = 1; i < eras.length; i += 1) assert.ok(eras[i][0] >= eras[i - 1][0] && eras[i][1] >= eras[i - 1][1]);
});

test("years before the common era read as BCE", () => {
  assert.equal(formatSpan([-3000, 40]), "3000 BCE – 40");
  assert.equal(formatSpan([1928, 1928]), "1928");
  assert.equal(formatSpan([-10, 0]), "10 BCE – 1 CE");
});
