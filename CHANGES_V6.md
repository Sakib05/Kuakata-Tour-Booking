# V6 — Realistic bus lettering, audio, traffic, curved roads and the real Satkhira → Kuakata route

Base: V5 (`3b26cbc`). Bus, 45 seats, passengers, driver, 360° camera, booking, admin and the PostgreSQL / Drizzle backend are untouched.

## 1. Sharp bus lettering
`SATKHIRA GOVT COLLAGE ★ ACCOUNTING DEPARTMENT` (exact wording kept) and the front display `KUAKATA TOUR 2026` are no longer canvas
textures. `scripts/build-livery-glyphs.mjs` converts the text to vector outlines (Montserrat ExtraBold / Share Tech Mono, SIL OFL)
into `liveryGlyphs.ts`; `LiveryText.tsx` renders them as triangle meshes (+ vector star, drop-shadow layer, polygon-offset layering).
Edges are resolved by MSAA at any distance and angle: no mip blur, no flicker. The green band texture stays (no text) with 16x anisotropy.
Re-run `node scripts/build-livery-glyphs.mjs` if the wording ever changes.

## 2. Audio (`src/lib/vehicleAudio.ts`, original synthesis — no sample files, no licences)
Diesel engine (AudioWorklet; fallback oscillators) with gearbox model (audible shifts), idle lope, load; tyre / road / wind noise;
expansion-joint thumps on bridges; air-brake hiss; per-vehicle positional voices (HRTF on desktop, equal-power on mobile) with distance
attenuation, air-absorption low-pass, Doppler and pass-by whoosh for cars, SUVs, trucks, coaches, motorcycles, CNG auto-rickshaws;
horns (player's air horn — hold the Horn button or **H**; other vehicles' horns per type, rate-limited, max 2 at once, more in jams);
town / sea ambience; compressor/limiter; mute + volume (saved), smooth fades, AudioContext only created inside a user gesture, paused when the tab is hidden.

## 3. Traffic (`world/traffic.ts`)
IDM car-following, 4 lanes, gap-acceptance lane changes, overtaking (also **of and by the player's bus**: the world slides sideways around the bus),
density / congestion zones from the route (town centres, markets, bridge approaches), stop-and-go waves, queues that dissolve, per-environment vehicle mix.
The bus' speed is simulated (it slows in queues and towns, stops when traffic stops, accelerates again).

## 4. Curved, undulating road (`world/route.ts`, `world/bend.ts`)
Smooth curvature profile (cosine-windowed bends, radius 480–1100 m, irregular spacing, straight on bridges) + vertical profile (rolling, bridge ramps).
World stays generated in straight road-space; every world material applies a GPU "bend" (72-node table, updated per frame), so terrain, buildings,
lane markings, guardrails, signs, water and traffic follow the road. The bus stays aligned at the origin; camera / look-around untouched.

## 5. Real route and signs
See `ROUTE_NOTES.md`. Roadside entry boards ("WELCOME TO / NOW ENTERING", Bengali + English), advance direction gantries with the RHD road number,
bridge boards, an on-screen notification at the exact entry point, HUD with current place, next place, progress and traffic state. The old placeholder
"215 km / 148 km" distances on generic signs were removed.

## Tested (headless Chromium, software WebGL, low tier, 760x460)
Build + `tsc`; journey jumps to Satkhira, Chuknagar, Khulna (heavy traffic), Rupsha bridge, Payra bridge, Kuakata with no page errors; traffic gaps never negative.
**Not verifiable here:** real speakers (no audio device in the sandbox — audio graph runs without errors but could not be *listened* to), real GPU / Android frame rates, a live PostgreSQL.
