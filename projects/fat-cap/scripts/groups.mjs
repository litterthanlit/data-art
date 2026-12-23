// Names the regions of the likeness cloud from what sets each one's hands apart.
const NAMES = {
  round: ["Round hands", "loops and curves", "Straight hands", "few curves"],
  sharp: ["Sharp hands", "hard corners", "Flowing hands", "few corners"],
  lifts: ["Many lifts", "the can leaves the wall often", "One line", "the can hardly leaves the wall"],
  wide: ["Long tags", "wide and low", "Tall tags", "narrow and high"],
  crowded: ["Crowded letters", "lines packed close", "Open letters", "room between the lines"],
  uneven: ["Stop and go", "the speed keeps changing", "Steady hands", "an even speed"],
  pace: ["Fast hands", "quickest of all", "Slow hands", "taking their time"],
};

export function groupsOf(cloud, hands, random, wanted = 8) {
  const home = nearestCentres(cloud, wanted, random);
  const measures = Object.keys(NAMES).map((key) => {
    const values = hands.map((hand) => hand[key]);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const spread = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) || 1;
    return { key, values: values.map((value) => (value - mean) / spread) };
  });
  const claims = [];
  for (let group = 0; group < wanted; group += 1) {
    const members = home.flatMap((own, i) => (own === group ? [i] : []));
    for (const { key, values } of measures) {
      const lean = members.reduce((sum, i) => sum + values[i], 0) / members.length;
      claims.push({ group, members, key, high: lean > 0, strength: Math.abs(lean) });
    }
  }
  // The clearest lean takes its name first, and each group and each name is used once.
  const named = new Map();
  const used = new Set();
  for (const claim of claims.sort((a, b) => b.strength - a.strength)) {
    const [title, detail] = NAMES[claim.key].slice(claim.high ? 0 : 2);
    if (named.has(claim.group) || used.has(title) || claim.strength < 0.35) continue;
    used.add(title);
    const center = [0, 1, 2].map((axis) => Number((claim.members.reduce((sum, i) => sum + cloud[i][axis], 0) / claim.members.length).toFixed(4)));
    named.set(claim.group, { title, detail, count: claim.members.length, center });
  }
  return [...named.values()].sort((a, b) => b.count - a.count);
}

function nearestCentres(points, wanted, random) {
  const away = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const centres = [points[Math.floor(random() * points.length)]];
  while (centres.length < wanted) centres.push(points.reduce((best, p) => (Math.min(...centres.map((c) => away(p, c))) > Math.min(...centres.map((c) => away(best, c))) ? p : best)));
  let home = [];
  for (let round = 0; round < 30; round += 1) {
    home = points.map((p) => centres.reduce((best, c, i) => (away(p, c) < away(p, centres[best]) ? i : best), 0));
    centres.forEach((_, i) => {
      const own = points.filter((_, j) => home[j] === i);
      if (own.length) centres[i] = [0, 1, 2].map((axis) => own.reduce((sum, p) => sum + p[axis], 0) / own.length);
    });
  }
  return home;
}
