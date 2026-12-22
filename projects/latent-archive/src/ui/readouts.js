export function imageUrl(work, width = 400) {
  return `https://www.artic.edu/iiif/2/${work.image}/full/${width},/0/default.jpg`;
}

export function workUrl(work) {
  return `https://www.artic.edu/artworks/${work.id}`;
}
