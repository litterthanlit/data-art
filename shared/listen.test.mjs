import assert from "node:assert/strict";
import { test } from "node:test";
import { Orbit } from "./Orbit.js";
import { listen } from "./listen.js";

function visitor() {
  const canvas = new EventTarget();
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20 });
  const points = [];
  const taps = [];
  const orbit = new Orbit();
  listen(canvas, orbit, { onPoint: (point) => points.push(point), onTap: (point) => taps.push(point) });
  const send = (type, x, y, pointerId = 1) =>
    canvas.dispatchEvent(Object.assign(new Event(type), { clientX: x + 10, clientY: y + 20, pointerId, pointerType: "mouse", button: 0 }));
  return { orbit, points, taps, send };
}

test("after a drag the pointer is where it was let go, not where it was pressed", () => {
  const { points, taps, send } = visitor();
  send("pointermove", 100, 100);
  send("pointerdown", 100, 100);
  send("pointermove", 180, 140);
  send("pointerup", 200, 150);
  assert.deepEqual(points.at(-1), { x: 200, y: 150 });
  assert.equal(taps.length, 0);
});

test("a press that barely moves is a tap", () => {
  const { taps, send } = visitor();
  send("pointerdown", 50, 60);
  send("pointermove", 52, 61);
  send("pointerup", 52, 61);
  assert.deepEqual(taps, [{ x: 52, y: 61 }]);
});

test("spreading two fingers comes closer and taps nothing", () => {
  const { orbit, taps, send } = visitor();
  const before = orbit.goal;
  send("pointerdown", 100, 100, 1);
  send("pointerdown", 140, 100, 2);
  send("pointermove", 160, 100, 2);
  assert.ok(orbit.goal < before);
  send("pointerup", 160, 100, 2);
  send("pointerup", 100, 100, 1);
  assert.equal(taps.length, 0);
});
