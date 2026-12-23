import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { Frame } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import { Paper } from "../../../shared/Paper.js";
import { States } from "../../../shared/States.js";
import "./styles.css";
import { Can } from "./audio/Can.js";
import { describe, loadTags } from "./field/loadTags.js";
import { inkOf, inks } from "./field/palette.js";
import { TagScene } from "./scene/TagScene.js";
import { Portrait } from "./ui/Portrait.js";

const SLUG = "fat-cap";
const phoneQuery = window.matchMedia("(max-width: 560px)");
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const state = { paused: false, mode: "years", year: null, held: null, labels: true, sound: false, shown: null };

let activeScene = null;
let yearLabels = null;
let handLabels = null;
let paper = null;
let portrait = null;
let can = null;
let tags = null;
let frame = null;
let states = null;
let cleanupControls = () => {};
let bootRun = 0;
let bootController = null;

async function boot() {
  const runId = ++bootRun;
  bootController = new AbortController();
  const { signal } = bootController;
  const isStale = () => signal.aborted || runId !== bootRun;

  const loaded = await loadTags({ signal, onProgress: showProgress });
  if (isStale()) return;
  tags = loaded;
  tearDown();

  portrait = new Portrait(document.getElementById("portrait"));
  can = new Can();
  can.setEnabled(false);

  const scene = new TagScene({
    stage: document.getElementById("stage"),
    onHover: (index) => {
      if (state.held === null) showTag(index);
    },
    onSelect: (index) => {
      state.held = index;
      showTag(index);
    },
    onPhase: (phase, info) => {
      state.mode = phase;
      states.show(phase);
      const [name, description] = info.label.split(" — ");
      document.getElementById("phase-name").textContent = name;
      document.getElementById("phase").textContent = description;
    },
    onFrame: ({ zoom }) => {
      const clear = state.labels ? (1 - scene.focus) * Math.max(0, 1 - scene.live * 2) : 0;
      const blocked = frame.blocked();
      yearLabels.update(scene, { presence: (state.year === null ? clear : 0) * smoothstep(0.35, 0.05, scene.morph), zoom, blocked });
      handLabels.update(scene, { presence: clear * smoothstep(0.65, 0.96, scene.morph), zoom, blocked });
      states.tick();
    },
    onWrite: (index, at) => {
      if (index !== null) portrait.draw(at);
      if (state.held !== null && at < 1 && !state.paused) {
        const speed = speedAt(index, at);
        if (speed) can.spray(speed);
        else can.quiet();
      }
      else can.quiet();
    },
  });
  activeScene = scene;

  states = new States({
    choose: (name) => scene.setMode(name),
    isBusy: () => state.held !== null || state.paused || frame.aboutOpen || frame.quiet,
  });
  frame = new Frame({
    name: SLUG,
    still: () => scene.still(),
    setHoverable: (on) => scene.setHoverable(on),
    onQuiet: (on) => {
      scene.setHoverable(!on);
      scene.setDrifting(on);
      scene.setInset(frame.inset);
    },
  });
  scene.setInset(frame.inset);
  scene.setReducedMotion(reducedMotionQuery.matches);
  scene.load(tags);
  makeLabels(scene);
  paper = new Paper((sheet) => {
    scene.setPaper(sheet);
    document.getElementById("about-slow").textContent = sheet ? "Ink" : "Silver";
    if (state.shown !== null) showTag(state.shown);
  });
  scene.setMode(state.mode);
  scene.setPaused(state.paused);
  scene.setYears(state.year);
  cleanupControls = wireControls(scene);
  scene.start();

  const { years, strokes, by, groups, source } = tags.meta;
  const named = new Set(by.filter(Boolean)).size;
  document.getElementById("stat-tags").textContent = tags.count.toLocaleString();
  document.getElementById("stat-strokes").textContent = strokes.reduce((sum, n) => sum + n, 0).toLocaleString();
  document.getElementById("stat-span").textContent = `${years[0]} – ${years[1]}`;
  document.getElementById("about-catalog").textContent =
    `${tags.count} of about 76,000 recordings, up to 36 a year · ${named} writers gave a name`;
  document.getElementById("about-structure").textContent = `${groups.length} regions, each named from how its hands move`;
  document.getElementById("about-source").href = source;
  window.requestAnimationFrame(() => document.getElementById("loader").classList.add("is-done"));
}

function showProgress(fraction) {
  const loader = document.getElementById("loader");
  loader.classList.remove("is-indeterminate");
  document.getElementById("loader-fill").style.transform = `scaleX(${fraction})`;
  document.getElementById("loader-pct").textContent = `${Math.round(fraction * 100)}%`;
}

function wireControls(scene) {
  const pauseButton = document.getElementById("pause");
  const resetButton = document.getElementById("reset");
  const recallButton = document.getElementById("recall");
  const yearInput = document.getElementById("year");
  const yearAll = document.getElementById("year-all");
  const labelsInput = document.getElementById("labels");
  const soundInput = document.getElementById("sound");

  const updatePause = () => {
    scene.setPaused(state.paused);
    pauseButton.setAttribute("aria-label", state.paused ? "Resume" : "Pause");
    pauseButton.setAttribute("aria-pressed", String(state.paused));
  };

  const setLabels = (value) => {
    state.labels = value;
    labelsInput.checked = value;
  };

  const setSound = (value) => {
    state.sound = value;
    soundInput.checked = value;
    can.setEnabled(value);
  };

  const setYear = (year) => {
    state.year = year;
    scene.setYears(year === null ? null : [year, year]);
    document.getElementById("year-label").textContent = year ?? "All years";
    yearAll.hidden = year === null;
  };

  const handlers = {
    pause: () => {
      state.paused = !state.paused;
      updatePause();
    },
    reset: () => scene.orbit.reset(),
    recall: () => scene.recall(),
    year: () => setYear(Number(yearInput.value)),
    yearAll: () => setYear(null),
    labels: () => setLabels(labelsInput.checked),
    sound: () => setSound(soundInput.checked),
    resize: () => {
      makeRoom();
    },
    motion: () => scene.setReducedMotion(reducedMotionQuery.matches),
    key: (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target.closest?.("input[type=range], input[type=radio]") && event.key.startsWith("Arrow")) return;
      if (frame.key(event)) return;
      const actions = {
        " ": handlers.pause,
        r: handlers.reset,
        n: handlers.recall,
        Escape: () => scene.select(null),
        ArrowLeft: () => scene.orbit.nudge(0, -0.12),
        ArrowRight: () => scene.orbit.nudge(0, 0.12),
        ArrowUp: () => scene.orbit.nudge(-0.1, 0),
        ArrowDown: () => scene.orbit.nudge(0.1, 0),
        "+": () => scene.orbit.zoomBy(0.88),
        "=": () => scene.orbit.zoomBy(0.88),
        "-": () => scene.orbit.zoomBy(1.14),
        l: () => setLabels(!state.labels),
        b: () => paper.toggle(),
        s: () => setSound(!state.sound),
      };
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (states.names[key - 1]) {
        scene.setMode(states.names[key - 1]);
      } else if (key in actions) {
        if (key === " " && event.target.closest?.("button, input")) return;
        event.preventDefault();
        actions[key]();
      }
    },
  };

  pauseButton.addEventListener("click", handlers.pause);
  resetButton.addEventListener("click", handlers.reset);
  recallButton.addEventListener("click", handlers.recall);
  yearInput.addEventListener("input", handlers.year);
  yearInput.addEventListener("click", handlers.year); // choosing where the thumb already rests is a choice too
  yearAll.addEventListener("click", handlers.yearAll);
  labelsInput.addEventListener("change", handlers.labels);
  soundInput.addEventListener("change", handlers.sound);
  window.addEventListener("resize", handlers.resize);
  reducedMotionQuery.addEventListener("change", handlers.motion);
  window.addEventListener("keydown", handlers.key);

  updatePause();
  setYear(state.year);
  setLabels(state.labels);
  setSound(state.sound);

  return () => {
    pauseButton.removeEventListener("click", handlers.pause);
    resetButton.removeEventListener("click", handlers.reset);
    recallButton.removeEventListener("click", handlers.recall);
    yearInput.removeEventListener("input", handlers.year);
    yearInput.removeEventListener("click", handlers.year);
    yearAll.removeEventListener("click", handlers.yearAll);
    labelsInput.removeEventListener("change", handlers.labels);
    soundInput.removeEventListener("change", handlers.sound);
    window.removeEventListener("resize", handlers.resize);
    reducedMotionQuery.removeEventListener("change", handlers.motion);
    window.removeEventListener("keydown", handlers.key);
  };
}

function smoothstep(from, to, x) {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

// Year names stand in the whirl amid the tags of their year.
function makeLabels(scene) {
  const container = document.getElementById("islands");
  const { field } = scene;
  const { year, groups } = tags.meta;
  const starts = [2009, 2012, 2015, 2018, 2021, 2024, 2026].map((name) => {
    const own = year.flatMap((value, i) => (value === name ? [i] : []));
    const p = field.anchorOf(own[own.length >> 1], 0, scene.scratch);
    return { center: p.toArray(), title: String(name), detail: "Archived", count: own.length };
  });
  yearLabels = new Labels(container, starts, { detailZoom: 60, unit: " tags" });
  const reach = (value, axis) => value * 29 * (axis === 1 ? 0.82 : 1);
  const regions = groups.map((group) => ({ ...group, center: group.center.map(reach) }));
  handLabels = new Labels(container, regions, { detailZoom: 60, unit: " tags" });
}

// How fast the hand moved at this moment of its writing, or 0 while the can is off the wall.
function speedAt(index, at) {
  const line = tags.lines[index];
  const now = at * activeScene.field.ends[index];
  let i = 0;
  while (i + 5 < line.length && line[i + 7] <= now) i += 5;
  const lifted = i + 5 < line.length && line[i + 9] === 1 && now - line[i + 2] > 0.04;
  return lifted ? 0 : line[i + 3];
}

// The sculpture centres itself above the controls, and on a phone with a card out, between the title and the card.
function makeRoom() {
  const card = document.getElementById("inspector");
  const between = phoneQuery.matches && !card.hidden;
  const above = between && document.querySelector(".title").getBoundingClientRect().bottom;
  activeScene?.setInset(between ? window.innerHeight - card.getBoundingClientRect().top - above : frame.inset);
}

function showTag(index) {
  const inspector = document.getElementById("inspector");
  const hint = document.getElementById("hint");
  state.shown = index;
  if (index === null) {
    inspector.hidden = true;
    inspector.classList.remove("is-held");
    hint.hidden = false;
    makeRoom();
    return;
  }

  const tag = describe(tags, index);
  inspector.setAttribute("aria-live", state.held === index ? "polite" : "off"); // hovering would never stop talking
  inspector.hidden = false;
  inspector.classList.toggle("is-held", state.held === index);
  hint.hidden = true;
  document.getElementById("tag-name").textContent = tag.name;
  document.getElementById("tag-code").textContent = tag.code;
  document.getElementById("tag-facts").textContent = [
    `Archived in ${tag.year}`,
    tag.seconds ? `${tag.seconds} seconds` : "time not kept",
    tag.strokes === 1 ? "one stroke" : `${tag.strokes} strokes`,
  ].join(" · ");
  document.getElementById("tag-link").href = tag.link;

  const { field } = activeScene;
  portrait.show({
    line: tags.lines[index],
    end: field.ends[index],
    width: tags.meta.width[index],
    radius: tags.meta.radius[index],
    ink: inks(paper.on)[inkOf(field.pace[index])],
  });
  makeRoom();
}

function tearDown() {
  cleanupControls();
  cleanupControls = () => {};
  for (const part of [activeScene, frame, states, yearLabels, handLabels, can, paper]) part?.dispose();
  activeScene = null;
}

boot().catch((error) => {
  if (error.name === "AbortError") return;
  document.body.classList.add("has-error");
  document.getElementById("loader").classList.add("is-done");
  const status = document.getElementById("status");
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
