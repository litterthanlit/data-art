import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { Frame } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import "./styles.css";
import { describeWork, loadArchive, MissingArchiveError, workVoicings } from "./archive/loadArchive.js";
import { ResonantAudio } from "./audio/ResonantAudio.js";
import { ResonantScene } from "./scene/ResonantScene.js";
import { Portrait } from "./ui/Portrait.js";
import { formatDate, formatEra, formatVoices, formatYear, scoreUrl, splitTitle } from "./ui/readouts.js";

const SLUG = "resonant-archive";
const ERA_SPAN = 0.04; // each era window isolates ±4% of the archive by rank
const phoneQuery = window.matchMedia("(max-width: 560px)");
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const state = { paused: false, mode: "auto", era: null, held: null, labels: true, sound: false };

let activeScene = null;
let labels = null;
let portrait = null;
let audio = null;
let archive = null;
let sortedYears = null;
let frame = null;
let cleanupControls = () => {};
let bootRun = 0;
let bootController = null;

async function boot() {
  const runId = ++bootRun;
  bootController = new AbortController();
  const { signal } = bootController;
  const isStale = () => signal.aborted || runId !== bootRun;

  const loaded = await loadArchive({ signal, onProgress: showProgress });
  if (isStale()) return;
  archive = loaded;
  sortedYears = Int16Array.from(archive.years).sort();

  cleanupControls();
  activeScene?.dispose();
  frame?.dispose();
  labels?.dispose();
  audio?.dispose();

  labels = new Labels(document.getElementById("islands"), archive.meta.islands, { detailZoom: 70, unit: " works" });
  portrait = new Portrait(document.getElementById("portrait"), [
    document.getElementById("note-low"),
    document.getElementById("note-high"),
  ]);

  const cycleFill = document.getElementById("cycle-fill");

  const scene = new ResonantScene({
    stage: document.getElementById("stage"),
    onHover: (index) => {
      if (state.held === null) showWork(index, false);
    },
    onSelect: (index) => {
      state.held = index;
      showWork(index, true);
    },
    onPhase: (_, info) => {
      const [name, description] = info.label.split(" — ");
      document.getElementById("phase-name").textContent = name;
      document.getElementById("phase").textContent = description;
    },
    onFrame: ({ zoom, cycle }) => {
      const settled = smoothstep(0.65, 0.96, scene.morph) * Math.max(0, 1 - scene.overtone * 2);
      labels.update(scene, { presence: state.labels ? settled * (1 - scene.focus) : 0, zoom, blocked: frame.blocked() });
      cycleFill.style.transform = `scaleX(${cycle ?? 0})`;
    },
  });
  activeScene = scene;

  audio = new ResonantAudio({
    onProgress: (value) => {
      scene.setPlayhead(value);
      portrait.setPlayhead(value);
    },
  });
  audio.setEnabled(state.sound);

  frame = new Frame({
    name: SLUG,
    still: () => scene.still(),
    setHoverable: (on) => scene.setHoverable(on),
    onQuiet: (on) => {
      scene.setHoverable(!on);
      scene.setInset(frame.inset);
    },
  });
  scene.setInset(frame.inset);
  scene.setReducedMotion(reducedMotionQuery.matches);
  scene.load(archive);
  scene.setMode(state.mode);
  scene.setPaused(state.paused);
  scene.setEra(state.era);
  cleanupControls = wireControls(scene);
  scene.start();

  const [first, last] = archive.meta.years;
  document.getElementById("stat-works").textContent = archive.count.toLocaleString();
  document.getElementById("stat-chords").textContent = (archive.count * archive.segments).toLocaleString();
  document.getElementById("stat-span").textContent = `${formatYear(first)} – ${formatYear(last)}`;
  const { traditions, repos, islands, sourceUrl } = archive.meta;
  document.getElementById("about-catalog").textContent =
    `${archive.count.toLocaleString()} scores · ${traditions.length} traditions · ${repos.length} source collections`;
  document.getElementById("about-structure").textContent =
    `${islands.length} regions, each named from the works inside it`;
  document.getElementById("about-source").href = sourceUrl;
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
  const modeInputs = [...document.querySelectorAll('input[name="mode"]')];
  const eraInput = document.getElementById("era");
  const eraAll = document.getElementById("era-all");
  const labelsInput = document.getElementById("labels");
  const soundInput = document.getElementById("sound");
  const indicator = document.querySelector(".segmented-indicator");

  const updatePause = () => {
    scene.setPaused(state.paused);
    pauseButton.setAttribute("aria-label", state.paused ? "Resume" : "Pause");
    pauseButton.setAttribute("aria-pressed", String(state.paused));
  };

  const moveIndicator = () => {
    const checked = modeInputs.find((input) => input.checked)?.parentElement;
    if (!checked) return;
    indicator.style.width = `${checked.offsetWidth}px`;
    indicator.style.transform = `translateX(${checked.offsetLeft}px)`;
  };

  const setMode = (mode) => {
    state.mode = mode;
    modeInputs.forEach((input) => {
      input.checked = input.value === mode;
    });
    scene.setMode(mode);
    moveIndicator();
  };

  const setLabels = (value) => {
    state.labels = value;
    labelsInput.checked = value;
  };

  const setSound = (value) => {
    state.sound = value;
    soundInput.checked = value;
    audio.setEnabled(value);
  };

  const setEra = (window) => {
    state.era = window;
    scene.setEra(window);
    document.getElementById("era-label").textContent = formatEra(window);
    eraAll.hidden = !window;
  };

  const handlers = {
    pause: () => {
      state.paused = !state.paused;
      updatePause();
    },
    reset: () => scene.orbit.reset(),
    recall: () => scene.recall(),
    mode: (event) => setMode(event.target.value),
    era: () => setEra(eraWindow(Number(eraInput.value) / 100)),
    eraAll: () => setEra(null),
    labels: () => setLabels(labelsInput.checked),
    sound: () => setSound(soundInput.checked),
    resize: () => {
      moveIndicator();
      portrait?.redraw();
      makeRoom();
    },
    motion: () => scene.setReducedMotion(reducedMotionQuery.matches),
    key: (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target.closest?.("input[type=range], input[type=radio]") && event.key.startsWith("Arrow")) return;
      if (frame.key(event)) return;
      const modes = { 1: "auto", 2: "canon", 3: "harmonic", 4: "overtone" };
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
        s: () => setSound(!state.sound),
      };
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (key in modes) {
        setMode(modes[key]);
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
  modeInputs.forEach((input) => input.addEventListener("change", handlers.mode));
  eraInput.addEventListener("input", handlers.era);
  eraInput.addEventListener("click", handlers.era); // choosing where the thumb already rests is a choice too
  eraAll.addEventListener("click", handlers.eraAll);
  labelsInput.addEventListener("change", handlers.labels);
  soundInput.addEventListener("change", handlers.sound);
  window.addEventListener("resize", handlers.resize);
  document.fonts?.ready.then(moveIndicator);
  reducedMotionQuery.addEventListener("change", handlers.motion);
  window.addEventListener("keydown", handlers.key);

  updatePause();
  setMode(state.mode);
  setEra(state.era);
  setLabels(state.labels);
  setSound(state.sound);

  return () => {
    pauseButton.removeEventListener("click", handlers.pause);
    resetButton.removeEventListener("click", handlers.reset);
    recallButton.removeEventListener("click", handlers.recall);
    modeInputs.forEach((input) => input.removeEventListener("change", handlers.mode));
    eraInput.removeEventListener("input", handlers.era);
    eraInput.removeEventListener("click", handlers.era);
    eraAll.removeEventListener("click", handlers.eraAll);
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

function eraWindow(position) {
  const last = sortedYears.length - 1;
  const at = (t) => sortedYears[Math.round(Math.min(1, Math.max(0, t)) * last)];
  const center = ERA_SPAN + position * (1 - ERA_SPAN * 2);
  return [at(center - ERA_SPAN), at(center + ERA_SPAN)];
}

// The sculpture centres itself above the controls, and on a phone with a card out, between the title and the card.
function makeRoom() {
  const card = document.getElementById("inspector");
  const between = phoneQuery.matches && !card.hidden;
  const above = between && document.querySelector(".title").getBoundingClientRect().bottom;
  activeScene?.setInset(between ? window.innerHeight - card.getBoundingClientRect().top - above : frame.inset);
}

function showWork(index, isHeld) {
  const inspector = document.getElementById("inspector");
  const hint = document.getElementById("hint");

  if (index === null || index === undefined || !archive) {
    inspector.hidden = true;
    inspector.classList.remove("is-held");
    hint.hidden = false;
    makeRoom();
    audio?.audition(null, null);
    return;
  }

  const work = describeWork(archive, index);
  inspector.setAttribute("aria-live", state.held === index ? "polite" : "off"); // hovering would never stop talking
  inspector.hidden = false;
  inspector.classList.toggle("is-held", state.held === index);
  hint.hidden = true;

  const { name, code } = splitTitle(work.title);
  document.getElementById("work-title").textContent = name;
  document.getElementById("work-code").textContent = code && `File ${code}`;
  document.getElementById("work-composer").textContent = work.composer;
  document.getElementById("work-facts").textContent = [
    formatDate(work),
    work.key,
    formatVoices(work.voices),
    work.place || work.tradition,
  ].join(" · ");
  document.getElementById("work-link").href = scoreUrl(work);

  portrait.show(archive, index);
  makeRoom();
  audio?.audition(index, workVoicings(archive, index), { loop: Boolean(isHeld) });
}

boot().catch((error) => {
  if (error.name === "AbortError") return;
  document.body.classList.add("has-error");
  document.getElementById("loader").classList.add("is-done");
  const status = document.getElementById("status");
  status.hidden = false;
  status.textContent =
    error instanceof MissingArchiveError ? error.message : `Could not recall the archive: ${error.message}`;
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    bootRun += 1;
    bootController?.abort();
    cleanupControls();
    audio?.dispose();
    activeScene?.dispose();
    activeScene = null;
    frame?.dispose();
    labels?.dispose();
  });
}
