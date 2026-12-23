# Resonant Archive

A concert hall that remembers. Over 5,000 public-domain musical scores — from medieval Gregorian chant and Renaissance polyphony to Bach, Beethoven, Chopin, Joplin, and world folk traditions — are woven into 3D harmonic filaments. They drift between a chronological helix, a cloud grouped by musical likeness, and an overtone field where strings vibrate free of their anchors.

Open locally:

```sh
npm install
npm run data   # fetches public-domain Humdrum **kern corpora once into scripts/cache/
npm run dev
```

Then visit:

```text
http://127.0.0.1:5173/
```

## Data

- Public-domain Humdrum `**kern` corpora hosted on GitHub by **Stanford CCARH**, the **Josquin Research Project**, and **Humdrum Tools**:
  - Gregorian chant (*Liber Usualis*)
  - Renaissance polyphony (Josquin, Dufay, Ockeghem, Obrecht, La Rue, Lassus)
  - Baroque (J. S. Bach chorales, *Well-Tempered Clavier*, Inventions, *Art of Fugue*, *Musical Offering*)
  - Classical (Haydn, Mozart, Beethoven piano sonatas & string quartets, Hummel)
  - Romantic (Chopin NIFC complete edition, Mazurkas, Preludes, Schubert Lieder)
  - Ragtime & close harmony (Scott Joplin, Barbershop quartets)
  - World folk traditions (Essen Folksong Collection across Europe, China, the Americas and Africa; Teton Sioux songs; Nova Scotia folk ballads; Stephen Foster; Child Ballads)
- Every `.krn` score is parsed directly into 16 equal temporal segments. From each segment we extract:
  - Its **Elaine Chew 3D Spiral Array** harmonic curve relative to the piece's tonic (estimated via Krumhansl–Schmuckler key finding)
  - Its **harmonic pigment** derived strictly from real pitch-class function and sensory roughness
  - A real **4-voice MIDI chord reduction** for the tune it draws and for optional Web Audio auditioning
- Keys are estimates from the notes. A piece that often leaves its key keeps its name, as in "A minor, chromatic". The published data gives plain "Chromatic" to the few whose key could not be recovered from it
- Most scores carry no date. Folk songs get a stand-in year (1865 for Europe, 1885 for China), and many others a year worked out from when the composer lived. These years place a work in the Canon. The card says "Undated" or "c." and never states them as fact
- The 7,500 works are not a uniform draw: without balancing, European folk songs represent roughly two-thirds of the raw corpus. Each musical tradition receives a quota growing as its size to the power `0.55`, and within a tradition harmonically expressive works are weighted higher using a seeded Efraimidis–Spirakis draw. `npm test` checks the parser and sampler.

`npm run data` caches downloaded repositories and parsed scores under `scripts/cache/` (gitignored), so reruns work offline. Pass `--refresh` to re-download, or `ARCHIVE_TARGET=2000` to build a smaller sample.

Outputs:

- `public/data/resonant-archive.bin`: little-endian binary with a `RARC` header, Float32 latent and canon xyz coordinates, quantized 16×3 Spiral Array curve offsets, 16×3 harmonic sRGB pigments, 16×4 MIDI chord voicings, Int16 years, and Uint8 voice counts
- `public/data/resonant-archive.json`: columnar metadata and build-time named regions

## How the layouts are made

- **Harmonic**: each work becomes a musical feature vector — its tonic-normalized 12-bin pitch-class profile, 13-bin melodic interval signature, 16-segment tension arc, pitch-class entropy, chromatic ratio, mean polyphony, dissonance, register span and rhythmic density. Seeded 3D UMAP (`umap-js`) gathers works with a shared musical grammar across centuries and continents.
- **Canon**: a rising chronological helix. Year rank sets height and turn; harmonic complexity sets the radius so you see harmony physically widen across eras.

## Visual & acoustic mapping

- One score → one trail of powder, bent by the score's own path through the Spiral Array. Each grain takes the colour of the harmony where it lies, and more voices make a wider trail. A note runs along each and lifts the grains it passes.
- A recalled score leaves its thread and draws its tune in powder, facing you, high notes high and the first on the left. The bright line joins the highest note of each of the 16 parts, and the notes under it run beneath. `src/score/powder.js` lays the grains out once, for both the sculpture and the card, so the two always match
- Depth comes from light and shade, with no highlights and no glow. `src/field/Threads.js` works out once a frame where every thread runs and how much sun reaches it, and keeps that in a texture. The grains only read it
- The number of grains follows the number of pixels: one to two million on a laptop, about half that on phones and slow machines, and more when you come close. Fewer grains are drawn larger, so a trail keeps its body
- `src/scene/Steady.js` mixes each frame with the ones before it, as film does. Without that, grains finer than a pixel flicker. The saved still averages eight frames
- Filament colour comes strictly from harmony: champagne ivory & gold for tonic consonance, amber for diatonic movement, slate-indigo for minor and modal gravity, celadon for pentatonic openness, and terracotta copper for chromatic tension
- **Canon** → nine centuries sorted by time and harmonic complexity, wound along the coil
- **Harmonic** → continents of musical likeness with build-time named regions
- **Overtone** → threads grow long and sweep in bands along a slow current (`shared/flow.js`), plucked by standing waves
- **Sound** (muted by default, toggle via dock or `S`) → procedural Web Audio felt-piano & concert-hall reverb plays the hovered or held piece's 16 chords in sync with a burst of light that travels along its tune

## Interaction

- Hover a thread to recall a score and inspect its 16-bar harmonic reduction. Click to hold it, and close the card or press `Escape` to let it go.
- Drag to orbit, scroll or pinch to zoom.
- Keys: `Space` to pause, `R` to reset, `1`–`3` for Canon, Harmonic and Overtone, `L` for labels, `S` for sound, `I` for About, `N` to recall one at random, `H` for a quiet full-screen view that drifts through the states by itself, `P` to save a 3840 px still, arrow keys to orbit, `+` / `-` to zoom.
- With `prefers-reduced-motion`, the quiet view stays in one state, time slows, and overtone motion is capped.

This is a data sculpture, not a score browser.
