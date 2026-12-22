import assert from "node:assert/strict";
import { test } from "node:test";
import { Orbit } from "./Orbit.js";

const FRAME = 1 / 60;
const run = (orbit, seconds, spinning = false) => {
  for (let t = 0; t < seconds; t += FRAME) orbit.advance(FRAME, spinning);
};
const flick = (orbit) => {
  orbit.hold();
  for (let i = 0; i < 6; i += 1) orbit.drag(12, 0, FRAME);
};

test("a flick keeps turning after the hand lets go, then comes to rest", () => {
  const orbit = new Orbit();
  flick(orbit);
  orbit.release();
  const released = orbit.y;
  run(orbit, 0.5);
  const coasting = orbit.y;
  assert.ok(coasting > released + 0.1);
  run(orbit, 6);
  const rested = orbit.y;
  run(orbit, 1);
  assert.ok(Math.abs(orbit.y - rested) < 1e-4);
});

test("a drag that rests before letting go stays where it was put", () => {
  const orbit = new Orbit();
  flick(orbit);
  const put = orbit.y;
  orbit.release(0.3);
  run(orbit, 1);
  assert.equal(orbit.y, put);
});

test("reduced motion has no flick and no glide", () => {
  const orbit = new Orbit();
  orbit.instant = true;
  flick(orbit);
  const put = orbit.y;
  orbit.release();
  run(orbit, 1);
  assert.equal(orbit.y, put);
  orbit.zoomTo(40);
  orbit.advance(FRAME, false);
  assert.equal(orbit.distance, 40);
});

test("the coast covers the same angle at 30 and at 120 frames a second", () => {
  const coast = (fps) => {
    const orbit = new Orbit();
    flick(orbit);
    orbit.release();
    const from = orbit.y;
    for (let i = 0; i < 4 * fps; i += 1) orbit.advance(1 / fps, false);
    return orbit.y - from;
  };
  assert.ok(Math.abs(coast(30) / coast(120) - 1) < 0.06);
});

test("turning to an angle takes the short way round", () => {
  const orbit = new Orbit();
  orbit.y = 6;
  orbit.turnTo(0, 0.2);
  run(orbit, 4);
  assert.ok(Math.abs(orbit.y - (2 * Math.PI + 0.2)) < 0.01);
});

test("facing a point brings it in front of the viewer", () => {
  const orbit = new Orbit();
  orbit.y = 2;
  orbit.face({ x: 10, y: 0, z: -4 });
  run(orbit, 4);
  const across = 10 * Math.cos(orbit.y) + -4 * Math.sin(orbit.y);
  const toward = -10 * Math.sin(orbit.y) + -4 * Math.cos(orbit.y);
  assert.ok(Math.abs(across) < 0.1);
  assert.ok(toward > 10);
});

test("zoom stays inside its limits and tilt never turns the sculpture over", () => {
  const orbit = new Orbit({ near: 20, far: 100, home: 90, tiltLimit: 1 });
  orbit.zoomBy(50);
  run(orbit, 3);
  assert.ok(Math.abs(orbit.distance - 100) < 0.01);
  orbit.hold();
  orbit.drag(0, 5000, FRAME);
  assert.equal(orbit.x, 1);
});

test("a new frame moves a viewer at home and leaves one who zoomed", () => {
  const orbit = new Orbit({ home: 90, far: 160 });
  orbit.frame({ home: 120, far: 180 });
  assert.equal(orbit.distance, 120);
  orbit.zoomTo(50);
  orbit.frame({ home: 140, far: 200 });
  assert.equal(orbit.goal, 50);
});

test("only a real zoom or tilt offers the way back, and the way back clears it", () => {
  const orbit = new Orbit();
  run(orbit, 5, true);
  orbit.drag(200, 5, FRAME);
  assert.equal(orbit.away, false);
  orbit.zoomBy(0.6);
  assert.equal(orbit.away, true);
  orbit.reset();
  assert.equal(orbit.away, false);
  orbit.hold();
  orbit.drag(0, 200, FRAME);
  assert.equal(orbit.away, true);
});
