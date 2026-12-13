# V13 — Seat Plan Management & College Submission System

**Where:** Admin panel (`/#/admin`) → **Seat Plan Management** tab (next to *Ticket Management · Advanced Printing*).

## Workflow
1. **Check numbers / validation** — counts (Teachers / Female / Male students, capacity, unallocated) come from CONFIRMED bookings
   (`passenger_type` + `gender`, same rule as the Ticket Printing Studio). Cancelled bookings are never included.
2. **Edit / Reconfigure Seat Allocation** — seating rule (*College order* or *As booked*), optional manual seat per passenger,
   document headings, paper / orientation / content / optional fields. Everything recalculates instantly; *Save changes* persists it.
3. **Generate Seat Plan** — stores a DRAFT snapshot (one draft at a time; regenerating rewrites it, same version number) and opens the preview.
4. **Preview Seat Plan** — full-screen PDF-style preview (page navigation, zoom, Fit, options, Refresh, Download, Print). Same renderer as the PDF.
5. **Finalize Seat Plan** — re-validates against live bookings in one transaction, stores the immutable snapshot as the next FINALIZED version,
   marks the previous one SUPERSEDED, records admin + time. A draft that no longer matches the bookings is refused (409) until regenerated.
6. **Version history** — Preview / PDF / Print for any version at any time. Finalized snapshots are never overwritten.

Download / Print use: unsaved edits → live preview (watermarked); else the up-to-date finalized version; else the draft; else live preview.

## Allocation rule (college order)
Physical seat order comes from `buildLayout()` geometry (row front→back, then left→right), never from the alphabetical label. Blocked seats are skipped.
Teachers take the first seats, then Female Students, then Male Students; the rest stay *Unallocated*. Inside a group passengers keep their relative
booking position. Manual (pinned) seats are placed first, everybody else flows around them. More passengers than seats is reported and blocks finalization.
**Tickets are never changed**: if a plan seat differs from the ticket seat the admin gets a warning (optional "Ticket Seat" column in the list).

## Document
Page 1 visual top-view bus (generated from the real seat coordinates; driver, FRONT arrow, aisle, legend T/F/M badges so it also reads in B/W print),
page 2+ passenger list (auto-pagination, no shrinking), totals, unallocated seats, signature fields. A4 / A5 / Letter, portrait / landscape
(landscape draws the bus front-left). Bangla names render through the browser (Noto Sans Bengali). PDF = one 200-dpi JPEG per page at exact paper size.

## Schema (additive only): `seat_plan_settings`, `seat_plan_versions` — apply with `npx drizzle-kit push`.
## API (admin session required, 401 otherwise; mutating calls also same-origin checked)
`GET /api/admin/seat-plan` · `PUT …/settings` · `POST …/generate` · `POST …/finalize` · `DELETE …/draft` · `GET …/versions/:id`

## Tests
* `npx tsx tests/seatplan/plan.test.ts` — allocation (8/10/27 and 6/12/20), duplicates, capacity, pins, validation, pagination.
* `BASE=… ADMIN_USER=… ADMIN_PASS=… node tests/seatplan/api.mjs flow` — authorization, finalize, immutability, stale drafts, history.
