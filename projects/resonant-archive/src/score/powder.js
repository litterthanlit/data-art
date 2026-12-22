export const GRAINS = 9000;

const LEAD = 0.6; // of the grains go to the top line
const HALF_OCTAVE = 6;
const dice = Float32Array.from({ length: GRAINS * 4 }, (_, i) => fract(Math.sin(i * 12.9898 + 9.71) * 43758.5453));

// A score as powder: its highest notes run on as one trail, with the notes under them as fainter trails beneath.
// The sculpture and the card both draw this, so they show the same tune.
//   spots   along (0 first, 1 last), height (-1 lowest note, 1 highest), 1 in the top line and 0 under it
//   drifts  up and toward the viewer from there (-1 to 1, mostly near 0), then two dice
//   range   its lowest and highest notes, and the height of each
export function powderOf({ segments, voicings }, work) {
  const chords = Array.from({ length: segments }, (_, part) => {
    const from = (work * segments + part) * 4;
    return [...voicings.subarray(from, from + 4)].filter(Boolean).sort((a, b) => b - a);
  });
  const all = chords.flat();
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const height = (note) => (note - (low + high) / 2) / Math.max(HALF_OCTAVE, (high - low) / 2);

  // Each piece of a trail runs from the middle of one part to the middle of the next.
  const lead = [];
  const under = [];
  chords.forEach((chord, part) => {
    const next = chords[part + 1];
    const before = chords[part - 1];
    chord.forEach((note, rank) => {
      const joined = next && rank in next;
      if (joined) (rank ? under : lead).push([part, height(note), 1, height(next[rank])]);
      else if (rank && !(before && rank in before)) under.push([part - 0.3, height(note), 0.6, height(note)]);
    });
  });
  lead.unshift([-0.5, lead[0][1], 0.5, lead[0][1]]);
  lead.push([segments - 1, lead.at(-1)[3], 0.5, lead.at(-1)[3]]);

  const spots = new Float32Array(GRAINS * 3);
  const drifts = new Float32Array(GRAINS * 4);
  for (let i = 0; i < GRAINS; i += 1) {
    const [a, b, c, d] = dice.subarray(i * 4, i * 4 + 4);
    const leads = !under.length || i < GRAINS * LEAD;
    const trail = leads ? lead : under;
    const at = a * trail.length;
    const [part, from, length, to] = trail[Math.floor(at)];
    const t = at % 1;
    spots.set([(part + t * length + 0.5) / segments, from + (to - from) * t * t * (3 - 2 * t), Number(leads)], i * 3);
    drifts.set([drift(b, fract(c * 57.3)), drift(fract(b * 97.13), fract(d * 71.9)), c, d], i * 4);
  }
  return { spots, drifts, range: [low, high].map((note) => ({ note, height: height(note) })) };
}

// Two even dice make one that lands mostly near 0 and ever more rarely further out, up to 1 either way.
function drift(die, second) {
  const way = die * 2 - 1;
  return way * Math.abs(way) * second ** 1.6;
}

function fract(x) {
  return x - Math.floor(x);
}
