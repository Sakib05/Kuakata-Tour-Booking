# V12 — Advanced Ticket Printing Studio

**Where:** Admin panel (`/#/admin`) → **Ticket Management · Advanced Printing** tab.

## What it does
* **Select** tickets: search (name / Ticket ID / seat), filter (Teacher / Female Student / Male Student, Confirmed / Cancelled),
  Select All (all shown), Deselect All, individual boxes. Default selection = every CONFIRMED booking; cancelled rows are
  shown but cannot be selected.
* **Layout:** 1 / 2 / 4 / 6 / 8 per page or custom rows × columns (page count is computed; the last page holds only the
  remaining tickets, no blank slots, cut lines only around real tickets). "Arrangement" picks rows × columns (automatic = largest tickets).
* **Paper:** A4 / A5 / Letter / custom mm, portrait / landscape, margin, horizontal + vertical gap, ticket padding, cut lines,
  border, colour vs grayscale (ink saver), "never enlarge" scaling. Tickets are always scaled proportionally (never stretched).
* **Design:** *Original Luxury* (the existing canvas ticket, unchanged) or *Compact Print* (same look, taller card, bigger QR, adds Category).
* **Order:** College seating (Teachers → Female → Male, then physical seat order from the real seat layout), seat order,
  name A–Z, booking date oldest / newest.
* **Preview Tickets:** real pages with the real tickets, page navigation, per-page ticket list, zoom, fit, all-pages view,
  quick settings that update the preview immediately. **Download PDF** and **Print Now** live here; the four buttons on
  the settings page (Download All / Selected, Print All / Selected) open this preview first and only run after confirmation.
* **PDF:** one combined multi-page vector-framed PDF (tickets are 200-dpi JPEGs drawn by the same canvas code as the single-ticket
  download, QR codes are drawn as vector squares first; cut lines / borders are real PDF strokes). Dependency-free writer.
* **Print:** the same `<PageView>` pages are portalled to `<body>`, an `@page { size: <paper>; margin: 0 }` rule is injected
  only while printing (no browser header/footer), and `@media print` hides everything else. If the dialog is unavailable the UI says
  to download the PDF and print it from a PDF viewer. The app never claims that anything was physically printed.

## Server (admin only, read-only)
* `GET  /api/admin/tickets` — selection list.
* `POST /api/admin/tickets/print-data` — validates the selected Ticket IDs (format, duplicates, unknown, cancelled) and returns fresh
  ticket data + an `excluded` list with reasons. Both require the admin session cookie (401 otherwise); POST also needs same-origin.
  Neither writes to the database. The public `GET /api/bookings/:ref` is unchanged and does not expose category.
* Before generating a PDF / opening the print dialog the data is re-validated; if bookings changed meanwhile the preview is refreshed and
  the admin must confirm again.

## Schema change (the only one)
`bookings.passenger_type text null` (`'TEACHER' | 'STUDENT'`). There was no way to know who is a teacher, so admins can now set
**Passenger type** in *Manual reserve* / *Edit*. NULL (all existing rows) = student; Female / Male Student come from `gender`.
Apply with `npx drizzle-kit push` (additive, nullable, no data is touched).

## Tests
* `npx tsx tests/print/layout.test.ts` — page maths (45 tickets × 1/2/4/6/8, 10 × 4, 1 × 1, custom), ordering, PDF structure.
* `PW_DIR=<dir with playwright-core jsqr jpeg-js> BASE=… ADMIN_USER=… ADMIN_PASS=… node tests/e2e/print-studio.mjs` — full browser run
  (selection, Tests A–G, print view in Chromium's print engine, mobile). QR codes in the exported PDFs are decoded and compared with the database.
