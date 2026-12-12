# Assets and licences

## Third-party assets (downloaded and bundled in `public/textures/`)
All textures are from **ambientCG** (https://ambientcg.com) and released under **CC0 1.0 (public domain)**.
They were downloaded as 1K JPG sets and resized to 512x512 (colour q80, normal q78, roughness q70, greyscale) to keep the bundle at ~570 KB.

| Files | ambientCG asset | Used for |
|---|---|---|
| `asphalt_*.jpg` | Asphalt031 | Road surface (PBR: colour + normal + roughness) |
| `ground_*.jpg` | Ground037 | Terrain detail (luminance is used as detail, colour comes from the per-environment palette) |
| `paving_*.jpg`, `gravel_*.jpg` | PavingStones070, Gravel023 | Shipped for sidewalks / shoulders (not bound yet; available for future use) |

No external URL is requested at runtime; if a texture fails to load the materials keep their plain colour.

## Everything else is generated in code (no licence needed)
Buildings (procedural facades), trees, palms, shrubs, street lamps, gantries, overpasses, footbridges, the cable-stayed pylon,
boats, vehicles (car / SUV / truck / coach), sky, clouds, stars, water, road markings and the sign / billboard textures
are created procedurally in `src/components/three/world/*` (merged geometries + instancing).

**Why no GLB/HDRI downloads:** to keep the app offline-capable, small (mobile) and free of broken external dependencies, the
scenery models are optimised procedural meshes and the sky / reflections are generated from the live day-night model
(PMREM of the procedural sky) instead of a fixed HDRI. Poly Haven / Sketchfab GLB packs can be added later through `world/kinds.ts`
(each kind is just geometry + material).

## V6 additions
* Fonts (SIL Open Font License 1.1): Montserrat ExtraBold and Share Tech Mono (only used at build time to extract the bus lettering outlines),
  Noto Sans Bengali 500/700 (bundled via `@fontsource`, used for Bengali place names on signs and in the UI).
* Audio: 100 % procedurally synthesised at runtime (Web Audio API / AudioWorklet) — no audio files, no third-party samples.
