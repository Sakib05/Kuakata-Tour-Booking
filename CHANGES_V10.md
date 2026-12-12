# V10 - Ticket ID-only retrieval, privacy hardening, smoother traffic

## 1. Homepage: "Retrieve Your Ticket" (Ticket ID only)
* `TicketFinder.tsx` is now a single field (placeholder "Enter your Ticket ID", button "Find Ticket"). The V9 phone / passenger-name / booking-code
  tabs are removed: a ticket can only be retrieved with its unguessable Ticket ID (`KT26-` + 6 characters from a 32-character alphabet, drawn with
  `crypto.randomInt`; about 1.07 billion combinations, never sequential).
* `POST /api/tickets/lookup { ticketId }` (`ticketLookupSchema`, `normalizeTicketId`, `findTicket`): strict format validation, exact parameterised
  match, returns at most ONE ticket, uniform 404 "No ticket was found". Case, spaces and a missing hyphen are forgiven.
* Rate limiting (in memory, per instance): 8 failed attempts (invalid format or unknown ID) per client address per 15 minutes, 400 misses per hour globally; 429 afterwards.
  Same-origin check on the POST. `GET /api/bookings/[ref]` uses the same strict ID pattern.
* No trip / date / location search exists on the homepage; "Book a seat" in the header still leads to `/#/book`.

## 2. Privacy of the ticket payload
Tickets (both after booking and after retrieval) now carry the phone number masked (`017••••••78`) and the booking code masked (`KUAKATA-••••Z4`).
No database ids, admin data or other bookings are returned. The downloadable PNG is drawn from the same masked data.

## 3. Ticket and booking flow (verified, unchanged design)
Premium navy / gold boarding pass, PNG download and print / PDF, ~1 s issuing animation only after the server has committed the booking,
double-submit lock, inline errors without animation on failure (see V9 notes).

## 4. Traffic (`three/world/traffic.ts`)
* Drivers held up by a slower vehicle become "patient" after 3 s (was 5 s) and accept tighter, still safe, gaps fully after 11 s (was 20 s).
* The bus looks 90 m ahead (was 75 m) for an overtaking opportunity.
* Zone slow-down slightly softer (factor 0.38, floor 0.34, wave trough 0.72), IDM time headway 1.2 s (was 1.25 s). Zones remain clearly congested (about 45 km/h vs about 85 km/h on open road).
* Stall watchdog (deadlock safety net): a vehicle standing > 6 s with an open road ahead gets a firm acceleration push; one that stood > 30 s away from the bus is recycled.
  `maxStall()` was added for QA; `tests/sim/congestion.ts` reports the longest vehicle stall (0 s in every scenario).
* Results (`tests/sim/speed-and-horns.ts`, congestion zones average): low 39.8 -> 46.3, medium 33.6 -> 43.7, high 31.4 -> 46.1 km/h; whole journey 54 -> 54-62 km/h; open road unchanged (~75-89 km/h), no overlaps.

## Tests
`tests/e2e/v10-tickets.mjs` (Playwright, replaces v9-tickets.mjs), `tests/sim/congestion.ts`, `tests/sim/speed-and-horns.ts`.
