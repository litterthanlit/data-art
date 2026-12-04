const BASE = import.meta.env.BASE_URL;

export class MissingFaultDataError extends Error {
  constructor() {
    super("No fault catalog yet — run npm run data");
    this.name = "MissingFaultDataError";
  }
}

export async function loadFaults({ signal, onProgress = () => {} } = {}) {
  const [binResponse, metaResponse] = await Promise.all([
    fetch(`${BASE}data/fault-memory.bin`, { signal }),
    fetch(`${BASE}data/fault-memory.json`, { signal }),
  ]);

  if (binResponse.status === 404 || metaResponse.status === 404) {
    throw new MissingFaultDataError();
  }
  if (!binResponse.ok || !metaResponse.ok) {
    throw new Error(`Fault catalog load failed: ${binResponse.status}/${metaResponse.status}`);
  }

  const progress = trackProgress([binResponse, metaResponse], onProgress);
  const [buffer, metaBuffer] = await Promise.all([
    readBody(binResponse, progress, 0),
    readBody(metaResponse, progress, 1),
  ]);
  onProgress(1);
  const meta = JSON.parse(new TextDecoder().decode(metaBuffer));
  return parseFaults(buffer, meta);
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

export function parseFaults(buffer, meta) {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== "FMEM") throw new Error("Data file is not a Fault Memory binary");

  const count = view.getUint32(8, true);
  const maxDepth = view.getUint32(12, true);
  if (count !== meta.count) throw new Error("Fault binary and metadata disagree");

  let offset = 16;
  const mantle = new Float32Array(buffer, offset, count * 3);
  offset += count * 12;
  const mechanics = new Float32Array(buffer, offset, count * 3);
  offset += count * 12;
  const normals = new Int8Array(buffer, offset, count * 3);
  offset += count * 3;
  const tangents = new Int8Array(buffer, offset, count * 3);
  offset += count * 3;
  const depthTenths = new Uint16Array(buffer.slice(offset, offset + count * 2));
  offset += count * 2;
  const magEncoded = new Uint8Array(buffer, offset, count);
  offset += count;
  const years = new Int16Array(buffer.slice(offset, offset + count * 2));
  offset += count * 2;
  const families = new Int16Array(buffer.slice(offset, offset + count * 2));

  const depths = new Float32Array(count);
  const mags = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    depths[i] = depthTenths[i] / 10;
    mags[i] = 4.0 + magEncoded[i] / 40;
  }

  return { count, maxDepth, mantle, mechanics, normals, tangents, depths, mags, years, families, meta };
}

export function describeEvent(catalog, index) {
  const { events, families: familyMeta } = catalog.meta;
  const familyId = catalog.families[index];
  const familyInfo = familyId >= 0 ? familyMeta[familyId] : null;
  return {
    index,
    id: events.id[index],
    date: events.date[index],
    place: events.place[index],
    depth: catalog.depths[index],
    mag: catalog.mags[index],
    year: catalog.years[index],
    familyId,
    familyCount: familyInfo ? familyInfo.count : 0,
  };
}
