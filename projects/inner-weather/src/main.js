import "./styles.css";
import { WeatherChoir } from "./audio/WeatherChoir.js";
import { dateWords, recordDays, weatherWords } from "./ui/words.js";
import { Walker, todayIn } from "./world/Walker.js";
import { World } from "./world/World.js";
import { dayIndexOf } from "./world/almanac.js";
import { PIGMENTS } from "./world/pigments.js";
import { loadWorld } from "./world/loadWorld.js";
import { Room, WALLS, viewOf } from "./world/rooms.js";

const DAY_SECONDS = 150; // how long the world takes to live through one day
const ARRIVAL_HOUR = 6.5;
const ARRIVAL_YEAR = 2021;
const CAPTION_PRESENCE = 0.55; // how much of the view a day fills before it is named
const CAPTION_WAIT = 0.7; // seconds beside a day before its name appears
const IDLE_SECONDS = 14;

const root = document.documentElement;
const element = (id) => document.getElementById(id);
const wall = new URLSearchParams(location.search).get("wall");
const view = viewOf(wall, location.search);
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

if (wall in WALLS) root.dataset.wall = wall;

start().catch((error) => {
  console.error(error);
  root.dataset.state = "failed";
  element("loading").textContent = /WebGL|wall/.test(error.message)
    ? error.message
    : "The world did not load. Check your connection and reload the page.";
});

async function start() {
  if (wall !== null && !(wall in WALLS)) throw new Error(`There is no wall called "${wall}". Use ${Object.keys(WALLS).join(", ")}.`);
  if (!document.createElement("canvas").getContext("webgl2")) throw new Error("This world needs WebGL 2, and this browser has it turned off.");
  const small = Math.min(screen.width, screen.height) < 600;
  const { record, pigments } = await loadWorld({
    small,
    onProgress: (share) => (element("loading").textContent = `Mixing paint, ${Math.round(share * 100)}%`),
  });
  const world = new World({ stage: element("stage"), record, pigments });
  live(world);
}

function live(world) {
  const records = recordDays(world.days);
  const choir = new WeatherChoir();
  const room = new Room(wall);
  const walker = new Walker({ surface: element("stage"), onTap: () => release() });
  let clock = ARRIVAL_HOUR;
  let paused = false;
  let fade = 0;
  let last = performance.now();
  let sinceListen = 0;

  /* ---------------------------------------------------------- the visit */

  // ?at=2023-11-19T13 opens on a date and an hour. Without it you arrive on today's date.
  function arrive() {
    const at = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{1,2}(?:\.\d+)?))?$/.exec(new URLSearchParams(location.search).get("at") ?? "");
    const day = at ? dayIndexOf(+at[1], +at[2], +at[3]) : -1;
    if (world.days[day]) {
      walker.standFacing(day, world.days[day]);
      clock = Math.min(23.99, Number(at[4] ?? 12));
    } else {
      walker.standBefore(todayIn(ARRIVAL_YEAR));
      clock = ARRIVAL_HOUR;
    }
  }

  function enter(withSound) {
    if (root.dataset.state === "inside") return;
    root.dataset.state = "inside";
    walker.enabled = true;
    walker.stir();
    setSound(withSound);
    teach();
  }

  function setSound(on) {
    choir.setEnabled(on);
    element("sound").setAttribute("aria-pressed", String(on));
  }

  function release() {
    const { x, z, yaw } = walker.pose;
    world.gust(x + Math.sin(yaw) * 6, z - Math.cos(yaw) * 6);
    lesson("tap");
  }

  /* ---------------------------------------------------------- frame */

  function frame(now) {
    requestAnimationFrame(frame);
    const seconds = (now - last) / 1000;
    last = now;
    world.watchPace(seconds);
    const delta = Math.min(seconds, 0.1);
    const led = room.following();

    if (led) {
      Object.assign(walker.pose, led.pose);
      clock = led.clock;
      world.time = led.time - delta;
      world.gusts = led.gusts;
      world.blown = led.blown;
    } else if (!paused) {
      clock = (clock + (delta * 24 * (calm.matches ? 0.3 : 1)) / DAY_SECONDS) % 24;
      walker.drifts = !calm.matches;
      walker.step(delta, world.around.slice(0, 160).map(({ day }) => world.days[day]));
    }
    world.still = calm.matches ? 1 : 0;

    fade = Math.min(1, fade + seconds / 2.4);
    world.fade = fade * fade * (3 - 2 * fade);
    const { weather, daylight } = world.frame(paused ? 0 : delta, walker.pose, clock, view);
    if (!led && root.dataset.state === "inside") {
      const { time, gusts, blown } = world;
      room.lead({ pose: { ...walker.pose }, clock, time, gusts, blown });
    }

    root.dataset.tone = daylight > 0.45 ? "day" : "night";
    root.toggleAttribute("data-idle", now - Math.max(walker.lastInput, moved) > IDLE_SECONDS * 1000);
    if (walker.walking) lesson("walk");
    if (walker.steering) lesson("look");
    nameDay(delta);

    sinceListen += delta;
    if (sinceListen > 0.2) {
      sinceListen = 0;
      choir.listen({ weather, pose: walker.pose, near: world.around, days: world.days, daylight });
    }
  }

  /* ---------------------------------------------------------- captions */

  let named = null;
  let beside = null;
  let besideFor = 0;

  function nameDay(delta) {
    const day = world.dominant(walker.pose, CAPTION_PRESENCE);
    besideFor = day === beside ? besideFor + delta : 0;
    beside = day;
    const caption = element("caption");
    if (day === null && besideFor > CAPTION_WAIT) {
      caption.toggleAttribute("data-shown", false);
      named = null;
    }
    // At a run the names would only flicker, so they wait until you slow down.
    if (day === null || day === named || besideFor < CAPTION_WAIT) return;
    named = day;
    element("caption-date").textContent = dateWords(day);
    element("caption-weather").textContent = weatherWords(world.days[day]);
    element("caption-note").textContent = records.get(day) ?? "";
    element("caption-paint").textContent = PIGMENTS[world.paintingAt(day)].title;
    caption.toggleAttribute("data-shown", true);
  }

  /* ---------------------------------------------------------- learning to move */

  const touchFirst = window.matchMedia("(pointer: coarse)").matches;
  const lessons = [
    ["look", "Drag to look around"],
    ["walk", touchFirst ? "Hold still to walk" : "Press and hold to walk"],
    ["tap", touchFirst ? "Tap to send a gust" : "Click to send a gust"],
  ];
  const learned = new Set();

  function teach() {
    const next = lessons.find(([name]) => !learned.has(name));
    const hint = element("hint");
    if (next) hint.textContent = next[1];
    hint.toggleAttribute("data-shown", Boolean(next));
  }

  function lesson(name) {
    if (learned.has(name) || root.dataset.state !== "inside") return;
    learned.add(name);
    element("hint").toggleAttribute("data-shown", false);
    setTimeout(teach, 1600);
  }

  /* ---------------------------------------------------------- controls */

  let moved = performance.now();
  window.addEventListener("pointermove", () => (moved = performance.now()));
  element("enter").addEventListener("click", () => enter(true));
  element("enter-quiet").addEventListener("click", () => enter(false));
  element("sound").addEventListener("click", () => setSound(!choir.enabled));
  element("about-open").addEventListener("click", () => element("about").showModal());
  element("fullscreen").addEventListener("click", toggleFullscreen);
  if (!document.fullscreenEnabled) element("fullscreen").hidden = true;

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.requestFullscreen().catch(() => {});
  }

  window.addEventListener("keydown", (event) => {
    if (root.dataset.state !== "inside" || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    if (element("about").open) return;
    // Space and Enter belong to a focused button.
    if ((event.code === "Space" || event.code === "Enter") && event.target.closest?.("button, a")) return;
    const actions = {
      Space: () => (paused = !paused),
      KeyR: arrive,
      KeyM: () => setSound(!choir.enabled),
      KeyF: toggleFullscreen,
      Enter: release,
    };
    if (!actions[event.code]) return;
    event.preventDefault();
    actions[event.code]();
  });
  window.addEventListener("resize", () => world.resize());
  document.addEventListener("visibilitychange", () => {
    if (!choir.context) return;
    if (document.hidden) choir.context.suspend();
    else if (choir.enabled) choir.context.resume();
  });

  arrive();
  root.dataset.state = "ready";
  for (const id of ["enter", "enter-quiet"]) element(id).disabled = false;
  if (wall) enter(false);
  requestAnimationFrame(frame);
}
