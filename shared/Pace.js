// Finds the resolution this machine can draw smoothly. Feed it every frame time. It answers true when
// `scale` has changed.
const WINDOW = 45; // frames in one judgement
const SMOOTH = 0.024; // seconds
const PATIENCE = 4; // seconds, after which a very slow machine is judged on the frames it managed
const FEWEST = 9; // frames
const LONGEST_WAIT = 240; // windows

export class Pace {
  // `least` is the smallest scale to try, so a screen with few pixels never turns to blocks.
  constructor({ least = 0.42 } = {}) {
    this.least = least;
    this.scale = 1;
    this.frames = [];
    this.watched = 0; // seconds in this judgement so far
    this.probe = null; // a deep cut on trial: { scale, pace } from before it
    this.raisedFrom = null;
    this.accepted = 0; // a slow pace that resolution cannot help, such as a 30 Hz projector
    this.good = 0;
    this.wait = 4; // good windows before trying a higher resolution
  }

  sample(seconds) {
    if (seconds > 2) return false; // a hidden tab
    this.frames.push(seconds);
    this.watched += seconds;
    const { length } = this.frames;
    if (length < WINDOW && (this.watched < PATIENCE || length < FEWEST)) return false;
    const pace = this.frames.sort((a, b) => a - b)[length >> 1];
    this.frames.length = 0;
    this.watched = 0;
    const before = this.scale;
    this.judge(pace);
    return this.scale !== before;
  }

  judge(pace) {
    if (this.probe) {
      if (pace > this.probe.pace * 0.8) {
        this.scale = this.probe.scale;
        this.accepted = this.probe.pace;
      }
      this.probe = null;
      this.good = 0;
    } else if (pace > Math.max(SMOOTH, this.accepted * 1.25)) {
      if (this.raisedFrom !== null) {
        this.scale = this.raisedFrom;
        this.wait = Math.min(this.wait * 2, LONGEST_WAIT);
      } else if (this.scale > this.least) {
        // Cut deep, because a display shows only whole refreshes and a small cut can look like none.
        this.probe = { scale: this.scale, pace };
        this.scale = Math.max(this.least, this.scale * 0.6);
      }
      this.raisedFrom = null;
      this.good = 0;
    } else {
      this.raisedFrom = null;
      this.good += 1;
      if (this.scale < 1 && this.good >= this.wait) {
        this.raisedFrom = this.scale;
        this.scale = Math.min(1, this.scale * 1.19);
        this.good = 0;
      }
    }
  }
}
