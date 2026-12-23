// Pure Humdrum **kern parser and musicological feature extractor.
// Extracts real pitch-class trajectories, Elaine Chew Spiral Array geometry,
// Krumhansl–Schmuckler key estimation, harmonic pigments, and 16-bar chord voicings.

import { readable } from "./names.mjs";

export const SEGMENTS = 16;

// Krumhansl–Kessler tonal hierarchy profiles (C major and C minor).
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const PITCH_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const MINOR_NAMES = { 1: "C♯", 8: "G♯" }; // the usual spelling, where it differs from the major key's
const LETTER_SEMITONES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

// Line-of-fifths coordinate k for each relative semitone 0..11 (tonic = 0).
const FIFTHS_K = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

// Acoustic pigment anchors (sRGB 0..255), derived strictly from harmonic function.
const PIGMENT_TONIC = [236, 206, 152];      // champagne ivory / pale gold (consonant tonic)
const PIGMENT_DOMINANT = [224, 138, 66];    // burnished amber / ochre (diatonic pull)
const PIGMENT_MINOR = [82, 132, 204];       // resonant cerulean / slate-indigo (minor & modal gravity)
const PIGMENT_PENTATONIC = [98, 186, 162];  // celadon jade (open pentatonic & modal fifths)
const PIGMENT_CHROMATIC = [214, 82, 78];    // terracotta copper / carmine (chromatic & tritone tension)

const REGION_MAP = [
  [/china|shanxi|han|natmin|qinghai|sichuan|yunnan/i, "China"],
  [/deutsch|german|bayern|schwaben|hessen|sachsen|franken|rhein|westfalen|preussen|elsass|lothring/i, "Germany"],
  [/oester|austria|tirol|steiermark|kaernten|salzburg/i, "Austria"],
  [/schweiz|switz|alpen/i, "Switzerland"],
  [/polen|poland|polsk/i, "Poland"],
  [/boehmen|maehren|czech|bohemia|slovak/i, "Bohemia"],
  [/ungarn|hungar/i, "Hungary"],
  [/jugoslaw|serb|croat|bosn|sloven|macedon/i, "Balkans"],
  [/frankreich|france|bretagn|normand|provenc/i, "France"],
  [/italien|italy|lombard|piemont|toscan/i, "Italy"],
  [/niederland|holland|flander|belg/i, "Low Countries"],
  [/irland|ireland|irish/i, "Ireland"],
  [/schottland|scotland|scottish/i, "Scotland"],
  [/england|english|britain|wales/i, "Britain"],
  [/russ|ukrain|belarus/i, "Eastern Europe"],
  [/schweden|norweg|daenem|finn|scand/i, "Nordic"],
  [/spanien|spain|portug/i, "Iberia"],
  [/nova scotia|canada|canad/i, "Canada"],
  [/sioux|dakota|lakota|native|usa|united states|america/i, "North America"],
  [/africa|ghana|nigeria|kenya|zulu/i, "Africa"],
];

export function parseKernNote(token) {
  if (!token || token === "." || token.includes("r") || token.includes("R")) return null;
  // Grace notes carry no metric duration; skip them so harmonic timing stays honest.
  if (/[qQ]/.test(token)) return null;

  const isContinuation = token.includes("_") || token.includes("]");
  const match = token.match(/([a-gA-G])\1*([#\-n]*)/);
  if (!match) return null;

  const letters = match[0].replace(/[#\-n]/g, "");
  const first = letters[0];
  const count = letters.length;
  const base = LETTER_SEMITONES[first.toLowerCase()];
  if (base === undefined) return null;

  // In **kern: c = C4 (MIDI 60), cc = C5 (72), C = C3 (48), CC = C2 (36).
  const octave = first === first.toLowerCase() ? 4 + (count - 1) : 3 - (count - 1);
  let accidental = 0;
  for (const ch of match[2]) {
    if (ch === "#") accidental += 1;
    else if (ch === "-") accidental -= 1;
  }

  const midi = (octave + 1) * 12 + base + accidental;
  if (midi < 21 || midi > 108) return null;
  return { midi, isContinuation };
}

export function parseKernDuration(token) {
  if (!token || token === ".") return null;
  if (/[qQ]/.test(token)) return 0;
  const match = token.match(/(00|0|[1-9]\d*)(\.*)/);
  if (!match) return null;

  let beats;
  if (match[1] === "00") beats = 16;
  else if (match[1] === "0") beats = 8;
  else beats = 4 / Number(match[1]);

  if (!Number.isFinite(beats) || beats <= 0 || beats > 32) return null;
  let add = beats * 0.5;
  for (let i = 0; i < match[2].length; i += 1) {
    beats += add;
    add *= 0.5;
  }
  return beats;
}

export function parseKern(text, defaults = {}) {
  const lines = text.split(/\r?\n/);
  const meta = {
    com: "",
    cdt: "",
    otl: "",
    otlEn: "",
    sct: "",
    odt: "",
    are: "",
    agn: "",
    meter: "",
    tempo: 0,
    explicitKey: "",
  };

  let spines = []; // boolean: true if spine is **kern
  let remaining = []; // remaining duration in beats for each **kern spine
  let activeNotes = []; // currently sounding MIDI notes per spine
  let maxVoices = 0;
  let currentTime = 0;

  // Timeline slices: { time, duration, notes: number[] (all sounding), onsets: number[] }
  const slices = [];
  const melodicIntervals = new Float64Array(13); // 0..12+ semitones
  const lastPitchBySpine = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const raw = lines[lineIndex];
    if (!raw) continue;

    // Reference records (!!!KEY: value)
    if (raw.startsWith("!!!")) {
      const colon = raw.indexOf(":");
      if (colon > 3) {
        const key = raw.slice(3, colon).trim();
        const val = raw.slice(colon + 1).trim();
        if (val) {
          if (key === "COM" && !meta.com) meta.com = val;
          else if (key === "CDT" && !meta.cdt) meta.cdt = val;
          else if (key === "OTL@EN" && !meta.otlEn) meta.otlEn = val;
          else if (key.startsWith("OTL") && !meta.otl) meta.otl = val;
          else if (key === "SCT" && !meta.sct) meta.sct = val;
          else if ((key === "ODT" || key === "DATE") && !meta.odt) meta.odt = val;
          else if (key === "ARE" && !meta.are) meta.are = val;
          else if (key === "AGN" && !meta.agn) meta.agn = val;
        }
      }
      continue;
    }

    // Comments and barlines
    if (raw.startsWith("!") || raw.startsWith("=")) continue;

    const cols = raw.split("\t");

    // Exclusive interpretation (**kern, **text, etc.)
    if (raw.startsWith("**")) {
      spines = cols.map((col) => col.trim() === "**kern");
      remaining = spines.map(() => 0);
      activeNotes = spines.map(() => []);
      lastPitchBySpine.length = spines.length;
      lastPitchBySpine.fill(-1);
      const kernCount = spines.filter(Boolean).length;
      if (kernCount > maxVoices) maxVoices = kernCount;
      continue;
    }

    if (!spines.length) continue;

    // Tandem interpretations and spine-path manipulators
    if (raw.startsWith("*")) {
      let hasPathOp = false;
      for (let i = 0; i < cols.length; i += 1) {
        const tok = cols[i].trim();
        if (tok === "*^" || tok === "*v" || tok === "*-" || tok === "*+" || tok === "*x") {
          hasPathOp = true;
        } else if (spines[i]) {
          if (!meta.meter && /^\*M\d+\/\d+/.test(tok)) meta.meter = tok.slice(2);
          else if (!meta.tempo && /^\*MM\d+/.test(tok)) meta.tempo = Number(tok.slice(3)) || 0;
          else if (!meta.explicitKey && /^\*[A-Ga-g][#\-]?:$/.test(tok)) meta.explicitKey = tok.slice(1, -1);
        }
      }
      if (hasPathOp) {
        const nextSpines = [];
        const nextRem = [];
        const nextActive = [];
        const nextLast = [];
        let i = 0;
        while (i < spines.length) {
          const tok = (cols[i] || "*").trim();
          if (tok === "*-") {
            i += 1;
          } else if (tok === "*^") {
            nextSpines.push(spines[i], spines[i]);
            nextRem.push(remaining[i], remaining[i]);
            nextActive.push(activeNotes[i].slice(), activeNotes[i].slice());
            nextLast.push(lastPitchBySpine[i] ?? -1, lastPitchBySpine[i] ?? -1);
            i += 1;
          } else if (tok === "*v") {
            let keep = spines[i];
            let rem = remaining[i];
            let act = activeNotes[i].slice();
            let last = lastPitchBySpine[i] ?? -1;
            let j = i + 1;
            while (j < spines.length && (cols[j] || "").trim() === "*v") {
              keep = keep || spines[j];
              rem = Math.min(rem, remaining[j]);
              if (!act.length) act = activeNotes[j].slice();
              j += 1;
            }
            nextSpines.push(keep);
            nextRem.push(rem);
            nextActive.push(act);
            nextLast.push(last);
            i = j;
          } else if (tok === "*x" && i + 1 < spines.length) {
            nextSpines.push(spines[i + 1], spines[i]);
            nextRem.push(remaining[i + 1], remaining[i]);
            nextActive.push(activeNotes[i + 1], activeNotes[i]);
            nextLast.push(lastPitchBySpine[i + 1] ?? -1, lastPitchBySpine[i] ?? -1);
            i += 2;
          } else {
            nextSpines.push(spines[i]);
            nextRem.push(remaining[i]);
            nextActive.push(activeNotes[i]);
            nextLast.push(lastPitchBySpine[i] ?? -1);
            if (tok === "*+") {
              nextSpines.push(false);
              nextRem.push(0);
              nextActive.push([]);
              nextLast.push(-1);
            }
            i += 1;
          }
        }
        spines = nextSpines;
        remaining = nextRem;
        activeNotes = nextActive;
        lastPitchBySpine.length = 0;
        lastPitchBySpine.push(...nextLast);
        const kernCount = spines.filter(Boolean).length;
        if (kernCount > maxVoices) maxVoices = kernCount;
      }
      continue;
    }

    // Data record
    let minDur = Infinity;
    const onsets = [];

    for (let i = 0; i < spines.length && i < cols.length; i += 1) {
      if (!spines[i]) continue;
      const cell = cols[i].trim();
      if (!cell || cell === ".") {
        if (remaining[i] > 1e-6 && remaining[i] < minDur) minDur = remaining[i];
        continue;
      }

      const subtokens = cell.split(/\s+/);
      let cellDur = null;
      const notes = [];
      let spineTopPitch = -1;

      for (const sub of subtokens) {
        const dur = parseKernDuration(sub);
        if (dur !== null && dur > 0 && (cellDur === null || dur < cellDur)) cellDur = dur;
        const parsed = parseKernNote(sub);
        if (parsed) {
          notes.push(parsed.midi);
          if (!parsed.isContinuation) {
            onsets.push(parsed.midi);
            if (parsed.midi > spineTopPitch) spineTopPitch = parsed.midi;
          }
        }
      }

      // Unmeasured Gregorian chant (*MX) omits duration numerals; treat each neume pitch as 1 beat.
      if (cellDur === null && notes.length > 0) cellDur = 1;

      if (spineTopPitch >= 0) {
        const prev = lastPitchBySpine[i];
        if (prev >= 0) {
          const interval = Math.min(12, Math.abs(spineTopPitch - prev));
          melodicIntervals[interval] += 1;
        }
        lastPitchBySpine[i] = spineTopPitch;
      }

      if (cellDur !== null && cellDur > 0) {
        remaining[i] = cellDur;
        activeNotes[i] = notes;
        if (cellDur < minDur) minDur = cellDur;
      }
    }

    if (!Number.isFinite(minDur) || minDur <= 0 || minDur > 32) continue;

    const sounding = [];
    for (let i = 0; i < spines.length; i += 1) {
      if (!spines[i]) continue;
      for (const n of activeNotes[i]) sounding.push(n);
      remaining[i] = Math.max(0, remaining[i] - minDur);
      if (remaining[i] < 1e-6) {
        remaining[i] = 0;
        activeNotes[i] = [];
      }
    }

    if (sounding.length) {
      slices.push({ time: currentTime, duration: minDur, notes: sounding, onsets });
    }
    currentTime += minDur;
  }

  if (slices.length < 6 || currentTime < 2) return null;

  return analyzeSlices({ slices, totalDuration: currentTime, melodicIntervals, maxVoices, meta, defaults });
}

function analyzeSlices({ slices, totalDuration, melodicIntervals, maxVoices, meta, defaults }) {
  // Global pitch-class histogram (duration-weighted) and register statistics
  const globalPc = new Float64Array(12);
  let totalNoteWeight = 0;
  let pitchSum = 0;
  let pitchMin = 127;
  let pitchMax = 0;
  let polySum = 0;
  let polyDur = 0;
  let dissonanceSum = 0;
  let onsetCount = 0;

  // Per-segment accumulators (16 equal temporal windows)
  const segPc = Array.from({ length: SEGMENTS }, () => new Float64Array(12));
  const segMidiWeights = Array.from({ length: SEGMENTS }, () => new Map());
  const segPitchSum = new Float64Array(SEGMENTS);
  const segWeight = new Float64Array(SEGMENTS);
  const segDiss = new Float64Array(SEGMENTS);
  const segDur = new Float64Array(SEGMENTS);

  for (const slice of slices) {
    const seg = Math.min(SEGMENTS - 1, Math.floor((slice.time / totalDuration) * SEGMENTS));
    const uniquePcs = new Set();
    const n = slice.notes.length;
    onsetCount += slice.onsets.length;
    polySum += n * slice.duration;
    polyDur += slice.duration;

    // Pairwise sensory roughness inside simultaneous chords (minor 2nd, major 7th, tritone)
    let sliceDiss = 0;
    if (n >= 2) {
      let pairs = 0;
      for (let a = 0; a < n; a += 1) {
        for (let b = a + 1; b < n; b += 1) {
          const ic = Math.abs(slice.notes[a] - slice.notes[b]) % 12;
          if (ic === 1 || ic === 11) sliceDiss += 1.0;
          else if (ic === 6) sliceDiss += 0.72;
          else if (ic === 2 || ic === 10) sliceDiss += 0.35;
          pairs += 1;
        }
      }
      if (pairs > 0) sliceDiss /= pairs;
    }

    dissonanceSum += sliceDiss * slice.duration;
    segDiss[seg] += sliceDiss * slice.duration;
    segDur[seg] += slice.duration;

    const noteWeight = slice.duration / Math.max(1, n);
    for (const midi of slice.notes) {
      const pc = ((midi % 12) + 12) % 12;
      uniquePcs.add(pc);
      globalPc[pc] += noteWeight;
      segPc[seg][pc] += noteWeight;
      segMidiWeights[seg].set(midi, (segMidiWeights[seg].get(midi) || 0) + slice.duration);
      pitchSum += midi * noteWeight;
      segPitchSum[seg] += midi * noteWeight;
      segWeight[seg] += noteWeight;
      totalNoteWeight += noteWeight;
      if (midi < pitchMin) pitchMin = midi;
      if (midi > pitchMax) pitchMax = midi;
    }
  }

  if (totalNoteWeight <= 0) return null;

  const keyInfo = estimateKey(globalPc, meta.explicitKey);
  const tonic = keyInfo.tonic;

  // Tonic-normalized global pitch-class distribution
  const relGlobalPc = new Array(12).fill(0);
  for (let pc = 0; pc < 12; pc += 1) {
    relGlobalPc[(pc - tonic + 12) % 12] = globalPc[pc] / totalNoteWeight;
  }

  // Shannon pitch-class entropy (0..1 normalized by log2(12))
  let pcEntropy = 0;
  for (const p of relGlobalPc) {
    if (p > 1e-6) pcEntropy -= p * Math.log2(p);
  }
  pcEntropy /= Math.log2(12);

  // Pentatonic check: major pentatonic {0,2,4,7,9} or minor pentatonic {0,3,5,7,10}
  const majPenta = relGlobalPc[0] + relGlobalPc[2] + relGlobalPc[4] + relGlobalPc[7] + relGlobalPc[9];
  const minPenta = relGlobalPc[0] + relGlobalPc[3] + relGlobalPc[5] + relGlobalPc[7] + relGlobalPc[10];
  const pentaShare = Math.max(majPenta, minPenta);

  // Chromaticism: pitch classes outside the diatonic major/minor set
  const diatonicSet = keyInfo.isMinor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11];
  let diatonicShare = 0;
  for (const deg of diatonicSet) diatonicShare += relGlobalPc[deg];
  const chromaticRatio = Math.max(0, 1 - diatonicShare);

  // Final mode label (refine with pentatonic / chromatic / chant signals)
  let modeLabel = keyInfo.isMinor ? "minor" : "major";
  if (chromaticRatio > 0.28 || pcEntropy > 0.91) {
    modeLabel = "chromatic";
  } else if (pentaShare > 0.93 && maxVoices <= 2) {
    modeLabel = "pentatonic";
  } else if (defaults.tradition === "Chant") {
    modeLabel = "modal";
  }

  const keyLabel = nameKey(keyInfo, modeLabel, meta.explicitKey);

  const meanPitch = pitchSum / totalNoteWeight;
  const registerSpan = Math.max(1, pitchMax - pitchMin);
  const meanPoly = polySum / Math.max(1e-6, polyDur);
  const meanDissonance = dissonanceSum / Math.max(1e-6, polyDur);
  const rhythmDensity = Math.min(4, onsetCount / Math.max(1, totalDuration));

  // Normalize melodic intervals
  const totalIntervals = melodicIntervals.reduce((sum, v) => sum + v, 0) || 1;
  const intervalDist = Array.from(melodicIntervals, (v) => v / totalIntervals);

  // Build 16-segment Spiral Array curve, harmonic RGB colours, tension arc, and 4-voice MIDI reduction
  const curve = []; // 16 * 3 floats in [-1..1]
  const colors = []; // 16 * 3 bytes 0..255
  const voicings = []; // 16 * 4 MIDI bytes
  const tensionArc = [];

  let prevX = 0;
  let prevY = 0;
  let prevZ = 0;
  let prevVoice = [Math.round(meanPitch), 0, 0, 0];

  for (let s = 0; s < SEGMENTS; s += 1) {
    const w = segWeight[s];
    const relPc = new Float64Array(12);
    if (w > 0) {
      for (let pc = 0; pc < 12; pc += 1) {
        relPc[(pc - tonic + 12) % 12] = segPc[s][pc] / w;
      }
    } else {
      for (let pc = 0; pc < 12; pc += 1) relPc[pc] = relGlobalPc[pc];
    }

    // Elaine Chew Spiral Array centroid in the fifths space relative to tonic
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let fifthsSpread = 0;
    for (let deg = 0; deg < 12; deg += 1) {
      const p = relPc[deg];
      if (p <= 0) continue;
      const k = FIFTHS_K[deg];
      const angle = k * (Math.PI / 2);
      sx += p * Math.sin(angle);
      sz += p * Math.cos(angle);
      sy += p * (k / 6);
      fifthsSpread += p * Math.abs(k);
    }

    const segMeanPitch = w > 0 ? segPitchSum[s] / w : meanPitch;
    const pitchLift = clamp((segMeanPitch - meanPitch) / 14, -1, 1);
    const localDiss = segDur[s] > 0 ? segDiss[s] / segDur[s] : meanDissonance;
    const localChrom = relPc[1] + relPc[6] + (keyInfo.isMinor ? relPc[4] * 0.4 : relPc[3] * 0.5 + relPc[8] * 0.5);
    const tension = clamp(fifthsSpread / 4.2 * 0.45 + localDiss * 0.8 + localChrom * 0.9, 0, 1);
    tensionArc.push(tension);

    // Smooth filament coordinates along the temporal spine [-1..1]
    const spine = (s / (SEGMENTS - 1)) * 2 - 1;
    const cx = clamp(spine * 0.62 + sx * 0.34, -1, 1);
    const cy = clamp(pitchLift * 0.52 + sy * 0.38, -1, 1);
    const cz = clamp((sz - 0.35) * 0.48 + (tension - 0.35) * 0.42, -1, 1);

    // Gentle low-pass smoothing between adjacent segments so ribbons curve organically
    const bx = s === 0 ? cx : prevX * 0.25 + cx * 0.75;
    const by = s === 0 ? cy : prevY * 0.25 + cy * 0.75;
    const bz = s === 0 ? cz : prevZ * 0.25 + cz * 0.75;
    prevX = bx;
    prevY = by;
    prevZ = bz;
    curve.push(bx, by, bz);

    // Harmonic pigment from real relative pitch-class weights + local dissonance
    const wTonic = relPc[0] + relPc[7] * 0.7 + (keyInfo.isMinor ? 0 : relPc[4] * 0.9);
    const wDominant = relPc[2] * 0.6 + relPc[5] * 0.75 + relPc[11] * 0.95 + relPc[7] * 0.3;
    const wMinor = relPc[3] * 1.45 + relPc[8] * 1.15 + relPc[10] * 0.9 + (keyInfo.isMinor ? 0.22 : 0);
    const wChromatic = (relPc[1] + relPc[6]) * 2.4 + localDiss * 1.4 + chromaticRatio * 0.35;
    const segMajPenta = relPc[0] + relPc[2] + relPc[4] + relPc[7] + relPc[9];
    const segMinPenta = relPc[0] + relPc[3] + relPc[5] + relPc[7] + relPc[10];
    const isPentaSeg = Math.max(segMajPenta, segMinPenta) > 0.92 && localDiss < 0.08;
    const wPenta = isPentaSeg ? 0.95 + (pentaShare > 0.93 ? 0.7 : 0) : relPc[9] * 0.35;

    const totalW = wTonic + wDominant + wMinor + wChromatic + wPenta || 1;
    let r =
      (wTonic * PIGMENT_TONIC[0] +
        wDominant * PIGMENT_DOMINANT[0] +
        wMinor * PIGMENT_MINOR[0] +
        wPenta * PIGMENT_PENTATONIC[0] +
        wChromatic * PIGMENT_CHROMATIC[0]) /
      totalW;
    let g =
      (wTonic * PIGMENT_TONIC[1] +
        wDominant * PIGMENT_DOMINANT[1] +
        wMinor * PIGMENT_MINOR[1] +
        wPenta * PIGMENT_PENTATONIC[1] +
        wChromatic * PIGMENT_CHROMATIC[1]) /
      totalW;
    let b =
      (wTonic * PIGMENT_TONIC[2] +
        wDominant * PIGMENT_DOMINANT[2] +
        wMinor * PIGMENT_MINOR[2] +
        wPenta * PIGMENT_PENTATONIC[2] +
        wChromatic * PIGMENT_CHROMATIC[2]) /
      totalW;

    // Subtle register luminance (bass warmer/deeper, treble brighter)
    const regShade = clamp(0.84 + ((segMeanPitch - 48) / 36) * 0.26, 0.72, 1.12);
    colors.push(
      clampByte(r * regShade),
      clampByte(g * regShade),
      clampByte(b * regShade)
    );

    // 4-note real harmonic reduction for Web Audio audition
    const voice = extractVoicing(segMidiWeights[s], prevVoice);
    prevVoice = voice;
    voicings.push(...voice);
  }

  // Harmonic complexity scalar (0..1) drives Canon helix radius
  const complexity = clamp(
    pcEntropy * 0.42 +
      chromaticRatio * 0.95 +
      Math.min(1, (meanPoly - 1) / 3.5) * 0.32 +
      meanDissonance * 0.5,
    0,
    1
  );

  const year = extractYear(meta, defaults.defaultYear ?? 1800);
  const composer = formatComposer(meta.com, defaults.composer);
  const title = formatTitle(meta, defaults.title);
  const place = formatPlace(meta.are, defaults.place);
  const genre = formatGenre(meta.agn, defaults.genre);

  return {
    title,
    composer,
    year,
    date: formatYearText(year, defaults.dateLabel),
    place,
    tradition: defaults.tradition || "Classical",
    genre,
    key: keyLabel,
    voices: Math.max(1, Math.min(12, Math.round(Math.max(maxVoices, meanPoly)))),
    complexity,
    chromaticRatio,
    pcEntropy,
    meanPoly,
    meanDissonance,
    meanPitch,
    registerSpan,
    rhythmDensity,
    relGlobalPc,
    intervalDist,
    tensionArc,
    curve,
    colors,
    voicings,
  };
}

// "A minor", "C pentatonic", or "A minor, chromatic" for a piece that often leaves its key.
export function nameKey({ tonic, isMinor }, mode, explicitKey = "") {
  const [, letter, sign] = explicitKey.match(/^([A-Ga-g])([#\-]?)$/) ?? [];
  const shift = { "#": 1, "-": -1 }[sign] ?? 0;
  const written = letter && (LETTER_SEMITONES[letter.toLowerCase()] + shift + 12) % 12 === tonic;
  const name = written
    ? letter.toUpperCase() + ({ "#": "♯", "-": "♭" }[sign] ?? "")
    : (isMinor && MINOR_NAMES[tonic]) || PITCH_NAMES[tonic];
  return mode === "chromatic" ? `${name} ${isMinor ? "minor" : "major"}, chromatic` : `${name} ${mode}`;
}

export function estimateKey(pcWeights, explicitKey = "") {
  let bestMajor = { tonic: 0, score: -Infinity };
  let bestMinor = { tonic: 0, score: -Infinity };

  for (let tonic = 0; tonic < 12; tonic += 1) {
    const rotated = new Array(12);
    for (let i = 0; i < 12; i += 1) rotated[i] = pcWeights[(tonic + i) % 12];
    const maj = pearson(rotated, MAJOR_PROFILE);
    const min = pearson(rotated, MINOR_PROFILE);
    if (maj > bestMajor.score) bestMajor = { tonic, score: maj };
    if (min > bestMinor.score) bestMinor = { tonic, score: min };
  }

  // If the score carries an explicit Humdrum key (*G:, *c:) and its correlation is close, trust it.
  if (explicitKey) {
    const m = explicitKey.match(/^([A-Ga-g])([#\-]?)$/);
    if (m) {
      const base = LETTER_SEMITONES[m[1].toLowerCase()];
      const acc = m[2] === "#" ? 1 : m[2] === "-" ? -1 : 0;
      const tonic = (base + acc + 12) % 12;
      const isMinor = m[1] === m[1].toLowerCase();
      const rotated = new Array(12);
      for (let i = 0; i < 12; i += 1) rotated[i] = pcWeights[(tonic + i) % 12];
      const score = pearson(rotated, isMinor ? MINOR_PROFILE : MAJOR_PROFILE);
      const best = Math.max(bestMajor.score, bestMinor.score);
      if (score >= best - 0.12) {
        return { tonic, isMinor, score };
      }
    }
  }

  if (bestMinor.score > bestMajor.score) {
    return { tonic: bestMinor.tonic, isMinor: true, score: bestMinor.score };
  }
  return { tonic: bestMajor.tonic, isMinor: false, score: bestMajor.score };
}

function extractVoicing(midiWeights, fallback) {
  if (!midiWeights.size) return fallback.slice();
  const entries = [...midiWeights.entries()].sort((a, b) => b[1] - a[1]);
  // Keep up to 4 distinct pitches, prioritising duration weight, then sort low → high.
  const picked = [];
  const usedPc = new Set();
  for (const [midi] of entries) {
    const pc = midi % 12;
    if (picked.length < 4 && (!usedPc.has(pc) || entries.length <= 4)) {
      picked.push(midi);
      usedPc.add(pc);
    }
    if (picked.length >= 4) break;
  }
  // Ensure the true bass and melody bounds are represented in polyphonic textures.
  if (entries.length >= 3) {
    const lowest = Math.min(...entries.slice(0, 8).map(([m]) => m));
    const highest = Math.max(...entries.slice(0, 8).map(([m]) => m));
    if (!picked.includes(lowest)) picked[picked.length - 1] = lowest;
    if (!picked.includes(highest) && picked.length >= 2) picked[0] = highest;
  }
  picked.sort((a, b) => a - b);
  while (picked.length < 4) picked.push(0);
  return picked.slice(0, 4);
}

function pearson(xs, ys) {
  const n = xs.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i += 1) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i += 1) {
    const vx = xs[i] - mx;
    const vy = ys[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0;
}

function extractYear(meta, fallback) {
  const fromOdt = firstPlausibleYear(meta.odt);
  if (fromOdt !== null) return fromOdt;
  // Composer life dates (!!!CDT: 1685/02/21/-1750/07/28/): estimate mature work at birth + 36 or midpoint
  if (meta.cdt) {
    const years = [...meta.cdt.matchAll(/\b(1[0-9]{3}|20[0-2]\d)\b/g)].map((m) => Number(m[1]));
    if (years.length >= 2 && years[1] > years[0]) {
      return Math.round(years[0] + (years[1] - years[0]) * 0.62);
    }
    if (years.length === 1) return Math.min(1930, years[0] + 35);
  }
  return fallback;
}

function firstPlausibleYear(text) {
  if (!text) return null;
  const matches = [...text.matchAll(/\b(9\d{2}|1[0-9]{3}|20[0-2]\d)\b/g)].map((m) => Number(m[1]));
  if (!matches.length) return null;
  if (matches.length >= 2 && matches[1] >= matches[0] && matches[1] - matches[0] <= 120) {
    return Math.round((matches[0] + matches[1]) / 2);
  }
  const y = matches[0];
  return y >= 900 && y <= 2025 ? y : null;
}

function formatComposer(com, fallback) {
  const raw = readable(com || fallback || "Traditional");
  if (!raw || /^anon/i.test(raw)) return fallback || "Anonymous";
  // "Bach, Johann Sebastian" → "Johann Sebastian Bach"
  if (raw.includes(",")) {
    const [last, ...rest] = raw.split(",").map((s) => s.trim());
    if (rest.join(" ")) return `${rest.join(" ")} ${last}`.replace(/\s+/g, " ").trim();
  }
  return raw;
}

function formatTitle(meta, fallback) {
  let base = readable(meta.otlEn || meta.otl || fallback || "Untitled");
  const letters = base.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
  const uppers = letters.replace(/[^A-ZÀ-ÖØ-Þ]/g, "");
  if (letters.length >= 6 && uppers.length / letters.length > 0.82) {
    base = base.toLowerCase().replace(/(^|[\s([\-–"'])([a-zà-öø-ÿ])/g, (_, pre, ch) => pre + ch.toUpperCase());
  }
  if (meta.sct && !base.includes(meta.sct)) return `${base} (${meta.sct})`;
  return base;
}

function formatPlace(are, fallback) {
  if (are) {
    for (const [pattern, name] of REGION_MAP) {
      if (pattern.test(are)) return name;
    }
    const parts = are.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return fallback || "";
}

function formatGenre(agn, fallback) {
  const raw = (agn || fallback || "").split(/[;,]/)[0].trim();
  if (!raw) return fallback || "Score";
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function formatYearText(year, label) {
  if (label) return label;
  return year < 1400 ? `c. ${year}` : String(year);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}
