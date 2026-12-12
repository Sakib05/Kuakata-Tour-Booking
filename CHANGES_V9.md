# V9 - Premium ticket, issuing animation, "Find Your Ticket", smoother traffic

## 1. Premium luxury ticket (`TicketCard.tsx`, `lib/ticketImage.ts`)
Navy / gold / ivory boarding pass with lattice pattern, double gold border, true transparent perforation notches, tear-off stub,
QR code of the ticket ID. Layout follows its own width (container queries): stacked on phones, landscape with stub on desktop / print.
The college name (`lib/brand.ts`, wording taken verbatim from the livery constant in `three/Bus.tsx`: "Satkhira Govt Collage") is the
header's main title; department and tour name sit under it.
Printed fields (all from the database / bus configuration / route): college, department, passenger, phone, ticket ID, masked booking
code, seat + seat location, departure (first route stop), destination (last route stop), departure date, departure time and point,
coach, bus number, gender, status, issue time. Cancelled tickets get a stamp.
Download = PNG drawn on a canvas from the same data and palette (`downloadTicketPng`); Print / Save as PDF uses print CSS.

## 2. Booking flow (`BookingModal.tsx`, `TicketIssuing.tsx`)
POST /api/bookings now also returns `ticket`, built from the committed row. Phases: form -> request in flight (button disabled, a
synchronous lock blocks double submits, 30 s timeout) -> **only on success** a 1 s "Issuing your ticket" animation -> ticket dialog.
Failures show an inline error and no animation. The dialog is kept alive although the seat becomes "booked" (it used to be closed by
the seat-conflict effect). Dialogs render through a portal.

## 3. Homepage "Find Your Ticket" (`TicketFinder.tsx`, POST /api/tickets/lookup)
Replaces the trip search (components, /api/trips/*, tripSearchSchema removed). A header "Book a seat" button keeps /book reachable.
* Ticket ID / booking code: KT26-XXXXXX (bookings.reference) or KUAKATA-XXXXXX (HMAC lookup in booking_codes).
* Phone: phone (last 10 digits) AND passenger name.   * Name: passenger name AND (phone OR seat number).
Exact match only (no LIKE / prefix), parameterised Drizzle queries, uniform "not found", nothing about other passengers returned.
Rate limits (only misses count): 8 / 15 min per IP, 10 / 15 min per phone / ID / name, 400 / h global; 429 with a message.
GET /api/bookings/[ref] (ticket page) is limited too (12 misses / 15 min / IP). Limiters are in memory (per instance).

## 4. Traffic (`three/world/traffic.ts`)
Diagnosis (tests/sim/congestion.ts): the bus was never stationary, but sat for minutes in platoons behind one slow vehicle because
overtaking and lane changes were disabled in every congestion zone, zone slow-down was strong and gap acceptance never relaxed.
Changes: softer zone factor (floor 0.3, wave trough 0.65); overtaking in congestion allowed when it pays off (passing lane not
queued); "patience" - drivers held up for > 5 s accept progressively tighter (still safe) gaps; lane changes allowed up to jam 0.9;
IDM headway 1.35 -> 1.25 s; initial speeds matched to the leader (removed start-up overlaps). The model has no traffic lights or
signalised junctions; towns / markets / terminals / bridge approaches are modelled as congestion zones and kept.
Results (before -> after, 6 seeds): Khulna 28 -> 49 km/h; whole journey 40 -> 54 km/h (34 vehicles); speed-and-horns.ts congestion
average 27.3 -> 39.8 (low), 25.8 -> 33.6 (medium), 27.0 -> 31.4 (high); overlaps in the scenario suite 33 -> 0; open road
still ~80 km/h, no vehicle was ever stuck with a free road ahead.

## Tests
`tests/sim/congestion.ts` (traffic scenarios), `tests/e2e/v9-tickets.mjs` (Playwright: search, download, booking + animation).
