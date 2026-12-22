// Pure helpers for the gallery home page. The build script does the file and process work.

// Optional picture of the artwork alone, 1200 by 630, that a piece keeps in its public/ folder.
export const PREVIEW = "preview.jpg";

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

// A piece is served at /<slug>/, so its folder name has to be safe in a URL.
export function isSlug(name) {
  return SLUG.test(name);
}

export function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Title and description as a piece declares them in its own index.html.
export function readMeta(html) {
  const title = /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const tag = /<meta\b[^>]*\bname=["']description["'][^>]*>/i.exec(html)?.[0] ?? "";
  const description = /\bcontent=(["'])([\s\S]*?)\1/i.exec(tag)?.[2] ?? "";
  return { title: decode(title), description: decode(description) };
}

function decode(text) {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function hiddenSlugs(manifest = []) {
  return new Set(manifest.filter((entry) => entry.hidden).map((entry) => entry.slug));
}

// Pieces named in the manifest come first, in its order and with its wording. Entries marked
// hidden: true are omitted from the gallery (and skipped by the build). Any other piece that was
// built follows by slug, described by its own index.html.
export function arrangePieces(built, manifest = []) {
  const hidden = hiddenSlugs(manifest);
  const bySlug = new Map(built.map((piece) => [piece.slug, piece]));
  const listed = manifest
    .filter((entry) => !entry.hidden && bySlug.has(entry.slug))
    .map((entry) => ({
      slug: entry.slug,
      title: entry.title || bySlug.get(entry.slug).title || entry.slug,
      summary: entry.summary || bySlug.get(entry.slug).description || "",
      data: entry.data || "",
      preview: Boolean(bySlug.get(entry.slug).preview),
    }));
  const named = new Set(listed.map((piece) => piece.slug));
  const rest = built
    .filter((piece) => !named.has(piece.slug) && !hidden.has(piece.slug))
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map((piece) => ({
      slug: piece.slug,
      title: piece.title || piece.slug,
      summary: piece.description || "",
      data: "",
      preview: Boolean(piece.preview),
    }));
  return [...listed, ...rest];
}

export function renderPiece(piece) {
  const summary = piece.summary ? `\n              <span class="piece-summary">${escapeHtml(piece.summary)}</span>` : "";
  const data = piece.data ? `\n            <span class="piece-data meta">${escapeHtml(piece.data)}</span>` : "";
  const preview = piece.preview ? ` style="--preview: url('/${piece.slug}/${PREVIEW}')"` : "";
  return `        <li class="piece">
          <a href="/${piece.slug}/"${preview}>
            <span class="piece-main">
              <span class="piece-title">${escapeHtml(piece.title)}<span class="piece-arrow" aria-hidden="true">→</span></span>${summary}
            </span>${data}
          </a>
        </li>`;
}

// The template marks where the list and the count go with two HTML comments. `origin` is the site's address,
// which link previews need in full. Without it they go without a picture.
export function renderGallery(template, pieces, origin = "") {
  for (const marker of ["<!-- pieces -->", "<!-- count -->"]) {
    if (!template.includes(marker)) throw new Error(`Gallery template is missing ${marker}`);
  }
  const count = `${pieces.length} ${pieces.length === 1 ? "work" : "works"}`;
  const cover = pieces.find((piece) => piece.preview);
  return withShareTags(template, { url: `${origin}/`, image: cover && previewUrl(cover, origin), origin })
    .replace("<!-- pieces -->", () => pieces.map(renderPiece).join("\n"))
    .replaceAll("<!-- count -->", () => count);
}

// What a built piece page gains from standing in the gallery: a link to the piece after it, where the page
// marks a place with <!-- next -->, and tags that give a shared link its title and picture.
export function dressPiece(html, { piece, next, origin = "" }) {
  const link = next
    ? `<a class="crumb-next" href="/${next.slug}/" aria-label="Next work: ${escapeHtml(next.title)}">Next <span aria-hidden="true">→</span></a>`
    : "";
  return withShareTags(html.replace("<!-- next -->", () => link), {
    title: piece.title,
    description: piece.summary,
    url: `${origin}/${piece.slug}/`,
    image: piece.preview && previewUrl(piece, origin),
    origin,
  });
}

// The work after this one, and the first again after the last. None when there is only one.
export function nextOf(pieces, index) {
  return pieces.length > 1 ? pieces[(index + 1) % pieces.length] : null;
}

function previewUrl(piece, origin) {
  return `${origin}/${piece.slug}/${PREVIEW}`;
}

// Adds the tags a page does not already declare.
function withShareTags(html, { title, description, url, image, origin }) {
  const tags = [["property", "og:type", "website"]];
  if (title) tags.push(["property", "og:title", title]);
  if (description) tags.push(["property", "og:description", description]);
  if (origin) tags.push(["property", "og:url", url]);
  if (origin && image) {
    tags.push(["property", "og:image", image], ["property", "og:image:width", "1200"], ["property", "og:image:height", "630"]);
    tags.push(["name", "twitter:card", "summary_large_image"]);
  }
  const missing = tags
    .filter(([key, name]) => !html.includes(`${key}="${name}"`))
    .map(([key, name, content]) => `    <meta ${key}="${name}" content="${escapeHtml(content)}" />\n`);
  return html.replace(/[ \t]*<\/head>/, (end) => missing.join("") + end);
}
