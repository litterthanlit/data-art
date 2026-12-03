export function formatYear(year) {
  if (year === 0) return "1 CE";
  return year < 0 ? `${Math.abs(year)} BCE` : String(year);
}

export function formatEra(window) {
  if (!window) return "All eras";
  const [from, to] = window;
  return from === to ? formatYear(from) : `${formatYear(from)} – ${formatYear(to)}`;
}

export function formatVoices(voices) {
  if (voices <= 1) return "Monophonic";
  return `${voices}-voice polyphony`;
}

export function scoreUrl(work) {
  if (!work.repo || !work.path) return "https://github.com/ccarh/essen-folksong-collection";
  return `https://github.com/${work.repo}/blob/HEAD/${work.path}`;
}
