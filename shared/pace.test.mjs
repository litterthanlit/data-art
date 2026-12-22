import assert from "node:assert/strict";
import { test } from "node:test";
import { Pace } from "./Pace.js";

// A machine that needs `fixed + fill * scale²` seconds a frame, shown on whole refreshes of a display.
function run(pace, frames, { hertz = 60, fixed = 0.002, fill }) {
  let sum = 0;
  let slow = 0;
  for (let i = 0; i < frames; i += 1) {
    const work = fixed + fill * pace.scale ** 2;
    const shown = Math.max(1, Math.ceil(work * hertz - 1e-6)) / hertz;
    pace.sample(shown);
    sum += pace.scale;
    slow += shown > 0.024 ? 1 : 0;
  }
  return { scale: sum / frames, slow: slow / frames };
}

test("a fast machine keeps full resolution", () => {
  const pace = new Pace();
  assert.equal(run(pace, 6000, { fill: 0.006 }).scale, 1);
});

test("a 30 Hz projector keeps full resolution", () => {
  const pace = new Pace();
  run(pace, 200, { hertz: 30, fill: 0.006 });
  assert.equal(run(pace, 6000, { hertz: 30, fill: 0.006 }).scale, 1);
});

test("a slow machine settles at a lower resolution and stays smooth", () => {
  const pace = new Pace();
  run(pace, 40000, { fill: 0.028 });
  const settled = run(pace, 20000, { fill: 0.028 });
  assert.ok(settled.slow < 0.02, `slow share ${settled.slow}`);
  assert.ok(settled.scale > 0.55 && settled.scale < 0.8, `scale ${settled.scale}`);
});

test("resolution comes back after a burst of load", () => {
  const pace = new Pace();
  run(pace, 300, { fill: 0.05 });
  assert.ok(pace.scale < 1);
  run(pace, 6000, { fill: 0.006 });
  assert.equal(pace.scale, 1);
});

test("a machine that manages three frames a second is helped within seconds", () => {
  const pace = new Pace();
  for (let i = 0; i < 20; i += 1) pace.sample(0.3);
  assert.ok(pace.scale < 1, `scale ${pace.scale}`);
});

test("one long hitch does not lower the resolution", () => {
  const pace = new Pace();
  for (let i = 0; i < 400; i += 1) pace.sample(i % 60 === 30 ? 1.2 : 1 / 60);
  assert.equal(pace.scale, 1);
});
