import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { Frame, loader, setFact } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import "./styles.css";
import { describeEvent, loadFaults, MissingFaultDataError } from "./archive/loadFaults.js";
import { FaultScene } from "./scene/FaultScene.js";
import { SlabProfilePlate } from "./ui/SlabProfilePlate.js";
import { formatDate, formatDepthFilter, formatDepthZone, formatEnergy, usgsUrl } from "./ui/readouts.js";

const DEPTH_STEP = 20; // km for each stop of the slider
const DEEPEST_STOP = 29;
const $ = (id) => document.getElementById(id);

async function boot() {
  const catalog = await loadFaults({ onProgress: loader.progress });
  const { meta } = catalog;
  const plate = new SlabProfilePlate($("plate-canvas"));
  const scene = new FaultScene({ stage: $("stage") });
  scene.load(catalog);
  const mantle = new Labels($("islands"), meta.mantleLabels, { detailZoom: 68 });
  const mechanics = new Labels($("islands"), meta.mechanicsLabels, { detailZoom: 68 });

  const frame = new Frame({
    name: "fault-memory",
    scene,
    item: { a: "an earthquake", another: "Another earthquake", hint: "a shard to open its earthquake" },
    range: {
      label: "Depth",
      stops: DEEPEST_STOP,
      text: (stop) => formatDepthFilter(stop * DEPTH_STEP),
      set: (stop) => scene.setDepthMin(stop * DEPTH_STEP),
    },
    nameOf: (index) => {
      const { mag, place } = describeEvent(catalog, index);
      return `M${mag.toFixed(1)}, ${place}`;
    },
    onOpen: (index) => {
      const event = describeEvent(catalog, index);
      $("event-title").textContent = event.place;
      $("event-mag").textContent = `Magnitude ${event.mag.toFixed(1)}`;
      setFact("event-date", formatDate(event.date));
      setFact("event-depth", formatDepthZone(event.depth));
      setFact("event-energy", formatEnergy(event.mag));
      setFact("event-swarm", event.familyCount > 1 ? `${event.familyCount.toLocaleString("en-GB")} linked earthquakes` : "");
      $("event-link").href = usgsUrl(event.id);
      plate.show(catalog, index);
    },
    onFrame: ({ zoom, blocked }) => {
      const { morph } = scene;
      mantle.update(scene, { presence: frame.labels ? 1 - smoothstep(0.12, 0.42, morph) : 0, zoom, blocked });
      mechanics.update(scene, { presence: frame.labels ? smoothstep(0.62, 0.94, morph) : 0, zoom, blocked });
    },
    picks: meta.megathrusts.map(({ index, mag, year, place }) => ({
      name: place.replace(/^\d{4} (Great )?/, "").replace(/ Earthquake\b/, ""),
      value: `M${mag.toFixed(1)}`,
      note: year,
      visit: () => {
        if (scene.target === "mechanics") frame.choose("mantle");
        scene.show(index, 0);
      },
    })),
  });

  const [first, last] = meta.years;
  const greatest = catalog.mags.reduce((count, mag) => count + (mag >= 6.99 ? 1 : 0), 0);
  $("about-catalog").textContent =
    `${catalog.count.toLocaleString("en-GB")} earthquakes, ${first} to ${last}, with all ${greatest.toLocaleString("en-GB")} of magnitude 7 and above`;
  $("about-structure").textContent =
    `${meta.mantleLabels.length} traced slabs, ${meta.families.length.toLocaleString("en-GB")} linked swarms`;
  $("about-source").href = meta.sourceUrl || "https://earthquake.usgs.gov/fdsnws/event/1/";
  window.addEventListener("resize", () => plate.draw());

  scene.start();
  loader.done();
}

function smoothstep(from, to, x) {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

boot().catch((error) => {
  console.error(error);
  loader.fail(error instanceof MissingFaultDataError ? error.message : `The earthquakes did not load: ${error.message}`);
});
