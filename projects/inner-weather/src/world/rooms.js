// Room mode: open one window per projector, with ?wall=front, right, back, left or floor. They share
// one visitor and one clock, so the walls of a real room meet at the corners. The window without
// ?wall leads; if none is open, the front wall leads.
const QUARTER = Math.PI / 2;

export const WALLS = {
  front: { turn: 0, down: 0 },
  right: { turn: QUARTER, down: 0 },
  back: { turn: Math.PI, down: 0 },
  left: { turn: -QUARTER, down: 0 },
  floor: { turn: 0, down: -QUARTER },
};

export const WHOLE_VIEW = { turn: 0 };

// Every wall is a quarter turn wide, so a viewer in the middle of a square room sees no seams. The
// floor lies closer the lower the walls are, so it has to know their shape: ?wall=floor&walls=16:9
export function viewOf(wall, search = "") {
  if (!wall) return WHOLE_VIEW;
  if (wall !== "floor") return { ...WALLS[wall], across: QUARTER };
  const [width, height] = (new URLSearchParams(search).get("walls") ?? "1:1").split(":").map(Number);
  return { ...WALLS.floor, across: 2 * Math.atan(width > 0 && height > 0 ? width / height : 1) };
}

export class Room {
  constructor(wall) {
    this.wall = wall;
    this.id = crypto.getRandomValues(new Uint32Array(1))[0];
    this.heard = null;
    this.heardAt = -Infinity;
    this.channel = "BroadcastChannel" in window ? new BroadcastChannel("inner-weather-room") : null;
    this.channel?.addEventListener("message", ({ data }) => {
      if (rank(data.wall) >= rank(this.wall)) return;
      // Two leaders would tear the walls apart, so keep the first unless a better one appears.
      const leader = this.following();
      if (leader && leader.id !== data.id && rank(data.wall) >= rank(leader.wall)) return;
      this.heard = data;
      this.heardAt = performance.now();
    });
  }

  // The leader's state, or null when this window leads itself.
  following() {
    return performance.now() - this.heardAt < 1500 ? this.heard : null;
  }

  lead(state) {
    if (rank(this.wall) <= 1) this.channel?.postMessage({ id: this.id, wall: this.wall, ...state });
  }
}

function rank(wall) {
  return wall === null ? 0 : wall === "front" ? 1 : 2;
}
