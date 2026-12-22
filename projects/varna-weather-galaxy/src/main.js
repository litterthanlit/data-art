import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { Frame } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import { Paper } from "../../../shared/Paper.js";
import { HOURS, decodeRecord } from "../../../shared/weatherRecord.js";
import "./styles.css";
import { WeatherAudio } from "./audio/WeatherAudio.js";
import { GalaxyScene } from "./scene/GalaxyScene.js";
import { LENSES } from "./scene/lenses.js";
import { DayPlate } from "./ui/DayPlate.js";
import { archiveUrl, formatDate, formatDegrees, formatNumber, formatRain, formatShortDate, formatWind } from "./ui/readouts.js";
import { FIRST_YEAR, YEARS, dateOf, extremeDays, hoursOfYear, seasonPlaces, summariseDays, yearPlaces } from "./weather/spiral.js";

const SLUG = "varna-weather-galaxy";
const DATA_URL = `${import.meta.env.BASE_URL}data/varna-weather.bin`;
const SOURCE_URL = "https://open-meteo.com/en/docs/historical-weather-api";
const PHONE = matchMedia("(max-width: 700px)").matches;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const $ = (id) => document.getElementById(id);

const state = { paused: false, mode: "auto", held: null, labels: true, sound: false, lens: "temperature", paper: false };

async function boot() {
  const record = await loadRecord();
  const days = summariseDays(record);
  const plate = new DayPlate($("plate-canvas"));
  const audio = new WeatherAudio();

  const showDay = (day) => {
    $("inspector").setAttribute("aria-live", state.held === null ? "off" : "polite"); // hovering would never stop talking
    $("inspector").hidden = day === null;
    $("hint").hidden = day !== null;
    if (day === null) return;
    const held = state.held === day;
    $("inspector").classList.toggle("is-held", held);
    const { low, high, wind, windFrom, rain, humidity, pressure } = days[day];
    $("day-title").textContent = formatDate(dateOf(day));
    $("day-air").textContent = `${formatDegrees(low)} to ${formatDegrees(high)}`;
    $("day-wind").textContent = formatWind(wind, windFrom);
    $("day-rain").textContent = formatRain(rain);
    $("day-humidity").textContent = `${Math.round(humidity)} %`;
    $("day-pressure").textContent = `${Math.round(pressure)} hPa`;
    $("day-link").href = archiveUrl(dateOf(day));
    plate.show(record, day);
  };

  const scene = new GalaxyScene({
    stage: $("stage"),
    onHover: (day) => {
      if (state.held === null) showDay(day);
    },
    onSelect: (day) => {
      state.held = day;
      showDay(day);
      for (const button of $("about-moments").children) button.classList.toggle("is-active", Number(button.dataset.day) === day);
    },
    onPhase: (_, { label }) => {
      [$("phase-name").textContent, $("phase").textContent] = label.split(" — ");
    },
    onFrame,
  });
  const seasons = new Labels($("islands"), seasonPlaces(record), { detailZoom: 60, unit: " hours" });
  const years = new Labels($("islands"), yearPlaces(record), { detailZoom: 60, unit: " hours" });
  const frame = new Frame({
    name: SLUG,
    still: () => scene.still(),
    setHoverable: (on) => scene.setHoverable(on),
    onQuiet: (on) => {
      scene.setHoverable(!on);
      scene.setInset(frame.inset);
    },
  });

  function onFrame({ zoom, cycle }) {
    const { hour, morph, storm } = scene;
    const blocked = [...frame.blocked()];
    const calm = state.labels ? 1 - storm : 0;
    placeReader(hour, blocked, state.held === null ? calm : 0);
    seasons.update(scene, { presence: calm * (1 - smoothstep(0.05, 0.35, morph)), zoom, blocked });
    years.update(scene, { presence: calm * smoothstep(0.65, 0.95, morph), zoom, blocked });
    $("cycle-fill").style.transform = `scaleX(${cycle ?? 0})`;
    if (state.held !== null) plate.setHour(scene.heldHour);
    if (state.sound) audio.update(weatherAt(record, hour), storm);
  }

  // The date of the hour being read, written beside its light.
  function placeReader(hour, blocked, presence) {
    const day = Math.floor(hour / HOURS);
    const anchor = scene.field.anchorOf(day, scene.morph, scene.scratch);
    const { x, y, w } = scene.project(anchor.x, anchor.y, anchor.z, { x: 0, y: 0, w: 0 });
    const box = { x, y: y - 10, w: 100, h: 20 };
    const hidden = w <= 0.1 || blocked.some((b) => box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y);
    $("reader").style.opacity = hidden ? 0 : presence;
    $("reader").textContent = formatShortDate(dateOf(day));
    $("reader").style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    if (!hidden && presence > 0.1) blocked.push(box);
  }

  scene.load(record, PHONE ? 3 : 5);
  scene.setReducedMotion(reducedMotion.matches);
  scene.setInset(frame.inset);
  fillFacts(record, days);
  wireControls({ scene, frame, audio, plate });
  scene.start();
  $("loader").classList.add("is-done");
}

async function loadRecord() {
  const response = await fetch(DATA_URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return decodeRecord(await response.arrayBuffer());
}

function fillFacts(record, days) {
  const last = FIRST_YEAR + YEARS - 1;
  $("stat-hours").textContent = record.count.toLocaleString("en-GB");
  $("stat-days").textContent = days.length.toLocaleString("en-GB");
  $("stat-span").textContent = `${FIRST_YEAR} – ${last}`;
  $("about-catalog").textContent = `${record.count.toLocaleString("en-GB")} hourly readings, none missing`;
  $("about-place").textContent = "43.21° N, 27.91° E";
  $("about-source").href = SOURCE_URL;

  $("about-moments").append(
    ...extremeDays(days).map(({ name, day, key, unit }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "moment";
      button.dataset.day = day;
      const parts = { "moment-name": name, "moment-value": `${formatNumber(days[day][key])} ${unit}`, "moment-date": formatShortDate(dateOf(day)) };
      for (const [className, text] of Object.entries(parts)) {
        const span = document.createElement("span");
        span.className = className;
        span.textContent = text;
        button.append(span);
      }
      return button;
    })
  );
  $("lens").append(...Object.entries(LENSES).map(([value, { name }]) => new Option(name, value)));
}

function wireControls({ scene, frame, audio, plate }) {
  const modes = [...document.querySelectorAll('input[name="mode"]')];
  const indicator = document.querySelector(".segmented-indicator");

  const layOut = () => {
    const checked = modes.find((input) => input.checked).parentElement;
    indicator.style.width = `${checked.offsetWidth}px`;
    indicator.style.transform = `translateX(${checked.offsetLeft}px)`;
    scene.setInset(frame.inset);
    plate.draw();
  };
  const setMode = (mode) => {
    state.mode = mode;
    for (const input of modes) input.checked = input.value === mode;
    scene.setMode(mode);
    layOut();
  };
  const setPaused = (paused) => {
    state.paused = paused;
    scene.setPaused(paused);
    $("pause").setAttribute("aria-label", paused ? "Resume" : "Pause");
    $("pause").setAttribute("aria-pressed", String(paused));
  };
  const setLens = (name) => {
    const { ramp, ink, range, unit } = LENSES[name];
    state.lens = name;
    scene.field.setLens(name);
    $("lens").value = name;
    $("legend-bar").style.background = `linear-gradient(90deg, ${(state.paper ? ink : ramp).join(", ")})`;
    $("legend-low").textContent = formatNumber(range[0]);
    $("legend-high").textContent = `${formatNumber(range[1])} ${unit}`;
  };
  const setYear = (year) => {
    scene.setYear(year === null ? null : hoursOfYear(year));
    if (year !== null) $("year").value = year;
    $("year-label").textContent = year ?? "All years";
    $("year-all").hidden = year === null;
  };
  const setLabels = (on) => {
    state.labels = on;
    $("labels").checked = on;
  };
  const setSound = async (on) => {
    state.sound = on;
    $("sound").checked = on;
    if (on) await audio.start();
    else audio.stop();
  };
  const paper = new Paper((sheet) => {
    state.paper = sheet !== null;
    scene.setPaper(sheet);
    plate.setPaper(state.paper);
    setLens(state.lens);
  });
  const nextLens = () => {
    const names = Object.keys(LENSES);
    setLens(names[(names.indexOf(state.lens) + 1) % names.length]);
  };

  $("pause").addEventListener("click", () => setPaused(!state.paused));
  $("reset").addEventListener("click", () => scene.orbit.reset());
  $("recall").addEventListener("click", () => scene.recall());
  for (const input of modes) input.addEventListener("change", () => setMode(input.value));
  $("lens").addEventListener("change", () => setLens($("lens").value));
  // A click on the resting thumb chooses its year too, though the value does not change.
  for (const type of ["input", "click"]) $("year").addEventListener(type, () => setYear(Number($("year").value)));
  $("year-all").addEventListener("click", () => setYear(null));
  $("labels").addEventListener("change", () => setLabels($("labels").checked));
  $("sound").addEventListener("change", () => setSound($("sound").checked));
  $("about-moments").addEventListener("click", (event) => {
    const button = event.target.closest(".moment");
    if (!button) return;
    setYear(null);
    if (state.mode === "storm" || scene.phase === "storm") setMode("galaxy");
    scene.show(Number(button.dataset.day));
    if (window.innerWidth <= 860) frame.setAbout(false);
  });
  window.addEventListener("resize", layOut);
  document.fonts.ready.then(layOut);
  reducedMotion.addEventListener("change", () => scene.setReducedMotion(reducedMotion.matches));

  const keys = {
    " ": () => setPaused(!state.paused),
    1: () => setMode("auto"),
    2: () => setMode("galaxy"),
    3: () => setMode("climb"),
    4: () => setMode("storm"),
    r: () => scene.orbit.reset(),
    n: () => scene.recall(),
    c: nextLens,
    l: () => setLabels(!state.labels),
    s: () => setSound(!state.sound),
    b: () => paper.toggle(),
    Escape: () => scene.select(null),
    ArrowLeft: () => scene.orbit.nudge(0, -0.12),
    ArrowRight: () => scene.orbit.nudge(0, 0.12),
    ArrowUp: () => scene.orbit.nudge(-0.1, 0),
    ArrowDown: () => scene.orbit.nudge(0.1, 0),
    "+": () => scene.orbit.zoomBy(0.88),
    "=": () => scene.orbit.zoomBy(0.88),
    "-": () => scene.orbit.zoomBy(1.14),
  };
  window.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.("select")) return;
    if (event.target.closest?.("input[type=range], input[type=radio]") && event.key.startsWith("Arrow")) return;
    if (event.key === " " && event.target.closest?.("button, input")) return;
    if (frame.key(event)) return;
    const act = keys[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!act) return;
    event.preventDefault();
    act();
  });

  setPaused(false);
  setMode("auto");
  setYear(null);
}

// The hour's weather as shares of their ranges, for the sound.
function weatherAt(record, hour) {
  const i = Math.min(record.count - 1, Math.floor(hour));
  return {
    temperature: clamp01((record.temperature[i] / 10 + 14) / 50),
    humidity: record.humidity[i] / 100,
    wind: clamp01(record.windSpeed[i] / 600),
    rain: clamp01(record.rain[i] / 50),
  };
}

function smoothstep(from, to, x) {
  const t = clamp01((x - from) / (to - from));
  return t * t * (3 - 2 * t);
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

boot().catch((error) => {
  console.error(error);
  $("loader").classList.add("is-done");
  $("status").hidden = false;
  $("status").textContent = `The weather record did not load: ${error.message}`;
});
