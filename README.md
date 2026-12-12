# Kuakata Tour Booking — V4

Interactive 3D bus seat booking (Next.js 16 · React Three Fiber · PostgreSQL/Drizzle).
V4 adds a first-person 360° look-around camera and an admin-generated one-time booking-code system. See `CHANGES.md`.

## 1. Install
```bash
npm install
cp .env.example .env        # then edit .env
```
`.env`:
* `DATABASE_URL` — your PostgreSQL connection string.
* `CODE_HASH_SECRET` — **required in production.** `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
  Keep it secret and never change it afterwards (it would invalidate all unused codes).

## 2. Database
Create an empty PostgreSQL database, set the same URL in `.env` **and** in `drizzle.config.json`, then:
```bash
npm run db:push             # creates all tables
npm run db:seed-demo        # optional: 12 demo passengers so the bus is not empty
```

## 3. Create the first administrator (there is no default account)
```bash
npm run admin:create        # prompts for username and password (min. 12 chars, not echoed)
# or non-interactively:
ADMIN_USERNAME=organiser ADMIN_PASSWORD='a long passphrase' npm run admin:create
```
Running it again for an existing username resets that admin's password and signs it out everywhere.

## 4. Run
```bash
npm run dev                 # development
npm run build && npm start  # production
```
* Passengers: `/#/book`
* Admin: `/#/admin` → **Booking Codes** tab → choose a number → *Generate codes* → copy / download them and hand one to each passenger.
  Codes are shown in full only once; afterwards the table shows `KUAKATA-••••92`.

## Using the camera
Open a seat → **Experience This Seat** → drag (finger or mouse) to look around. Pinch / scroll zooms, arrow keys look, Prev / Next change seat,
Camera View menu turns your head to Front / Left window / Right window / Look back.

## Tests
```bash
BASE=http://localhost:3000 ADMIN_USER=… ADMIN_PASS=… bash tests/api.sh      # code API smoke test
# browser tests need: npm i -D playwright && npx playwright install chromium   (see tests/e2e/*.mjs, they expect http://localhost:3100)
```

## Notes
* Production behind HTTPS: the admin cookie gets the `Secure` flag automatically (via `x-forwarded-proto`). Behind a proxy, forward `X-Forwarded-For` for rate limiting.
* The rate limiters are in-memory (per server instance).
* Backup of the original project: `public/Kuakata-Tour-Booking-Original-Backup-8213ac4.zip` (git: commit `8213ac4`).
  To integrate into the original repo: `git checkout -b v4-codes-and-look-around`, unzip this project over the working tree, review `git diff`, commit.

## V7 notes
See `CHANGES_V7.md`. Horns are automatic (no horn button). Simulation test: `npx tsx tests/sim/speed-and-horns.ts`.

## V9 notes

See `CHANGES_V9.md`. Homepage = ticket retrieval (see V10). Tests: `npx tsx tests/sim/congestion.ts`, `tests/e2e/v10-tickets.mjs`.

## V10 notes

See `CHANGES_V10.md`. The homepage is "Retrieve Your Ticket": one field, **Ticket ID only** (`POST /api/tickets/lookup { "ticketId": "KT26-XXXXXX" }`).
