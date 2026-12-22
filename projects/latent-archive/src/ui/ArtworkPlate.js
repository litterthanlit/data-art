import { imageUrl } from "./readouts.js";

const GIVE_UP = 3; // refusals in a row before it stops asking the image host

// The artwork in its card. Its sixteen colours show at once and the picture replaces them if the museum
// sends it. AIC's image host sits behind a Cloudflare challenge that <img> cannot pass, so a refusal is
// expected, and the colours then stay.
export class ArtworkPlate {
  constructor(element, archive) {
    this.element = element;
    this.archive = archive;
    this.image = element.querySelector("img");
    this.mosaic = element.querySelector(".mosaic");
    this.mosaic.append(...Array.from({ length: archive.cells }, () => document.createElement("span")));
    this.mosaic.style.gridTemplateColumns = `repeat(${archive.grid}, 1fr)`;
    this.asked = 0;
    this.refusals = 0;
  }

  show(index, work) {
    const { archive, image } = this;
    [...this.mosaic.children].forEach((cell, c) => {
      const i = (index * archive.cells + c) * 3;
      cell.style.background = `rgb(${archive.colors[i]} ${archive.colors[i + 1]} ${archive.colors[i + 2]})`;
    });
    const asked = ++this.asked;
    image.hidden = true;
    this.element.dataset.state = this.refusals < GIVE_UP ? "loading" : "unavailable";
    if (this.refusals >= GIVE_UP) return;

    const settle = (arrived) => {
      if (asked !== this.asked) return; // a newer work owns the plate
      this.refusals = arrived ? 0 : this.refusals + 1;
      image.hidden = !arrived;
      this.element.dataset.state = arrived ? "loaded" : "unavailable";
    };
    image.onload = () => settle(image.naturalWidth > 0);
    image.onerror = () => settle(false);
    image.alt = `${work.title}, ${work.artist}`;
    const url = imageUrl(work);
    if (image.src === url && image.complete) settle(image.naturalWidth > 0); // the same picture fires no new event
    else image.src = url;
  }
}
