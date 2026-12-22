// The light version of a piece: the same artwork in ink on paper. The page supplies #paper, a switch, and a
// script in its head that sets data-paper from the last visit before anything is painted.
import "./paper.css";

const KEY = "paper";

export class Paper {
  // `onChange(sheet)` hears the colour of the paper, or null for the dark version.
  constructor(onChange) {
    this.onChange = onChange;
    this.root = document.documentElement;
    this.input = document.getElementById("paper");
    this.bar = document.querySelector('meta[name="theme-color"]');
    this.night = this.bar.content;
    this.on = this.root.hasAttribute("data-paper");
    this.listening = new AbortController();
    this.input.addEventListener("change", () => this.set(this.input.checked), { signal: this.listening.signal });
    this.show();
  }

  toggle() {
    this.set(!this.on);
  }

  set(on) {
    this.on = on;
    this.input.checked = on;
    try {
      if (on) localStorage.setItem(KEY, "on");
      else localStorage.removeItem(KEY);
    } catch {
      // A browser that keeps nothing still shows the paper for this visit.
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || !document.startViewTransition) this.show();
    else document.startViewTransition(() => this.show()).ready.catch(() => {}); // cut short by the next one
  }

  show() {
    this.input.checked = this.on;
    this.root.toggleAttribute("data-paper", this.on);
    const sheet = this.on ? getComputedStyle(this.root).getPropertyValue("--bg").trim() : null;
    this.bar.content = sheet ?? this.night;
    this.onChange(sheet);
  }

  dispose() {
    this.listening.abort();
    this.bar.content = this.night;
  }
}
