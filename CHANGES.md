# Master Prompt 04 — First-person 360° look-around + one-time booking codes

Base: https://github.com/Sakib05/Kuakata-Tour-Booking (`main`, commit `8213ac4`). Nothing was rebuilt from scratch; the 3D bus,
scenery, characters, branding, Camera View menu, 2D map, landing page and admin panel are the original code.
The previous change log is kept in `CHANGES_V3.md`. A pristine copy of the original source is in
`public/Kuakata-Tour-Booking-Original-Backup-8213ac4.zip` (and in git history at commit 8213ac4).

## Feature 1 — first-person 360° look-around (`src/components/three/CameraRig.tsx`)
* Inside "Experience This Seat" the camera sits at the passenger's eye (seat x/z, floor + 1.3 m) and **only its yaw/pitch change**.
* Touch / mouse drag via Pointer Events on the existing R3F canvas (no second camera, no second render loop):
  drag left = look left, right = right, up = up, down = down. 1 px of finger ≈ 1.2 px of scene (scaled by FOV), damped with a
  critically-damped spring (70 ms) so it is smooth, and it **stops where the finger is released** (no inertia, no recentering).
* Limits: yaw ±149° from straight ahead, pitch −54° … +60°. Pinch / wheel = zoom (FOV only). Arrow keys also look around.
* `touch-action: none` + a non-passive `touchmove` guard on the canvas only: no page scroll while dragging the 3D view, normal
  scrolling everywhere else. Multi-touch pinch hand-over does not jump.
* Seat swipe-navigation was removed (it was the previous behaviour; this feature is explicitly *not* seat-to-seat). Seats are still changed with
  the Prev / Next buttons; the camera glides to the new seat's eye position and **keeps the current look direction**.
* The Camera View menu keeps its 4 entries (Front, Left window, Right window, and "Look back" — which replaced "Interior", because
  the interior view put the camera in the aisle, outside the passenger's seat position). Each turns the head from the seat.
* The bus / scenery motion loop is untouched and keeps running while looking around.

## Feature 2 — admin-generated one-time booking codes (real backend)
The original app ran on a browser `localStorage` mock server. That is replaced by a real **Next.js route-handler API + PostgreSQL (Drizzle)**;
`src/lib/mockServer.ts` / `mockApi.ts` are gone and the UI talks to `/api/...` unchanged.

* **Passenger flow:** seat → name, gender, booking code (+ optional phone) → server validates → booking confirmed → ticket.
  Roll number **and academic year** were removed (neither is in the requested data model); `studentName` is now `passengerName`.
* **Atomic booking** (`src/server/store.ts → createBookingWithCode`): one DB transaction does seat checks, a conditional
  `UPDATE booking_codes SET status='USED' … WHERE code_hash=$1 AND status='UNUSED'` (row-locked, so only one concurrent request can win),
  the booking INSERT and the code↔booking link. A partial unique index (`seat_label WHERE booking_status='CONFIRMED'`) makes double-booking a seat
  impossible; any failure rolls the transaction back, so **a failed booking never consumes a code**.
  `bookings.booking_code_id` is also unique: one code can never be attached to two bookings.
* Codes: `KUAKATA-XXXXXX`, 6 chars from a 32-char unambiguous alphabet via `crypto.randomInt` (≈1.07 B combinations), uniqueness enforced by a unique index
  with retry. Only an **HMAC-SHA256** (keyed with `CODE_HASH_SECRET`) and the last 2 characters are stored, so the full code is shown **once**, at generation
  (copy all / .txt / .csv). The table shows `KUAKATA-••••92`.
* Admin panel → **Booking Codes** tab: generate 1–500, filters (All / Unused / Used / Revoked), status, created, used, seat, revoke (UNUSED only).
  A USED code can never be revoked or reused — even if its booking is cancelled later (the seat is freed, the code stays USED).
* **Admin auth:** `admins` table (salted scrypt), random 256-bit session token in an `HttpOnly; SameSite=Strict` cookie (only its SHA-256 is stored, 8 h expiry),
  login throttling, same-origin check on every state-changing request. **Every** `/api/admin/*` route calls `requireAdmin()` on the server.
  There is **no default admin**: create one with `npm run admin:create`.
* Brute-force protection on the booking endpoint (15 invalid codes / 10 min / IP → 429; in-memory, per server instance).
* Manual admin reservations / edits / cancellations / layout editing / CSV export still exist, now server-side. Manual reservations need no code.

## Database (`src/db/schema.ts`, applied with `npm run db:push`)
`bus_config`, `admins`, `admin_sessions`, `booking_codes (id, code_hash, code_hint, status, created_at, used_at, revoked_at, booking_id, created_by)`,
`bookings (id, reference, passenger_name, gender, phone, seat_label, booking_code_id, booking_status, created_at, cancelled_at)`.
The seat layout (exactly 45 passenger seats, A1, A2, B1 …) is configuration, so `seat_label` is the seat identifier.

## Tested (against a production build, headless Chromium + curl)
Camera (22 checks, `tests/e2e/camera.mjs`): touch left/right/up/down, mouse left/right/up/down, arrow keys, yaw/pitch limits, position unchanged, no drift after
release, no page scroll, scenery keeps animating, render loop continues, seat switch → camera at next seat's eye height & look direction kept, exit and re-enter seat mode.
Booking (API + UI, `tests/e2e/ui.mjs`, `tests/api.sh`): no code / invalid / valid / reused / revoked code, taken seat leaves the code UNUSED, validation failure leaves it UNUSED,
12 parallel requests with one code → exactly 1 booking, 8 different codes for one seat → exactly 1 booking and 7 codes still UNUSED, DB invariants (no duplicate seat/code),
non-admin 401 on every admin route, cross-origin rejected, rate limit 429, persistence across a server restart, no roll-number field in the UI.
Not tested: real iOS/Android devices (touch was simulated through Chrome DevTools touch events); rendering was software WebGL (SwiftShader), so no real-GPU frame rates.

## Files
New: `src/db/schema.ts`, `src/server/*`, `src/app/api/**`, `src/components/BookingCodesAdmin.tsx`, `src/lib/adminApi.ts`, `scripts/create-admin.ts`, `scripts/seed-demo.ts`,
`tests/`, `README.md`, `.env.example`, `CHANGES.md`.
Modified: `CameraRig.tsx`, `BusScene.tsx`, `BookingExperience.tsx`, `BookingModal.tsx`, `AdminClient.tsx`, `TicketView.tsx`, `Root.tsx`, `validation.ts`, `types.ts`, `package.json` (scripts + deps).
Removed: `src/lib/mockServer.ts`, `src/lib/mockApi.ts`.
