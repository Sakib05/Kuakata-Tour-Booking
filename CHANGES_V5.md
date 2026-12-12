# V5 - Realistic dynamic 3D journey world

Base: `main` @ 614ffe9. The bus, 45 seats, passengers, driver, first-person camera, booking, admin and DB code are **unchanged**
(only `BusScene.tsx` was rewired, see below).

## New (`src/components/three/world/`)
* `config.ts` - 4 800 m looping route, 5 environments (Modern City -> Suburban -> Modern Highway -> River & Bridge -> Coastal),
  smooth cross-fade weights (260 m blends), constant 2x2-lane road, quality tiers (low / medium / high, auto-detected).
* `chunk.ts` - deterministic 60 m chunk generator. Densities of towers, mid-rise, shops, houses, petrol stations, sheds, hotels,
  shacks, trees, palms, shrubs, lamps, barriers, signs, billboards, crossings, footbridges, overpasses, bridge deck/piers and boats
  are blended by the environment weights, so scenery changes gradually instead of switching.
* `terrain.ts` - one analytic height/colour field (hills, river valley, beach + sea, kerbs, sidewalks, raised median). Neighbouring
  chunks evaluate the same function on shared edges => no seams, gaps or popping.
* `World.tsx` + `kinds.ts` - streaming: chunks ahead are generated, chunks behind are recycled; everything repeated is an
  `InstancedMesh` with tree/palm LOD by distance, frustum culling, shader pre-warm and full disposal on unmount.
* `sky.ts`, `shaders.ts` - day/night (dawn, morning, midday, afternoon, golden hour, sunset, evening, night): moving sun/moon, stars,
  procedural clouds, fog, hemisphere/ambient, shadow-casting key light, live PMREM reflections, window/lamp/sign lighting at night,
  bus head-lamps (in `BusScene.tsx`), animated water with Fresnel sky reflection and sun/moon glint.
* `vehicles.ts` - bevel-extruded cars, SUVs, trucks and coaches with spinning wheels in 3 lane-locked flows (one overtaking the bus,
  two oncoming). The bus' own lane is never used, so traffic cannot collide with it.
* `materials.ts` - procedural facades (windows computed in the shader), wind-swaying foliage, sun-aware blob shadows, light pools, CC0 PBR asphalt + ground.
* `store.ts` + `src/components/JourneyHud.tsx` - HUD: current environment, clock, time-of-day presets, graphics quality.

## Modified
`three/BusScene.tsx` (uses `JourneyWorld`, shadow refresh, head-lamps, QA hook `window.__KT_JUMP`), `three/scenery.tsx` (thin compatibility
layer; old strip scenery removed), `three/BusCanvas.tsx` (dpr from quality tier), `three/HeroCanvas.tsx` (hero = coast at golden hour),
`BookingExperience.tsx` (HUD + scenery id).

## Tested (headless Chromium, software WebGL, Low tier, 800x480)
Visually verified: city (overview + first-person seat A1), suburb, highway, river bridge with pylon + water, coast. Build, typecheck and
`/api/health` pass.
**Not verified:** night rendering and the other time-of-day presets (software rendering too slow to capture), real GPU / Android frame
rates, long-run traffic behaviour, the existing e2e suites (`tests/e2e/*.mjs`, need `npm i -D playwright`), booking/admin flows beyond loading the page.
