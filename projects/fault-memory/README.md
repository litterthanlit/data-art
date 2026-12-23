# Fault Memory

Earth’s invisible interior sculpted from 55 years of earthquakes. 42,000 reviewed ruptures from the USGS catalog (1970–2025) hang in pitch black with no globe and no coastlines — revealing the plunging Wadati–Benioff subduction curtains diving up to 700 km into the mantle.

Open locally:

```sh
npm install
npm run data   # fetches 1970–2025 USGS FDSN chunks once into scripts/cache/
npm run dev
```

Then visit:

```text
http://127.0.0.1:5173/
```

## Data

- [USGS FDSN Earthquake Catalog](https://earthquake.usgs.gov/fdsnws/event/1/) (public domain): 120,472 reviewed global earthquakes (`M5.0+`, plus deep-focus `M4.5+` below 120 km) from 1970 to 2025.
- Deterministic depth-stratified sampling selects **42,000** ruptures while preserving every `M7.0+` megathrust event (`772` giant quakes) and balancing shallow crust, upper slab, mid-mantle and deep-focus strata. `npm test` verifies the parser, depth projection, 3D PCA slab orientation, and sampler.
- Offline geometric processing computes each rupture's local 3D slab surface normal and strike tangent via spatial PCA, fits smooth dark-obsidian subduction curtain meshes through the eight major Wadati–Benioff zones, links real spatio-temporal aftershock families for major `M6.8+` mainshocks, and runs seeded 3D landmark UMAP for the **Mechanics** manifold.

Outputs:

- `public/data/fault-memory.bin`: little-endian `FMEM` binary holding Float32 mantle/mechanics positions, quantized Int8 local slab normals & strike tangents, Uint16 depths, Uint8 magnitudes, Int16 years, and Int16 aftershock family IDs.
- `public/data/fault-memory.json`: columnar metadata, precomputed subduction curtain geometry, megathrust wave emitters, and Mantle/Mechanics region labels.

## Visual system

- One unified `InstancedBufferGeometry` draw call rendering 42,000 chiseled, flat-faceted 3D basalt/obsidian crystal shards (10 facets per shard) oriented along each slab's local strike and dip plane, plus translucent dark-obsidian subduction slab curtains nestled inside the eight major trenches.
- The picture is drawn with smoothed edges (4× MSAA) into an 8 bit buffer. `shared/Glow.js` then lets the molten depths and the shock rings spill light, and finishes it with `NeutralToneMapping` on `#030307`. Paper skips the glow.
- `src/fault/Shockwaves.js` moves the six rings once per frame, and the shards and the curtains share them.
- Three-point cinema PBR lighting: cool studio key highlight with depth-varying roughness, warm subterranean magma under-light, Fresnel obsidian rim light, internal subsurface magma glow on deep-focus shards, and exponential atmospheric depth fog.
- Colour comes strictly from true geothermal depth: pale bone-slate in the shallow crust (`0–50 km`), smoked amber and burnished ochre through plunging upper slabs (`50–260 km`), and molten carmine-crimson to deep plum-violet in the mantle transition zone (`260–680 km`).

## Interaction

- **Depth Peeler** slider slices away the shallow crust (`0 → 680 km`) to expose only the hanging deep-mantle subduction curtains.
- **About** (`I`) opens the Field Notes sheet explaining the sculpture's visual encoding, live archive counts, USGS FDSN source link, and clickable historic megathrusts that smoothly rotate the camera to inspect each rupture and its linked aftershock swarm.
- **Paper** draws the shards in ink on white paper, and a saved still keeps the paper. The choice stays for the next visit.
- Hover any shard to inspect its 3×-DPI geological vertical depth cross-section, magnitude, energy equivalent, and linked aftershock family (lighting up the full swarm in 3D). Click to hold it, and close the card or press `Escape` to let it go. Click to hold; `Escape` to close the panel or release.
- Keys: `Space` to pause, `R` to reset, `1`–`3` for Mantle, Mechanics and Tremor, `L` for labels, `B` for paper, `I` for About & Data, `N` to recall one at random, `H` for a quiet full-screen view that drifts through the states by itself, `P` to save a 3840 px still, arrow keys to orbit, `+` / `-` to zoom.

This is a data sculpture, not a hazard map.
