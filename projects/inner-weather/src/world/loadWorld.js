import * as THREE from "three";
import { decodeRecord } from "../../../../shared/weatherRecord.js";
import { PIGMENTS } from "./pigments.js";

const BASE = import.meta.env.BASE_URL;

// The weather record and the paintings, with onProgress(0..1) as each arrives.
export async function loadWorld({ small = false, onProgress = () => {} } = {}) {
  let done = 0;
  const arrive = (value) => {
    done += 1;
    onProgress(done / (PIGMENTS.length + 1));
    return value;
  };
  const [record, ...images] = await Promise.all([
    fetchRecord().then(arrive),
    ...PIGMENTS.map(({ slug }) => loadImage(`${BASE}pigments/${slug}.webp`).then(arrive)),
  ]);
  return { record, pigments: stack(images, small ? 512 : 1024) };
}

async function fetchRecord() {
  const response = await fetch(`${BASE}data/inner-weather.bin`);
  if (!response.ok) throw new Error(`The weather record did not load (HTTP ${response.status})`);
  return decodeRecord(await response.arrayBuffer());
}

async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// One layer per painting in a single array texture, so every stroke can hold any of them.
function stack(images, size) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const layer = size * size * 4;
  const data = new Uint8Array(layer * images.length);
  images.forEach((image, i) => {
    context.drawImage(image, 0, 0, size, size);
    data.set(context.getImageData(0, 0, size, size).data, layer * i);
  });
  const texture = new THREE.DataArrayTexture(data, size, size, images.length);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.MirroredRepeatWrapping;
  texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
