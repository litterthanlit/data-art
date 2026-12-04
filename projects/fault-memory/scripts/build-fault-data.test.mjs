import assert from "node:assert/strict";
import { test } from "node:test";
import { computeSlabFrames, mantlePosition, parseUsgsCsv, sampleRuptures } from "./build-fault-data.mjs";

const SAMPLE_CSV = [
  "time,latitude,longitude,depth,mag,magType,nst,gap,dmin,rms,net,id,updated,place,type",
  '2011-03-11T05:46:24.120Z,38.297,142.373,29,9.1,mww,541,9.5,,1.16,official,official20110311054624120_30,2022-04-29T00:00:00Z,"2011 Great Tohoku Earthquake, Japan",earthquake',
  '2018-08-19T00:19:40.670Z,-18.1125,-178.153,600,8.2,mww,,13,3.63,0.79,us,us1000gcii,2022-05-03T00:00:00Z,"286 km NNE of Ndoi Island, Fiji",earthquake',
  '2024-01-01T00:00:00.000Z,0,0,999,5.0,mb,,,,,,bad_depth,,Invalid,earthquake',
].join("\n");

test("parses quoted USGS CSV rows and filters invalid depths", () => {
  const rows = parseUsgsCsv(SAMPLE_CSV);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].mag, 9.1);
  assert.equal(rows[0].place, "2011 Great Tohoku Earthquake, Japan");
  assert.equal(rows[1].depth, 600);
  assert.equal(rows[1].year, 2018);
});

test("maps deeper earthquakes radially closer to Earth's core", () => {
  const shallow = mantlePosition(-20, -175, 10);
  const deep = mantlePosition(-20, -175, 620);
  const rShallow = Math.hypot(...shallow);
  const rDeep = Math.hypot(...deep);
  assert.ok(rShallow > rDeep + 15, `expected deep quake far inward: shallow=${rShallow}, deep=${rDeep}`);
});

test("computes unit slab normals via local 3D PCA", () => {
  // Points lying on a plane z = 25
  const pts = [];
  for (let x = -3; x <= 3; x += 1) {
    for (let y = -3; y <= 3; y += 1) {
      pts.push([x * 0.8, y * 0.8, 25]);
    }
  }
  const { normals, tangents } = computeSlabFrames(pts);
  const center = normals[24];
  assert.ok(Math.abs(Math.hypot(...center) - 1) < 1e-4);
  assert.ok(Math.abs(center[2]) > 0.95, `expected plane normal along z, got ${center}`);
  assert.ok(Math.abs(Math.hypot(...tangents[24]) - 1) < 1e-4);
});

function synthCatalog() {
  const out = [];
  let t = Date.UTC(2000, 0, 1);
  for (let i = 0; i < 600; i += 1) {
    out.push({ id: `crust-${i}`, time: t + i * 1000, year: 2000, lat: 10, lon: 140, depth: 15, mag: 5.0 + (i % 10) * 0.1 });
  }
  for (let i = 0; i < 120; i += 1) {
    out.push({ id: `deep-${i}`, time: t + i * 1000, year: 2005, lat: -20, lon: -178, depth: 550, mag: 5.1 });
  }
  out.push({ id: "giant-1", time: t + 500, year: 2011, lat: 38.3, lon: 142.4, depth: 29, mag: 9.1 });
  return out;
}

test("sampler guarantees M7+ events, balances deep strata, and is order-independent", () => {
  const first = sampleRuptures(synthCatalog(), 200);
  const second = sampleRuptures(synthCatalog().reverse(), 200);
  assert.equal(first.length, 200);
  assert.deepEqual(first.map((e) => e.id), second.map((e) => e.id));
  assert.ok(first.some((e) => e.id === "giant-1"), "M9.1 giant must always be preserved");
  const deepShare = first.filter((e) => e.depth >= 350).length / first.length;
  assert.ok(deepShare >= 0.14, `expected deep stratum >= 14%, got ${(deepShare * 100).toFixed(1)}%`);
});
