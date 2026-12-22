export function formatVoices(voices) {
  if (voices <= 1) return "Monophonic";
  return `${voices}-voice polyphony`;
}

export function scoreUrl(work) {
  if (!work.repo || !work.path) return "https://github.com/ccarh/essen-folksong-collection";
  return `https://github.com/${work.repo}/blob/HEAD/${work.path}`;
}
