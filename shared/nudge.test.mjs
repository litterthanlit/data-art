import assert from "node:assert/strict";
import { test } from "node:test";
import { Nudge } from "./Nudge.js";

const start = () => {
  const nudge = new Nudge(["a", "b", "c"], { after: 15, lasts: 10 });
  nudge.enter("a");
  return nudge;
};

test("nothing is said until a visitor has had time to look", () => {
  const nudge = start();
  nudge.advance(14);
  assert.equal(nudge.next, null);
  assert.equal(nudge.speaks, false);
  nudge.advance(1);
  assert.equal(nudge.next, "b");
  assert.equal(nudge.speaks, true);
});

test("the words leave and the mark stays", () => {
  const nudge = start();
  nudge.advance(26);
  assert.equal(nudge.speaks, false);
  assert.equal(nudge.next, "b");
});

test("a view already seen is passed over, and seeing them all ends it", () => {
  const nudge = start();
  nudge.enter("c");
  nudge.advance(16);
  assert.equal(nudge.next, "b");
  nudge.enter("b");
  nudge.advance(100);
  assert.equal(nudge.next, null);
  assert.equal(nudge.speaks, false);
});
