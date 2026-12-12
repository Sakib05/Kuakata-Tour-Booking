# V10 — Luxury ticket refinement

Ticket only (`TicketCard.tsx`, `lib/ticketRender.ts` for the PNG/PDF download, and the ticket data mapping). Background, layout and dimensions are unchanged.

* Logo (diamond "K" mark) removed from the ticket and from the PNG/PDF artwork.
* "Luxury Coach" removed (header sub-title, and the phrase is stripped from the admin-entered bus type shown at the top right).
* "Accounting Department" slightly brighter (#98a3ba -> #bcc6da); font, size and position unchanged.
* New fields **Mobile** and **Gender**, read from the booking record (`bookings.phone`, `bookings.gender`) via `GET /api/bookings/:id` (`getTicket`).
  Mobile is optional at booking time; when the passenger left it empty the ticket shows a dash instead of a made-up value. No schema change.
* "Seat position" removed; the seat number is untouched (seat allocation is unchanged).
* Status badge: check mark + "Confirmed" on a solid #14805F pill with white text (screen, print, PNG and PDF). Cancelled tickets keep the red outline style.
* `tests/e2e/v9-ticket-flow.mjs`: assertion updated (ticket now shows Mobile + Gender; no Seat position / Luxury Coach).
