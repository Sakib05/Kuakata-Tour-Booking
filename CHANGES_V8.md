# V8 — Persistent simulation, quiet loading screen, working ticket search

## 1. Bus simulation no longer restarts on navigation (architectural fix)
**Cause.** The bus `Motion` (route offset, speed, lateral position ...) was created with `useRef` inside `BusScene`, and the traffic /
time-of-day / place trackers were created inside `WorldRuntime`, which belongs to the `<Canvas>`. The hash router replaces the whole page
(`<div key={path}>`) on every navigation, so the canvas unmounted and the next mount built a brand-new simulation at offset 0.
A graphics-quality change (which re-keys the world) had the same effect on traffic.

**Fix.** `src/components/three/world/simulation.ts` is an application-level singleton that owns *all* simulation state:
`motion` (bus), `traffic` (every vehicle, the bus' overtake/horn state, RNG state, clocks) and `world` (hour of day, world clock,
notification trackers). `BusScene` and `WorldRuntime` are now only views that attach to it; `TrafficSystem` takes its state object
as a constructor argument and only populates the road when the state is not yet initialised. Nothing is re-initialised on mount, the
hero (home) and the booking canvas share the same journey, and while no canvas is mounted the simulation is simply paused and resumes
from the exact same state.
sessionStorage mirror (`kuakata.simulation.v1`): saved at most once per second, on `pagehide` and when the tab is hidden; read once when
the singleton is created, so an accidental refresh resumes the journey. Invalid / corrupt data is ignored.
Visible consequence: the home hero now shows the same journey as the booking page (it used to be a separate loop on the coast at fixed golden hour).

## 2. Loading screen
`Loader` is now a single thin progress ring on the site background, no text on screen (label for screen readers only), reduced-motion aware.
It is skipped completely once the 3D scene has been shown in the tab, route-chunk fallbacks are delayed by 200 ms so cached routes never flash it.

## 3. Homepage ticket search (`TicketSearch.tsx`)
* `GET /api/trips/options` - stops (from the same station list as the 3D route), scheduled date, today (Asia/Dhaka).
* `GET /api/trips/search?from=&to=&date=` - validated with zod; returns the real coach from the bus configuration, live seat counts from the
  bookings table, or an explicit reason when nothing matches (wrong direction, other date). Past dates / same stop / bad dates are rejected.
* New optional admin setting **Travel date** (`departureDate` inside the existing `bus_config` JSON - no schema migration). When empty the
  trip is shown as "date to be confirmed"; when set, only that date matches.
* "Select seats" continues to `/book` (existing seat selection + booking-code flow, unchanged).

## 4. Removed from the homepage
The header "Book your seat" button and the hero "Explore & book a seat" button. The `/book` page is untouched and is reached from the search results.

## Tests
`tests/e2e/v8-navigation-persistence.mjs`, `tests/e2e/v8-ticket-search.mjs` (Playwright, expect http://localhost:3000; the first uses the `__KT_SIM` QA handle).
