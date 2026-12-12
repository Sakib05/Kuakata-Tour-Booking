# V9 — Luxury ticket, booking confirmation animation, Ticket ID retrieval, smoother traffic

## 1. Premium ticket (`TicketCard.tsx`, `lib/ticketRender.ts`)
* New deep-navy / champagne-gold boarding pass: double gold frame, guilloche hairlines, serif display type, route block (Satkhira -> Kuakata),
  perforated stub with a large seat number, status mark and a real QR code (links to `/#/ticket/<id>`). No emojis.
* Shows tour name, Ticket ID, passenger, departure, destination, travel date, departure time / boarding point, coach name + number + type,
  seat + seat position, booking status and booking date - all from the booking record and the admin bus configuration.
* Responsive: stacked on phones, ticket + stub on tablets / desktops.
* Downloads: **PDF** (A4 landscape), **PNG** (1800 x 800) - both drawn on a canvas with the same design - and Print / Save as PDF
  (print CSS keeps the dark artwork). No server involved, nothing sensitive in the files.
* Not on the ticket: internal database id, phone number, gender, booking-code data.

## 2. Booking confirmation animation (`BookingModal.tsx`)
* The animation starts only after `POST /api/bookings` returned 201. It runs for 1 s while the ticket is loaded from the backend
  (`GET /api/bookings/:id`), then the ticket page opens. Failed bookings (invalid / used / revoked code, taken seat, validation, network) show an
  inline error, no animation, no ticket, and unlock the form.
* Double submit protection: a synchronous `useRef` guard plus the disabled button; the form stays locked during the animation. The one-time code
  and the partial unique index on the seat already make duplicates impossible on the server (verified with 3 concurrent requests: 1 x 201, 2 x 409).

## 3. Ticket ID retrieval on the home page (`TicketLookup.tsx`)
* Replaced the former trip search (`TicketSearch`, `/api/trips/*`, `server/trips.ts`, trip types / validation removed). The home page now has
  "Retrieve Your Ticket", placeholder "Enter your Ticket ID", button "Find Ticket", and a quiet "Reserve a seat" link to the unchanged `/book` flow.
* `GET /api/bookings/:id`: ID is normalised (case, spaces, missing prefix) and validated (`KT26-` + 6 chars of a 32-char alphabet = ~1.07 billion
  random IDs, never sequential), looked up by the unique `reference` column, and only ticket fields are selected and returned.
* Unknown and malformed IDs get the same 404. Rate limits per client: 12 misses / 10 min and 40 requests / minute (429 afterwards).
* The ticket is shown in a dialog with the download buttons.

## 4. Traffic (`world/traffic.ts`)
* Congestion zones are slower but keep flowing: zone slow-down 50 % -> 34 %, shallower stop-and-go waves, minimum zone speed 15 % -> 32 %.
* IDM: time headway and minimum gap shrink slightly with congestion (people follow closer at 30 km/h than at 90 km/h).
* Anti-deadlock: vehicles standing still with open road ahead creep forward (patience), vehicles blocked > 14 s pull into the free neighbouring
  lane, frozen vehicles (> 40 s, outside the bus' surroundings) are retired.
* Lane changes / bus overtaking are allowed inside jam zones (zone limit 0.55 -> 0.85 / 0.9) and at lower speeds (bus 6 -> 2.5 m/s).
* `npx tsx tests/sim/traffic-flow.ts` (new): 1500 s headless run. Before -> after (low / medium / high tier): time below 20 km/h 293 / 404 / 388 s -> 0 / 0 / 28 s,
  longest crawl 134 / 182 / 115 s -> 0 / 0 / 19 s, avg speed in jam zones 27 / 23 / 26 km/h -> 39 / 44 / 35 km/h, whole journey 44 / 37 / 40 -> 55 / 57 / 48 km/h.
  Towns still visibly slow the bus (Khulna / Barishal 34-44 km/h vs 80-90 km/h open road), no vehicle frozen, no overlaps, horns still produced.

## Tests
* `tests/e2e/v9-ticket-flow.mjs` (Playwright; `NOGL=1` for accurate timing): home retrieval (empty / malformed / unknown / real ID), ticket content,
  PDF + PNG download, no trip-search controls, mobile + desktop, failed booking, successful booking with double click, animation then ticket.
* Removed `tests/e2e/v8-ticket-search.mjs` (tested the removed trip search).
