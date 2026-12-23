export function formatYear(year) {
  return year < 0 ? `${Math.abs(year)} BCE` : String(year);
}

// The museum writes "n.d." for a work without a date.
export function formatDate(date) {
  return /^n\.? ?d\.?$/i.test(date) ? "Undated" : date;
}

export function formatEra(window) {
  return window ? `${formatYear(window[0])} – ${formatYear(window[1])}` : "All eras";
}

// api/plate.js fetches the picture, since the museum's host turns away pictures embedded in other sites.
// The light one is about a quarter of the size and arrives first.
export function imageUrl(work, { light = false } = {}) {
  return `/api/plate/?image=${work.image}${light ? "&width=400" : ""}`;
}

export function workUrl(work) {
  return `https://www.artic.edu/artworks/${work.id}`;
}
