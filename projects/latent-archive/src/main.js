import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { Frame } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import "./styles.css";
import { describeWork, loadArchive, MissingArchiveError } from "./archive/loadArchive.js";
import { ArchiveScene } from "./scene/ArchiveScene.js";
import { formatDate, formatEra, formatYear, imageUrl, workUrl } from "./ui/readouts.js";

const SLUG = "latent-archive";
const ERA_SPAN = 0.04; // each era window shows ±4% of the collection, by rank
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const state = { paused: false, mode: "auto", era: null, held: null, labels: true };

let activeScene = null;
let labels = null;
let archive = null;
let sortedYears = null;
let frame = null;
let cleanupControls = () => {};
let bootRun = 0;
let bootController = null;
let imageTimer = null;
let plateWork = null; // the work whose picture is shown or on its way
let imageFailures = 0;
const LINGER = 120; // ms on a work before its picture is asked for, so a sweep asks for none
const IMAGE_GIVE_UP = 3; // stop asking the image host after repeated refusals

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
  labels = new Labels(document.getElementById("islands"), archive.meta.islands, { detailZoom: 70, unit: " works" });
  const cycleFill = document.getElementById("cycle-fill");

  const scene = new ArchiveScene({
    stage: document.getElementById("stage"),
    onHover: (index) => {
      if (state.held === null) showWork(index);
    },
    onSelect: (index) => {
      state.held = index;
      showWork(index);
    },
    onPhase: (_, info) => {
      const [name, description] = info.label.split(" — ");
      document.getElementById("phase-name").textContent = name;
      document.getElementById("phase").textContent = description;
    },
    onFrame: ({ zoom, cycle }) => {
      const settled = smoothstep(0.75, 1, scene.morph) * Math.max(0, 1 - scene.dream * 2);
      labels.update(scene, { presence: state.labels ? settled : 0, zoom, blocked: frame.blocked() });
      cycleFill.style.transform = `scaleX(${cycle ?? 0})`;
    },
  });
  activeScene = scene;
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
  document.getElementById("stat-pigments").textContent = (archive.count * archive.cells).toLocaleString();
  document.getElementById("stat-span").textContent = `${formatYear(first)} – ${formatYear(last)}`;
  const { departments, islands, sourceUrl } = archive.meta;
  document.getElementById("about-catalog").textContent =
    `${archive.count.toLocaleString()} works · ${departments.length} museum departments`;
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
  const indicator = document.querySelector(".segmented-indicator");

  const updatePause = () => {
    scene.setPaused(state.paused);
    pauseButton.setAttribute("aria-label", state.paused ? "Resume" : "Pause");
    pauseButton.setAttribute("aria-pressed", String(state.paused));
  };

  // Slide the segmented control's pill under the checked option.
  const moveIndicator = () => {
    // Measure the <label>: the inner span's offsetParent is the label itself.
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
    resize: () => {
      moveIndicator();
      scene.setInset(frame.inset);
    },
    motion: () => scene.setReducedMotion(reducedMotionQuery.matches),
    key: (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target.closest?.("input[type=range], input[type=radio]") && event.key.startsWith("Arrow")) return;
      if (frame.key(event)) return;
      const modes = { 1: "auto", 2: "archive", 3: "latent", 4: "dream" };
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
  window.addEventListener("resize", handlers.resize);
  document.fonts?.ready.then(moveIndicator);
  reducedMotionQuery.addEventListener("change", handlers.motion);
  window.addEventListener("keydown", handlers.key);

  updatePause();
  setMode(state.mode);
  setEra(state.era);
  setLabels(state.labels);

  return () => {
    pauseButton.removeEventListener("click", handlers.pause);
    resetButton.removeEventListener("click", handlers.reset);
    recallButton.removeEventListener("click", handlers.recall);
    modeInputs.forEach((input) => input.removeEventListener("change", handlers.mode));
    eraInput.removeEventListener("input", handlers.era);
    eraInput.removeEventListener("click", handlers.era);
    eraAll.removeEventListener("click", handlers.eraAll);
    labelsInput.removeEventListener("change", handlers.labels);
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

function showWork(index) {
  const inspector = document.getElementById("inspector");
  const hint = document.getElementById("hint");

  if (index === null || index === undefined || !archive) {
    inspector.hidden = true;
    inspector.classList.remove("is-held");
    window.clearTimeout(imageTimer);
    plateWork = null;
    hint.hidden = false;
    return;
  }

  const work = describeWork(archive, index);
  inspector.setAttribute("aria-live", state.held === index ? "polite" : "off"); // hovering would never stop talking
  inspector.hidden = false;
  inspector.classList.toggle("is-held", state.held === index);
  hint.hidden = true;

  document.getElementById("work-title").textContent = work.title;
  document.getElementById("work-artist").textContent = work.artist;
  document.getElementById("work-facts").textContent = [formatDate(work.date), work.place, work.department].filter(Boolean).join(" · ");
  document.getElementById("work-link").href = workUrl(work);
  paintMosaic(index);

  showPlate(index, work);
}

// The 16 pigments glow at once. A light picture sharpens out of them if the gaze lingers, and the full one
// takes its place where the screen can show the difference.
function showPlate(index, work) {
  if (index === plateWork) return; // hovered, now held: the picture is already there or on its way
  plateWork = index;
  window.clearTimeout(imageTimer);
  const image = document.getElementById("plate-image");
  image.hidden = true;

  if (imageFailures >= IMAGE_GIVE_UP) {
    setPlate("unavailable");
    return;
  }

  setPlate("loading");
  const show = async (src) => {
    const next = new Image();
    next.src = src;
    await next.decode();
    if (plateWork !== index) return false; // a newer hover owns the plate
    image.src = src;
    return true;
  };
  imageTimer = window.setTimeout(async () => {
    try {
      if (!(await show(imageUrl(work, { light: true })))) return;
      imageFailures = 0;
      image.alt = `${work.title}, ${work.artist}`;
      image.hidden = false;
      setPlate("loaded");
    } catch {
      if (plateWork !== index) return;
      imageFailures += 1;
      setPlate("unavailable");
      return;
    }
    if (isSoft(image)) await show(imageUrl(work)).catch(() => {}); // the light one stays
  }, state.held === index ? 0 : LINGER);
}

// Whether the picture has fewer pixels than the screen draws it with.
function isSoft({ naturalWidth, naturalHeight, clientWidth, clientHeight }) {
  const scale = Math.min(clientWidth / naturalWidth, clientHeight / naturalHeight);
  return scale * window.devicePixelRatio > 1;
}

function setPlate(status) {
  document.getElementById("plate").dataset.state = status;
  document.getElementById("plate-note").textContent =
    status === "loading" ? "Fetching the picture" : "The picture did not arrive. These are its colours.";
}

function paintMosaic(index) {
  const mosaic = document.getElementById("plate-mosaic");
  const { cells, colors } = archive;
  if (mosaic.childElementCount !== cells) {
    mosaic.replaceChildren(...Array.from({ length: cells }, () => document.createElement("span")));
    mosaic.style.gridTemplateColumns = `repeat(${archive.grid}, 1fr)`;
  }
  [...mosaic.children].forEach((cell, c) => {
    const i = (index * cells + c) * 3;
    cell.style.background = `rgb(${colors[i]} ${colors[i + 1]} ${colors[i + 2]})`;
  });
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
    activeScene?.dispose();
    activeScene = null;
    frame?.dispose();
    labels?.dispose();
  });
}
