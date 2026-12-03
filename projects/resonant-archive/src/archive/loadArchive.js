const BASE = import.meta.env.BASE_URL;

export class MissingArchiveError extends Error {
  constructor() {
    super("No archive yet — run npm run data");
    this.name = "MissingArchiveError";
  }
}

export async function loadArchive({ signal, onProgress = () => {} } = {}) {
  const [binResponse, metaResponse] = await Promise.all([
    fetch(`${BASE}data/resonant-archive.bin`, { signal }),
    fetch(`${BASE}data/resonant-archive.json`, { signal }),
  ]);

  if (binResponse.status === 404 || metaResponse.status === 404) {
    throw new MissingArchiveError();
  }
  if (!binResponse.ok || !metaResponse.ok) {
    throw new Error(`Archive load failed: ${binResponse.status}/${metaResponse.status}`);
  }

  const progress = trackProgress([binResponse, metaResponse], onProgress);
  const [buffer, metaBuffer] = await Promise.all([
    readBody(binResponse, progress, 0),
    readBody(metaResponse, progress, 1),
  ]);
  onProgress(1);
  const meta = JSON.parse(new TextDecoder().decode(metaBuffer));
  return parseArchive(buffer, meta);
}

function trackProgress(responses, onProgress) {
  const totals = responses.map((response) =>
    response.headers.get("content-encoding") ? 0 : Number(response.headers.get("content-length")) || 0
  );
  const loaded = responses.map(() => 0);
  const total = totals.every(Boolean) ? totals.reduce((a, b) => a + b, 0) : 0;
  return (index, bytes) => {
    loaded[index] = bytes;
    if (total) onProgress(Math.min(0.99, loaded.reduce((a, b) => a + b, 0) / total));
  };
}

async function readBody(response, progress, index) {
  if (!response.body?.getReader) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    progress(index, size);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

export function parseArchive(buffer, meta) {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== "RARC") throw new Error("Archive file is not a Resonant Archive binary");

  const count = view.getUint32(8, true);
  const segments = view.getUint32(12, true);
  if (count !== meta.count) throw new Error("Archive binary and metadata disagree");

  let offset = 16;
  const latent = new Float32Array(buffer, offset, count * 3);
  offset += count * 12;
  const canon = new Float32Array(buffer, offset, count * 3);
  offset += count * 12;
  const curve = new Int8Array(buffer, offset, count * segments * 3);
  offset += count * segments * 3;
  const colors = new Uint8Array(buffer, offset, count * segments * 3);
  offset += count * segments * 3;
  const voicings = new Uint8Array(buffer, offset, count * segments * 4);
  offset += count * segments * 4;
  const years = new Int16Array(buffer.slice(offset, offset + count * 2));
  offset += count * 2;
  const voices = new Uint8Array(buffer, offset, count);

  return { count, segments, latent, canon, curve, colors, voicings, years, voices, meta };
}

export function describeWork(archive, index) {
  const { works, traditions, genres, places, keys, repos } = archive.meta;
  return {
    index,
    title: works.title[index],
    composer: works.composer[index],
    date: works.date[index],
    place: places[works.place[index]] ?? "",
    tradition: traditions[works.tradition[index]] ?? "",
    genre: genres[works.genre[index]] ?? "",
    key: keys[works.key[index]] ?? "",
    repo: repos[works.repo[index]] ?? "",
    path: works.path[index] ?? "",
    year: archive.years[index],
    voices: archive.voices[index],
  };
}

export function workVoicings(archive, index) {
  const start = index * archive.segments * 4;
  return archive.voicings.subarray(start, start + archive.segments * 4);
}
