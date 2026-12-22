import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { eraStops, formatSpan } from "../../../shared/eras.js";
import { Frame, loader, setFact } from "../../../shared/Frame.js";
import { Labels } from "../../../shared/Labels.js";
import "./styles.css";
import { describeWork, loadArchive, MissingArchiveError, workVoicings } from "./archive/loadArchive.js";
import { ResonantAudio } from "./audio/ResonantAudio.js";
import { ResonantScene } from "./scene/ResonantScene.js";
import { HarmonicPlate } from "./ui/HarmonicPlate.js";
import { formatVoices, scoreUrl } from "./ui/readouts.js";

const $ = (id) => document.getElementById(id);

async function boot() {
  const archive = await loadArchive({ onProgress: loader.progress });
  const { islands, repos, sourceUrl, traditions, years } = archive.meta;
  const plate = new HarmonicPlate($("plate-canvas"));
  const scene = new ResonantScene({ stage: $("stage") });
  scene.load(archive);
  const labels = new Labels($("islands"), islands, { detailZoom: 70, unit: " works" });
  const audio = new ResonantAudio({
    onProgress: (value) => {
      scene.setPlayhead(value);
      plate.setPlayhead(value);
    },
  });

  const frame = new Frame({
    name: "resonant-archive",
    scene,
    item: { a: "a piece", another: "Another piece", hint: "a thread to open its music" },
    range: eraStops(archive.years, (era) => scene.setEra(era)),
    sound: (on) => audio.setEnabled(on),
    nameOf: (index) => {
      const { title, composer } = describeWork(archive, index);
      return [title, composer].filter(Boolean).join(", ");
    },
    onFocus: (index, isOpen) => {
      if (index === null) audio.audition(null, null);
      else audio.audition(index, workVoicings(archive, index), { loop: isOpen });
    },
    onOpen: (index) => {
      const work = describeWork(archive, index);
      $("work-title").textContent = work.title;
      $("work-composer").textContent = work.composer;
      setFact("work-date", work.date);
      setFact("work-key", work.key);
      setFact("work-texture", formatVoices(work.voices));
      setFact("work-tradition", [work.tradition, work.place].filter(Boolean).join(", "));
      $("work-link").href = scoreUrl(work);
      plate.show(archive, index);
    },
    onFrame: ({ zoom, blocked }) => {
      const settled = smoothstep(0.65, 0.96, scene.morph) * Math.max(0, 1 - scene.overtone * 2);
      labels.update(scene, { presence: frame.labels ? settled : 0, zoom, blocked });
    },
  });

  $("about-catalog").textContent =
    `${archive.count.toLocaleString("en-GB")} from ${traditions.length} traditions and ${repos.length} collections`;
  $("about-span").textContent = formatSpan(years);
  $("about-structure").textContent = `${islands.length}, each named from the works inside it`;
  $("about-source").href = sourceUrl;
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
  loader.fail(error instanceof MissingArchiveError ? error.message : `The archive did not load: ${error.message}`);
});
