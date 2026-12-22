// The interface around every sculpture. It tours the views, names what the pointer is on, opens one item
// at a time as a card, and fades out of the way in full screen.
//
// The page supplies #stage, #loader, a .title, and the contents of #card and #about. The piece supplies
//   scene    its Sculpture, loaded
//   item     { a: "a day", another: "Another day", hint: "a coil to open its day" }
//   range    { label, stops, text(stop), set(stop) }, where stop 0 leaves everything visible
//   sound    (on) => {}, or nothing for a silent piece
//   nameOf   (index) => the few words shown at the pointer
//   onOpen   (index) => fills #card
//   onFocus  (index | null, isOpen) => the item under the pointer or in the card has changed
//   onFrame  ({ zoom, blocked }) => each frame, with the rectangles its labels must avoid
//   picks    [{ name, value, note, visit() }], shortcuts listed in #picks
//   keys     [{ key, show, does, act }] of its own
import "./frame.css";
import { anotherButton, closeButton, interfaceOf, picksOf, toolsOf } from "./parts.js";

const REST_MS = 3000;
const MEASURE_MS = 250;
const PANELS = [".title", ".bar", ".line", ".dock", "#card", "#about"];
// Where frame.css lets an open card stand in for the controls: under the work, or beside it.
const CARD_BELOW = matchMedia("(max-width: 700px) and (orientation: portrait)");
const CARD_BESIDE = matchMedia("(max-height: 420px)");
const TOUCH = matchMedia("(hover: none)");
const CALM = matchMedia("(prefers-reduced-motion: reduce)");
const $ = (id) => document.getElementById(id);

export class Frame {
  constructor({ name, scene, item, range, sound, nameOf, onOpen, onFocus = () => {}, onFrame = () => {}, picks = [], keys = [] }) {
    Object.assign(this, { name, scene, range, sound, nameOf, onOpen, onFocus });
    this.hint = `Drag to turn it. ${TOUCH.matches ? "Tap" : "Click"} ${item.hint}.`;
    this.playing = true;
    this.met = false; // the visitor has opened an item or chosen a view, so the hint has done its work
    this.open = null;
    this.hovered = null;
    this.labels = true;
    this.sounding = false;
    this.full = false;
    this.asleep = false; // full screen with nobody moving
    this.panels = [];
    this.measured = -Infinity;

    this.keys = this.listKeys(keys);
    this.build({ item, picks });
    this.wire(picks);

    scene.onPhase = () => this.showView();
    scene.onHover = (index) => this.hover(index);
    scene.onSelect = (index) => this.hold(index);
    scene.onFrame = ({ zoom, cycle }) => {
      this.tick(cycle);
      onFrame({ zoom, blocked: this.blocked() });
    };
    scene.setReducedMotion(CALM.matches);
    this.setRange(0);
    this.showView();
    this.layOut();
  }

  build({ item, picks }) {
    const { scene, range, sound } = this;
    const views = Object.entries(scene.states).map(([name, state]) => ({ name, ...state }));
    document.querySelector(".title").insertAdjacentHTML("afterend", interfaceOf({ views, range, sound, item }));
    this.card = $("card");
    this.card.querySelector("header").insertAdjacentHTML("beforeend", closeButton("card-close"));
    this.card.querySelector(".source").insertAdjacentHTML("beforebegin", anotherButton(item));
    this.about = $("about");
    this.card.tabIndex = -1;
    this.about.tabIndex = -1;
    this.about.querySelector("header").insertAdjacentHTML("beforeend", closeButton("about-close"));
    this.about.insertAdjacentHTML("beforeend", toolsOf(this.keys.filter(({ does }) => does)));
    if (picks.length) $("picks").innerHTML = picksOf(picks);
    this.views = new Map(
      [...document.querySelectorAll('input[name="view"]')].map((input) => [
        input.value,
        { input, progress: input.parentElement.querySelector(".progress") },
      ])
    );
  }

  /* ------------------------------------------------------------- views */

  // Playing tours the views. Choosing one stays there, and playing again goes on from it.
  setPlaying(on) {
    this.playing = on;
    this.scene.setPaused(!on);
    if (on && !this.scene.calm) this.scene.setMode("auto");
    const label = on ? "Pause" : "Play";
    document.body.classList.toggle("is-paused", !on);
    $("play").setAttribute("aria-label", label);
    $("play").title = `${label} (Space)`;
  }

  choose(view) {
    this.met = true;
    this.scene.setMode(view);
    this.showView();
  }

  showView() {
    const current = this.scene.target;
    for (const [name, { input, progress }] of this.views) {
      input.checked = name === current;
      progress.style.transform = "scaleX(0)";
    }
    $("line").textContent = this.met ? this.scene.states[current].caption : this.hint;
  }

  /* ------------------------------------------------------------- items */

  hover(index) {
    this.hovered = index;
    $("tip").hidden = index === null || index === this.open;
    if (!$("tip").hidden) $("tip").textContent = this.nameOf(index);
    if (this.open === null) this.onFocus(index, false);
  }

  hold(index) {
    this.setAbout(false);
    const fromButton = document.activeElement === $("surprise");
    this.open = index;
    this.card.hidden = index === null;
    document.body.classList.toggle("has-card", index !== null);
    if (index !== null) {
      this.met = true;
      this.onOpen(index);
      this.card.scrollTop = 0;
      if (fromButton && !this.pointing) this.card.focus({ preventScroll: true }); // its button is about to hide
      $("voice").textContent = this.nameOf(index);
    }
    this.onFocus(index ?? this.hovered, index !== null);
    this.hover(this.hovered);
    this.showView();
    this.layOut();
  }

  close() {
    const inside = this.card.contains(document.activeElement) && !this.pointing;
    this.scene.select(null);
    if (inside) $("surprise").focus();
  }

  setRange(stop) {
    const text = this.range.text(stop);
    $("range").value = stop;
    $("range").setAttribute("aria-valuetext", text);
    $("range-text").textContent = text;
    this.range.set(stop);
  }

  /* ------------------------------------------------------------- tools */

  setSound(on) {
    this.sounding = on;
    this.sound(on);
    for (const button of document.querySelectorAll("#sound, [data-sound]")) button.setAttribute("aria-pressed", String(on));
  }

  setLabels(on) {
    this.labels = on;
    $("labels").checked = on;
  }

  setAbout(on) {
    if (on === !this.about.hidden) return;
    if (on && this.open !== null) this.scene.select(null);
    const inside = this.about.contains(document.activeElement) && !this.pointing;
    this.about.hidden = !on;
    $("about-toggle").setAttribute("aria-expanded", String(on));
    document.body.classList.toggle("has-about", on);
    if (on) this.about.focus({ preventScroll: true });
    else if (inside) $("about-toggle").focus();
  }

  async saveStill() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await this.scene.still());
    link.download = `${this.name}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    this.say("Image saved");
  }

  say(message) {
    $("toast").textContent = message;
    $("toast").classList.add("is-shown");
    clearTimeout(this.saying);
    this.saying = setTimeout(() => $("toast").classList.remove("is-shown"), 2200);
  }

  /* ------------------------------------------------------- full screen */

  setFull(on) {
    if (on === this.full) return;
    this.full = on;
    document.body.classList.toggle("is-full", on);
    $("full").setAttribute("aria-pressed", String(on));
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
    this.wake();
    this.keepAwake();
    this.layOut();
  }

  // As in a video player, the controls leave when nobody moves and return with the first movement. The tap
  // that brings them back does nothing else.
  wake(pressed = false) {
    clearTimeout(this.resting);
    if (this.asleep) {
      this.asleep = false;
      document.body.classList.remove("is-asleep");
      if (!pressed) this.scene.setHoverable(true);
    }
    if (this.full) this.resting = setTimeout(() => this.rest(), REST_MS);
  }

  rest() {
    if (this.open !== null || !this.about.hidden || document.querySelector(":focus-visible")) {
      this.wake();
      return;
    }
    this.asleep = true;
    document.body.classList.add("is-asleep");
    this.scene.setHoverable(false);
  }

  // The browser drops the lock whenever the page is hidden, so this runs again when it returns.
  async keepAwake() {
    if (this.full && !document.hidden) {
      this.lock = await navigator.wakeLock?.request("screen").catch(() => null);
    } else {
      this.lock?.release();
      this.lock = null;
    }
  }

  /* ------------------------------------------------------------ layout */

  tick(cycle) {
    const { scene } = this;
    this.views.get(scene.target).progress.style.transform = `scaleX(${cycle ?? 0})`;
    if ($("reset").hidden === scene.orbit.away) $("reset").hidden = !scene.orbit.away;
    const tip = $("tip");
    if (tip.hidden || !scene.pointer) return;
    const { x, y } = scene.pointer;
    const left = Math.min(x + 14, scene.viewport.width - tip.offsetWidth - 12);
    const top = y + 60 < scene.viewport.height ? y + 20 : y - 44;
    tip.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
  }

  layOut() {
    this.measured = -Infinity;
    this.scene.setInset(this.inset);
  }

  // Height the interface takes from the bottom of the window. In full screen it floats over the work.
  get inset() {
    const above = (panel) => Math.max(0, window.innerHeight - panel.getBoundingClientRect().top);
    if (this.open !== null && CARD_BELOW.matches) return above(this.card);
    if (this.full || (this.open !== null && CARD_BESIDE.matches)) return 0;
    return above(document.querySelector(".controls"));
  }

  // Rectangles the panels take on screen, so labels can keep clear of them.
  blocked() {
    const now = performance.now();
    if (now - this.measured > MEASURE_MS) {
      this.measured = now;
      this.panels = PANELS.flatMap((selector) => {
        const { x, y, width: w, height: h } = document.querySelector(selector).getBoundingClientRect();
        return w ? [{ x, y, w, h }] : [];
      });
    }
    return this.panels;
  }

  /* ------------------------------------------------------------- input */

  // One table for the handler and for the list in About. A key without `does` stays off the list.
  listKeys(own) {
    const { orbit } = this.scene;
    const views = Object.keys(this.scene.states);
    return [
      { key: " ", show: "Space", does: "Play or pause", act: () => this.setPlaying(!this.playing) },
      ...views.map((view, i) => ({
        key: String(i + 1),
        show: `1 to ${views.length}`,
        does: i === 0 && "Choose a view",
        act: () => this.choose(view),
      })),
      { key: "n", show: "N", does: "Open another at random", act: () => this.scene.recall() },
      { key: "f", show: "F", does: "Full screen", act: () => this.setFull(!this.full) },
      ...(this.sound ? [{ key: "s", show: "S", does: "Sound", act: () => this.setSound(!this.sounding) }] : []),
      ...own,
      { key: "l", show: "L", does: "Labels", act: () => this.setLabels(!this.labels) },
      { key: "p", show: "P", does: "Save an image", act: () => this.saveStill() },
      { key: "r", show: "R", does: "Reset view", act: () => orbit.reset() },
      { key: "ArrowLeft", show: "Arrows", does: "Turn", act: () => orbit.nudge(0, -0.12) },
      { key: "ArrowRight", act: () => orbit.nudge(0, 0.12) },
      { key: "ArrowUp", act: () => orbit.nudge(-0.1, 0) },
      { key: "ArrowDown", act: () => orbit.nudge(0.1, 0) },
      { key: "+", show: "+ and −", does: "Zoom", act: () => orbit.zoomBy(0.88) },
      { key: "=", act: () => orbit.zoomBy(0.88) },
      { key: "-", act: () => orbit.zoomBy(1.14) },
      { key: "i", show: "I", does: "About", act: () => this.setAbout(this.about.hidden) },
      { key: "Escape", show: "Esc", does: "Close", act: () => this.escape() },
    ];
  }

  escape() {
    if (!this.about.hidden) this.setAbout(false);
    else if (this.open !== null) this.close();
    else this.setFull(false);
  }

  press(event) {
    this.wake();
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const on = (selector) => event.target.closest?.(selector);
    if (on("select")) return;
    if (event.key.startsWith("Arrow") && on("input[type=range], input[type=radio], #about")) return;
    if (event.key === " " && on("button, input, a")) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const entry = this.keys.find((candidate) => candidate.key === key);
    if (!entry) return;
    event.preventDefault();
    entry.act();
  }

  wire(picks) {
    this.listening = new AbortController();
    const on = (target, type, handler) => target?.addEventListener(type, handler, { signal: this.listening.signal });
    on($("play"), "click", () => this.setPlaying(!this.playing));
    for (const [view, { input }] of this.views) {
      on(input, "change", () => this.choose(view));
      on(input, "click", () => this.choose(view)); // choosing the view on show keeps it there
    }
    on($("range"), "input", () => this.setRange(Number($("range").value)));
    on($("surprise"), "click", () => this.scene.recall());
    on($("another"), "click", () => this.scene.recall());
    on($("reset"), "click", () => this.scene.orbit.reset());
    for (const button of document.querySelectorAll("#sound, [data-sound]")) on(button, "click", () => this.setSound(!this.sounding));
    on($("full"), "click", () => this.setFull(!this.full));
    on($("about-toggle"), "click", () => this.setAbout(this.about.hidden));
    on($("about-close"), "click", () => this.setAbout(false));
    on($("card-close"), "click", () => this.close());
    on($("labels"), "change", () => this.setLabels($("labels").checked));
    on($("still"), "click", () => this.saveStill());
    on($("picks"), "click", ({ target }) => {
      const pick = target.closest(".pick");
      if (!pick) return;
      this.setRange(0);
      picks[pick.dataset.pick].visit();
    });

    on(window, "keydown", (event) => this.press(event));
    on(window, "pointermove", () => this.wake());
    on(window, "pointerdown", () => this.wake(true));
    for (const type of ["pointerup", "pointercancel"]) {
      on(window, type, () => {
        if (!this.asleep && !this.scene.hoverable) this.scene.setHoverable(true);
      });
    }
    on(document, "fullscreenchange", () => {
      if (!document.fullscreenElement) this.setFull(false);
    });
    on(document, "visibilitychange", () => this.keepAwake());
    on(CALM, "change", () => this.scene.setReducedMotion(CALM.matches));

    // A control chosen with a pointer gives the keyboard back to the artwork. One reached with Tab keeps it.
    on(document, "pointerdown", () => (this.pointing = true));
    on(document, "keydown", () => (this.pointing = false));
    for (const type of ["change", "click"]) {
      on(document, type, ({ target }) => {
        const control = target.closest("button, select, input");
        if (this.pointing && (type === "change" || control?.matches("button"))) control?.blur();
      });
    }

    this.measuring = new ResizeObserver(() => {
      const { offsetHeight } = document.querySelector(".controls");
      document.documentElement.style.setProperty("--controls", `${offsetHeight}px`);
      this.layOut();
    });
    this.measuring.observe(document.querySelector(".controls"));
    this.measuring.observe(this.card);
    on(window, "resize", () => this.layOut());
  }
}

/* --------------------------------------------------------------- loading */

export const loader = {
  progress(fraction) {
    $("loader").classList.remove("is-waiting");
    $("loader-fill").style.transform = `scaleX(${fraction})`;
  },
  done() {
    requestAnimationFrame(() => $("loader").classList.add("is-done"));
  },
  fail(message) {
    $("loader").classList.add("has-failed");
    $("loader-label").textContent = message;
  },
};

export function setFact(id, value) {
  $(id).textContent = value || "";
  $(id).parentElement.hidden = !value;
}
