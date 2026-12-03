import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles.css";
import { describeWork, loadArchive, MissingArchiveError, workVoicings } from "./archive/loadArchive.js";
import { ResonantAudio } from "./audio/ResonantAudio.js";
import { ResonantScene } from "./scene/ResonantScene.js";
import { HarmonicPlate } from "./ui/HarmonicPlate.js";
import { IslandLabels } from "./ui/IslandLabels.js";
import { formatEra, formatVoices, formatYear, scoreUrl } from "./ui/readouts.js";

const ERA_SPAN = 0.04; // each era window isolates ±4% of the archive by rank
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const state = { paused: false, mode: "auto", era: null, held: null, labels: true, sound: false };

let activeScene = null;
let islandLabels = null;
let plate = null;
let audio = null;
let archive = null;
let sortedYears = null;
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
  islandLabels?.dispose();
  audio?.dispose();

  islandLabels = new IslandLabels(document.getElementById("islands"), archive.meta.islands);
  islandLabels.setEnabled(state.labels);
  plate = new HarmonicPlate(document.getElementById("plate-canvas"));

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
    onFrame: (frame) => {
      islandLabels.update(scene, frame);
      cycleFill.style.transform = `scaleX(${frame.cycle ?? 0})`;
    },
  });
  activeScene = scene;

  audio = new ResonantAudio({
    onProgress: (value) => {
      scene.setPlayhead(value);
      plate.setPlayhead(value);
    },
  });
  audio.setEnabled(state.sound);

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
    islandLabels.setEnabled(value);
  };

  const setSound = (value) => {
    state.sound = value;
    soundInput.checked = value;
    audio.setEnabled(value);
    document.getElementById("plate-note").textContent = value
      ? "16-bar harmonic reduction · sounding"
      : "16-bar harmonic reduction · S to listen";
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
    reset: () => scene.resetView(),
    mode: (event) => setMode(event.target.value),
    era: () => setEra(eraWindow(Number(eraInput.value) / 100)),
    eraAll: () => setEra(null),
    labels: () => setLabels(labelsInput.checked),
    sound: () => setSound(soundInput.checked),
    resize: () => {
      moveIndicator();
      plate?.draw();
    },
    motion: () => scene.setReducedMotion(reducedMotionQuery.matches),
    key: (event) => {
      if (event.target.closest?.("input[type=range]") && event.key.startsWith("Arrow")) return;
      const modes = { 1: "auto", 2: "canon", 3: "harmonic", 4: "overtone" };
      const actions = {
        " ": handlers.pause,
        r: handlers.reset,
        R: handlers.reset,
        Escape: () => scene.select(null),
        ArrowLeft: () => scene.rotateBy(-0.12, 0),
        ArrowRight: () => scene.rotateBy(0.12, 0),
        ArrowUp: () => scene.rotateBy(0, -0.1),
        ArrowDown: () => scene.rotateBy(0, 0.1),
        "+": () => scene.zoomBy(0.88),
        "=": () => scene.zoomBy(0.88),
        "-": () => scene.zoomBy(1.14),
        l: () => setLabels(!state.labels),
        L: () => setLabels(!state.labels),
        s: () => setSound(!state.sound),
        S: () => setSound(!state.sound),
      };
      if (event.key in modes) {
        setMode(modes[event.key]);
      } else if (event.key in actions) {
        if (event.key === " " && event.target.closest?.("button, input")) return;
        event.preventDefault();
        actions[event.key]();
      }
    },
  };

  pauseButton.addEventListener("click", handlers.pause);
  resetButton.addEventListener("click", handlers.reset);
  modeInputs.forEach((input) => input.addEventListener("change", handlers.mode));
  eraInput.addEventListener("input", handlers.era);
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
    modeInputs.forEach((input) => input.removeEventListener("change", handlers.mode));
    eraInput.removeEventListener("input", handlers.era);
    eraAll.removeEventListener("click", handlers.eraAll);
    labelsInput.removeEventListener("change", handlers.labels);
    soundInput.removeEventListener("change", handlers.sound);
    window.removeEventListener("resize", handlers.resize);
    reducedMotionQuery.removeEventListener("change", handlers.motion);
    window.removeEventListener("keydown", handlers.key);
  };
}

function eraWindow(position) {
  const last = sortedYears.length - 1;
  const at = (t) => sortedYears[Math.round(Math.min(1, Math.max(0, t)) * last)];
  const center = ERA_SPAN + position * (1 - ERA_SPAN * 2);
  return [at(center - ERA_SPAN), at(center + ERA_SPAN)];
}

function showWork(index, isHeld) {
  const inspector = document.getElementById("inspector");
  const hint = document.getElementById("hint");

  if (index === null || index === undefined || !archive) {
    inspector.hidden = true;
    inspector.classList.remove("is-held");
    hint.hidden = false;
    audio?.audition(null, null);
    return;
  }

  const work = describeWork(archive, index);
  inspector.hidden = false;
  inspector.classList.toggle("is-held", state.held === index);
  document.getElementById("work-held").hidden = state.held !== index;
  hint.hidden = true;

  document.getElementById("work-title").textContent = work.title;
  document.getElementById("work-composer").textContent = work.composer;
  setFact("work-date", work.date);
  setFact("work-key", work.key);
  setFact("work-texture", formatVoices(work.voices));
  setFact("work-tradition", work.place ? `${work.tradition} · ${work.place}` : work.tradition);
  document.getElementById("work-link").href = scoreUrl(work);

  plate.show(archive, index);
  audio?.audition(index, workVoicings(archive, index), { loop: Boolean(isHeld) });
}

function setFact(id, value) {
  const node = document.getElementById(id);
  node.textContent = value || "";
  node.parentElement.hidden = !value;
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
    islandLabels?.dispose();
  });
}
