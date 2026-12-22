// The markup Frame.js puts around a sculpture. Words come from the piece, icons from here.
const line = (paths) =>
  `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

const ICONS = {
  pause: line('<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2"/>'),
  play: line('<path d="M5 3.2v9.6l7.6-4.8Z" fill="currentColor"/>'),
  reset: line('<path d="M2.75 8a5.25 5.25 0 1 0 1.6-3.77M2.5 2.75v2.5H5"/>'),
  silent: line('<path d="M2.5 6.2v3.6h2.3L8 12.5v-9L4.8 6.2ZM10.8 6.3l3.4 3.4M14.2 6.3l-3.4 3.4"/>'),
  sounding: line('<path d="M2.5 6.2v3.6h2.3L8 12.5v-9L4.8 6.2ZM10.6 6a2.9 2.9 0 0 1 0 4M12.5 4.2a5.4 5.4 0 0 1 0 7.6"/>'),
  grow: line('<path d="M6 2.75H2.75V6M10 2.75h3.25V6M13.25 10v3.25H10M6 13.25H2.75V10"/>'),
  shrink: line('<path d="M2.75 6H6V2.75M13.25 6H10V2.75M10 13.25V10h3.25M6 13.25V10H2.75"/>'),
  about: line('<circle cx="8" cy="8" r="6"/><path d="M8 7.2v3.6M8 5.1v.01"/>'),
  close: line('<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>'),
};

const iconButton = (id, label, key, ...icons) =>
  `<button id="${id}" class="icon-button" type="button" aria-label="${label}" title="${label}${key ? ` (${key})` : ""}">${icons.map((name) => ICONS[name]).join("")}</button>`;

const wordButton = (id, label, key, attributes, ...icons) =>
  `<button id="${id}" class="word-button" type="button" title="${label} (${key})" ${attributes}>${icons.map((name) => ICONS[name]).join("")}<span>${label}</span></button>`;

export function interfaceOf({ views, range, sound, item }) {
  return `
    <div class="bar" role="group" aria-label="Tools">
      ${wordButton("reset", "Reset view", "R", "hidden", "reset")}
      ${sound ? wordButton("sound", "Sound", "S", 'aria-pressed="false"', "silent", "sounding") : ""}
      ${wordButton("full", "Full screen", "F", 'aria-pressed="false"', "grow", "shrink")}
      ${wordButton("about-toggle", "About", "I", 'aria-expanded="false" aria-controls="about"', "about")}
    </div>
    <div class="controls">
      <div class="line">
        <p id="line"></p>
        <button id="surprise" class="pill-button" type="button" title="Show me ${item.a} (N)">Show me ${item.a}</button>
      </div>
      <section class="dock" aria-label="Views">
        ${iconButton("play", "Pause", "Space", "pause", "play")}
        <fieldset class="views">
          <legend class="sr-only">View</legend>
          ${views
            .map(
              ({ name, label, caption }) =>
                `<label title="${caption}"><input type="radio" name="view" value="${name}" /><span>${label}<i class="progress" aria-hidden="true"></i></span></label>`
            )
            .join("")}
        </fieldset>
        <div class="range">
          <span id="range-text" class="range-text" aria-hidden="true"></span>
          <input id="range" type="range" min="0" max="${range.stops}" value="0" aria-label="${range.label}" />
        </div>
      </section>
    </div>
    <p id="tip" class="tip" aria-hidden="true" hidden></p>
    <p id="toast" class="toast" role="status"></p>
    <p id="voice" class="sr-only" role="status"></p>`;
}

export const closeButton = (id) => iconButton(id, "Close", "Esc", "close");

export const anotherButton = (item) => `<button id="another" class="button" type="button">${item.another}</button>`;

export const picksOf = (picks) =>
  picks
    .map(
      ({ name, value, note }, i) =>
        `<button type="button" class="pick" data-pick="${i}"><span class="pick-name">${name}</span><span class="pick-value">${value}</span><span class="pick-note">${note}</span></button>`
    )
    .join("");

export const toolsOf = (keys) => `
  <section class="about-tools">
    <label class="switch">
      <input id="labels" type="checkbox" role="switch" checked />
      <span class="switch-track" aria-hidden="true"></span>
      <span>Show labels</span>
    </label>
    <button id="still" class="button" type="button">Save an image</button>
  </section>
  <section class="about-keys">
    <h3>Keyboard</h3>
    <dl id="keys" class="keys">
      ${keys.map(({ show, does }) => `<div><dt><kbd>${show}</kbd></dt><dd>${does}</dd></div>`).join("")}
    </dl>
  </section>`;
