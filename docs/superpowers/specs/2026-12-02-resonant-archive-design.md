# Resonant Archive Design

## Concept

`Resonant Archive` is an abstract 3D data sculpture of a millennium of music remembering itself. It is the acoustic counterpart to `Latent Archive`, built entirely from public-domain symbolic scores.

It should not look like sheet music, a piano roll, a genre browser, or an audio visualizer. It should feel like a dark concert hall holding thousands of suspended harmonic threads: spun filaments of ivory, amber, slate-indigo, celadon and copper that gather into chronological history, regroup by musical likeness, and loosen into vibrating overtones.

Data metaphor:

- Each musical work is a 16-segment continuous filament whose 3D curve is traced directly from its real harmonic progression in Elaine Chew's 3D Spiral Array (relative to the piece's own tonic).
- Colour comes strictly from harmonic physics: tonic consonance in champagne ivory and pale gold, diatonic movement in amber, minor and modal gravity in slate-indigo, pentatonic openness in celadon, and chromatic dissonance in terracotta copper.
- Chronological order is the archive's **Canon**, shown as a rising helix whose radius widens with harmonic complexity.
- Musical likeness (UMAP of tonic-normalized pitch-class distributions, melodic intervals, polyphonic density, register span and tension arc) is its **Harmonic** latent space, with regions discovered and named at build time.
- Standing-wave modal oscillation in a slow curl field is **Overtone**, where filaments vibrate free of their anchors.

## Visual System

- Full-screen Three.js scene with one unified GPU ribbon mesh of 7,500 curved acoustic filaments (17 Catmull–Rom nodes per filament, ~240,000 triangles).
- Filaments are camera-facing extruded ribbons with anisotropic cylindrical silk-string lighting, `fwidth` sub-pixel edge anti-aliasing, analytic divergence-free harmonic wave currents, direct hardware MSAA up to 2× Retina DPR (with adaptive DPR fallback), opaque depth testing, sRGB-to-linear decoding with a single fixed chroma lift, and native `NeutralToneMapping` on `#030307`.
- Width tapers cleanly at the opening and cadence of each piece and scales gently with polyphonic voice count.
- The auto-cycle runs Canon (18s), Harmonic (20s), Overtone (16s), Harmonic (12s), and repeats.
- During transitions, filaments lift and arc through a curl field rather than interpolating linearly.
- Hovering or holding a work brings its filament to the foreground depth, dims the surrounding hall, and — when sound is enabled — sends a soft luminous pulse travelling along the 16 segments in sync with playback.

## Data

- Public-domain Humdrum `**kern` corpora hosted on GitHub by Stanford CCARH, the Josquin Research Project, and Humdrum Tools: Gregorian chant (*Liber Usualis*), Renaissance polyphony (Josquin, Dufay, Ockeghem, Obrecht, La Rue, Lassus), Baroque (J. S. Bach chorales, Well-Tempered Clavier, Inventions, Art of Fugue, Musical Offering), Classical (Haydn, Mozart, Beethoven, Hummel), Romantic (Chopin, Schubert, Erk's *Liederschatz*), Ragtime & early modern (Joplin, Foster, Barbershop, Second Viennese tone rows), and world folk traditions (Essen Folksong Collection across Europe, China, the Americas and Africa; Teton Sioux; Nova Scotia; Child Ballads).
- Raw corpora are cached locally in `scripts/cache/` (gitignored) so reruns work offline.
- Sampling is repertoire-balanced (each tradition's quota grows as `size^0.6`) and weighted toward harmonic richness inside each tradition using a seeded Efraimidis–Spirakis draw, preventing any single folk corpus from dominating the sculpture.
- The build ships `public/data/resonant-archive.bin` (`RARC` header, Float32 latent/canon coordinates, quantized 16×3 Spiral Array offsets, Uint8 16×3 harmonic RGB colours, Uint8 16×4 extracted MIDI chord voicings, Int16 years, Uint8 voice counts) and `public/data/resonant-archive.json` (columnar metadata and build-time named regions). The app runs completely offline.

## Audio

- Restrained, opt-in Web Audio synthesis (muted by default; toggled via the dock or `S`).
- Zero audio files: a procedural felt-piano / glass-harmonica voice with algorithmic hall reverb plays the real 16-segment harmonic reduction extracted from each score when hovered or held.

## Interaction

- Drag to orbit, scroll or pinch to zoom, Reset (`R`), Pause (`Space`).
- State: Auto, Canon, Harmonic, Overtone (`1`–`4`).
- Labels toggle (`L`) and Sound toggle (`S`).
- Era slider isolates ~8% of the archive around a point in history; everything else dims to embers. The "All" button clears it.
- Hover a filament to inspect its 16-bar harmonic tapestry and metadata; click to hold; `Escape` to release.
- Full keyboard control and `prefers-reduced-motion` support.

## Verification

- `npm test` verifies the `**kern` parser, key finder, 16-segment harmonic extractor, and repertoire-balanced sampler.
- `npm run data` builds the binary and metadata and logs corpus balance, harmonic saturation, and named regions.
- `npm run build` passes standalone and via the root `npm run build` unified gallery script.
- Headless Chromium screenshots verify Canon, Harmonic (with labels), Overtone, hover/hold inspector, era filter, and mobile portrait layout with zero console errors.
