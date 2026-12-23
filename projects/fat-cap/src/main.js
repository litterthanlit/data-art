import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { Frame } from "../../../shared/Frame.js";
import { Paper } from "../../../shared/Paper.js";
import { States } from "../../../shared/States.js";
import "./styles.css";
import { Can } from "./audio/Can.js";
import { describe, loadTags } from "./field/loadTags.js";
import { TagScene } from "./scene/TagScene.js";

const SLUG = "fat-cap";
const OPENING = 69799; // a fat, tangled one to meet first
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const byId = (id) => document.getElementById(id);
const state = { paused: false, mode: "piece", sound: false };

let parts = [];
let cleanupControls = () => {};
let bootRun = 0;
let bootController = null;

async function boot() {
  const runId = ++bootRun;
  bootController = new AbortController();
  const { signal } = bootController;
  const tags = await loadTags({ signal, onProgress: showProgress });
  if (signal.aborted || runId !== bootRun) return;
  tearDown();

  const can = new Can();
  let states = null;
  const scene = new TagScene({
    stage: byId("stage"),
    onPhase: (phase, info) => {
      state.mode = phase;
      states.show(phase);
      const [name, description] = info.label.split(" — ");
      byId("phase-name").textContent = name;
      byId("phase").textContent = description;
    },
    onFrame: () => states.tick(),
    onTag: (index) => showTag(tags, index),
    onWrite: (index, at) => {
      const speed = at < 1 && !state.paused ? speedAt(tags, index, at) : 0;
      if (speed) can.spray(speed);
      else can.quiet();
    },
  });
  states = new States({
    choose: (name) => scene.setMode(name),
    isBusy: () => state.paused || frame.aboutOpen || frame.quiet,
  });
  const frame = new Frame({
    name: SLUG,
    still: () => scene.still(),
    setHoverable: () => {},
    onQuiet: (on) => {
      scene.setDrifting(on);
      scene.setInset(frame.inset);
    },
  });
  scene.setInset(frame.inset);
  scene.setReducedMotion(reducedMotionQuery.matches);
  byId("tag").max = tags.count - 1;
  scene.load(tags, Math.max(0, tags.meta.id.indexOf(OPENING)));
  const paper = new Paper((sheet) => scene.setPaper(sheet));
  parts = [scene, frame, states, can, paper];
  scene.setMode(state.mode);
  scene.setPaused(state.paused);
  cleanupControls = wireControls({ scene, frame, states, can, paper });
  scene.start();

  byId("about-catalog").textContent = `${tags.count} tags chosen from about 76,000 recordings, ${tags.meta.years.join(" to ")}`;
  byId("about-source").href = tags.meta.source;
  window.requestAnimationFrame(() => byId("loader").classList.add("is-done"));
}

function showProgress(fraction) {
  byId("loader").classList.remove("is-indeterminate");
  byId("loader-fill").style.transform = `scaleX(${fraction})`;
  byId("loader-pct").textContent = `${Math.round(fraction * 100)}%`;
}

function showTag(tags, index) {
  const tag = describe(tags, index);
  byId("tag-by").textContent = tag.name;
  byId("tag-year").textContent = tag.year;
  byId("tag-seconds").textContent = `${tag.seconds} s`;
  byId("tag-strokes").textContent = tag.strokes;
  byId("tag-label").textContent = `Tag ${index + 1} of ${tags.count}`;
  byId("tag").value = index;
  byId("tag").setAttribute("aria-valuetext", `${tag.name}, ${tag.year}`);
  byId("tag-link").href = tag.link;
  byId("tag-link").textContent = `Recording ${tags.meta.id[index]} ↗`;
}

// How fast the hand moved at this moment of its writing, or 0 while the can is off the wall.
function speedAt(tags, index, at) {
  const line = tags.lines[index];
  const now = at * tags.ends[index];
  let i = 0;
  while (i + 5 < line.length && line[i + 7] <= now) i += 5;
  const lifted = i + 5 < line.length && line[i + 9] === 1 && now - line[i + 2] > 0.04;
  return lifted ? 0 : line[i + 3];
}

function wireControls({ scene, frame, states, can, paper }) {
  const listeners = new AbortController();
  const on = (target, type, handler) => target.addEventListener(type, handler, { signal: listeners.signal });

  const pause = (value) => {
    state.paused = value;
    scene.setPaused(value);
    byId("pause").setAttribute("aria-label", value ? "Resume" : "Pause");
    byId("pause").setAttribute("aria-pressed", String(value));
  };
  const sound = (value) => {
    state.sound = value;
    byId("sound").checked = value;
    can.setEnabled(value);
  };
  const reset = () => {
    scene.orbit.reset();
    scene.turnToFace(state.mode);
  };
  const actions = {
    " ": () => pause(!state.paused),
    r: reset,
    n: () => scene.recall(),
    ArrowLeft: () => scene.orbit.nudge(0, -0.12),
    ArrowRight: () => scene.orbit.nudge(0, 0.12),
    ArrowUp: () => scene.orbit.nudge(-0.1, 0),
    ArrowDown: () => scene.orbit.nudge(0.1, 0),
    "+": () => scene.orbit.zoomBy(0.88),
    "=": () => scene.orbit.zoomBy(0.88),
    "-": () => scene.orbit.zoomBy(1.14),
    b: () => paper.toggle(),
    s: () => sound(!state.sound),
  };

  on(byId("pause"), "click", actions[" "]);
  on(byId("reset"), "click", reset);
  on(byId("recall"), "click", actions.n);
  on(byId("tag"), "input", () => scene.go(Number(byId("tag").value)));
  on(byId("sound"), "change", () => sound(byId("sound").checked));
  on(window, "resize", () => scene.setInset(frame.inset));
  on(reducedMotionQuery, "change", () => scene.setReducedMotion(reducedMotionQuery.matches));
  on(window, "keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.("input[type=range], input[type=radio]") && event.key.startsWith("Arrow")) return;
    if (frame.key(event)) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (states.names[key - 1]) {
      scene.setMode(states.names[key - 1]);
    } else if (key in actions) {
      if (key === " " && event.target.closest?.("button, input")) return;
      event.preventDefault();
      actions[key]();
    }
  });

  pause(state.paused);
  sound(state.sound);
  return () => listeners.abort();
}

function tearDown() {
  cleanupControls();
  cleanupControls = () => {};
  for (const part of parts) part.dispose();
  parts = [];
}

boot().catch((error) => {
  if (error.name === "AbortError") return;
  document.body.classList.add("has-error");
  byId("loader").classList.add("is-done");
  const status = byId("status");
  status.hidden = false;
  status.textContent = `Could not load the tags: ${error.message}`;
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    bootRun += 1;
    bootController?.abort();
    tearDown();
  });
}
