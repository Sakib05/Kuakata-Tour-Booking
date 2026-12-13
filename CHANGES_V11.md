# V11 — minimal homepage

Homepage UI only. The 3D road scene (HeroCanvas), traffic, audio, simulation persistence, booking flow, ticket design,
API routes, database schema and admin panel are untouched.

- `src/components/LandingClient.tsx`: removed the brand header and footer; added a Booking button (top-right, links to the
  existing `/book` route); the hero section is now exactly one viewport tall; background gradient lightened so the 3D scene stays visible.
- `src/components/TicketLookup.tsx`: removed the banner card (eyebrow, heading, paragraph, "Reserve a seat" link). The
  centre is now a single pill-shaped Ticket ID input with the search icon button on its right. Same validation, same
  `fetchTicket` API call, same ticket overlay and downloads; Enter submits; duplicate submissions are blocked.
- `tests/e2e/v9-ticket-flow.mjs`: selectors updated for the new markup.
