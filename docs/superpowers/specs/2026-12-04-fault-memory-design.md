# Fault Memory Design

## Concept

`Fault Memory` is a 3D tectonic data sculpture of Earth's invisible interior, built from 55 years of real earthquakes (1970–2025, USGS FDSN catalog).

It should not look like a world map, a glowing globe, or a hazard dashboard. With continents, oceans and borders removed, fifty-five years of crustal and deep-mantle ruptures reveal the monumental hanging Wadati–Benioff subduction slabs plunging up to 680 km into the Earth.

Data metaphor:

- Each earthquake is an opaque, depth-tested 3D chiseled basalt/obsidian crystal shard scaled by real seismic energy and oriented along its local precomputed fault plane.
- Colour comes strictly from true geothermal depth: pale bone-slate and silver-ivory in the shallow crust (0–50 km), smoked amber and burnished ochre through the plunging upper mantle (50–300 km), and molten carmine-crimson to deep plum-violet in the deep-focus mantle transition zone (300–680 km).
- Real 3D spherical-shell tectonic geometry (with depth stretched gently inward so hanging slabs separate cleanly) is **Mantle**.
- Seismic behaviour (UMAP of depth profile, slab dip angle, magnitude-frequency energy slope, aftershock burstiness and local density) is **Mechanics**, where geographically distant zones with identical physics merge into named regimes.
- Concentric elastic S-wave shockwaves propagating from historic megathrust giants (2004 Sumatra M9.1, 2011 Tōhoku M9.1, 2010 Chile M8.8, 1994 Bolivia M8.2 deep-focus, 2013 Okhotsk M8.3, 2018 Fiji M8.2) is **Tremor**.

## Visual System

- Full-screen Three.js scene rendering directly to the native hardware MSAA swapchain (`antialias: true`, up to 2× Retina DPR with adaptive DPR fallback, zero offscreen bloom resolve passes) with `NeutralToneMapping` on `#030307`.
- One unified `InstancedBufferGeometry` of 42,000 faceted 3D crystal shards (10-face chiseled prism, single draw call) shaded with three-point cinema lighting, Fresnel obsidian rim highlights, micro-facet specular glints, internal subsurface magma glow on deep-focus shards, and exponential subterranean depth haze.
- Offline-sculpted translucent dark-obsidian subduction slab curtains fitted through the 8 major Wadati–Benioff zones give monumental physical mass in `Mantle` and `Tremor` and dissolve smoothly during `Mechanics`.
- The auto-cycle runs Mantle (18s), Mechanics (18s), Tremor (16s), Mantle (12s), and repeats.

## Data

- Public-domain USGS FDSN Earthquake Catalog (`earthquake.usgs.gov/fdsnws/event/1/query`), 1970–2025: all global `M5.0+` events plus all deep-focus `M4.5+` events (`depth >= 120 km`).
- Cached locally in `scripts/cache/` (gitignored) so reruns work offline.
- Deterministic depth-stratified sampling selects 42,000 events while guaranteeing every `M7.0+` megathrust event is included. Offline Houdini-style spatial PCA computes every event's local slab normal and strike tangent, links real mainshock-aftershock families, fits the 8 subduction slab curtain meshes, runs seeded 3D UMAP, and discovers named regions.
- Outputs `public/data/fault-memory.bin` (`FMEM` binary) and `public/data/fault-memory.json` (columnar metadata, slab meshes, megathrust anchors, and named regions). Runs 100% offline in the browser.

## Interaction

- Drag to orbit, scroll or pinch to zoom, Reset (`R`), Pause (`Space`).
- State: Auto, Mantle, Mechanics, Tremor (`1`–`4`).
- Labels toggle (`L`) and **About** Field Notes sheet (`I`) with depth colour key, visual encoding guide, USGS source metadata, and clickable historic megathrusts that smoothly focus and hold each rupture.
- **Depth Peeler** slider (`0 – 680 km`): peels away the shallow crust downward to expose only the deep-mantle plunging slabs; `All` button clears it.
- Hover any shard to inspect its vertical geological depth cross-section plate, real magnitude, depth, energy release and aftershock sequence (highlighting its full aftershock family in 3D); click to hold; `Escape` to close the panel or release.
- Full keyboard control and `prefers-reduced-motion` support.
