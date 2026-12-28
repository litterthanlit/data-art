// The Data Art ring. At rest it is one solid ring seen at a tilt. Play it and the same cells move into
// lines, particles, data and bars while it spins; let go and it swings round, drops back and closes up.

const TAU = Math.PI * 2;
const SIZE = 64; // the drawing's square, in its own units
const RADIUS = 30;
const HOLE = 0.6; // the inner edge, as a share of the radius
const TILT = 0.6; // how round the ring looks: 0 is edge-on, 1 is face-on
const LIFT = 0.22; // how far it opens in the swing after release
const CRUISE = 0.9; // radians a second while playing
const MORPH = 0.6; // seconds from one form to the next
const HOLD = 1.5; // seconds between forms while the pointer rests on it
const HOLD_INTRO = 0.65; // the same, in the short run when the page opens

export const FORMS = ["lines", "particles", "data", "bars"];

// Mean temperatures in Varna in °C, from the record behind Varna Weather Galaxy (Open-Meteo).
// YEARS is 2020 to 2025 in 48 parts each; SEASON is an average year, 2015 to 2025, in 24.
// scripts/logo.test.mjs checks both against that record.
export const YEARS = [
  [1.9, 3.7, 2.5, 5.3, 6.1, 5.3, 5.3, 8, 11.5, 8.1, 6.9, 8.1, 8.2, 10.7, 11.4, 13.7, 14.6, 18.3, 15.8, 15.6, 18.1, 20.4, 21.1, 23.5, 24.4, 21.8, 23.6, 25.6, 24.6, 24.9, 23.6, 23.9, 22.7, 22.9, 19.9, 20.6, 20.4, 17.8, 15.4, 15.3, 10.6, 10.3, 8.1, 5.3, 6.4, 8, 5.5, 9.5],
  [8.8, 3.4, 1.6, 4.7, 9, 4, 1.4, 6.2, 5.8, 5.5, 3.7, 8.2, 7.2, 8.9, 10.5, 14.1, 15.6, 15.4, 17.7, 16.5, 18.4, 18.9, 20.9, 24.4, 22.8, 25.3, 24.5, 25.5, 25.9, 24, 23, 23.3, 19.2, 20.8, 17.8, 16.7, 13.6, 13.4, 13.1, 11.1, 14.2, 9.5, 8.7, 8.5, 8.6, 7, 1.3, 6.6],
  [8.9, 2.1, 1, 0.7, 3.7, 5.2, 7.6, 3.9, 2, 1.1, 4.5, 12.3, 10.7, 10.5, 9.9, 13.9, 12.4, 18.4, 16.1, 20.5, 20.8, 21, 21.4, 23.2, 24, 23.4, 23.5, 25, 25, 24.6, 25.2, 25.5, 19.7, 22.1, 16.7, 19.5, 15.9, 14.8, 14, 15, 14.1, 10.8, 13.4, 6.7, 7.1, 8.7, 5.2, 7.3],
  [8.4, 6.7, 10.6, 2.9, 0.8, 0.7, 8.4, 8.4, 8.9, 7.2, 8, 8.8, 8.2, 11.2, 11.5, 12.2, 12.7, 13.5, 17.5, 18.9, 18.8, 20.8, 22.1, 22.2, 24.4, 24.4, 25.1, 22.8, 23.7, 23.9, 26.4, 24.8, 22.6, 20.4, 20.9, 21.6, 17, 15.3, 17.7, 18.7, 16.2, 12.2, 7.6, 6.7, 7, 5.6, 5.8, 9.4],
  [8.2, -0.3, 3.9, 2.1, 8.2, 10.6, 5.9, 7.9, 6.5, 7.6, 7.3, 13.2, 14.8, 16.7, 13.2, 14.3, 14.3, 13.3, 15.4, 17.8, 22.7, 22.7, 23.1, 23.3, 24.4, 27.7, 27.5, 24.3, 23.8, 25.2, 24.8, 23.5, 22.3, 20.9, 18.1, 19, 17.1, 17.2, 9.9, 12.2, 9.5, 7.5, 7.4, 5.4, 7.3, 5.9, 6.6, 4.2],
  [5.9, 3.8, 4.7, 8.4, 2.7, 0.9, -2.1, 3.4, 7.2, 13.3, 8.9, 10.7, 7.6, 8, 12.5, 12.5, 15.2, 12.7, 17.2, 17.3, 21.6, 21.5, 23, 24.3, 24.7, 25.4, 26, 26.2, 25.8, 24.5, 23, 22, 23.4, 21.1, 19.1, 15.2, 13.3, 13.3, 14.1, 13.1, 12.7, 11.9, 14.8, 11.2, 9.1, 6.1, 5.9, 1.8],
];
export const SEASON = [3.4, 3.5, 4.8, 5.2, 7.3, 8.2, 10.4, 12.5, 15.2, 17.8, 20.7, 22.9, 23.6, 24.6, 24.8, 23.9, 21.7, 18.5, 15.5, 13.6, 11.8, 8.5, 6.5, 4.9];

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const warmth = (celsius) => clamp((celsius + 3) / 29);
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

function random(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

// Every form is the same number of cells, so any one can move into any other.
// A cell is [share of radius, angle, half depth, half angle, roundness, how far it bends with speed].
export function makeForms(sectors, rows) {
  const step = TAU / sectors;
  const depth = (1 - HOLE) / rows;
  const each = (cell) => {
    const cells = [];
    for (let row = 0; row < rows; row++) {
      for (let sector = 0; sector < sectors; sector++) {
        cells.push(cell(HOLE + depth * (row + 0.5), (sector + 0.5) * step - Math.PI / 2, sector, row));
      }
    }
    return cells;
  };

  const next = random(11);
  const perYear = YEARS[0].length / sectors;
  const perBar = sectors / SEASON.length;
  return {
    // A little overlap hides the joins between cells.
    solid: each((q, a) => [q, a, depth * 0.52, step * 0.53, 0, 0]),
    lines: each((q, a) => [q, a, depth * 0.52, step * 0.33, 0, 1]),
    particles: each((q, a) => {
      const spot = clamp(q + (next() - 0.5) * depth * 1.5, HOLE, 1);
      const size = depth * (0.24 + next() * 0.32);
      return [spot, a + (next() - 0.5) * step * 1.3, size, size / spot, 1, 0];
    }),
    data: each((q, a, sector, row) => {
      const year = YEARS[YEARS.length - rows + row];
      const heat = warmth(mean(year.slice(sector * perYear, (sector + 1) * perYear)));
      return [q, a, (depth / 2) * (0.16 + 0.74 * heat), (step / 2) * (0.26 + 0.58 * heat), 0, 0];
    }),
    bars: each((q, a, sector, row) => {
      const bar = Math.floor(sector / perBar);
      const heat = warmth(SEASON[bar]);
      const length = (1 - HOLE) * (0.34 + 0.66 * heat);
      const width = (TAU / SEASON.length) * (0.2 + 0.64 * heat);
      const middle = ((bar + 0.5) * TAU) / SEASON.length - Math.PI / 2;
      const across = ((sector % perBar) + 0.5) / perBar - 0.5;
      const along = (row + 0.5) / rows - 0.5;
      return [(1 + HOLE) / 2 + along * length, middle + across * width, (length / rows) * 0.52, (width / perBar) * 0.52, 0, 0];
    }),
  };
}

// Twelve points round a cell, as a square and as a circle.
const CORNERS = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const OUTLINE = Array.from({ length: 12 }, (_, i) => {
  const from = CORNERS[Math.floor(i / 3)];
  const to = CORNERS[(Math.floor(i / 3) + 1) % 4];
  const t = (i % 3) / 3;
  const angle = (i / 12) * TAU + Math.PI / 4;
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, Math.cos(angle), Math.sin(angle)];
});

// The hole rides up a little when the ring is tilted, which makes the near side thicker.
const rise = (tilt) => 0.1 * (1 - clamp((tilt - TILT) / (1 - TILT)));

export function drawCells(cells, { spin = 0, tilt = TILT, twist = 0 } = {}) {
  const near = Math.sqrt(1 - tilt * tilt);
  const up = rise(tilt);
  let path = "";
  // Where a share of the radius at an angle lands on the drawing.
  const place = (share, angle) => {
    const inward = (1 - share) / (1 - HOLE);
    return [SIZE / 2 + RADIUS * share * Math.cos(angle), SIZE / 2 + RADIUS * tilt * (share * Math.sin(angle) - up * inward)];
  };
  for (const [q, a, halfDepth, halfAngle, round, bend] of cells) {
    const angle = a + spin;
    const [middleX, middleY] = place(q, angle);
    const dot = RADIUS * halfDepth * (1 + 0.45 * near * Math.sin(angle)); // nearer dots are larger
    OUTLINE.forEach(([squareQ, squareA, circleQ, circleA], i) => {
      const share = q + squareQ * halfDepth;
      const [x, y] = place(share, angle + squareA * halfAngle - (bend * twist * (1 - share)) / (1 - HOLE));
      const dotX = middleX + dot * (circleQ * Math.cos(angle) - circleA * Math.sin(angle));
      const dotY = middleY + dot * (circleQ * Math.sin(angle) + circleA * Math.cos(angle));
      path += `${i ? "L" : "M"}${(x + (dotX - x) * round).toFixed(2)} ${(y + (dotY - y) * round).toFixed(2)}`;
    });
    path += "Z";
  }
  return path;
}

export function drawSolid(tilt = TILT) {
  const middle = SIZE / 2;
  const ring = (radius, y, sweep) => {
    const arc = `A${radius} ${+(radius * tilt).toFixed(2)} 0 1 ${sweep} `;
    return `M${middle - radius} ${y}${arc}${middle + radius} ${y}${arc}${middle - radius} ${y}Z`;
  };
  return ring(RADIUS, middle, 1) + ring(RADIUS * HOLE, +(middle - RADIUS * tilt * rise(tilt)).toFixed(2), 0);
}

// The ring's movement, apart from the page: step it, then read its path.
export class Ring {
  constructor(sectors, rows) {
    this.forms = makeForms(sectors, rows);
    this.cells = this.forms.solid.map((cell) => [...cell]);
    this.form = "solid";
    this.last = FORMS.length - 1;
    this.from = null;
    this.morph = 1;
    this.playing = false;
    this.spin = 0;
    this.speed = 0;
    this.home = 0;
    this.tilt = TILT;
    this.opening = 0;
    this.hold = HOLD;
    this.wait = 0;
  }

  get resting() {
    return !this.playing && this.form === "solid" && this.morph === 1 && this.speed === 0 && this.opening === 0;
  }

  become(form) {
    if (form === this.form) return;
    this.from = this.cells.map((cell) => [...cell]);
    this.form = form;
    this.morph = 0;
  }

  advance() {
    this.last = (this.last + 1) % FORMS.length;
    this.become(FORMS[this.last]);
    this.wait = this.hold;
  }

  play(hold = HOLD) {
    if (this.playing) return;
    this.playing = true;
    this.hold = hold;
    if (this.form === "solid") this.advance();
    else this.wait = hold;
  }

  release() {
    if (!this.playing) return;
    this.playing = false;
    // Swing on to the next full turn, never less than a third of a turn away.
    this.home = Math.ceil((this.spin + TAU / 3) / TAU) * TAU;
  }

  // For visitors who ask for less motion: change the form at once and stay still.
  skip() {
    this.form = FORMS[FORMS.indexOf(this.form) + 1] ?? "solid";
    this.cells = this.forms[this.form].map((cell) => [...cell]);
    this.morph = 1;
  }

  step(dt) {
    if (this.playing) {
      this.wait -= dt;
      if (this.wait <= 0) this.advance();
      this.speed += (CRUISE - this.speed) * 4 * dt;
    } else {
      this.speed += (12 * (this.home - this.spin) - 7 * this.speed) * dt;
      if (this.home - this.spin < 0.7) this.become("solid"); // close up as it settles
    }
    this.spin += this.speed * dt;

    const goal = TILT + (this.playing ? 0 : LIFT * clamp((this.speed - 1) / 4));
    this.opening += (120 * (goal - this.tilt) - 16 * this.opening) * dt;
    this.tilt += this.opening * dt;

    if (this.morph < 1) this.blend(dt);

    // A solid ring looks the same at any turn, so it can rest as soon as its tilt is still.
    const still = Math.abs(this.opening) < 0.004 && Math.abs(this.tilt - TILT) < 0.001;
    if (!this.playing && this.form === "solid" && this.morph === 1 && still) {
      this.spin = this.home = this.speed = this.opening = 0;
      this.tilt = TILT;
    }
  }

  // The change runs round the ring as a wave instead of happening everywhere at once.
  blend(dt) {
    this.morph = Math.min(1, this.morph + dt / MORPH);
    const target = this.forms[this.form];
    this.cells.forEach((cell, i) => {
      const lag = 0.4 * (0.5 - 0.5 * Math.cos(target[i][1]));
      const t = clamp((this.morph - lag) / 0.6);
      const ease = t * t * (3 - 2 * t);
      for (let k = 0; k < cell.length; k++) cell[k] = this.from[i][k] + (target[i][k] - this.from[i][k]) * ease;
    });
  }

  path() {
    if (this.form === "solid" && this.morph === 1) return drawSolid(this.tilt);
    return drawCells(this.cells, { spin: this.spin, tilt: this.tilt, twist: 1.1 * Math.tanh(this.speed / 2) });
  }
}

// Brings one drawing on the page to life. `trigger` is the link or button around it.
export function animateLogo(path, trigger, { sectors, rows, press = false }) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let ring = null; // made on first use, so a visit that never plays it does no work
  let frame = 0;
  let then = 0;
  let timer = 0;
  let hovered = false;

  const draw = () => path.setAttribute("d", ring.path());
  const tick = (now) => {
    ring.step(Math.min(0.032, Math.max(0, now - then) / 1000));
    then = now;
    draw();
    frame = ring.resting ? 0 : requestAnimationFrame(tick);
  };
  const play = (hold) => {
    if (calm.matches) return;
    ring ??= new Ring(sectors, rows);
    clearTimeout(timer);
    ring.play(hold);
    if (!frame) {
      then = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };
  const release = () => {
    clearTimeout(timer);
    ring?.release();
  };
  // Plays each form once, then lets go. It ends inside five seconds, so it needs no pause control.
  const playOnce = (hold = HOLD_INTRO) => {
    if (calm.matches || hovered) return;
    play(hold);
    timer = setTimeout(release, hold * FORMS.length * 1000);
  };

  trigger.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    hovered = true;
    if (ring) ring.hold = HOLD;
    play();
  });
  trigger.addEventListener("pointerleave", () => {
    if (!hovered) return;
    hovered = false;
    release();
  });
  if (press) {
    trigger.addEventListener("click", () => {
      if (calm.matches) {
        ring ??= new Ring(sectors, rows);
        ring.skip();
        draw();
      } else if (hovered) ring.advance();
      else playOnce();
    });
  }
  calm.addEventListener("change", () => {
    if (!calm.matches) return;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = 0;
    ring = null;
    path.setAttribute("d", drawSolid());
  });
  return { playOnce };
}

if (typeof document !== "undefined") {
  const brand = document.querySelector(".brand");
  const button = document.querySelector(".intro-ring");
  const small = animateLogo(brand.querySelector("path"), brand, { sectors: 24, rows: 3 });
  const large = animateLogo(button.querySelector("path"), button, { sectors: 48, rows: 6, press: true });
  // The large ring is hidden on narrow screens; the one in the header opens the page there.
  const first = button.offsetParent ? large : small;
  setTimeout(() => first.playOnce(), 700);
}
