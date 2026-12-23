import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { describe, parseTags } from "../src/field/loadTags.js";
import { ball, ranks, whirl } from "../src/field/layouts.js";
import { inkOf } from "../src/field/palette.js";
import { FATTEST, handOf, lengthOf, resample } from "./tags.mjs";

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

test("the whirl rises and widens, and the ball is round", () => {
  const spiral = whirl(300);
  const round = ball(300);
  const wide = (i) => Math.hypot(spiral[i * 3], spiral[i * 3 + 2]);
  assert.ok(spiral[299 * 3 + 1] > spiral[1] + 40);
  assert.ok(wide(297) > wide(0) * 3);
  for (let i = 0; i < 300; i += 3) assert.ok(Math.abs(Math.hypot(...round.subarray(i * 3, i * 3 + 3)) - Math.hypot(...round.subarray(0, 3))) < 0.01);
});

test("ranks run from 0 to 1 and every rank has an ink", () => {
  assert.deepEqual([...ranks([30, 10, 20])], [1, 0, 0.5]);
  assert.deepEqual([inkOf(0), inkOf(1)], [0, 7]);
});

const circle = [Array.from({ length: 40 }, (_, i) => [0.5 + Math.cos(i / 6) / 2, 0.5 + Math.sin(i / 6) / 2, i / 40])];
const zigzag = [Array.from({ length: 9 }, (_, i) => [i / 8, i % 2, i / 8])];
const tagOf = (strokes) => ({ strokes, width: 1, radius: 0.1, seconds: 1 });

test("a circle is a rounder hand than a zigzag, which is sharper", () => {
  const [loop, saw] = [handOf(tagOf(circle)), handOf(tagOf(zigzag))];
  assert.ok(loop.round > saw.round);
  assert.ok(saw.sharp > loop.sharp);
});

test("resampling keeps the length of the line", () => {
  const line = resample(tagOf(circle), 80).map(([x, y]) => [x, y]);
  assert.ok(Math.abs(lengthOf([line]) / lengthOf(circle) - 1) < 0.08);
});

test("each region has its own name and members, largest first", () => {
  const titles = meta.groups.map((group) => group.title);
  assert.equal(new Set(titles).size, titles.length);
  assert.deepEqual(meta.groups.map((g) => g.count), meta.groups.map((g) => g.count).sort((a, b) => b - a));
});
