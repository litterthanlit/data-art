# Latent Archive

A museum that dreams. 20,000 public-domain artworks from the Art Institute of Chicago are broken into 320,000 points of pigment. They drift between a chronological spiral, a cloud where the machine groups works by how they look, and a hallucination where the colour leaves the canvas.

Inspired by Refik Anadol's *Unsupervised* and *Machine Hallucinations*.

Open locally:

```sh
npm install
npm run data   # first run fetches ~20k works (about 10 minutes at the API's rate limit)
npm run dev
```

Then visit:

```text
http://127.0.0.1:5173/
```

## Data

- [Art Institute of Chicago API](https://api.artic.edu/docs/): public-domain artworks with images. The metadata is CC0.
- Each work's `thumbnail.lqip` (a tiny base64 GIF the API ships with every record) is decoded and averaged into a **4×4 grid of real colours**. The 16 cells are the work's pigments. No full images are downloaded at build time.
- The 20,000 works are not a uniform sample. A uniform draw returns the collection's own proportions: 43% prints and drawings, mostly the colour of paper. Each department instead gets a quota that grows as its size to the power 0.6, which brings Prints and Drawings down to about 28%, and inside a department colourful works and rare hues are more likely to be drawn. The draw is seeded, so every build picks the same works. `npm test` checks the sampler.
- The card shows the real picture on a glow of its 16 colours. The museum's image host answers pictures embedded in other sites with a bot check, so `/api/plate` (`api/plate.js` at the root of this repository) fetches the picture at the width the museum recommends, or a smaller one for a small original, and Vercel caches it. A light picture, 400 pixels wide, comes first, and the full one replaces it on sharp screens. If it does not arrive, for example under `npm run dev`, which has no `/api`, the card keeps the glow and says so. After three failures in a row it stops asking.

`npm run data` caches API responses locally in `scripts/cache/` (`aic-artworks.json`, about 22 MB for the full 58k-work collection, and per-range pages in `.ranges/`; both are gitignored). Once the cache exists, reruns work offline. The committed `public/data/` files are all the site needs. Pass `--refresh` to fetch again, `ARCHIVE_TARGET=5000` to build a smaller sample, or `ARCHIVE_CACHE=path.json` to build from another cache.

Outputs:

- `public/data/latent-archive.bin`: little-endian binary with a `LARC` header, then the latent xyz and helix xyz as Float32, the 16 RGB cells as Uint8, and the year as Int16
- `public/data/latent-archive.json`: columnar metadata (title, artist, date, place, department, IIIF id)

## How the layouts are made

- **Latent**: every work becomes a feature vector: its 16 cells in CIELAB, the mean colour, the year rank, and a hashed classification. UMAP (`umap-js`, fixed seed) reduces these to 3D. Works with a similar look drift together, whatever their era.
- **Archive**: a rising spiral. Year rank sets the height and the turn, department adds an angular offset, and lightness sets the radius.

## Island labels

The latent cloud is named at build time. A voxel flood fill finds the separated islands, and large islands are split further with seeded k-means (about one region per 1,800 works). Each region is titled by its most over-represented classification relative to the whole sample, with the dominant place and the p10–p90 year span as detail: for example *Woodblock prints, Japan · 1690 – 1890* or *Coins, Roman Empire · 330 BCE – 520*. The labels are stored in `latent-archive.json` under `islands`. On screen they appear only in the Latent state: the largest regions claim space first, overlapping labels are hidden, and the detail line shows when you zoom in or point near a region.

## Visual mapping

- One artwork → a 4×4 mosaic of its own colours, always facing the viewer
- Pigment is opaque: each cell is drawn in its own colour, with depth, so dense regions stay coloured instead of adding up to white. Saturation is lifted by one fixed factor (`uChroma`, 1.8 in `src/dream/DreamField.js`); hue is never changed
- Archive state → the collection in chronological order
- Latent state → nebulae of visual likeness
- Dream state → a slow current pulls each cell off its tile and folds the works into veils of paint
- Light → one lamp from above and to the left shapes the cloud, and now and then a grain catches it
- Transitions → pigment lifts and arcs between memories
- Era slider → shows about 8% of the collection around a point in time; the rest fades to embers

## Interaction

- Hover a light to recall a work. Click to hold it, and close the card or press `Escape` to let it go.
- Drag to orbit, scroll or pinch to zoom.
- Keys: Space to pause, R to reset, 1–3 for Archive, Latent and Dream, L to toggle the island labels, I for About, N to recall one at random, H for a quiet full-screen view that drifts through the states by itself, P to save a 3840 px still, arrow keys to orbit, `+` and `-` to zoom.
- With `prefers-reduced-motion`, the quiet view stays in one state, time slows, and the dream flow is capped.

The UI uses Geist and Geist Mono (bundled through Fontsource, so no font CDN), on a Vercel-style dark token scale defined in `src/styles.css`.

This is a data sculpture, not a collection browser.
