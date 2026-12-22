import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { eraStops, formatSpan } from "../../../shared/eras.js";
import { Frame, loader, setFact } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import "./styles.css";
import { describeWork, loadArchive, MissingArchiveError } from "./archive/loadArchive.js";
import { ArchiveScene } from "./scene/ArchiveScene.js";
import { ArtworkPlate } from "./ui/ArtworkPlate.js";
import { workUrl } from "./ui/readouts.js";

const $ = (id) => document.getElementById(id);

async function boot() {
  const archive = await loadArchive({ onProgress: loader.progress });
  const { departments, islands, sourceUrl, years } = archive.meta;
  const plate = new ArtworkPlate($("plate"), archive);
  const scene = new ArchiveScene({ stage: $("stage") });
  scene.load(archive);
  const labels = new Labels($("islands"), islands, { detailZoom: 70, unit: " works" });

  const frame = new Frame({
    name: "latent-archive",
    scene,
    item: { a: "an artwork", another: "Another artwork", hint: "a mosaic to open its artwork" },
    range: eraStops(archive.years, (era) => scene.setEra(era)),
    nameOf: (index) => {
      const { title, artist } = describeWork(archive, index);
      return [title, artist].filter(Boolean).join(", ");
    },
    onOpen: (index) => {
      const work = describeWork(archive, index);
      $("work-title").textContent = work.title;
      $("work-artist").textContent = work.artist;
      setFact("work-date", work.date);
      setFact("work-place", work.place);
      setFact("work-dept", work.department);
      $("work-link").href = workUrl(work);
      plate.show(index, work);
    },
    onFrame: ({ zoom, blocked }) => {
      const settled = smoothstep(0.75, 1, scene.morph) * Math.max(0, 1 - scene.dream * 2);
      labels.update(scene, { presence: frame.labels ? settled : 0, zoom, blocked });
    },
  });

  $("about-catalog").textContent =
    `${archive.count.toLocaleString("en-GB")} from ${departments.length} departments, ${(archive.count * archive.cells).toLocaleString("en-GB")} colours`;
  $("about-span").textContent = formatSpan(years);
  $("about-structure").textContent = `${islands.length}, each named from the works inside it`;
  $("about-source").href = sourceUrl;

  scene.start();
  loader.done();
}

function smoothstep(from, to, x) {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

boot().catch((error) => {
  console.error(error);
  loader.fail(error instanceof MissingArchiveError ? error.message : `The archive did not load: ${error.message}`);
});
