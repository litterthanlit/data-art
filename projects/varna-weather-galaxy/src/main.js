import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { Frame, loader } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import { HOURS, decodeRecord } from "../../../shared/weatherRecord.js";
import "./styles.css";
import { WeatherAudio } from "./audio/WeatherAudio.js";
import { GalaxyScene } from "./scene/GalaxyScene.js";
import { LENSES } from "./scene/lenses.js";
import { DayPlate } from "./ui/DayPlate.js";
import { archiveUrl, formatDate, formatDegrees, formatNumber, formatRain, formatShortDate, formatWind } from "./ui/readouts.js";
import { FIRST_YEAR, YEARS, dateOf, extremeDays, hoursOfYear, seasonPlaces, summariseDays, yearPlaces } from "./weather/spiral.js";

const DATA_URL = `${import.meta.env.BASE_URL}data/varna-weather.bin`;
const PHONE = matchMedia("(max-width: 700px)").matches;
const $ = (id) => document.getElementById(id);

async function boot() {
  const record = await loadRecord();
  const days = summariseDays(record);
  const plate = new DayPlate($("plate-canvas"));
  const audio = new WeatherAudio();
  const scene = new GalaxyScene({ stage: $("stage") });
  scene.load(record, PHONE ? 3 : 5);
  const seasons = new Labels($("islands"), seasonPlaces(record), { detailZoom: 60, unit: " hours" });
  const years = new Labels($("islands"), yearPlaces(record), { detailZoom: 60, unit: " hours" });

  const frame = new Frame({
    name: "varna-weather-galaxy",
    scene,
    item: { a: "a day", another: "Another day", hint: "a coil to open its day" },
    range: {
      label: "Year",
      stops: YEARS,
      text: (stop) => (stop === 0 ? "All years" : String(FIRST_YEAR + stop - 1)),
      set: (stop) => scene.setYear(stop === 0 ? null : hoursOfYear(FIRST_YEAR + stop - 1)),
    },
    sound: (on) => (on ? audio.start() : audio.stop()),
    nameOf: (day) => `${formatShortDate(dateOf(day))}, ${formatNumber(Math.round(days[day].low))} to ${formatNumber(Math.round(days[day].high))} °C`,
    onOpen: showDay,
    onFrame,
    picks: extremeDays(days).map(({ name, day, key, unit }) => ({
      name,
      value: `${formatNumber(days[day][key])} ${unit}`,
      note: formatShortDate(dateOf(day)),
      visit: () => {
        if (scene.target === "storm") frame.choose("galaxy");
        scene.show(day);
      },
    })),
    keys: [{ key: "c", show: "C", does: "Change the colour", act: nextLens }],
  });

  function showDay(day) {
    const { low, high, wind, windFrom, rain, humidity, pressure } = days[day];
    $("day-title").textContent = formatDate(dateOf(day));
    $("day-air").textContent = `${formatDegrees(low)} to ${formatDegrees(high)}`;
    $("day-wind").textContent = formatWind(wind, windFrom);
    $("day-rain").textContent = formatRain(rain);
    $("day-humidity").textContent = `${Math.round(humidity)} %`;
    $("day-pressure").textContent = `${Math.round(pressure)} hPa`;
    $("day-link").href = archiveUrl(dateOf(day));
    plate.show(record, day);
  }

  function onFrame({ zoom, blocked }) {
    const { hour, morph, storm } = scene;
    const taken = [...blocked];
    const calm = frame.labels ? 1 - storm : 0;
    placeReader(hour, taken, frame.open === null ? calm : 0);
    seasons.update(scene, { presence: calm * (1 - smoothstep(0.05, 0.35, morph)), zoom, blocked: taken });
    years.update(scene, { presence: calm * smoothstep(0.65, 0.95, morph), zoom, blocked: taken });
    if (frame.open !== null) plate.setHour(scene.heldHour);
    if (frame.sounding) audio.update(weatherAt(record, hour), storm);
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

  function setLens(name) {
    const { ramp, range, unit } = LENSES[name];
    scene.field.setLens(name);
    $("lens").value = name;
    $("legend-bar").style.background = `linear-gradient(90deg, ${ramp.join(", ")})`;
    $("legend-low").textContent = formatNumber(range[0]);
    $("legend-high").textContent = `${formatNumber(range[1])} ${unit}`;
  }

  function nextLens() {
    const names = Object.keys(LENSES);
    setLens(names[(names.indexOf($("lens").value) + 1) % names.length]);
  }

  $("lens").append(...Object.entries(LENSES).map(([value, { name }]) => new Option(name, value)));
  $("lens").addEventListener("change", () => setLens($("lens").value));
  setLens("temperature");
  $("about-catalog").textContent = `${record.count.toLocaleString("en-GB")} hours over ${days.length.toLocaleString("en-GB")} days, none missing`;
  $("about-span").textContent = `${FIRST_YEAR} to ${FIRST_YEAR + YEARS - 1}`;

  scene.start();
  loader.done();
}

async function loadRecord() {
  const response = await fetch(DATA_URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return decodeRecord(await response.arrayBuffer());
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
  loader.fail(`The weather record did not load: ${error.message}`);
});
