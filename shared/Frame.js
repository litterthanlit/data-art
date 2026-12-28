// What every piece has around its sculpture: the About sheet, the way out of a held item's card, a quiet view
// for rooms and projectors, and saving a still. The page supplies #about-toggle, #about-sheet, #about-close,
// #inspector, #card-close, #recall, #quiet and #still.
import "./frame.css";

const STIR_MS = 2600;
const MEASURE_MS = 250;
const PANELS = [".title", ".dock", ".hint", ".inspector", ".about-sheet"];

export class Frame {
  // `still()` answers with a Blob of the artwork. `onQuiet(on)` hears the quiet view open and close.
  // `setHoverable(on)` lets the artwork answer the pointer or not, and turning it off lets go of a held item.
  constructor({ name, still, setHoverable, onQuiet = () => {} }) {
    this.name = name;
    this.still = still;
    this.setHoverable = setHoverable;
    this.onQuiet = onQuiet;
    this.quiet = false;
    this.aboutOpen = false;
    this.sheet = document.getElementById("about-sheet");
    this.aboutToggle = document.getElementById("about-toggle");
    this.quietButton = document.getElementById("quiet");
    this.card = document.getElementById("inspector");
    this.closedCard = null;
    this.panels = [];
    this.measured = -Infinity;

    this.exit = document.createElement("button");
    this.exit.type = "button";
    this.exit.className = "quiet-exit";
    this.exit.textContent = "Show controls";
    this.exit.hidden = true;
    this.toast = document.createElement("p");
    this.toast.className = "toast";
    this.toast.setAttribute("role", "status");
    document.body.append(this.exit, this.toast);

    this.measuring = new ResizeObserver(([dock]) => {
      document.documentElement.style.setProperty("--dock-height", `${dock.target.offsetHeight}px`);
    });
    this.measuring.observe(document.querySelector(".dock"));

    this.listening = new AbortController();
    const on = (target, type, handler) => target.addEventListener(type, handler, { signal: this.listening.signal });
    on(this.aboutToggle, "click", () => this.setAbout(!this.aboutOpen));
    on(document.getElementById("about-close"), "click", () => {
      this.setAbout(false);
      this.aboutToggle.focus();
    });
    const close = document.getElementById("card-close"); // a piece with nothing to hold has no card
    if (close) on(close, "click", () => this.closeCard());
    on(window, "pointermove", (event) => this.leaveCard(event));
    on(window, "pointerdown", () => this.leaveCard());
    on(document.getElementById("still"), "click", () => this.saveStill());
    on(this.quietButton, "click", () => this.setQuiet(true));
    on(this.exit, "click", () => this.setQuiet(false));
    on(window, "pointermove", () => this.stir());
    on(window, "pointerdown", () => this.stir());
    on(document, "fullscreenchange", () => {
      if (!document.fullscreenElement) this.setQuiet(false);
      else if (!this.quiet) document.exitFullscreen(); // quiet view ended before full screen had begun
    });
    on(document, "visibilitychange", () => this.keepAwake());
    // A control chosen with a pointer gives the keyboard back to the artwork. One reached with Tab keeps it.
    on(document, "pointerdown", () => (this.pointing = true));
    on(document, "keydown", () => (this.pointing = false));
    on(document, "change", ({ target }) => {
      if (this.pointing && target.matches("select, input:not([type=range])")) target.blur();
    });
  }

  // Answers true when it used the key.
  key(event) {
    const key = event.key.toLowerCase();
    if (key === "i") this.setAbout(!this.aboutOpen);
    else if (key === "h") {
      this.setQuiet(!this.quiet);
      if (this.quiet) this.say("Press H to bring the controls back");
    } else if (key === "p") this.saveStill();
    else if (key === "escape" && this.quiet) this.setQuiet(false);
    else if (key === "escape" && this.aboutOpen) this.setAbout(false);
    else return false;
    event.preventDefault();
    return true;
  }

  setAbout(open) {
    this.aboutOpen = open;
    this.sheet.hidden = !open;
    this.aboutToggle.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("about-open", open);
  }

  // A pointer that closed the card is still where the card was, over whatever lies behind it. The artwork
  // waits for it to leave that place or press again, or the next card would open there at once.
  closeCard() {
    const place = this.card.getBoundingClientRect();
    this.setHoverable(false);
    if (this.pointing) {
      this.closedCard = place;
    } else {
      this.setHoverable(true);
      document.getElementById("recall").focus();
    }
  }

  leaveCard(event) {
    if (!this.closedCard || this.quiet) return;
    const { left, right, top, bottom } = this.closedCard;
    if (event && event.clientX > left && event.clientX < right && event.clientY > top && event.clientY < bottom) return;
    this.closedCard = null;
    this.setHoverable(true);
  }

  setQuiet(on) {
    if (on === this.quiet) return;
    this.quiet = on;
    if (on) this.setAbout(false);
    const leaving = document.activeElement === this.exit;
    document.body.classList.toggle("is-quiet", on);
    this.exit.hidden = !on;
    if (on) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      this.stir();
      document.activeElement?.blur();
    } else {
      if (document.fullscreenElement) document.exitFullscreen();
      if (leaving) this.quietButton.focus();
    }
    this.keepAwake();
    this.onQuiet(on);
  }

  stir() {
    if (!this.quiet) return;
    document.body.classList.add("is-stirred");
    clearTimeout(this.stirring);
    this.stirring = setTimeout(() => document.body.classList.remove("is-stirred"), STIR_MS);
  }

  // The browser drops the lock whenever the page is hidden, so this runs again when it returns.
  async keepAwake() {
    if (this.quiet && !document.hidden) {
      this.awake = await navigator.wakeLock?.request("screen").catch(() => null);
    } else {
      this.awake?.release();
      this.awake = null;
    }
  }

  async saveStill() {
    const blob = await this.still();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${this.name}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    this.say("Still saved");
  }

  say(message) {
    this.toast.textContent = message;
    this.toast.classList.add("is-shown");
    clearTimeout(this.saying);
    this.saying = setTimeout(() => this.toast.classList.remove("is-shown"), 2200);
  }

  // Rectangles the panels take on screen, so labels can keep clear of them.
  blocked() {
    const now = performance.now();
    if (now - this.measured > MEASURE_MS) {
      this.measured = now;
      this.panels = PANELS.flatMap((selector) => {
        const { x, y, width: w, height: h } = document.querySelector(selector)?.getBoundingClientRect() ?? {};
        return w ? [{ x, y, w, h }] : [];
      });
    }
    return this.panels;
  }

  // Height the controls take from the bottom of the window.
  get inset() {
    return this.quiet ? 0 : window.innerHeight - document.querySelector(".dock").getBoundingClientRect().top;
  }

  dispose() {
    this.listening.abort();
    this.measuring.disconnect();
    this.setAbout(false);
    document.body.classList.remove("is-quiet", "is-stirred");
    this.exit.remove();
    this.toast.remove();
  }
}
