import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles.css";
import { describeEvent, loadFaults, MissingFaultDataError } from "./archive/loadFaults.js";
import { FaultScene } from "./scene/FaultScene.js";
import { RegionLabels } from "./ui/RegionLabels.js";
import { SlabProfilePlate } from "./ui/SlabProfilePlate.js";
import { formatDepthFilter, formatDepthZone, formatEnergy, usgsUrl } from "./ui/readouts.js";

const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const state = { paused: false, mode: "auto", depthMin: 0, held: null, labels: true, aboutOpen: false };

let activeScene = null;
let regionLabels = null;
let plate = null;
let catalog = null;
let cleanupControls = () => {};
let bootRun = 0;
let bootController = null;

async function boot() {
  const runId = ++bootRun;
  bootController = new AbortController();
  const { signal } = bootController;
  const isStale = () => signal.aborted || runId !== bootRun;

  const loaded = await loadFaults({ signal, onProgress: showProgress });
  if (isStale()) return;
  catalog = loaded;

  cleanupControls();
  activeScene?.dispose();
  regionLabels?.dispose();

  regionLabels = new RegionLabels(
    document.getElementById("islands"),
    catalog.meta.mantleLabels,
    catalog.meta.mechanicsLabels
  );
  regionLabels.setEnabled(state.labels);
  plate = new SlabProfilePlate(document.getElementById("plate-canvas"));

  const cycleFill = document.getElementById("cycle-fill");

  const scene = new FaultScene({
    stage: document.getElementById("stage"),
    onHover: (index) => {
      if (state.held === null) showEvent(index);
    },
    onSelect: (index) => {
      state.held = index;
      showEvent(index);
      syncMegathrustHighlight();
    },
    onPhase: (_, info) => {
      const [name, description] = info.label.split(" — ");
      document.getElementById("phase-name").textContent = name;
      document.getElementById("phase").textContent = description;
    },
    onFrame: (frame) => {
      regionLabels.update(scene, frame);
      cycleFill.style.transform = `scaleX(${frame.cycle ?? 0})`;
    },
  });
  activeScene = scene;
  scene.setReducedMotion(reducedMotionQuery.matches);
  scene.load(catalog);
  scene.setMode(state.mode);
  scene.setPaused(state.paused);
  scene.setDepthMin(state.depthMin);
  populateAbout(catalog);
  cleanupControls = wireControls(scene);
  scene.start();

  const [first, last] = catalog.meta.years;
  document.getElementById("stat-ruptures").textContent = catalog.count.toLocaleString();
  document.getElementById("stat-depth").textContent = `0–${catalog.meta.maxDepth} km`;
  document.getElementById("stat-span").textContent = `${first} – ${last}`;
  window.requestAnimationFrame(() => document.getElementById("loader").classList.add("is-done"));
}

function showProgress(fraction) {
  const loader = document.getElementById("loader");
  loader.classList.remove("is-indeterminate");
  document.getElementById("loader-fill").style.transform = `scaleX(${fraction})`;
  document.getElementById("loader-pct").textContent = `${Math.round(fraction * 100)}%`;
}

function populateAbout(data) {
  let majorCount = 0;
  for (let i = 0; i < data.count; i += 1) {
    if (data.mags[i] >= 6.99) majorCount += 1;
  }
  const [first, last] = data.meta.years;
  const slabCount = data.meta.mantleLabels?.length || 8;
  const familyCount = data.meta.families?.length || 0;

  document.getElementById("about-catalog").textContent =
    `${data.count.toLocaleString()} reviewed ruptures (${first}–${last}) · all ${majorCount.toLocaleString()} M7.0+ preserved`;
  document.getElementById("about-structure").textContent =
    `${slabCount} fitted Wadati–Benioff curtains · ${familyCount.toLocaleString()} linked M6.8+ swarms`;
  document.getElementById("about-source").href =
    data.meta.sourceUrl || "https://earthquake.usgs.gov/fdsnws/event/1/";

  const list = document.getElementById("about-megathrusts");
  list.replaceChildren();
  for (const item of data.meta.megathrusts || []) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "megathrust-item";
    button.dataset.eventIndex = String(item.index);
    button.dataset.eventDepth = String(item.depth);

    const mag = document.createElement("span");
    mag.className = "megathrust-mag";
    mag.textContent = `M${item.mag.toFixed(1)}`;

    const name = document.createElement("span");
    name.className = "megathrust-name";
    name.textContent = item.place.replace(/\s+Earthquake\b/i, "");

    const depth = document.createElement("span");
    depth.className = "megathrust-depth";
    depth.textContent = `${Math.round(item.depth)} km`;

    button.append(mag, name, depth);
    list.append(button);
  }
  syncMegathrustHighlight();
}

function syncMegathrustHighlight() {
  const buttons = document.querySelectorAll(".megathrust-item");
  buttons.forEach((button) => {
    button.classList.toggle("is-active", Number(button.dataset.eventIndex) === state.held);
  });
}

function wireControls(scene) {
  const pauseButton = document.getElementById("pause");
  const resetButton = document.getElementById("reset");
  const aboutToggle = document.getElementById("about-toggle");
  const aboutClose = document.getElementById("about-close");
  const aboutSheet = document.getElementById("about-sheet");
  const megathrustList = document.getElementById("about-megathrusts");
  const modeInputs = [...document.querySelectorAll('input[name="mode"]')];
  const depthInput = document.getElementById("depth");
  const depthAll = document.getElementById("depth-all");
  const labelsInput = document.getElementById("labels");
  const indicator = document.querySelector(".segmented-indicator");

  const updatePause = () => {
    scene.setPaused(state.paused);
    pauseButton.setAttribute("aria-label", state.paused ? "Resume" : "Pause");
    pauseButton.setAttribute("aria-pressed", String(state.paused));
  };

  const setAboutOpen = (open) => {
    state.aboutOpen = Boolean(open);
    aboutSheet.hidden = !state.aboutOpen;
    aboutToggle.setAttribute("aria-expanded", String(state.aboutOpen));
    document.body.classList.toggle("about-open", state.aboutOpen);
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
    regionLabels.setEnabled(value);
  };

  const setDepth = (km) => {
    state.depthMin = km;
    depthInput.value = String(Math.round(km));
    scene.setDepthMin(km);
    document.getElementById("depth-label").textContent = formatDepthFilter(km);
    depthAll.hidden = km < 1;
  };

  const handlers = {
    pause: () => {
      state.paused = !state.paused;
      updatePause();
    },
    reset: () => scene.resetView(),
    aboutToggle: () => setAboutOpen(!state.aboutOpen),
    aboutClose: () => {
      setAboutOpen(false);
      aboutToggle.focus();
    },
    megathrustClick: (event) => {
      const button = event.target.closest?.(".megathrust-item");
      if (!button) return;
      const index = Number(button.dataset.eventIndex);
      const depth = Number(button.dataset.eventDepth);
      if (Number.isFinite(depth) && state.depthMin > depth) setDepth(0);
      if (scene.phase === "mechanics") setMode("mantle");
      scene.focusEvent(index, 0);
      if (window.innerWidth <= 860) setAboutOpen(false);
    },
    mode: (event) => setMode(event.target.value),
    depth: () => setDepth(Number(depthInput.value)),
    depthAll: () => setDepth(0),
    labels: () => setLabels(labelsInput.checked),
    resize: () => {
      moveIndicator();
      plate?.draw();
    },
    motion: () => scene.setReducedMotion(reducedMotionQuery.matches),
    key: (event) => {
      if (event.target.closest?.("input[type=range]") && event.key.startsWith("Arrow")) return;
      const modes = { 1: "auto", 2: "mantle", 3: "mechanics", 4: "tremor" };
      const actions = {
        " ": handlers.pause,
        r: handlers.reset,
        R: handlers.reset,
        i: handlers.aboutToggle,
        I: handlers.aboutToggle,
        Escape: () => {
          if (state.aboutOpen) setAboutOpen(false);
          else scene.select(null);
        },
        ArrowLeft: () => scene.rotateBy(-0.12, 0),
        ArrowRight: () => scene.rotateBy(0.12, 0),
        ArrowUp: () => scene.rotateBy(0, -0.1),
        ArrowDown: () => scene.rotateBy(0, 0.1),
        "+": () => scene.zoomBy(0.88),
        "=": () => scene.zoomBy(0.88),
        "-": () => scene.zoomBy(1.14),
        l: () => setLabels(!state.labels),
        L: () => setLabels(!state.labels),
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
  aboutToggle.addEventListener("click", handlers.aboutToggle);
  aboutClose.addEventListener("click", handlers.aboutClose);
  megathrustList.addEventListener("click", handlers.megathrustClick);
  modeInputs.forEach((input) => input.addEventListener("change", handlers.mode));
  depthInput.addEventListener("input", handlers.depth);
  depthAll.addEventListener("click", handlers.depthAll);
  labelsInput.addEventListener("change", handlers.labels);
  window.addEventListener("resize", handlers.resize);
  document.fonts?.ready.then(moveIndicator);
  reducedMotionQuery.addEventListener("change", handlers.motion);
  window.addEventListener("keydown", handlers.key);

  updatePause();
  setAboutOpen(state.aboutOpen);
  setMode(state.mode);
  setDepth(state.depthMin);
  setLabels(state.labels);

  return () => {
    pauseButton.removeEventListener("click", handlers.pause);
    resetButton.removeEventListener("click", handlers.reset);
    aboutToggle.removeEventListener("click", handlers.aboutToggle);
    aboutClose.removeEventListener("click", handlers.aboutClose);
    megathrustList.removeEventListener("click", handlers.megathrustClick);
    modeInputs.forEach((input) => input.removeEventListener("change", handlers.mode));
    depthInput.removeEventListener("input", handlers.depth);
    depthAll.removeEventListener("click", handlers.depthAll);
    labelsInput.removeEventListener("change", handlers.labels);
    window.removeEventListener("resize", handlers.resize);
    reducedMotionQuery.removeEventListener("change", handlers.motion);
    window.removeEventListener("keydown", handlers.key);
  };
}

function showEvent(index) {
  const inspector = document.getElementById("inspector");
  const hint = document.getElementById("hint");

  if (index === null || index === undefined || !catalog) {
    inspector.hidden = true;
    inspector.classList.remove("is-held");
    hint.hidden = false;
    return;
  }

  const ev = describeEvent(catalog, index);
  inspector.hidden = false;
  inspector.classList.toggle("is-held", state.held === index);
  document.getElementById("event-held").hidden = state.held !== index;
  hint.hidden = true;

  document.getElementById("event-title").textContent = ev.place;
  document.getElementById("event-mag").textContent = `M${ev.mag.toFixed(1)}`;
  setFact("event-date", ev.date);
  setFact("event-depth", formatDepthZone(ev.depth));
  setFact("event-energy", formatEnergy(ev.mag));
  setFact("event-swarm", ev.familyCount > 1 ? `${ev.familyCount.toLocaleString()} linked ruptures` : "");
  document.getElementById("event-link").href = usgsUrl(ev.id);

  plate.show(catalog, index);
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
    error instanceof MissingFaultDataError ? error.message : `Could not load the fault catalog: ${error.message}`;
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    bootRun += 1;
    bootController?.abort();
    cleanupControls();
    activeScene?.dispose();
    activeScene = null;
    regionLabels?.dispose();
  });
}
