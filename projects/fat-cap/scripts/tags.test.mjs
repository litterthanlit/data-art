import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { describe, parseTags, ranksOf } from "../src/field/loadTags.js";
import { barsOf, FLOATS } from "../src/field/bars.js";
import { SCHEMES, schemeOf } from "../src/field/palette.js";
import { evenOut, FATTEST, lengthOf, resample } from "./tags.mjs";

const load = (name) => readFileSync(new URL(`../public/data/${name}`, import.meta.url));
const file = load("fat-cap.bin");
const meta = JSON.parse(load("fat-cap.json"));
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
const tags = parseTags(buffer, meta);

test("every tag has its points, in order of time, and starts with a stroke", () => {
  assert.equal(tags.lines.length, meta.count);
  tags.lines.forEach((line, i) => {
    assert.equal(line[4], 1, `tag ${meta.id[i]}`);
    for (let k = 5; k < line.length; k += 5) assert.ok(line[k + 2] >= line[k - 3], `tag ${meta.id[i]} runs back in time`);
  });
});

test("every tag fits its own box and no line is wider than the fattest cap", () => {
  tags.lines.forEach((line, i) => {
    for (let k = 0; k < line.length; k += 5) {
      assert.ok(line[k] > -0.01 && line[k] < meta.width[i] + 0.01, `tag ${meta.id[i]} is wider than it says`);
      assert.ok(line[k + 1] > -0.01 && line[k + 1] < 1.01, `tag ${meta.id[i]} is higher than it says`);
    }
    assert.ok(meta.radius[i] > 0 && meta.radius[i] <= FATTEST);
  });
});

test("tags climb by year, none twice, and nothing left out by eye slips in", () => {
  assert.deepEqual(meta.year, [...meta.year].sort((a, b) => a - b));
  assert.equal(new Set(meta.id).size, meta.count);
  const left = new Set(JSON.parse(readFileSync(new URL("left-out.json", import.meta.url))));
  assert.deepEqual(meta.id.filter((id) => left.has(id)), []);
});

test("points and words that disagree are refused", () => {
  assert.throws(() => parseTags(buffer, { ...meta, count: meta.count + 1 }), /disagree/);
  assert.throws(() => parseTags(new ArrayBuffer(64), meta), /no tags/);
});

test("a tag without a name says so and links to its recording", () => {
  const i = meta.by.findIndex((name) => !name);
  assert.equal(describe(tags, i).name, "Writer not named");
  assert.equal(describe(tags, i).link, `https://000000book.com/data/${meta.id[i]}`);
});

test("ranks run from 0 to 1 and the slowest and fastest get the first and last colours", () => {
  assert.deepEqual([...ranksOf([30, 10, 20])], [1, 0, 0.5]);
  assert.equal(schemeOf(0), SCHEMES[0]);
  assert.equal(schemeOf(1), SCHEMES.at(-1));
});

const wave = [Array.from({ length: 60 }, (_, i) => [i / 30, 0.5 + Math.sin(i / 8) / 2, i / 60])];
const tagOf = (strokes) => ({ strokes, width: 2, radius: 0.1, seconds: 1 });

test("resampling keeps the length of the line", () => {
  const line = resample(tagOf(wave), 80);
  assert.ok(Math.abs(lengthOf([line]) / lengthOf(wave) - 1) < 0.05);
});

test("evening out calms a shaking line and leaves its ends and its strokes alone", () => {
  const shaky = Array.from({ length: 30 }, (_, i) => [i / 30, i % 2 ? 0.02 : 0, i, 1, i === 0 || i === 15 ? 1 : 0]);
  const calm = evenOut(shaky);
  assert.ok(lengthOf([calm.slice(0, 15)]) < lengthOf([shaky.slice(0, 15)]));
  for (const i of [0, 14, 15, 29]) assert.deepEqual(calm[i], shaky[i]);
});

test("no bar joins two strokes, and the hand's time runs from 0 to 1", () => {
  const line = new Float32Array([0, 0, 0, 1, 1, 0.1, 0, 1, 1, 0, 0.9, 0, 2, 1, 1, 1, 0, 4, 1, 0]);
  const bars = barsOf(line, 0.1, 4);
  let last = 0;
  for (let i = 0; i < bars.length; i += FLOATS) {
    if (bars[i + 10] === 0) assert.ok(Math.abs(bars[i + 4] - bars[i]) < 0.2, "a bar crosses the gap");
    last = Math.max(last, bars[i + 6]);
  }
  assert.equal(last, 1);
});

test("a slow hand leaves a wider line", () => {
  const line = (speed) => Float32Array.from({ length: 50 }, (_, i) => [Math.floor(i / 5) / 10, 0, Math.floor(i / 5), speed, i < 5 ? 1 : 0][i % 5]);
  assert.ok(barsOf(line(0.4), 0.1, 9)[3] > barsOf(line(2), 0.1, 9)[3]);
});
