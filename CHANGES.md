# Master Prompt 03 — UI refinement, 3D experience & performance

Base: https://github.com/Sakib05/Kuakata-Tour-Booking (`main`, commit a645e6c). Nothing was rebuilt from scratch.
(The repository contains the full source but no `kuakata-3d-bus-booking.zip`; the committed source was used.)

## What changed
1. **Homepage** – removed the Total / Booked / Available cards and the "Live seat status" bar. The legend and live counts remain inside the booking screen.
2. **Explore section** – removed the journey chips (Green Countryside, Rural Village, Highway, Sunset). The journey is fixed to the countryside scene; the 3D bus, camera menu and seat experience are untouched.
3. **Seat exploration swipe** (`three/CameraRig.tsx`, `BookingExperience.tsx`)
   - Horizontal swipe / mouse-drag: left = next seat, right = previous seat. Order is row by row, left to right; unavailable seats are skipped.
   - Axis-locked gesture recogniser (touch + mouse via Pointer Events, `touch-action: none`), distance/flick thresholds, one seat per gesture, 380 ms cooldown, first/last seat boundaries with a rubber-band bounce.
   - Camera follows with a critically-damped spring (velocity preserved when re-targeted), arcs over the passengers' heads between seats, finger "pull" feedback while dragging.
   - Extras: Prev / Next buttons with a "C2 6 / 33" counter, ← → keys, trackpad two-finger swipe, vertical drag = tilt, pinch / wheel = zoom.
   - The bus / scenery motion loop is independent and never reset by navigation. The seat ahead now scales away/back instead of unmounting (no pop/flicker), and seat changes no longer trigger a shadow-map rebuild.
4. **Bus branding** (`three/Bus.tsx`) – `SATKHIRA GOVT COLLAGE ★ ACCOUNTING DEPARTMENT` painted into a 3072-px texture on a decal attached to the bus body on BOTH sides (lit PBR material, vector ★, drop-shadowed cream lettering on the green/gold livery band). Verified from the Left and Right camera views.
5. **Performance** – see below.

## Performance work
| Area | Before | After |
|---|---|---|
| First paint | blank until JS ran | branded splash is in the prerendered HTML |
| Route code | one bundle with booking, ticket, admin | `React.lazy` per route; booking/3D chunks prefetched on hover / idle |
| zod + mock API | in the entry bundle | `lib/mockApi.ts` bridge, mock server loaded lazily |
| Seats | 45 × (2-3 meshes) + 45 label canvases | 1 InstancedMesh per status + 1 merged label atlas |
| Wheels | 6 × 8 meshes, per-wheel geometry/material | 6 × 3 meshes, shared geometry/material |
| Lights (hero) | 3 interior point lights | none (exterior-only shot) |
| Shadow map | 2048² everywhere | 1024² on touch devices |
| Loader | lifted at WebGL context creation (scene still compiling) | lifts after `compileAsync` + 2 painted frames (7 s safety timeout) |
| Resolution | fixed DPR | adaptive DPR governor (down to 0.75 when FPS < 38) |
| Re-renders | Bus / Seats / BusScene re-rendered with parent | `memo`, stable callbacks |

Measured with headless Chromium + SwiftShader (software WebGL, so absolute FPS is meaningless — compare relatively):

| Metric | Before | After |
|---|---|---|
| FCP (desktop / mobile) | 544 / 544 ms | 148 / 104 ms |
| Draw calls / frame (desktop / mobile) | 225 / 227 | 108 / 111 |
| Long-task blocking, first 8 s (desktop / mobile) | 587 / 1647 ms | 491 / 1109 ms |
| Relative FPS (desktop / mobile) | 1.8 / 2.5 | 2.5 / 3.8 |
| JS transferred on `/` (raw) | 1531 KB | 1513 KB (three.js dominates; booking/admin/zod are now deferred) |

Not measured: real Android GPU frame times (no device available).

## Files
Modified: `src/App.tsx`, `src/app/ClientRoot.tsx`, `src/app/Root.tsx`, `src/components/BookingExperience.tsx`, `src/components/LandingClient.tsx`, `src/components/three/{Bus,BusCanvas,BusScene,CameraRig,HeroCanvas,People,Seats}.tsx`, `src/lib/mockServer.ts`, `next.config.ts`.
New: `src/components/three/perf.tsx`, `src/lib/mockApi.ts`, `CHANGES.md`, `.env.example`, `.gitignore`.
`@react-three/drei` is still used (OrbitControls).
