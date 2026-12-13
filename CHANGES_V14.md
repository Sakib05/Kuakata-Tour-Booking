# V14 — Seat availability control restored & ticket header redesign

## Seat availability (admin)
* **Admin → Seat map**: select any seat → status badge (Available / Booked / Unavailable), **Mark unavailable** / **Make available**
  with an in-app confirmation dialog, success / error toasts, live counters and a quick-pick list of unavailable seats.
  Unavailable seats show a grey tile with a "ban" icon (not colour only). Booked seats offer no availability action.
* **API** `PUT /api/admin/seats/availability` `{ seatLabel, status: "AVAILABLE" | "UNAVAILABLE" }` (admin session + same-origin
  check; 401 otherwise) and `GET` (all seat statuses). Validation is server-side: the seat must exist in the layout, booked seats
  are rejected with 409 `seat_booked`, repeated requests are idempotent and the stored list never contains duplicates.
* **Storage**: no schema change. Reuses `bus_config.config.blockedSeats` (already read by the passenger map, 3D bus, seat plan and
  booking API), so changes persist across refresh, logout and redeploys. `adminData()` now also returns server-derived `seatStatuses`.
* **Concurrency**: the availability change takes `FOR UPDATE` on the `bus_config` row; every booking / seat move takes `FOR SHARE`
  (`assertSeatBookable`), so "block seat" and "book seat" can never both succeed for the same seat.
* The booking API already rejects blocked seats (`seat_blocked`); the passenger UI treats them as non-selectable.

## Ticket header
Left: **Satkhira Govt. College** (largest) with *Accounting Department* underneath. Right: **KUAKATA TOUR 2026** with a quiet
"Boarding pass · coach type" line. Applied to the on-screen ticket (`TicketCard`), the PNG/PDF ticket (`ticketRender.ts`) and the
compact bulk-print ticket (`ticketCompact.ts`) through the shared `drawTicketHeader()`; sizes shrink automatically if the blocks
would collide. On narrow phones the tour title wraps to its own right-aligned line.
