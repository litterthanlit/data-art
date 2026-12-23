// Decides when to invite a visitor to a view they have not seen: once they have been in one for a while,
// and never again once they have seen them all.
export class Nudge {
  constructor(names, { after = 15, lasts = 10 } = {}) {
    Object.assign(this, { names, after, lasts });
    this.seen = new Set();
    this.here = names[0];
    this.waited = 0;
  }

  enter(name) {
    this.here = name;
    this.seen.add(name);
    this.waited = 0;
  }

  advance(seconds) {
    this.waited += seconds;
  }

  // The unseen view that follows this one, or null. It is marked from the moment the invitation is due.
  get next() {
    if (this.waited < this.after) return null;
    const { names } = this;
    const from = names.indexOf(this.here);
    for (let i = 1; i < names.length; i += 1) {
      const name = names[(from + i) % names.length];
      if (!this.seen.has(name)) return name;
    }
    return null;
  }

  // Whether to say it in words too. Those leave after a while, and the mark stays.
  get speaks() {
    return this.next !== null && this.waited < this.after + this.lasts;
  }
}
