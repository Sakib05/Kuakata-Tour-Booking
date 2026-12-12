# V7 — Fast cruising, automatic horns, professional UI, 3D-first layout

Base: V6 (`497ab04`). Bus model, 45 seats, passengers, driver, 360 degree camera, environments, curved road, booking, admin, auth, booking codes,
API routes and the PostgreSQL / Drizzle backend are unchanged.

## 1. Bus speed (`world/config.ts`, `world/traffic.ts`)
Cause of the slow bus (found with `tests/sim/speed-and-horns.ts`, run against the V6 code): the free-road target was 20 m/s, the "town" and
"jam zone" slow-downs were applied even when no vehicle was near, and the stop-and-go model let traffic crawl at ~6 km/h through every town
(about one third of the route is congested). Whole-journey average of V6: **10-13 km/h**.
* Cruise speed `BUS_SPEED` 20 -> **25 m/s (90 km/h)** = the original expressway speed of the pre-V5 scenes (V5 used a constant 20, the old per-scene speeds were 11-25).
* Town density / jam slow-downs now scale with how much traffic is really around (`crowd` = nearest leader within 150 m); an empty road is driven at full speed.
* Bus acceleration 1.15 -> 1.9 m/s2; braking authority of the car-following model unchanged (1.2 comfortable / up to 9 emergency).
* Jam zones flow (15-45 km/h with gentle waves) instead of standing still; other traffic desired speeds raised so cars still overtake the bus and the bus overtakes trucks / coaches / CNGs earlier (gap < 75 m).
* HUD shows the current speed (km/h).

Measured with the headless simulation (1300 s, same seed), V6 -> V7:

| | open road | congestion | 40 s after it clears | whole journey |
|---|---|---|---|---|
| V6 | 54-68 km/h | 5-6 km/h | 44-53 km/h | 10-13 km/h |
| V7 | 78-86 km/h | 26-28 km/h | 56-61 km/h | 41-44 km/h |

## 2. Automatic horns (no horn control)
* Removed the Horn button, the **H** key and the audio state that went with them.
* `traffic.ts` decides: the player's bus honks before overtaking, at slow vehicles / motorcycles / CNGs ahead, when a vehicle cuts in, and when stuck in a queue; other vehicles honk when overtaking the bus, in queues, trucks / coaches greet on the oncoming side, CNGs / bikes beep in busy streets. Probability and frequency rise with congestion, with cool-downs so horns never run continuously (max 2 at once).
* Per-type patterns: trucks long deep 1-2 notes, coaches 1-2 notes, cars short, motorcycles 2 quick beeps, CNGs 2-3 beeps. `vehicleAudio.ts`: per-vehicle pitch offset, positional panner with distance roll-off, air-absorption low-pass and level scaling by distance.

## 3. No emojis
All emoji / emoji-like glyphs (seat-map gender marks, arrows, check marks, speaker, camera, weather, close and download icons) replaced by Lucide icons (`lucide-react`). The only remaining star is the painted vector star of the bus livery (`SATKHIRA GOVT COLLAGE * ACCOUNTING DEPARTMENT`), which is part of the 3D model.

## 4. 3D-first layout (Booking / Explore)
* One slim top row (back, camera menu, 3D/Map) and a second row with a single journey pill (place, speed, progress bar) and the seat availability counts. Everything else (next stop, traffic, sound, time of day, graphics) is in the pill's collapsible panel.
* Bottom: a one-line hint, or a compact seat card (Preview / Book seat); in-seat: one toolbar row (prev, seat, next, camera, Book).
* Location notification shortened to one line; stale notices from the landing hero are no longer replayed.
* On a 390 x 844 phone the UI covers about 12 % of the screen (6 % on desktop); the rest is the 3D scene. Landing page copy shortened.

## Tests
* `npx tsx tests/sim/speed-and-horns.ts [rootDir]` — headless traffic simulation (speed in open road / congestion / recovery, horns per type).
* `node tests/e2e/v7-ui.mjs` — Chromium: layouts, emoji scan of the rendered pages, no horn control, speed read-out, seat selection, booking dialog, admin login (needs `playwright`; set `PW_DIR`).
