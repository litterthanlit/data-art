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
  return voices <= 1 ? "One voice" : `${voices} voices`;
}

const NOTES = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

// A MIDI number as a note and its octave: 60 is C4, the middle C of a piano.
export function formatNote(midi) {
  return `${NOTES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

// Folk songs carry a stand-in year, and most others one worked out from when the composer lived.
export function formatDate({ date, composer }) {
  if (composer.endsWith("Folk Tradition")) return "Undated";
  return date.startsWith("c.") ? date : `c. ${date}`;
}

// "Daolaji (C0283)" is a title and the number its collection files it under.
export function splitTitle(title) {
  const [, name, code] = title.match(/^(.+?),? \(([A-Z][\w./]*\d[\w.]*?)\.?\)$/) ?? [null, title, ""];
  return { name, code };
}

export function scoreUrl(work) {
  if (!work.repo || !work.path) return "https://github.com/ccarh/essen-folksong-collection";
  return `https://github.com/${work.repo}/blob/HEAD/${work.path}`;
}
