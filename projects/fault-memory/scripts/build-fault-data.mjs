// Builds the Fault Memory binary, Houdini-style subduction slab meshes, and metadata
// from 55 years of reviewed earthquakes in the USGS FDSN catalog (1970–2025).
//
// Usage:
//   npm run data                 fetch once into scripts/cache/, then build offline
//   npm run data -- --refresh    re-fetch all USGS chunks
//   FAULT_TARGET=20000 npm run data
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { UMAP } from "umap-js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_DIR = join(ROOT, "scripts", "cache");
const CHUNKS_DIR = join(CACHE_DIR, "usgs-chunks");
const PARSED_CACHE = process.env.FAULT_CACHE || join(CACHE_DIR, "usgs-ruptures.json");
const OUT_DIR = join(ROOT, "public", "data");
const OUT_BIN = join(OUT_DIR, "fault-memory.bin");
const OUT_META = join(OUT_DIR, "fault-memory.json");

const TARGET = Number(process.env.FAULT_TARGET) || 42000;
const SEED = 20261204;
const MAX_DEPTH_KM = 680;
const SURFACE_R = 33.0;
const DEEP_PLUNGE = 21.5;
const PACIFIC_ROT_RAD = (-168 * Math.PI) / 180; // face the Circum-Pacific subduction theatre
const TILT_X_RAD = (14 * Math.PI) / 180;

const USGS_BASE = "https://earthquake.usgs.gov/fdsnws/event/1/query";

// Major Wadati–Benioff subduction zones used both for offline Houdini slab-curtain fitting
// and for naming the real Mantle structures.
const SLAB_ZONES = [
  {
    name: "Tonga–Kermadec Slab",
    match: (lat, lon) => lat >= -38 && lat <= -13 && (lon >= 172 || lon <= -171),
    strikeAxis: (lat) => (-13 - lat) / 25,
    minDepth: 15,
    maxDepth: 680,
  },
  {
    name: "Japan–Kuril Trench",
    match: (lat, lon) => lat >= 32 && lat <= 55 && lon >= 134 && lon <= 162,
    strikeAxis: (lat, lon) => ((lat - 32) * 0.7 + (lon - 134) * 0.3) / 24,
    minDepth: 15,
    maxDepth: 650,
  },
  {
    name: "Mariana–Izu Plunge",
    match: (lat, lon) => lat >= 11 && lat <= 32 && lon >= 137 && lon <= 148,
    strikeAxis: (lat) => (32 - lat) / 21,
    minDepth: 15,
    maxDepth: 660,
  },
  {
    name: "Andean Subduction",
    match: (lat, lon) => lat >= -42 && lat <= 6 && lon >= -81 && lon <= -61,
    strikeAxis: (lat) => (6 - lat) / 48,
    minDepth: 15,
    maxDepth: 650,
  },
  {
    name: "Sunda–Java Arc",
    match: (lat, lon) => lat >= -12 && lat <= 10 && lon >= 92 && lon <= 130,
    strikeAxis: (lat, lon) => (lon - 92) / 38,
    minDepth: 15,
    maxDepth: 660,
  },
  {
    name: "Philippines–Ryukyu",
    match: (lat, lon) => lat >= 4 && lat <= 30 && lon >= 119 && lon <= 133,
    strikeAxis: (lat) => (30 - lat) / 26,
    minDepth: 15,
    maxDepth: 620,
  },
  {
    name: "Hindu Kush Nest",
    match: (lat, lon) => lat >= 34 && lat <= 40 && lon >= 68 && lon <= 76,
    strikeAxis: (lat, lon) => (lon - 68) / 8,
    minDepth: 40,
    maxDepth: 310,
  },
  {
    name: "Alaska–Aleutians",
    match: (lat, lon) => lat >= 49 && lat <= 64 && (lon >= 165 || lon <= -144),
    strikeAxis: (lat, lon) => {
      const l = lon < 0 ? lon + 360 : lon;
      return (l - 165) / 51;
    },
    minDepth: 15,
    maxDepth: 280,
  },
];

async function main() {
  const refresh = process.argv.includes("--refresh");
  await mkdir(CHUNKS_DIR, { recursive: true });

  const pool = await loadOrFetchPool(refresh);
  console.log(`catalog: ${pool.length.toLocaleString()} reviewed USGS earthquakes (1970–2025)`);

  const sample = sampleRuptures(pool, TARGET);
  console.log(`sample: ${sample.length.toLocaleString()} ruptures`);
  console.log(sampleSummary(sample));

  const mantle = sample.map((ev) => mantlePosition(ev.lat, ev.lon, ev.depth));
  const frames = computeSlabFrames(mantle);
  const families = linkAftershockFamilies(sample);
  const slabs = buildSubductionSlabs(sample, mantle);
  const megathrusts = findMegathrustEmitters(sample, mantle);
  const mechanics = embedMechanics(sample, frames, families);
  const mantleLabels = buildMantleLabels(sample, mantle);
  const mechanicsLabels = nameMechanicsIslands(sample, frames, mechanics);

  await writeOutputs({
    sample,
    mantle,
    mechanics,
    frames,
    families,
    slabs,
    megathrusts,
    mantleLabels,
    mechanicsLabels,
  });
}

/* ------------------------------------------------------------- USGS fetch */

async function loadOrFetchPool(refresh) {
  if (!refresh && existsSync(PARSED_CACHE)) {
    const cached = JSON.parse(await readFile(PARSED_CACHE, "utf8"));
    if (Array.isArray(cached) && cached.length > 0) {
      console.log(`cache: ${cached.length.toLocaleString()} events from ${PARSED_CACHE}`);
      return cached;
    }
  }

  const queries = [];
  // Global M5.0+ in 4-year chunks (each well under USGS 20k row cap)
  for (let y = 1970; y <= 2025; y += 4) {
    const end = Math.min(2025, y + 3);
    queries.push({
      key: `m5-${y}-${end}`,
      params: `starttime=${y}-01-01&endtime=${end}-12-31&minmagnitude=5.0&orderby=time-asc`,
    });
  }
  // Deep-focus M4.5+ (depth >= 120 km) in 7-year chunks for lush Wadati–Benioff curtains
  for (let y = 1970; y <= 2025; y += 7) {
    const end = Math.min(2025, y + 6);
    queries.push({
      key: `deep-${y}-${end}`,
      params: `starttime=${y}-01-01&endtime=${end}-12-31&minmagnitude=4.5&mindepth=120&orderby=time-asc`,
    });
  }

  const byId = new Map();
  for (const q of queries) {
    const csv = await fetchChunk(q, refresh);
    const rows = parseUsgsCsv(csv);
    for (const row of rows) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
    process.stdout.write(`\r  usgs ${q.key.padEnd(16)} total=${byId.size.toLocaleString()}   `);
  }
  process.stdout.write("\n");

  const all = [...byId.values()].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  await writeFile(PARSED_CACHE, JSON.stringify(all));
  return all;
}

async function fetchChunk(query, refresh) {
  const path = join(CHUNKS_DIR, `${query.key}.csv`);
  if (!refresh && existsSync(path)) {
    return readFile(path, "utf8");
  }
  const url = `${USGS_BASE}?format=csv&eventtype=earthquake&${query.params}`;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "FaultMemoryDataArt/1.0 (github.com/litterthanlit/data-art)" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      await writeFile(path, text);
      return text;
    } catch (error) {
      if (attempt === 3) throw new Error(`USGS fetch failed for ${query.key}: ${error.message}`);
      await new Promise((r) => setTimeout(r, 1200 * attempt));
    }
  }
  return "";
}

export function parseUsgsCsv(text) {
  const lines = text.split(/\r?\n/);
  if (lines.length < 2) return [];
  const header = splitCsvLine(lines[0]);
  const idx = {
    time: header.indexOf("time"),
    lat: header.indexOf("latitude"),
    lon: header.indexOf("longitude"),
    depth: header.indexOf("depth"),
    mag: header.indexOf("mag"),
    id: header.indexOf("id"),
    place: header.indexOf("place"),
  };

  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const cols = splitCsvLine(line);
    const lat = Number(cols[idx.lat]);
    const lon = Number(cols[idx.lon]);
    const depth = Number(cols[idx.depth]);
    const mag = Number(cols[idx.mag]);
    const iso = cols[idx.time];
    const id = cols[idx.id];
    if (!id || !iso || !Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(depth) || !Number.isFinite(mag)) {
      continue;
    }
    if (depth < -5 || depth > 720 || mag < 4.5 || mag > 9.8) continue;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) continue;
    const year = new Date(ms).getUTCFullYear();
    if (year < 1970 || year > 2026) continue;

    rows.push({
      id,
      time: ms,
      date: iso.slice(0, 10),
      year,
      lat: Number(lat.toFixed(4)),
      lon: Number(lon.toFixed(4)),
      depth: Number(Math.max(0, depth).toFixed(1)),
      mag: Number(mag.toFixed(2)),
      place: cleanPlace(cols[idx.place] || ""),
    });
  }
  return rows;
}

function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function cleanPlace(raw) {
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s) return "Open ocean ridge";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ---------------------------------------------------------------- sampling */

// Depth-stratified, magnitude-weighted deterministic draw.
// Every M7.0+ megathrust event is guaranteed included; the remaining budget is split
// across crustal, upper-slab, mid-mantle, and deep-focus strata so hanging subduction
// curtains down to 680 km read with unmistakable clarity alongside crustal ridges.
export function sampleRuptures(events, target) {
  const random = mulberry32(SEED);
  const valid = events
    .filter(
      (e) =>
        Number.isFinite(e.lat) &&
        Number.isFinite(e.lon) &&
        Number.isFinite(e.depth) &&
        e.depth >= 0 &&
        e.depth <= 720 &&
        Number.isFinite(e.mag) &&
        e.mag >= 4.5 &&
        e.year >= 1970 &&
        e.year <= 2026
    )
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  if (valid.length <= target) {
    return valid.sort((a, b) => a.time - b.time || String(a.id).localeCompare(String(b.id)));
  }

  // Always preserve every M7.0+ giant rupture.
  const guaranteed = [];
  const rest = [];
  for (const ev of valid) {
    if (ev.mag >= 7.0) guaranteed.push(ev);
    else rest.push(ev);
  }

  const remainingBudget = Math.max(0, target - guaranteed.length);
  const strata = [
    { name: "crust", share: 0.36, items: [] },      // 0–50 km
    { name: "upper", share: 0.27, items: [] },      // 50–150 km
    { name: "mid", share: 0.20, items: [] },        // 150–350 km
    { name: "deep", share: 0.17, items: [] },       // 350–720 km
  ];

  for (const ev of rest) {
    const bucket = ev.depth < 50 ? 0 : ev.depth < 150 ? 1 : ev.depth < 350 ? 2 : 3;
    const weight = (1 + Math.max(0, ev.mag - 4.4)) ** 1.85;
    strata[bucket].items.push({ ev, key: random() ** (1 / weight) });
  }
  for (const s of strata) {
    s.items.sort((a, b) => b.key - a.key || String(a.ev.id).localeCompare(String(b.ev.id)));
  }

  const taken = strata.map(() => 0);
  let left = remainingBudget;
  let open = strata.map((_, i) => i).filter((i) => strata[i].items.length > 0);
  while (left > 0 && open.length) {
    const weightSum = open.reduce((sum, i) => sum + strata[i].share, 0);
    let dealt = 0;
    for (const i of open) {
      const avail = strata[i].items.length - taken[i];
      const want = Math.max(1, Math.floor((left * strata[i].share) / weightSum));
      const give = Math.min(avail, left - dealt, want);
      taken[i] += give;
      dealt += give;
    }
    if (dealt === 0) break;
    left -= dealt;
    open = open.filter((i) => taken[i] < strata[i].items.length);
  }

  const chosen = guaranteed.concat(
    strata.flatMap((s, i) => s.items.slice(0, taken[i]).map((entry) => entry.ev))
  );
  return chosen.sort((a, b) => a.time - b.time || String(a.id).localeCompare(String(b.id)));
}

export function sampleSummary(sample) {
  const c0 = sample.filter((e) => e.depth < 50).length;
  const c1 = sample.filter((e) => e.depth >= 50 && e.depth < 150).length;
  const c2 = sample.filter((e) => e.depth >= 150 && e.depth < 350).length;
  const c3 = sample.filter((e) => e.depth >= 350).length;
  const m7 = sample.filter((e) => e.mag >= 7.0).length;
  const pct = (n) => `${Math.round((n / Math.max(1, sample.length)) * 100)}%`;
  return `  crust ${pct(c0)}, upper ${pct(c1)}, mid ${pct(c2)}, deep ${pct(c3)} · M7+=${m7}`;
}

/* ----------------------------------------------------- 3D mantle geometry */

// Spherical-shell coordinates oriented toward the Circum-Pacific subduction theatre.
// Depth plunges radially inward with gentle non-linear relief so hanging slabs read clearly.
export function mantlePosition(latDeg, lonDeg, depthKm) {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180 + PACIFIC_ROT_RAD;
  const d = Math.min(1, Math.max(0, depthKm) / MAX_DEPTH_KM);
  const r = SURFACE_R - Math.pow(d, 0.82) * DEEP_PLUNGE;

  const cosLat = Math.cos(lat);
  const x0 = r * cosLat * Math.sin(lon);
  const y0 = r * Math.sin(lat);
  const z0 = r * cosLat * Math.cos(lon);

  // Subtle forward pitch so the Pacific rim opens like an architectural amphitheatre.
  const cosT = Math.cos(TILT_X_RAD);
  const sinT = Math.sin(TILT_X_RAD);
  const y1 = y0 * cosT - z0 * sinT;
  const z1 = y0 * sinT + z0 * cosT;
  return [x0, y1, z1];
}

/* -------------------------------------------- offline Houdini slab frames */

// Computes every rupture's local tectonic slab normal & strike tangent via 3D spatial PCA,
// plus dip angle (0 = horizontal crust, 1 = vertical plunging slab) and neighbour density.
export function computeSlabFrames(positions) {
  const n = positions.length;
  const cell = 3.0;
  const grid = new Map();
  for (let i = 0; i < n; i += 1) {
    const p = positions[i];
    const key = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)},${Math.floor(p[2] / cell)}`;
    let list = grid.get(key);
    if (!list) {
      list = [];
      grid.set(key, list);
    }
    list.push(i);
  }

  const normals = new Array(n);
  const tangents = new Array(n);
  const dip = new Float32Array(n);
  const density = new Float32Array(n);

  for (let i = 0; i < n; i += 1) {
    const p = positions[i];
    const gx = Math.floor(p[0] / cell);
    const gy = Math.floor(p[1] / cell);
    const gz = Math.floor(p[2] / cell);

    const neighbors = [];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const list = grid.get(`${gx + dx},${gy + dy},${gz + dz}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k += 1) {
            const j = list[k];
            const q = positions[j];
            const d2 = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
            if (d2 < cell * cell * 1.6) neighbors.push([j, d2]);
          }
        }
      }
    }

    density[i] = Math.min(1, Math.log1p(neighbors.length) / 5.2);

    // Radial outward unit vector at this point
    const rLen = Math.hypot(p[0], p[1], p[2]) || 1;
    const rad = [p[0] / rLen, p[1] / rLen, p[2] / rLen];

    if (neighbors.length < 5) {
      normals[i] = rad;
      tangents[i] = orthoTangent(rad);
      dip[i] = 0.25;
      continue;
    }

    // Use up to 28 closest neighbours for crisp local plane fitting
    if (neighbors.length > 28) {
      neighbors.sort((a, b) => a[1] - b[1]);
      neighbors.length = 28;
    }

    let mx = 0;
    let my = 0;
    let mz = 0;
    for (const [j] of neighbors) {
      mx += positions[j][0];
      my += positions[j][1];
      mz += positions[j][2];
    }
    const inv = 1 / neighbors.length;
    mx *= inv;
    my *= inv;
    mz *= inv;

    let cxx = 0;
    let cxy = 0;
    let cxz = 0;
    let cyy = 0;
    let cyz = 0;
    let czz = 0;
    for (const [j] of neighbors) {
      const dx = positions[j][0] - mx;
      const dy = positions[j][1] - my;
      const dz = positions[j][2] - mz;
      cxx += dx * dx;
      cxy += dx * dy;
      cxz += dx * dz;
      cyy += dy * dy;
      cyz += dy * dz;
      czz += dz * dz;
    }

    const { smallest, largest } = eigen3x3(cxx, cxy, cxz, cyy, cyz, czz);
    // Orient normal consistently outward-ish relative to radial direction
    const dotRad = smallest[0] * rad[0] + smallest[1] * rad[1] + smallest[2] * rad[2];
    const norm = dotRad >= 0 ? smallest : [-smallest[0], -smallest[1], -smallest[2]];
    normals[i] = norm;
    tangents[i] = largest;
    // Dip = how perpendicular the slab normal is to Earth's radial direction (1 = vertical plunge)
    dip[i] = 1 - Math.abs(dotRad);
  }

  return { normals, tangents, dip, density };
}

function orthoTangent(n) {
  const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const tx = up[1] * n[2] - up[2] * n[1];
  const ty = up[2] * n[0] - up[0] * n[2];
  const tz = up[0] * n[1] - up[1] * n[0];
  const len = Math.hypot(tx, ty, tz) || 1;
  return [tx / len, ty / len, tz / len];
}

// Exact Jacobi eigensolver for a 3x3 real symmetric covariance matrix.
function eigen3x3(a00, a01, a02, a11, a12, a22) {
  const A = [
    [a00, a01, a02],
    [a01, a11, a12],
    [a02, a12, a22],
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 8; iter += 1) {
    // Pick largest off-diagonal element
    let p = 0;
    let q = 1;
    let maxVal = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > maxVal) {
      maxVal = Math.abs(A[0][2]);
      p = 0;
      q = 2;
    }
    if (Math.abs(A[1][2]) > maxVal) {
      maxVal = Math.abs(A[1][2]);
      p = 1;
      q = 2;
    }
    if (maxVal < 1e-8) break;

    const app = A[p][p];
    const aqq = A[q][q];
    const apq = A[p][q];
    const tau = (aqq - app) / (2 * apq);
    const t = tau >= 0 ? 1 / (tau + Math.sqrt(1 + tau * tau)) : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    A[p][p] = app - t * apq;
    A[q][q] = aqq + t * apq;
    A[p][q] = 0;
    A[q][p] = 0;
    for (let r = 0; r < 3; r += 1) {
      if (r !== p && r !== q) {
        const arp = A[r][p];
        const arq = A[r][q];
        A[r][p] = c * arp - s * arq;
        A[p][r] = A[r][p];
        A[r][q] = s * arp + c * arq;
        A[q][r] = A[r][q];
      }
      const vrp = V[r][p];
      const vrq = V[r][q];
      V[r][p] = c * vrp - s * vrq;
      V[r][q] = s * vrp + c * vrq;
    }
  }

  const order = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b]);
  const col = (c) => {
    const len = Math.hypot(V[0][c], V[1][c], V[2][c]) || 1;
    return [V[0][c] / len, V[1][c] / len, V[2][c] / len];
  };
  return { smallest: col(order[0]), largest: col(order[2]) };
}

/* ------------------------------------------- offline Houdini slab curtains */

// Fits smooth 3D geological curtain meshes directly through real hypocenters in each
// major subduction zone, giving the sculpture solid subterranean mass at near-zero GPU cost.
function buildSubductionSlabs(sample, mantle) {
  const U = 20; // along-strike columns
  const V = 12; // down-dip depth tiers
  const positions = [];
  const depths = [];
  const indices = [];

  for (const zone of SLAB_ZONES) {
    const bins = Array.from({ length: U * V }, () => ({ x: 0, y: 0, z: 0, d: 0, n: 0 }));

    for (let i = 0; i < sample.length; i += 1) {
      const ev = sample[i];
      if (ev.depth < zone.minDepth || ev.depth > zone.maxDepth) continue;
      if (!zone.match(ev.lat, ev.lon)) continue;
      const uVal = clamp01(zone.strikeAxis(ev.lat, ev.lon));
      const vVal = clamp01((ev.depth - zone.minDepth) / Math.max(1, zone.maxDepth - zone.minDepth));
      const ui = Math.min(U - 1, Math.floor(uVal * U));
      const vi = Math.min(V - 1, Math.floor(vVal * V));
      const bin = bins[ui * V + vi];
      bin.x += mantle[i][0];
      bin.y += mantle[i][1];
      bin.z += mantle[i][2];
      bin.d += ev.depth;
      bin.n += 1;
    }

    // Build grid nodes (fill isolated single-cell gaps along depth by interpolation so slabs stay continuous)
    const nodes = bins.map((b) =>
      b.n >= 3 ? [b.x / b.n, b.y / b.n, b.z / b.n, b.d / b.n] : null
    );
    for (let ui = 0; ui < U; ui += 1) {
      for (let vi = 1; vi < V - 1; vi += 1) {
        if (!nodes[ui * V + vi] && nodes[ui * V + vi - 1] && nodes[ui * V + vi + 1]) {
          const a = nodes[ui * V + vi - 1];
          const b = nodes[ui * V + vi + 1];
          nodes[ui * V + vi] = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5, (a[3] + b[3]) * 0.5];
        }
      }
    }

    // 2-pass Laplacian surface smoothing for sculptural continuity
    for (let pass = 0; pass < 2; pass += 1) {
      const copy = nodes.map((p) => (p ? p.slice() : null));
      for (let ui = 0; ui < U; ui += 1) {
        for (let vi = 0; vi < V; vi += 1) {
          const cur = copy[ui * V + vi];
          if (!cur) continue;
          let sx = cur[0] * 2;
          let sy = cur[1] * 2;
          let sz = cur[2] * 2;
          let w = 2;
          for (const [du, dv] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const nu = ui + du;
            const nv = vi + dv;
            if (nu < 0 || nu >= U || nv < 0 || nv >= V) continue;
            const nb = copy[nu * V + nv];
            if (!nb) continue;
            sx += nb[0];
            sy += nb[1];
            sz += nb[2];
            w += 1;
          }
          nodes[ui * V + vi][0] = sx / w;
          nodes[ui * V + vi][1] = sy / w;
          nodes[ui * V + vi][2] = sz / w;
        }
      }
    }

    const vertId = new Int32Array(U * V).fill(-1);
    for (let k = 0; k < U * V; k += 1) {
      const p = nodes[k];
      if (!p) continue;
      vertId[k] = positions.length / 3;
      positions.push(Number(p[0].toFixed(2)), Number(p[1].toFixed(2)), Number(p[2].toFixed(2)));
      depths.push(Math.round(p[3]));
    }

    for (let ui = 0; ui < U - 1; ui += 1) {
      for (let vi = 0; vi < V - 1; vi += 1) {
        const a = vertId[ui * V + vi];
        const b = vertId[(ui + 1) * V + vi];
        const c = vertId[ui * V + vi + 1];
        const d = vertId[(ui + 1) * V + vi + 1];
        if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  }

  console.log(`  slab curtains: ${(positions.length / 3).toLocaleString()} verts, ${(indices.length / 3).toLocaleString()} tris`);
  return { positions, depths, indices };
}

/* ----------------------------------------------------- aftershock families */

function linkAftershockFamilies(sample) {
  const family = new Int16Array(sample.length).fill(-1);
  // Top M6.8+ mainshocks (largest first) claim their spatio-temporal aftershocks
  const mains = sample
    .map((ev, idx) => ({ ev, idx }))
    .filter(({ ev }) => ev.mag >= 6.8)
    .sort((a, b) => b.ev.mag - a.ev.mag)
    .slice(0, 220);

  const WINDOW_MS = 45 * 24 * 3600 * 1000;
  let fid = 0;
  const familyMeta = [];

  for (const { ev, idx } of mains) {
    if (family[idx] !== -1) continue; // already an aftershock of a bigger mainshock
    const radiusDeg = ev.mag >= 8.5 ? 4.2 : ev.mag >= 7.8 ? 2.6 : 1.6;
    const members = [idx];
    for (let j = idx + 1; j < sample.length; j += 1) {
      const cand = sample[j];
      if (cand.time - ev.time > WINDOW_MS) break;
      if (family[j] !== -1) continue;
      const dLat = cand.lat - ev.lat;
      let dLon = Math.abs(cand.lon - ev.lon);
      if (dLon > 180) dLon = 360 - dLon;
      dLon *= Math.cos((ev.lat * Math.PI) / 180);
      if (dLat * dLat + dLon * dLon <= radiusDeg * radiusDeg && Math.abs(cand.depth - ev.depth) <= 95) {
        members.push(j);
      }
    }
    if (members.length >= 4) {
      for (const m of members) family[m] = fid;
      familyMeta.push({ main: idx, count: members.length });
      fid += 1;
    }
  }

  return { ids: family, count: fid, meta: familyMeta };
}

function findMegathrustEmitters(sample, mantle) {
  // Pick the 6 strongest spatially distinct historical ruptures (including deep-focus giants)
  const sorted = sample
    .map((ev, idx) => ({ ev, idx }))
    .sort((a, b) => b.ev.mag - a.ev.mag);

  const picked = [];
  for (const item of sorted) {
    if (picked.length >= 6) break;
    const p = mantle[item.idx];
    const farEnough = picked.every((other) => {
      const q = other.pos;
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 14;
    });
    if (farEnough) {
      picked.push({
        index: item.idx,
        pos: p.map((v) => Number(v.toFixed(2))),
        mag: item.ev.mag,
        depth: item.ev.depth,
        year: item.ev.year,
        place: item.ev.place,
      });
    }
  }
  return picked;
}

/* ----------------------------------------------------- Mechanics 3D UMAP */

// Embeds all ruptures by physical seismic mechanics (depth profile, slab dip, magnitude,
// density, aftershock burstiness) via seeded landmark UMAP + k-NN projection (< 10s).
function embedMechanics(sample, frames, families) {
  const n = sample.length;
  const feats = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const ev = sample[i];
    const dNorm = Math.min(1, ev.depth / MAX_DEPTH_KM);
    const dLog = Math.log1p(ev.depth) / Math.log1p(MAX_DEPTH_KM);
    const mNorm = Math.max(0, Math.min(1, (ev.mag - 4.5) / 4.6));
    const inSwarm = families.ids[i] >= 0 ? 1 : 0;
    const absLat = Math.abs(ev.lat) / 90;
    const isSubduction = ev.depth >= 60 ? 1 : frames.dip[i] > 0.45 ? 0.65 : 0;
    feats[i] = [
      dNorm * 2.8,
      dLog * 2.2,
      frames.dip[i] * 2.1,
      mNorm * 1.4,
      frames.density[i] * 1.5,
      inSwarm * 1.25,
      isSubduction * 1.3,
      absLat * 0.45,
    ];
  }

  // Deterministic stratified landmark set (2,000 events)
  const random = mulberry32(SEED + 7);
  const L = Math.min(2000, n);
  const landmarkIdx = [];
  const step = n / L;
  for (let i = 0; i < L; i += 1) {
    const pick = Math.min(n - 1, Math.floor(i * step + random() * step));
    landmarkIdx.push(pick);
  }
  const landmarkFeats = landmarkIdx.map((i) => feats[i]);

  const umap = new UMAP({
    nComponents: 3,
    nNeighbors: 18,
    minDist: 0.28,
    spread: 1.25,
    random: mulberry32(SEED),
  });
  const epochs = umap.initializeFit(landmarkFeats);
  const started = Date.now();
  for (let e = 0; e < epochs; e += 1) umap.step();
  const lmEmbed = normalizeCloud(umap.getEmbedding(), 34);
  console.log(`  mechanics umap (${L} landmarks, ${epochs} epochs) in ${((Date.now() - started) / 1000).toFixed(1)}s`);

  // Project all 42,000 ruptures onto the landmark manifold via fast 5-NN inverse-distance weighting
  const out = new Array(n);
  const jitter = mulberry32(SEED + 99);
  for (let i = 0; i < n; i += 1) {
    const f = feats[i];
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0;
    let d0 = Infinity, d1 = Infinity, d2 = Infinity, d3 = Infinity, d4 = Infinity;
    for (let j = 0; j < L; j += 1) {
      const lf = landmarkFeats[j];
      let d = 0;
      for (let k = 0; k < 8; k += 1) {
        const diff = f[k] - lf[k];
        d += diff * diff;
      }
      if (d < d4) {
        if (d < d0) { d4 = d3; b4 = b3; d3 = d2; b3 = b2; d2 = d1; b2 = b1; d1 = d0; b1 = b0; d0 = d; b0 = j; }
        else if (d < d1) { d4 = d3; b4 = b3; d3 = d2; b3 = b2; d2 = d1; b2 = b1; d1 = d; b1 = j; }
        else if (d < d2) { d4 = d3; b4 = b3; d3 = d2; b3 = b2; d2 = d; b2 = j; }
        else if (d < d3) { d4 = d3; b4 = b3; d3 = d; b3 = j; }
        else { d4 = d; b4 = j; }
      }
    }
    const idxs = [b0, b1, b2, b3, b4];
    const dists = [d0, d1, d2, d3, d4];
    let x = 0;
    let y = 0;
    let z = 0;
    let wSum = 0;
    for (let k = 0; k < 5; k += 1) {
      const w = 1 / (Math.sqrt(dists[k]) + 0.04);
      const p = lmEmbed[idxs[k]];
      x += p[0] * w;
      y += p[1] * w;
      z += p[2] * w;
      wSum += w;
    }
    out[i] = [
      x / wSum + gaussian(jitter) * 0.55,
      y / wSum + gaussian(jitter) * 0.55,
      z / wSum + gaussian(jitter) * 0.55,
    ];
  }
  return out;
}

function normalizeCloud(points, radius) {
  const center = [0, 1, 2].map((axis) => median(points.map((p) => p[axis])));
  const centered = points.map((p) => p.map((value, axis) => value - center[axis]));
  const distances = centered.map((p) => Math.hypot(...p)).sort((a, b) => a - b);
  const scale = radius / (distances[Math.floor(distances.length * 0.95)] || 1);
  return centered.map((p) => p.map((value) => value * scale));
}

/* ----------------------------------------------------------- region labels */

function buildMantleLabels(sample, mantle) {
  const labels = [];
  for (const zone of SLAB_ZONES) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let count = 0;
    let maxD = 0;
    let maxM = 0;
    for (let i = 0; i < sample.length; i += 1) {
      const ev = sample[i];
      if (!zone.match(ev.lat, ev.lon)) continue;
      // Anchor label near the visually dramatic upper-mid slab face
      if (ev.depth >= zone.minDepth) {
        sx += mantle[i][0];
        sy += mantle[i][1];
        sz += mantle[i][2];
        count += 1;
      }
      if (ev.depth > maxD) maxD = ev.depth;
      if (ev.mag > maxM) maxM = ev.mag;
    }
    if (count < 80) continue;
    labels.push({
      center: [Number((sx / count).toFixed(2)), Number((sy / count).toFixed(2)), Number((sz / count).toFixed(2))],
      count,
      title: zone.name,
      detail: `${Math.round(maxD)} km max · M${maxM.toFixed(1)} peak`,
    });
  }
  labels.sort((a, b) => b.count - a.count);
  for (const l of labels) console.log(`  mantle   ${String(l.count).padStart(5)}  ${l.title} — ${l.detail}`);
  return labels;
}

function nameMechanicsIslands(sample, frames, mechanics) {
  // Group ruptures into physical seismic regimes and place clean centroids in Mechanics space
  const groups = new Map();
  for (let i = 0; i < sample.length; i += 1) {
    const ev = sample[i];
    let regime;
    if (ev.depth >= 350) regime = "Deep-Focus Mantle Nests";
    else if (ev.depth >= 140) regime = "Plunging Wadati–Benioff Slabs";
    else if (ev.depth >= 50) regime = "Upper Subduction Interface";
    else if (ev.mag >= 6.3) regime = "Shallow Megathrust Arcs";
    else if (frames.dip[i] < 0.35 && frames.density[i] < 0.55) regime = "Oceanic Spreading Ridges";
    else regime = "Active Crustal Fault Belts";

    let g = groups.get(regime);
    if (!g) {
      g = { members: [], minD: Infinity, maxD: 0 };
      groups.set(regime, g);
    }
    g.members.push(i);
    if (ev.depth < g.minD) g.minD = ev.depth;
    if (ev.depth > g.maxD) g.maxD = ev.depth;
  }

  const labels = [];
  for (const [title, g] of groups) {
    if (g.members.length < 300) continue;
    const center = [0, 1, 2].map(
      (axis) => g.members.reduce((sum, i) => sum + mechanics[i][axis], 0) / g.members.length
    );
    labels.push({
      center: center.map((v) => Number(v.toFixed(2))),
      count: g.members.length,
      title,
      detail: `${Math.round(g.minD)}–${Math.round(g.maxD)} km depth`,
    });
  }
  labels.sort((a, b) => b.count - a.count);
  for (const l of labels) console.log(`  regime   ${String(l.count).padStart(5)}  ${l.title} — ${l.detail}`);
  return labels;
}

/* ---------------------------------------------------------------- outputs */

async function writeOutputs({
  sample,
  mantle,
  mechanics,
  frames,
  families,
  slabs,
  megathrusts,
  mantleLabels,
  mechanicsLabels,
}) {
  await mkdir(OUT_DIR, { recursive: true });
  const count = sample.length;
  const header = 16;
  const size =
    header +
    count * 12 * 2 + // mantle + mechanics Float32 x3
    count * 3 +      // quantized local slab normal Int8 x3
    count * 3 +      // quantized local strike tangent Int8 x3
    count * 2 +      // depth * 10 Uint16
    count +          // (mag - 4.0) * 40 Uint8
    count * 2 +      // year Int16
    count * 2;       // aftershock family Int16
  const buffer = Buffer.alloc(size + ((4 - (size % 4)) % 4));
  let offset = 0;

  buffer.write("FMEM", 0, "ascii");
  buffer.writeUInt32LE(1, 4);
  buffer.writeUInt32LE(count, 8);
  buffer.writeUInt32LE(MAX_DEPTH_KM, 12);
  offset = header;

  for (const layout of [mantle, mechanics]) {
    for (const p of layout) {
      buffer.writeFloatLE(p[0], offset);
      buffer.writeFloatLE(p[1], offset + 4);
      buffer.writeFloatLE(p[2], offset + 8);
      offset += 12;
    }
  }
  for (const n of frames.normals) {
    buffer.writeInt8(clampInt8(n[0] * 127), offset);
    buffer.writeInt8(clampInt8(n[1] * 127), offset + 1);
    buffer.writeInt8(clampInt8(n[2] * 127), offset + 2);
    offset += 3;
  }
  for (const t of frames.tangents) {
    buffer.writeInt8(clampInt8(t[0] * 127), offset);
    buffer.writeInt8(clampInt8(t[1] * 127), offset + 1);
    buffer.writeInt8(clampInt8(t[2] * 127), offset + 2);
    offset += 3;
  }
  for (const ev of sample) {
    buffer.writeUInt16LE(Math.max(0, Math.min(65535, Math.round(ev.depth * 10))), offset);
    offset += 2;
  }
  for (const ev of sample) {
    buffer.writeUInt8(Math.max(0, Math.min(255, Math.round((ev.mag - 4.0) * 40))), offset);
    offset += 1;
  }
  for (const ev of sample) {
    buffer.writeInt16LE(ev.year, offset);
    offset += 2;
  }
  for (let i = 0; i < count; i += 1) {
    buffer.writeInt16LE(families.ids[i], offset);
    offset += 2;
  }

  const maxDepth = Math.round(Math.max(...sample.map((e) => e.depth)));
  const meta = {
    version: 1,
    source: "USGS FDSN Earthquake Catalog · 1970–2025 reviewed ruptures (public domain)",
    sourceUrl: "https://earthquake.usgs.gov/fdsnws/event/1/",
    generatedAt: new Date().toISOString(),
    count,
    maxDepth,
    years: [sample[0].year, sample[count - 1].year],
    megathrusts,
    slabs,
    families: families.meta,
    mantleLabels,
    mechanicsLabels,
    events: {
      id: sample.map((e) => e.id),
      date: sample.map((e) => e.date),
      place: sample.map((e) => e.place),
    },
  };

  await writeFile(OUT_BIN, buffer);
  await writeFile(OUT_META, JSON.stringify(meta));
  const [bin, json] = await Promise.all([stat(OUT_BIN), stat(OUT_META)]);
  console.log(`wrote ${OUT_BIN} (${(bin.size / 1e6).toFixed(2)} MB)`);
  console.log(`wrote ${OUT_META} (${(json.size / 1e6).toFixed(2)} MB)`);
}

/* ---------------------------------------------------------------- helpers */

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function clampInt8(v) {
  return Math.max(-127, Math.min(127, Math.round(v)));
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] || 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-7, random()))) * Math.cos(2 * Math.PI * random());
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
