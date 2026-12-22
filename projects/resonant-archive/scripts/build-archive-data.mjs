// Builds the Resonant Archive binary and metadata from public-domain Humdrum **kern corpora.
//
// Usage:
//   npm run data                 fetch once into scripts/cache/, then build offline
//   npm run data -- --refresh    re-download and re-parse all corpora
//   ARCHIVE_TARGET=2000 npm run data
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { UMAP } from "umap-js";
import { decodeScore } from "./names.mjs";
import { parseKern, SEGMENTS } from "./parse-kern.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_DIR = join(ROOT, "scripts", "cache");
const REPOS_DIR = join(CACHE_DIR, "repos");
const PARSED_CACHE = process.env.ARCHIVE_CACHE || join(CACHE_DIR, "parsed-scores.json");
const OUT_DIR = join(ROOT, "public", "data");
const OUT_BIN = join(OUT_DIR, "resonant-archive.bin");
const OUT_META = join(OUT_DIR, "resonant-archive.json");

const TARGET = Number(process.env.ARCHIVE_TARGET) || 7500;
const SEED = 20261202;
const YEAR_RANGE = [900, 1945];
const SAMPLE_TRADITION_POWER = 0.55; // small traditions keep a vivid presence beside Essen folk
const SAMPLE_RICHNESS_POWER = 2.2; // prefers harmonically expressive works inside each tradition

// Curated public-domain Humdrum **kern repositories spanning ~930 years and global traditions.
const CORPORA = [
  {
    slug: "liber-usualis",
    repo: "humdrum-tools/liber-usualis",
    tradition: "Chant",
    genre: "Gregorian chant",
    composer: "Gregorian Tradition",
    place: "Western Europe",
    defaultYear: 1150,
    dateLabel: "c. 1000–1300",
  },
  {
    slug: "jrp-scores",
    repo: "josquin-research-project/jrp-scores",
    tradition: "Renaissance",
    genre: "Polyphony",
    composer: "Renaissance Master",
    place: "Franco-Flemish",
    defaultYear: 1495,
  },
  {
    slug: "lassus-psalmen",
    repo: "craigsapp/lassus-geistliche-psalmen",
    tradition: "Renaissance",
    genre: "Motet",
    composer: "Orlandus Lassus",
    place: "Bavaria",
    defaultYear: 1588,
  },
  {
    slug: "bach-chorales",
    repo: "craigsapp/bach-370-chorales",
    tradition: "Baroque",
    genre: "Chorale",
    composer: "Johann Sebastian Bach",
    place: "Germany",
    defaultYear: 1730,
  },
  {
    slug: "bach-wtc",
    repo: "humdrum-tools/bach-wtc",
    tradition: "Baroque",
    genre: "Prelude & fugue",
    composer: "Johann Sebastian Bach",
    place: "Germany",
    defaultYear: 1732,
  },
  {
    slug: "bach-inventions",
    repo: "humdrum-tools/inventions",
    tradition: "Baroque",
    genre: "Invention",
    composer: "Johann Sebastian Bach",
    place: "Germany",
    defaultYear: 1723,
  },
  {
    slug: "bach-art-of-fugue",
    repo: "craigsapp/art-of-the-fugue",
    tradition: "Baroque",
    genre: "Fugue",
    composer: "Johann Sebastian Bach",
    place: "Germany",
    defaultYear: 1749,
  },
  {
    slug: "bach-musical-offering",
    repo: "craigsapp/bach-musical-offering",
    tradition: "Baroque",
    genre: "Canon",
    composer: "Johann Sebastian Bach",
    place: "Germany",
    defaultYear: 1747,
  },
  {
    slug: "haydn-sonatas",
    repo: "craigsapp/haydn-piano-sonatas",
    tradition: "Classical",
    genre: "Piano sonata",
    composer: "Joseph Haydn",
    place: "Austria",
    defaultYear: 1780,
  },
  {
    slug: "mozart-sonatas",
    repo: "craigsapp/mozart-piano-sonatas",
    tradition: "Classical",
    genre: "Piano sonata",
    composer: "Wolfgang Amadeus Mozart",
    place: "Austria",
    defaultYear: 1782,
  },
  {
    slug: "beethoven-sonatas",
    repo: "craigsapp/beethoven-piano-sonatas",
    tradition: "Classical",
    genre: "Piano sonata",
    composer: "Ludwig van Beethoven",
    place: "Germany",
    defaultYear: 1806,
  },
  {
    slug: "beethoven-quartets",
    repo: "craigsapp/beethoven-string-quartets",
    tradition: "Classical",
    genre: "String quartet",
    composer: "Ludwig van Beethoven",
    place: "Germany",
    defaultYear: 1812,
  },
  {
    slug: "hummel-preludes",
    repo: "craigsapp/hummel-preludes",
    tradition: "Classical",
    genre: "Prelude",
    composer: "Johann Nepomuk Hummel",
    place: "Austria",
    defaultYear: 1815,
  },
  {
    slug: "chopin-mazurkas",
    repo: "craigsapp/chopin-mazurkas",
    tradition: "Romantic",
    genre: "Mazurka",
    composer: "Frédéric Chopin",
    place: "Poland",
    defaultYear: 1838,
  },
  {
    slug: "chopin-preludes",
    repo: "craigsapp/chopin-preludes",
    tradition: "Romantic",
    genre: "Prelude",
    composer: "Frédéric Chopin",
    place: "France",
    defaultYear: 1839,
  },
  {
    slug: "chopin-nifc",
    repo: "craigsapp/chopin-humdrum-nifc",
    tradition: "Romantic",
    genre: "Romantic piano",
    composer: "Frédéric Chopin",
    place: "Poland",
    defaultYear: 1840,
  },
  {
    slug: "schubert-songs",
    repo: "humdrum-tools/schubert-songs",
    tradition: "Romantic",
    genre: "Lied",
    composer: "Franz Schubert",
    place: "Austria",
    defaultYear: 1822,
  },
  {
    slug: "joplin-rags",
    repo: "craigsapp/joplin",
    tradition: "Ragtime & Modern",
    genre: "Ragtime",
    composer: "Scott Joplin",
    place: "United States",
    defaultYear: 1904,
  },
  {
    slug: "barbershop",
    repo: "humdrum-tools/barbershop",
    tradition: "Ragtime & Modern",
    genre: "Barbershop quartet",
    composer: "Barbershop Tradition",
    place: "United States",
    defaultYear: 1912,
  },
  {
    slug: "tonerow",
    repo: "humdrum-tools/tonerow",
    tradition: "Ragtime & Modern",
    genre: "Twelve-tone row",
    composer: "Second Viennese School",
    place: "Austria",
    defaultYear: 1928,
  },
  {
    slug: "foster-songs",
    repo: "humdrum-tools/foster-songs",
    tradition: "Americas Folk",
    genre: "Parlour song",
    composer: "Stephen Foster",
    place: "United States",
    defaultYear: 1854,
  },
  {
    slug: "teton-sioux",
    repo: "craigsapp/densmore-teton-sioux",
    tradition: "Americas Folk",
    genre: "Teton Sioux song",
    composer: "Teton Sioux Tradition",
    place: "North America",
    defaultYear: 1912,
  },
  {
    slug: "nova-scotia",
    repo: "craigsapp/creighton-nova-scotia",
    tradition: "Americas Folk",
    genre: "Folk ballad",
    composer: "Nova Scotia Tradition",
    place: "Canada",
    defaultYear: 1928,
  },
  {
    slug: "child-ballads",
    repo: "humdrum-tools/child-ballads",
    tradition: "European Folk",
    genre: "Ballad",
    composer: "British Folk Tradition",
    place: "Britain",
    defaultYear: 1860,
  },
  {
    slug: "essen-folksong",
    repo: "ccarh/essen-folksong-collection",
    tradition: "European Folk",
    genre: "Folk song",
    composer: "Folk Tradition",
    place: "Europe",
    defaultYear: 1875,
  },
];

async function main() {
  const refresh = process.argv.includes("--refresh");
  await mkdir(CACHE_DIR, { recursive: true });
  await mkdir(REPOS_DIR, { recursive: true });

  const pool = await loadOrBuildPool(refresh);
  console.log(`corpus: ${pool.length.toLocaleString()} parsed scores`);

  const sample = sampleWorks(pool, TARGET);
  console.log(`sample: ${sample.length.toLocaleString()} works → ${(sample.length * SEGMENTS).toLocaleString()} harmonic segments`);
  console.log(sampleSummary(sample));

  const latent = await embed(sample);
  const canon = canonHelix(sample);
  const islands = nameIslands(sample, latent);
  await writeOutputs(sample, latent, canon, islands);
}

async function loadOrBuildPool(refresh) {
  if (!refresh && existsSync(PARSED_CACHE)) {
    const cached = JSON.parse(await readFile(PARSED_CACHE, "utf8"));
    if (Array.isArray(cached) && cached.length > 0) {
      console.log(`cache: ${cached.length.toLocaleString()} parsed scores from ${PARSED_CACHE}`);
      return cached;
    }
  }

  const all = [];
  for (const corpus of CORPORA) {
    const dir = await ensureCorpus(corpus, refresh);
    if (!dir) continue;
    const files = (await findKernFiles(dir)).sort();
    let parsedCount = 0;

    for (const filePath of files) {
      const relPath = relative(dir, filePath).replaceAll("\\", "/");
      const raw = decodeScore(await readFile(filePath));
      const defaults = corpusDefaults(corpus, relPath);
      const parsed = parseKern(raw, defaults);
      if (!parsed) continue;

      const id = `${corpus.slug}:${relPath}`;
      all.push({
        id,
        repo: corpus.repo,
        path: relPath,
        ...parsed,
      });
      parsedCount += 1;
    }
    console.log(`  ${corpus.slug.padEnd(22)} ${String(parsedCount).padStart(5)} / ${files.length}`);
  }

  await writeFile(PARSED_CACHE, JSON.stringify(all));
  return all;
}

async function ensureCorpus(corpus, refresh) {
  const dir = join(REPOS_DIR, corpus.slug);
  if (!refresh && existsSync(dir)) {
    const entries = await readdir(dir);
    if (entries.length > 0) return dir;
  }

  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const url = `https://github.com/${corpus.repo}/archive/HEAD.tar.gz`;
  process.stdout.write(`fetching ${corpus.repo}… `);
  try {
    execFileSync("bash", ["-c", `set -o pipefail; curl -sSL --fail "${url}" | tar -xz --strip-components=1 -C "${dir}"`], {
      stdio: ["ignore", "ignore", "pipe"],
    });
    console.log("ok");
    return dir;
  } catch (error) {
    console.log(`skipped (${error.message.split("\n")[0]})`);
    return null;
  }
}

async function findKernFiles(dir) {
  const found = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      found.push(...(await findKernFiles(full)));
    } else if (entry.name.endsWith(".krn")) {
      found.push(full);
    }
  }
  return found;
}

function corpusDefaults(corpus, relPath) {
  const stem = relPath.split("/").pop().replace(/\.krn$/i, "").replace(/[-_]+/g, " ");
  const defaults = {
    tradition: corpus.tradition,
    genre: corpus.genre,
    composer: corpus.composer,
    place: corpus.place,
    defaultYear: corpus.defaultYear,
    dateLabel: corpus.dateLabel,
    title: stem,
  };

  if (corpus.slug === "essen-folksong") {
    if (relPath.startsWith("asia/")) {
      defaults.tradition = "Asian Folk";
      defaults.genre = "Pentatonic folk song";
      defaults.composer = "Chinese Folk Tradition";
      defaults.place = "China";
      defaults.defaultYear = 1885;
    } else if (relPath.startsWith("america/")) {
      defaults.tradition = "Americas Folk";
      defaults.genre = "Folk song";
      defaults.composer = "American Folk Tradition";
      defaults.place = "North America";
      defaults.defaultYear = 1880;
    } else if (relPath.startsWith("africa/")) {
      defaults.tradition = "African Folk";
      defaults.genre = "Folk song";
      defaults.composer = "African Folk Tradition";
      defaults.place = "Africa";
      defaults.defaultYear = 1890;
    } else {
      defaults.tradition = "European Folk";
      defaults.genre = "European folk song";
      defaults.composer = "European Folk Tradition";
      defaults.place = "Europe";
      defaults.defaultYear = 1865;
    }
  }

  return defaults;
}

/* ---------------------------------------------------------------- sampling */

// A tradition-balanced, harmonic-richness-weighted deterministic draw.
// Without balancing, European folk songs are ~65% of the raw corpus. Each tradition
// gets a quota growing as size^0.55, and inside a tradition works with stronger harmonic
// motion and tonal variety are drawn first (Efraimidis–Spirakis weighted sampling).
export function sampleWorks(works, target) {
  const random = mulberry32(SEED);
  const pool = works
    .filter(
      (work) =>
        work.curve?.length === SEGMENTS * 3 &&
        work.colors?.length === SEGMENTS * 3 &&
        work.voicings?.length === SEGMENTS * 4 &&
        plausibleYear(work.year)
    )
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  const groups = new Map();
  for (const work of pool) {
    const arcVar = arcVariance(work.tensionArc || []);
    const richness = (work.complexity || 0) * 0.8 + arcVar * 2.5 + (work.pcEntropy || 0) * 0.5;
    const weight = (1 + richness) ** SAMPLE_RICHNESS_POWER;
    const entry = { work, key: random() ** (1 / weight) };
    if (!groups.has(work.tradition)) groups.set(work.tradition, []);
    groups.get(work.tradition).push(entry);
  }

  const traditions = [...groups.keys()].sort();
  for (const tradition of traditions) {
    groups.get(tradition).sort((a, b) => b.key - a.key || String(a.work.id).localeCompare(String(b.work.id)));
  }

  const quota = new Map(traditions.map((tradition) => [tradition, 0]));
  let remaining = Math.min(target, pool.length);
  let open = traditions;
  while (remaining > 0 && open.length) {
    const total = open.reduce((sum, tradition) => sum + groups.get(tradition).length ** SAMPLE_TRADITION_POWER, 0);
    let dealt = 0;
    for (const tradition of open) {
      const size = groups.get(tradition).length;
      const share = Math.max(1, Math.floor((remaining * size ** SAMPLE_TRADITION_POWER) / total));
      const give = Math.min(size - quota.get(tradition), remaining - dealt, share);
      quota.set(tradition, quota.get(tradition) + give);
      dealt += give;
    }
    if (dealt === 0) break;
    remaining -= dealt;
    open = open.filter((tradition) => quota.get(tradition) < groups.get(tradition).length);
  }

  return traditions
    .flatMap((tradition) => groups.get(tradition).slice(0, quota.get(tradition)).map(({ work }) => work))
    .sort((a, b) => a.year - b.year || String(a.id).localeCompare(String(b.id)));
}

export function sampleSummary(sample) {
  let sat = 0;
  const counts = new Map();
  for (const work of sample) {
    for (let i = 0; i < work.colors.length; i += 3) {
      const r = work.colors[i];
      const g = work.colors[i + 1];
      const b = work.colors[i + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      sat += (mx ? (mx - mn) / mx : 0) / SEGMENTS;
    }
    counts.set(work.tradition, (counts.get(work.tradition) || 0) + 1);
  }
  const top = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tradition, count]) => `${tradition} ${Math.round((count / Math.max(1, sample.length)) * 100)}%`);
  return `  mean sat ${(sat / Math.max(1, sample.length)).toFixed(3)} · ${top.join(", ")}`;
}

/* ---------------------------------------------------------------- layouts */

// Musical likeness first (pitch-class profile, melodic intervals, polyphony, tension arc),
// with era and tradition as gentle structural pulls.
function features(sample) {
  const years = rankMap(sample.map((work) => work.year));
  const traditions = [...new Set(sample.map((work) => work.tradition))].sort();

  return sample.map((work, index) => {
    const vector = [];
    // Tonic-normalized 12-bin pitch-class distribution (strongest harmonic DNA)
    for (const p of work.relGlobalPc) vector.push(p * 3.0);
    // 13-bin melodic interval signature (stepwise chant vs leaps vs arpeggios)
    for (const iv of work.intervalDist) vector.push(iv * 2.2);
    // 16-segment harmonic tension contour
    for (const t of work.tensionArc) vector.push(t * 0.75);
    // Global texture & register metrics
    vector.push(
      work.pcEntropy * 1.4,
      work.chromaticRatio * 2.2,
      Math.min(1, (work.meanPoly - 1) / 4) * 2.0,
      work.meanDissonance * 1.6,
      (work.meanPitch - 60) / 24,
      Math.min(1, work.registerSpan / 48) * 1.2,
      Math.min(1, work.rhythmDensity / 3) * 0.8,
      years[index] * 0.65
    );
    const tIndex = traditions.indexOf(work.tradition);
    for (let i = 0; i < traditions.length; i += 1) {
      vector.push(i === tIndex ? 0.35 : 0);
    }
    return vector;
  });
}

async function embed(sample) {
  const data = features(sample);
  const umap = new UMAP({
    nComponents: 3,
    nNeighbors: 20,
    minDist: 0.26,
    spread: 1.25,
    random: mulberry32(SEED),
  });
  const epochs = umap.initializeFit(data);
  const started = Date.now();
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    umap.step();
    if (epoch % 50 === 0) process.stdout.write(`\r  umap ${epoch}/${epochs}`);
  }
  process.stdout.write(`\r  umap ${epochs}/${epochs} in ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
  return normalizeCloud(umap.getEmbedding(), 34);
}

function normalizeCloud(points, radius) {
  const center = [0, 1, 2].map((axis) => median(points.map((p) => p[axis])));
  const centered = points.map((p) => p.map((value, axis) => value - center[axis]));
  const distances = centered.map((p) => Math.hypot(...p)).sort((a, b) => a - b);
  const scale = radius / (distances[Math.floor(distances.length * 0.95)] || 1);
  return centered.map((p) => p.map((value) => value * scale));
}

// Chronological Canon: rising acoustic cathedral helix.
// Year rank → height and turn; harmonic complexity → radius so harmony visibly widens across eras.
function canonHelix(sample) {
  const random = mulberry32(SEED + 1);
  const ranks = rankMap(sample.map((work) => work.year));
  const traditions = [...new Set(sample.map((work) => work.tradition))].sort();
  const turns = 5.5;

  return sample.map((work, index) => {
    const t = ranks[index];
    const trad = traditions.indexOf(work.tradition) / Math.max(1, traditions.length);
    const angle = t * turns * Math.PI * 2 + trad * 0.7 + gaussian(random) * 0.08;
    const radius = 12 + work.complexity * 20 + gaussian(random) * 1.8;
    const y = (t - 0.5) * 54 + gaussian(random) * 0.8;
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  });
}

/* ---------------------------------------------------------------- islands */

const ISLAND_VOXEL = 2.5;
const ISLAND_WORKS_PER_LABEL = 820;
const ISLAND_MIN_SHARE = 0.02;

function nameIslands(sample, latent) {
  const n = latent.length;
  const globalGenre = shares(sample.map((work) => labelCategory(work)));
  const regions = [];

  connectedIslands(latent).forEach((members, island) => {
    if (members.length < n * ISLAND_MIN_SHARE) return;
    const k = Math.max(1, Math.round(members.length / ISLAND_WORKS_PER_LABEL));
    const groups = kmeans(members, latent, k, SEED + 2 + island);
    const named = groups
      .filter((group) => group.length >= n * ISLAND_MIN_SHARE)
      .map((group) => ({ members: group, title: titleFor(group.map((i) => sample[i]), globalGenre) }));

    const merged = new Map();
    for (const region of named) {
      const existing = merged.get(region.title);
      if (existing) existing.members.push(...region.members);
      else merged.set(region.title, region);
    }
    regions.push(...merged.values());
  });

  // Disambiguate separated islands that share a base title using their dominant harmonic mode.
  const titleCounts = new Map();
  for (const r of regions) titleCounts.set(r.title, (titleCounts.get(r.title) || 0) + 1);
  for (const r of regions) {
    if ((titleCounts.get(r.title) || 0) <= 1) continue;
    const works = r.members.map((i) => sample[i]);
    const minorShare = works.filter((w) => w.key.includes("minor")).length / works.length;
    const majorShare = works.filter((w) => w.key.includes("major")).length / works.length;
    if (minorShare > majorShare + 0.15) r.title = `${r.title} · minor`;
    else if (majorShare > minorShare + 0.15) r.title = `${r.title} · major`;
  }

  const islands = regions.map(({ members, title }) => {
    const works = members.map((i) => sample[i]);
    const center = [0, 1, 2].map((axis) => members.reduce((sum, i) => sum + latent[i][axis], 0) / members.length);
    const [place, placeShare] = topEntry(shares(works.map((work) => work.place)));
    const years = works.map((work) => work.year).sort((a, b) => a - b);
    const startYear = roundDecade(years[Math.floor(years.length * 0.1)]);
    const endYear = roundDecade(years[Math.floor(years.length * 0.9)]);
    const span = startYear === endYear ? String(startYear) : `${startYear} – ${endYear}`;
    const radius = Math.sqrt(members.reduce((sum, i) => sum + sqDist(latent[i], center), 0) / members.length);
    return {
      center: center.map((value) => Number(value.toFixed(2))),
      radius: Number(radius.toFixed(2)),
      count: members.length,
      title,
      detail: placeShare >= 0.3 ? `${place} · ${span}` : span,
    };
  });

  islands.sort((a, b) => b.count - a.count);
  for (const island of islands) {
    console.log(`  island ${String(island.count).padStart(5)}  ${island.title} — ${island.detail}`);
  }
  return islands;
}

function labelCategory(work) {
  if (work.tradition === "Asian Folk") return "Pentatonic folk songs";
  if (work.tradition === "Chant") return "Gregorian chant";
  if (work.tradition === "Renaissance") return "Renaissance polyphony";
  if (work.genre === "Chorale") return "Baroque chorales";
  if (work.genre === "Prelude & fugue" || work.genre === "Fugue" || work.genre === "Invention" || work.genre === "Canon") {
    return "Baroque counterpoint";
  }
  if (work.genre === "Piano sonata") return "Classical piano sonatas";
  if (work.genre === "String quartet") return "String quartets";
  if (work.tradition === "Romantic" && work.genre !== "Lied") return "Romantic piano";
  if (work.genre === "Lied") return "Romantic Lieder";
  if (work.genre === "Ragtime" || work.genre === "Barbershop quartet") return "Ragtime & close harmony";
  if (work.genre === "Teton Sioux song") return "Teton Sioux songs";
  if (work.tradition === "Americas Folk") return "North American folk";
  if (work.tradition === "European Folk") {
    return work.key.includes("minor") ? "Minor folk ballads" : "European folk melodies";
  }
  return work.tradition;
}

function titleFor(works, globalCat) {
  const ranked = [...shares(works.map((work) => labelCategory(work)))]
    .map(([name, share]) => ({ name, share, lift: share / (globalCat.get(name) || 1) }))
    .filter((entry) => entry.share >= 0.14)
    .sort((a, b) => b.lift * Math.sqrt(b.share) - a.lift * Math.sqrt(a.share));
  if (!ranked.length) return topEntry(shares(works.map((work) => work.tradition)))[0];
  return ranked[0].name;
}

function connectedIslands(latent) {
  const cells = new Map();
  latent.forEach((point, i) => {
    const key = point.map((value) => Math.floor(value / ISLAND_VOXEL)).join(",");
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  });

  const seen = new Set();
  const islands = [];
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const stack = [start];
    const members = [];
    while (stack.length) {
      const key = stack.pop();
      members.push(...cells.get(key));
      const [x, y, z] = key.split(",").map(Number);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const next = `${x + dx},${y + dy},${z + dz}`;
            if (cells.has(next) && !seen.has(next)) {
              seen.add(next);
              stack.push(next);
            }
          }
        }
      }
    }
    islands.push(members);
  }
  return islands.sort((a, b) => b.length - a.length);
}

function kmeans(members, latent, k, seed) {
  if (k <= 1) return [members];
  const random = mulberry32(seed);
  const centers = [latent[members[Math.floor(random() * members.length)]].slice()];
  const dist = new Float64Array(members.length).fill(Infinity);
  while (centers.length < k) {
    const last = centers[centers.length - 1];
    let total = 0;
    members.forEach((i, j) => {
      dist[j] = Math.min(dist[j], sqDist(latent[i], last));
      total += dist[j];
    });
    let pick = random() * total;
    let chosen = members.length - 1;
    for (let j = 0; j < members.length; j += 1) {
      pick -= dist[j];
      if (pick <= 0) {
        chosen = j;
        break;
      }
    }
    centers.push(latent[members[chosen]].slice());
  }

  let groups = [];
  for (let iter = 0; iter < 30; iter += 1) {
    groups = centers.map(() => []);
    for (const i of members) {
      let best = 0;
      let bestD = Infinity;
      centers.forEach((center, c) => {
        const d = sqDist(latent[i], center);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      });
      groups[best].push(i);
    }
    groups.forEach((group, c) => {
      if (!group.length) return;
      centers[c] = [0, 1, 2].map((axis) => group.reduce((sum, i) => sum + latent[i][axis], 0) / group.length);
    });
  }
  return groups.filter((group) => group.length);
}

/* ---------------------------------------------------------------- outputs */

async function writeOutputs(sample, latent, canon, islands) {
  await mkdir(OUT_DIR, { recursive: true });
  const count = sample.length;
  const header = 16;
  const size =
    header +
    count * 12 * 2 +          // latent + canon (Float32 x3 each)
    count * SEGMENTS * 3 +    // quantized Spiral Array curve (Int8 x3)
    count * SEGMENTS * 3 +    // harmonic pigments (Uint8 x3)
    count * SEGMENTS * 4 +    // 4-voice MIDI voicings (Uint8 x4)
    count * 2 +               // year (Int16)
    count;                    // voices (Uint8)
  const buffer = Buffer.alloc(size + ((4 - (size % 4)) % 4));
  let offset = 0;

  buffer.write("RARC", 0, "ascii");
  buffer.writeUInt32LE(1, 4);
  buffer.writeUInt32LE(count, 8);
  buffer.writeUInt32LE(SEGMENTS, 12);
  offset = header;

  for (const layout of [latent, canon]) {
    for (const point of layout) {
      for (const value of point) {
        buffer.writeFloatLE(value, offset);
        offset += 4;
      }
    }
  }
  for (const work of sample) {
    for (let i = 0; i < SEGMENTS * 3; i += 1) {
      const q = Math.max(-127, Math.min(127, Math.round(work.curve[i] * 127)));
      buffer.writeInt8(q, offset);
      offset += 1;
    }
  }
  for (const work of sample) {
    for (let i = 0; i < SEGMENTS * 3; i += 1) {
      buffer.writeUInt8(work.colors[i], offset);
      offset += 1;
    }
  }
  for (const work of sample) {
    for (let i = 0; i < SEGMENTS * 4; i += 1) {
      buffer.writeUInt8(work.voicings[i], offset);
      offset += 1;
    }
  }
  for (const work of sample) {
    buffer.writeInt16LE(Math.max(-32768, Math.min(32767, work.year)), offset);
    offset += 2;
  }
  for (const work of sample) {
    buffer.writeUInt8(Math.max(1, Math.min(12, work.voices)), offset);
    offset += 1;
  }

  const traditions = [...new Set(sample.map((work) => work.tradition))].sort();
  const genres = [...new Set(sample.map((work) => work.genre))].sort();
  const places = [...new Set(sample.map((work) => work.place || ""))].sort();
  const keys = [...new Set(sample.map((work) => work.key))].sort();
  const repos = [...new Set(sample.map((work) => work.repo))].sort();

  const meta = {
    version: 1,
    source: "Public-domain Humdrum **kern corpora (Stanford CCARH, Josquin Research Project, Humdrum Tools)",
    sourceUrl: "https://github.com/ccarh/essen-folksong-collection",
    generatedAt: new Date().toISOString(),
    count,
    segments: SEGMENTS,
    years: [sample[0].year, sample[count - 1].year],
    traditions,
    genres,
    places,
    keys,
    repos,
    islands,
    works: {
      title: sample.map((work) => work.title),
      composer: sample.map((work) => work.composer),
      date: sample.map((work) => work.date),
      place: sample.map((work) => places.indexOf(work.place || "")),
      tradition: sample.map((work) => traditions.indexOf(work.tradition)),
      genre: sample.map((work) => genres.indexOf(work.genre)),
      key: sample.map((work) => keys.indexOf(work.key)),
      repo: sample.map((work) => repos.indexOf(work.repo)),
      path: sample.map((work) => work.path),
    },
  };

  await writeFile(OUT_BIN, buffer);
  await writeFile(OUT_META, JSON.stringify(meta));
  const [bin, json] = await Promise.all([stat(OUT_BIN), stat(OUT_META)]);
  console.log(`wrote ${OUT_BIN} (${(bin.size / 1e6).toFixed(2)} MB)`);
  console.log(`wrote ${OUT_META} (${(json.size / 1e6).toFixed(2)} MB)`);
}

/* ---------------------------------------------------------------- helpers */

function plausibleYear(year) {
  return Number.isFinite(year) && year >= YEAR_RANGE[0] && year <= YEAR_RANGE[1];
}

function arcVariance(arc) {
  if (!arc.length) return 0;
  const mean = arc.reduce((sum, v) => sum + v, 0) / arc.length;
  return arc.reduce((sum, v) => sum + (v - mean) ** 2, 0) / arc.length;
}

function shares(values) {
  const counts = new Map();
  for (const value of values) if (value) counts.set(value, (counts.get(value) || 0) + 1);
  const total = values.length || 1;
  return new Map([...counts].map(([key, count]) => [key, count / total]).sort((a, b) => b[1] - a[1]));
}

function topEntry(map) {
  return map.entries().next().value ?? ["", 0];
}

function roundDecade(year) {
  return Math.round(year / 10) * 10;
}

function sqDist(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function rankMap(values) {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = new Float64Array(values.length);
  const span = Math.max(1, values.length - 1);
  order.forEach(({ index }, rank) => {
    ranks[index] = rank / span;
  });
  return ranks;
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
