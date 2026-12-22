import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAINS, powderOf } from "../src/score/powder.js";
import { formatDate, formatNote, splitTitle } from "../src/ui/readouts.js";
import { sampleWorks } from "./build-archive-data.mjs";
import { decodeScore, readable } from "./names.mjs";
import { nameKey, parseKern, parseKernDuration, parseKernNote, SEGMENTS } from "./parse-kern.mjs";

const SAMPLE_CHORALE = `
!!!COM: Bach, Johann Sebastian
!!!CDT: 1685/02/21/-1750/07/28/
!!!OTL@@DE: Aus meines Herzens Grunde
!!!OTL@EN: From the Depths of My Heart
!!!SCT: BWV 269
!!!AGN: chorale
**kern\t**kern\t**kern\t**kern
*G:\t*G:\t*G:\t*G:
*M3/4\t*M3/4\t*M3/4\t*M3/4
4GG\t4B\t4d\t4g
=1\t=1\t=1\t=1
4G\t4B\t4d\t2g
4E\t8cL\t4e\t.
.\t8BJ\t.\t.
4F#\t4A\t4d\t4dd
=2\t=2\t=2\t=2
4G\t4G\t2d\t4.b
4D\t4F#\t.\t.
.\t.\t.\t8a
4E\t4G\t4B\t4g
=3\t=3\t=3\t=3
4C\t4c\t4e\t4g
4D\t4A\t4f#\t4a
4GG\t4B\t4d\t4g
=4\t=4\t=4\t=4
2.GG\t2.B\t2.d\t2.g
*-\t*-\t*-\t*-
`;

test("parses kern pitches and accidentals accurately", () => {
  assert.equal(parseKernNote("4c").midi, 60);
  assert.equal(parseKernNote("4cc").midi, 72);
  assert.equal(parseKernNote("4C").midi, 48);
  assert.equal(parseKernNote("4GG").midi, 43);
  assert.equal(parseKernNote("4F#").midi, 54);
  assert.equal(parseKernNote("8b-").midi, 70);
  assert.equal(parseKernNote("4r"), null);
  assert.equal(parseKernNote("16qcc"), null);
});

test("parses kern durations including dots and breve", () => {
  assert.equal(parseKernDuration("4c"), 1);
  assert.equal(parseKernDuration("2.g"), 3);
  assert.equal(parseKernDuration("8cL"), 0.5);
  assert.equal(parseKernDuration("0g"), 8);
});

test("extracts 16 segments, key, Spiral Array curve, colours and voicings from polyphonic kern", () => {
  const work = parseKern(SAMPLE_CHORALE, { tradition: "Baroque", place: "Germany", defaultYear: 1730 });
  assert.ok(work);
  assert.equal(work.composer, "Johann Sebastian Bach");
  assert.equal(work.title, "From the Depths of My Heart (BWV 269)");
  assert.equal(work.key, "G major");
  assert.equal(work.voices, 4);
  assert.equal(work.curve.length, SEGMENTS * 3);
  assert.equal(work.colors.length, SEGMENTS * 3);
  assert.equal(work.voicings.length, SEGMENTS * 4);
  assert.ok(work.voicings.some((midi) => midi === 67 || midi === 43));
});

test("parses unmeasured Gregorian chant and normalizes ALL-CAPS titles", () => {
  const chant = [
    "!!!OTL: DER BESTE FREUND IST IN DEM HIMMEL",
    "**kern\t**silbe",
    "*MX\t*",
    "{F\tSan-",
    "C\t-cti",
    "D\tfi-",
    "D\t-ca-",
    "A}\t.",
    "{A\t-vit",
    "G\tDo-",
    "F\t-mi-",
    "D\t-nus",
    "*-\t*-",
  ].join("\n");
  const work = parseKern(chant, { tradition: "Chant", place: "Western Europe", defaultYear: 1150 });
  assert.ok(work);
  assert.equal(work.title, "Der Beste Freund Ist In Dem Himmel");
  assert.equal(work.voices, 1);
  assert.equal(work.curve.length, SEGMENTS * 3);
});

function synthWork(id, tradition, complexity, year = 1800) {
  return {
    id,
    tradition,
    year,
    complexity,
    pcEntropy: complexity,
    tensionArc: Array.from({ length: SEGMENTS }, (_, i) => (i % 2 ? complexity : 0.1)),
    curve: new Array(SEGMENTS * 3).fill(0),
    colors: new Array(SEGMENTS * 3).fill(180),
    voicings: new Array(SEGMENTS * 4).fill(60),
  };
}

function synthCorpus() {
  const works = [];
  for (let i = 0; i < 900; i += 1) works.push(synthWork(`folk-${i}`, "European Folk", i < 100 ? 0.9 : 0.15, 1850));
  for (let i = 0; i < 100; i += 1) works.push(synthWork(`baroque-${i}`, "Baroque", 0.65, 1730));
  return works;
}

test("sampler returns exact target without duplicates, deterministic regardless of input order", () => {
  const first = sampleWorks(synthCorpus(), 200).map((w) => w.id);
  const second = sampleWorks(synthCorpus().reverse(), 200).map((w) => w.id);
  assert.equal(first.length, 200);
  assert.equal(new Set(first).size, 200);
  assert.deepEqual(first, second);
});

test("sampler boosts small traditions while keeping large ones represented", () => {
  const sample = sampleWorks(synthCorpus(), 200);
  const baroque = sample.filter((w) => w.tradition === "Baroque").length / sample.length;
  assert.ok(baroque > 0.2, `expected baroque > 20%, got ${(baroque * 100).toFixed(1)}%`);
  assert.ok(baroque < 0.55, `expected baroque < 55%, got ${(baroque * 100).toFixed(1)}%`);
});

test("sampler prefers harmonically richer works within a tradition", () => {
  const folk = sampleWorks(synthCorpus(), 200).filter((w) => w.tradition === "European Folk");
  const rich = folk.filter((w) => w.complexity > 0.8).length / folk.length;
  assert.ok(rich > 0.25, `rich folk are 11% of pool, got ${(rich * 100).toFixed(1)}%`);
});

test("sampler skips works with missing data or implausible years", () => {
  const works = [
    synthWork("ok", "Baroque", 0.5, 1730),
    { ...synthWork("bad-year", "Baroque", 0.5, 99999) },
    { ...synthWork("bad-curve", "Baroque", 0.5, 1730), curve: [0, 1] },
  ];
  assert.deepEqual(sampleWorks(works, 10).map((w) => w.id), ["ok"]);
});

test("names lose their codes and keep everything else", () => {
  assert.equal(readable("Xiu4 he2 ba1o (C0037)"), "Xiù hé bāo (C0037)");
  assert.equal(readable("Herr, ich habe mi&szlig;gehandelt (BWV 330)"), "Herr, ich habe mißgehandelt (BWV 330)");
  assert.equal(readable("&Agrave; vous"), "À vous");
  assert.equal(readable("GRANDE | FANTAISIE | pour"), "GRANDE FANTAISIE pour");
  for (const name of ["Prelude No1", "Sanctus (Rue1006d)", "Rhythm & blues &c;"]) assert.equal(readable(name), name);
});

test("scores saved in Latin-1 keep their umlauts", () => {
  assert.equal(decodeScore(new Uint8Array([0x4e, 0xfc, 0x65, 0x72])), "Nüer");
  assert.equal(decodeScore(new TextEncoder().encode("Nüer – é")), "Nüer – é");
});

test("the card splits off file numbers and never states a stand-in year", () => {
  assert.deepEqual(splitTitle("Daolaji (C0283)"), { name: "Daolaji", code: "C0283" });
  assert.deepEqual(splitTitle("Ich stand auf hohem Berge, (Q0155O.)"), { name: "Ich stand auf hohem Berge", code: "Q0155O" });
  assert.deepEqual(splitTitle("Gloria Patri (1)"), { name: "Gloria Patri (1)", code: "" });
  assert.deepEqual(splitTitle("Miserere (BWV 330)"), { name: "Miserere (BWV 330)", code: "" });
  assert.equal(formatDate({ date: "1885", composer: "Chinese Folk Tradition" }), "Undated");
  assert.equal(formatDate({ date: "1493", composer: "Pierre de la Rue" }), "c. 1493");
  assert.equal(formatDate({ date: "c. 1000–1300", composer: "Gregorian Tradition" }), "c. 1000–1300");
});

test("keys keep their name when a piece is chromatic, in the usual spelling", () => {
  assert.equal(nameKey({ tonic: 9, isMinor: true }, "chromatic"), "A minor, chromatic");
  assert.equal(nameKey({ tonic: 1, isMinor: true }, "minor"), "C♯ minor");
  assert.equal(nameKey({ tonic: 1, isMinor: false }, "major"), "D♭ major");
  assert.equal(nameKey({ tonic: 8, isMinor: true }, "minor", "a-"), "A♭ minor", "as the score writes it");
  assert.equal(nameKey({ tonic: 7, isMinor: false }, "pentatonic", "c"), "G pentatonic", "the score's key was not the one found");
});

test("notes are named by letter and octave", () => {
  assert.deepEqual([60, 72, 67, 63, 21].map(formatNote), ["C4", "C5", "G4", "E♭4", "A0"]);
});

test("a score's powder follows its highest notes, with the others beneath", () => {
  const segments = 4;
  const voicings = new Uint8Array([48, 60, 0, 0, 50, 72, 0, 0, 48, 66, 0, 0, 60, 0, 0, 0]);
  const { spots, range } = powderOf({ segments, voicings }, 0);
  const near = (part, leads) => {
    const heights = [];
    for (let i = 0; i < GRAINS; i += 1) {
      const [along, height, lead] = spots.subarray(i * 3, i * 3 + 3);
      if (lead === leads && Math.abs(along - (part + 0.5) / segments) < 0.01) heights.push(height);
    }
    return heights.length ? heights.reduce((a, b) => a + b) / heights.length : null;
  };
  assert.deepEqual(range, [{ note: 48, height: -1 }, { note: 72, height: 1 }]);
  [0, 1, 0.5, 0].forEach((height, part) => assert.ok(Math.abs(near(part, 1) - height) < 0.03, `top note of part ${part}`));
  assert.ok(Math.abs(near(0, 0) + 1) < 0.03);
  assert.equal(near(3, 0), null, "the last part has one note, so nothing runs beneath it");
  for (let i = 0; i < GRAINS; i += 1) assert.ok(spots[i * 3] >= 0 && spots[i * 3] <= 1);
});
