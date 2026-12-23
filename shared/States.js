// The control that chooses a view, and the invitation to the next one. The page supplies the radios named
// "mode" in a .segmented fieldset inside .dock, each label with a data-invite in the visitor's words.
import "./states.css";
import { Nudge } from "./Nudge.js";

const EDGE = 12; // pixels kept between the invitation and the side of the window

export class States {
  // `choose(name)` changes the view. `isBusy()` is true while the invitation would be in the way.
  constructor({ choose, isBusy }) {
    this.choose = choose;
    this.isBusy = isBusy;
    this.dock = document.querySelector(".dock");
    this.group = this.dock.querySelector(".segmented");
    this.indicator = this.group.querySelector(".segmented-indicator");
    this.inputs = [...this.group.querySelectorAll('input[name="mode"]')];
    this.nudge = new Nudge(this.inputs.map((input) => input.value));
    this.marked = null;
    this.last = performance.now();

    this.invite = document.createElement("button");
    this.invite.type = "button";
    this.invite.className = "invite";
    this.invite.hidden = true;
    this.inviteName = document.createElement("strong");
    this.inviteText = document.createElement("span");
    this.invite.append(this.inviteName, " ", this.inviteText);
    this.group.after(this.invite);

    this.listening = new AbortController();
    const { signal } = this.listening;
    for (const input of this.inputs) input.addEventListener("change", () => choose(input.value), { signal });
    this.invite.addEventListener("click", (event) => this.accept(event), { signal });
    this.sizing = new ResizeObserver(() => this.layOut());
    this.sizing.observe(this.group);
  }

  get names() {
    return this.nudge.names;
  }

  // The view the sculpture has entered, whoever chose it.
  show(name) {
    for (const input of this.inputs) input.checked = input.value === name;
    this.nudge.enter(name);
    this.layOut();
    this.tick();
  }

  layOut() {
    const label = this.inputs.find((input) => input.checked).parentElement;
    this.indicator.style.width = `${label.offsetWidth}px`;
    this.indicator.style.transform = `translateX(${label.offsetLeft}px)`;
    if (!this.invite.hidden) this.place();
  }

  // One frame. Time stops while the visitor is busy, while they point at the invitation, and while the page
  // is hidden, when no frames come.
  tick() {
    const now = performance.now();
    const seconds = Math.min(1, (now - this.last) / 1000);
    this.last = now;
    const busy = this.isBusy();
    if (!busy && !this.invite.matches(":hover, :focus-visible")) this.nudge.advance(seconds);
    const { next, speaks } = this.nudge;
    if (next !== this.marked) {
      this.marked = next;
      for (const input of this.inputs) input.parentElement.classList.toggle("is-next", input.value === next);
    }
    const hidden = busy || !speaks;
    if (hidden === this.invite.hidden) return;
    if (!hidden) {
      const { parentElement: label } = this.input(next);
      this.inviteName.textContent = label.textContent.trim();
      this.inviteText.textContent = label.dataset.invite;
    }
    this.invite.hidden = hidden;
    if (!hidden) this.place();
  }

  input(name) {
    return this.inputs.find((input) => input.value === name);
  }

  // Above its tab, and inside the window.
  place() {
    const dock = this.dock.getBoundingClientRect();
    const tab = this.input(this.marked).parentElement.getBoundingClientRect();
    const width = this.invite.offsetWidth;
    const middle = tab.left + tab.width / 2;
    const left = Math.max(EDGE, Math.min(window.innerWidth - EDGE - width, middle - width / 2));
    this.invite.style.left = `${left - dock.left}px`;
    this.invite.style.setProperty("--tip", `${middle - left}px`);
  }

  accept(event) {
    const input = this.input(this.marked);
    this.choose(input.value);
    if (event.detail === 0) input.focus(); // pressed from the keyboard, which needs somewhere to go on from
  }

  dispose() {
    this.listening.abort();
    this.sizing.disconnect();
    this.invite.remove();
  }
}
