// A slider through time for a collection. Each stop shows a slice of the works by rank, not by years, so a
// crowded century and an empty millennium both get their share of the slider.
const HALF = 0.04; // of the collection, on either side of the stop
const STOPS = 60;

export function formatYear(year) {
  return year < 0 ? `${-year} BCE` : String(year || "1 CE");
}

export function formatSpan([from, to]) {
  return from === to ? formatYear(from) : `${formatYear(from)} – ${formatYear(to)}`;
}

export function eraStops(years, set) {
  const sorted = Int16Array.from(years).sort();
  const at = (share) => sorted[Math.round(share * (sorted.length - 1))];
  const eraAt = (stop) => {
    if (stop === 0) return null;
    const centre = HALF + ((stop - 1) / (STOPS - 1)) * (1 - HALF * 2);
    return [at(Math.max(0, centre - HALF)), at(Math.min(1, centre + HALF))];
  };
  return {
    label: "Era",
    stops: STOPS,
    text: (stop) => (stop === 0 ? "All eras" : formatSpan(eraAt(stop))),
    set: (stop) => set(eraAt(stop)),
  };
}
