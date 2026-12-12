import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { db } from "@/db";
import { bookingCodes, bookings, busConfig } from "@/db/schema";
import { buildLayout, DEFAULT_CONFIG, type BusConfig, type Gender } from "@/lib/layout";
import { ROUTE_STOPS } from "@/lib/stops";
import type { SeatsPayload, TicketData } from "@/lib/types";
import { phoneKey, type AdminBookingInput, type TicketLookupInput } from "@/lib/validation";
import { ApiError, pgErrorCode } from "./http";
import { codeHint, generateCode, hashCode, maskCode, normalizeCode } from "./security";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;

export type BookingRow = typeof bookings.$inferSelect;

/* --------------------------------- config --------------------------------- */

export async function getConfig(x: Exec = db): Promise<BusConfig> {
  const rows = await x.select().from(busConfig).where(eq(busConfig.id, 1)).limit(1);
  if (rows[0]) return rows[0].config;
  await x.insert(busConfig).values({ id: 1, config: DEFAULT_CONFIG }).onConflictDoNothing();
  return DEFAULT_CONFIG;
}

const confirmed = () => eq(bookings.bookingStatus, "CONFIRMED");

export async function activeBookings(x: Exec = db) {
  return x.select().from(bookings).where(confirmed()).orderBy(asc(bookings.id));
}

/* ------------------------------ public queries ----------------------------- */

export async function publicSeats(): Promise<SeatsPayload> {
  const config = await getConfig();
  const { seats } = buildLayout(config);
  const valid = new Set(seats.map((s) => s.label));
  const blocked = new Set(config.blockedSeats.filter((l) => valid.has(l)));
  const live = (await activeBookings()).filter((b) => valid.has(b.seatLabel));
  const genders: Record<string, Gender> = {};
  for (const b of live) genders[b.seatLabel] = b.gender as Gender;
  const total = seats.length - blocked.size;
  return {
    config,
    bookedSeats: live.map((b) => b.seatLabel),
    genders,
    stats: { total, booked: live.length, available: Math.max(0, total - live.length), blocked: blocked.size },
  };
}

/* --------------------------------- tickets --------------------------------- */

const SHOWN_STOPS = { from: ROUTE_STOPS[0]?.name ?? "Satkhira", to: ROUTE_STOPS[ROUTE_STOPS.length - 1]?.name ?? "Kuakata" };

/** Builds the printable ticket of already-loaded booking rows (one query for the masked booking codes, one for the config). */
export async function ticketsFromRows(rows: BookingRow[]): Promise<TicketData[]> {
  if (!rows.length) return [];
  const config = await getConfig();
  const seats = buildLayout(config).seats;
  const ids = rows.map((r) => r.bookingCodeId).filter((x): x is number => x !== null);
  const hints = new Map<number, string>();
  if (ids.length) {
    const hs = await db.select({ id: bookingCodes.id, hint: bookingCodes.codeHint }).from(bookingCodes).where(inArray(bookingCodes.id, ids));
    for (const h of hs) hints.set(h.id, h.hint);
  }
  return rows.map((t) => ({
    reference: t.reference,
    bookingCode: t.bookingCodeId !== null && hints.has(t.bookingCodeId) ? maskCode(hints.get(t.bookingCodeId)!) : null,
    seatLabel: t.seatLabel,
    seatDescription: seats.find((s) => s.label === t.seatLabel)?.description ?? "",
    passengerName: t.passengerName,
    phone: t.phone,
    gender: t.gender as Gender,
    status: t.bookingStatus,
    bookedAt: t.createdAt.toISOString(),
    busName: config.busName,
    busNumber: config.busNumber,
    busType: config.busType,
    departure: config.departure,
    departureDate: config.departureDate ?? null,
    from: SHOWN_STOPS.from,
    to: SHOWN_STOPS.to,
  }));
}

export async function getTicket(reference: string): Promise<TicketData> {
  const rows = await db.select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  if (!rows[0]) throw new ApiError(404, "not_found", "Ticket not found.");
  return (await ticketsFromRows(rows))[0];
}

const normName = (s: string) => s.replace(/\s+/g, " ").trim().normalize("NFC").toLowerCase();
const REF_RE = /^KT26-?([A-HJ-NP-Z2-9]{6})$/;

/**
 * Existing-booking retrieval for the homepage. Every query is parameterised and returns only rows that satisfy the
 * COMPLETE verification of the chosen method, so a caller can never learn anything about other passengers:
 *  - code:  exact ticket ID (bookings.reference) or exact booking code (HMAC lookup in booking_codes)
 *  - phone: phone's last 10 digits AND exact (case / spacing-insensitive) passenger name
 *  - name:  exact passenger name AND (phone's last 10 digits OR seat number) of the same booking
 * Returns an empty list when nothing matches - the caller must not reveal which detail was wrong.
 */
export async function findTickets(q: TicketLookupInput): Promise<TicketData[]> {
  let rows: BookingRow[] = [];
  if (q.method === "code") {
    const raw = q.code.replace(/\s+/g, "").toUpperCase();
    const ref = REF_RE.exec(raw);
    if (ref) {
      rows = await db.select().from(bookings).where(eq(bookings.reference, `KT26-${ref[1]}`)).limit(1);
    } else {
      const code = normalizeCode(raw);
      if (!code) throw new ApiError(400, "validation", "Enter a ticket ID such as KT26-AB12CD or a booking code such as KUAKATA-AB12CD.");
      rows = (
        await db
          .select({ b: bookings })
          .from(bookingCodes)
          .innerJoin(bookings, eq(bookings.id, bookingCodes.bookingId))
          .where(eq(bookingCodes.codeHash, hashCode(code)))
          .limit(1)
      ).map((r) => r.b);
    }
  } else if (q.method === "phone") {
    const key = phoneKey(q.phone)!;
    const cands = await db.select().from(bookings).where(phoneMatches(key)).orderBy(asc(bookings.id)).limit(50);
    rows = cands.filter((r) => normName(r.passengerName) === normName(q.name));
  } else {
    const v = q.verify.replace(/\s+/g, "");
    const seat = /^[A-Za-z][0-9]{1,2}$/.test(v) ? v.toUpperCase() : null;
    const key = seat ? null : phoneKey(v);
    if (!seat && !key) throw new ApiError(400, "validation", "Enter the phone number or the seat number (for example A3) of the booking.");
    const cands = await db
      .select()
      .from(bookings)
      .where(seat ? eq(bookings.seatLabel, seat) : phoneMatches(key!))
      .orderBy(asc(bookings.id))
      .limit(50);
    rows = cands.filter((r) => normName(r.passengerName) === normName(q.name));
  }
  // confirmed tickets first, newest last; at most a handful are ever returned
  rows.sort((a, b) => Number(b.bookingStatus === "CONFIRMED") - Number(a.bookingStatus === "CONFIRMED") || a.id - b.id);
  return ticketsFromRows(rows.slice(0, 6));
}

/** Parameterised comparison of the last 10 digits of the stored phone number. */
const phoneMatches = (key: string) => sql`right(regexp_replace(coalesce(${bookings.phone}, ''), '[^0-9]', '', 'g'), 10) = ${key}`;

/* -------------------------------- bookings -------------------------------- */

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
async function newReference(x: Exec): Promise<string> {
  for (let n = 0; n < 10; n++) {
    let s = "";
    for (let i = 0; i < 6; i++) s += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
    const ref = `KT26-${s}`;
    const hit = await x.select({ id: bookings.id }).from(bookings).where(eq(bookings.reference, ref)).limit(1);
    if (!hit.length) return ref;
  }
  throw new ApiError(500, "server", "Could not allocate a booking reference.");
}

/** Throws unless the seat exists, is not blocked and has no CONFIRMED booking (ignoring `ignoreId`). */
async function assertSeatBookable(x: Exec, config: BusConfig, label: string, ignoreId?: number) {
  const seat = buildLayout(config).seats.find((s) => s.label === label);
  if (!seat) throw new ApiError(400, "invalid_seat", "That seat does not exist on this bus.");
  if (config.blockedSeats.includes(label))
    throw new ApiError(409, "seat_blocked", `Seat ${label} is not available for booking.`);
  const hit = await x
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.seatLabel, label), confirmed()))
    .limit(1);
  if (hit.length && hit[0].id !== ignoreId)
    throw new ApiError(409, "seat_taken", `Seat ${label} has just been reserved by someone else.`);
}

const seatTaken = (label: string) =>
  new ApiError(409, "seat_taken", `Seat ${label} has just been reserved by someone else.`);

interface PassengerData {
  seatLabel: string;
  passengerName: string;
  gender: Gender;
  phone: string | null;
}

/**
 * THE booking operation. Validating the code, claiming it and creating the booking happen in ONE transaction:
 *
 *  1. seat sanity checks (exists, not blocked, not booked)
 *  2. `UPDATE booking_codes SET status='USED' … WHERE code_hash=$1 AND status='UNUSED'` — a single conditional
 *     UPDATE. PostgreSQL row-locks the matching row, so when two requests race with the same code the second one
 *     waits, re-evaluates the WHERE clause after the first commits, matches 0 rows and is rejected.
 *  3. INSERT the booking. The partial unique index on (seat_label) WHERE CONFIRMED makes a double-booked seat
 *     impossible even under a race; a violation throws, which ROLLS BACK step 2 — the code stays UNUSED.
 *  4. link the code to the booking.
 */
export async function createBookingWithCode(input: PassengerData & { bookingCode: string }) {
  const code = normalizeCode(input.bookingCode);
  const bad = new ApiError(400, "invalid_code", "This booking code is not valid. Please check it and try again.");
  if (!code) throw bad;
  const codeHash = hashCode(code);

  try {
    return await db.transaction(async (tx) => {
      const config = await getConfig(tx);
      await assertSeatBookable(tx, config, input.seatLabel);

      const claimed = await tx
        .update(bookingCodes)
        .set({ status: "USED", usedAt: new Date() })
        .where(and(eq(bookingCodes.codeHash, codeHash), eq(bookingCodes.status, "UNUSED")))
        .returning({ id: bookingCodes.id });
      if (!claimed.length) {
        const cur = await tx
          .select({ status: bookingCodes.status })
          .from(bookingCodes)
          .where(eq(bookingCodes.codeHash, codeHash))
          .limit(1);
        if (!cur.length) throw bad;
        if (cur[0].status === "REVOKED")
          throw new ApiError(403, "code_revoked", "This booking code has been revoked. Please contact the organisers.");
        throw new ApiError(409, "code_used", "This booking code has already been used.");
      }
      const codeId = claimed[0].id;

      const [row] = await tx
        .insert(bookings)
        .values({
          reference: await newReference(tx),
          passengerName: input.passengerName,
          gender: input.gender,
          phone: input.phone,
          seatLabel: input.seatLabel,
          bookingCodeId: codeId,
        })
        .returning();
      await tx.update(bookingCodes).set({ bookingId: row.id }).where(eq(bookingCodes.id, codeId));
      return row;
    });
  } catch (e) {
    // Lost a race for the seat: the transaction (and therefore the code claim) has been rolled back.
    if (pgErrorCode(e) === "23505") throw seatTaken(input.seatLabel);
    throw e;
  }
}

/** Administrator reservation (no code). */
export async function createManualBooking(input: AdminBookingInput) {
  try {
    return await db.transaction(async (tx) => {
      const config = await getConfig(tx);
      await assertSeatBookable(tx, config, input.seatLabel);
      const [row] = await tx
        .insert(bookings)
        .values({
          reference: await newReference(tx),
          passengerName: input.passengerName,
          gender: input.gender,
          phone: input.phone,
          seatLabel: input.seatLabel,
        })
        .returning();
      return row;
    });
  } catch (e) {
    if (pgErrorCode(e) === "23505") throw seatTaken(input.seatLabel);
    throw e;
  }
}

export async function updateBooking(
  id: number,
  patch: { details?: Omit<AdminBookingInput, "seatLabel">; seatLabel?: string },
) {
  try {
    await db.transaction(async (tx) => {
      const rows = await tx.select().from(bookings).where(and(eq(bookings.id, id), confirmed())).limit(1);
      const row = rows[0];
      if (!row) throw new ApiError(404, "not_found", "Booking not found.");
      if (patch.seatLabel && patch.seatLabel !== row.seatLabel) {
        await assertSeatBookable(tx, await getConfig(tx), patch.seatLabel, id);
        await tx.update(bookings).set({ seatLabel: patch.seatLabel }).where(eq(bookings.id, id));
      }
      if (patch.details) {
        const d = patch.details;
        await tx
          .update(bookings)
          .set({ passengerName: d.passengerName, gender: d.gender, phone: d.phone })
          .where(eq(bookings.id, id));
      }
    });
  } catch (e) {
    if (pgErrorCode(e) === "23505") throw seatTaken(patch.seatLabel ?? "");
    throw e;
  }
}

/** Cancelling frees the seat (the 3D passenger disappears) but the booking code stays USED forever. */
export async function cancelBooking(id: number) {
  const r = await db
    .update(bookings)
    .set({ bookingStatus: "CANCELLED", cancelledAt: new Date() })
    .where(and(eq(bookings.id, id), confirmed()))
    .returning({ id: bookings.id });
  if (!r.length) throw new ApiError(404, "not_found", "Booking not found.");
}

export async function adminData() {
  const pub = await publicSeats();
  const rows = await db
    .select({
      id: bookings.id,
      reference: bookings.reference,
      seatLabel: bookings.seatLabel,
      passengerName: bookings.passengerName,
      gender: bookings.gender,
      phone: bookings.phone,
      createdAt: bookings.createdAt,
      codeHint: bookingCodes.codeHint,
    })
    .from(bookings)
    .leftJoin(bookingCodes, eq(bookingCodes.id, bookings.bookingCodeId))
    .where(confirmed())
    .orderBy(asc(bookings.id));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(bookings)
    .where(eq(bookings.bookingStatus, "CANCELLED"));
  return {
    config: pub.config,
    stats: { ...pub.stats, cancelled: n },
    bookings: rows.map((b) => ({
      ...b,
      gender: b.gender as Gender,
      createdAt: b.createdAt.toISOString(),
      code: b.codeHint ? maskCode(b.codeHint) : null,
    })),
  };
}

export async function exportRows() {
  const config = await getConfig();
  const order = new Map(buildLayout(config).seats.map((s, i) => [s.label, i]));
  const rows = await activeBookings();
  return rows.sort((a, b) => (order.get(a.seatLabel) ?? 999) - (order.get(b.seatLabel) ?? 999));
}

/* ----------------------------- layout settings ----------------------------- */

export async function saveConfig(next: BusConfig) {
  return db.transaction(async (tx) => {
    await getConfig(tx);
    await tx.execute(sql`select 1 from bus_config where id = 1 for update`);
    const prev = await getConfig(tx);
    const oldLayout = buildLayout(prev);
    const newLayout = buildLayout(next);
    const validNew = new Set(newLayout.seats.map((s) => s.label));
    const blocked = next.blockedSeats.filter((l) => validNew.has(l));
    const blockedSet = new Set(blocked);
    const labelToKey = new Map(oldLayout.seats.map((s) => [s.label, s.key]));
    const keyToLabel = new Map(newLayout.seats.map((s) => [s.key, s.label]));
    const changes: { id: number; to: string }[] = [];
    const conflicts: string[] = [];
    for (const b of await activeBookings(tx)) {
      const key = labelToKey.get(b.seatLabel);
      const target = key ? keyToLabel.get(key) : undefined;
      if (!target || blockedSet.has(target)) conflicts.push(`${b.passengerName} (seat ${b.seatLabel})`);
      else if (target !== b.seatLabel) changes.push({ id: b.id, to: target });
    }
    if (conflicts.length)
      throw new ApiError(
        409,
        "layout_conflict",
        `This layout would remove or block seats that are already booked: ${conflicts.slice(0, 6).join(", ")}${conflicts.length > 6 ? "…" : ""}. Move or cancel those bookings first.`,
      );
    // two-phase relabel so swapping labels can never trip the unique seat index
    for (const c of changes) await tx.update(bookings).set({ seatLabel: `~${c.id}` }).where(eq(bookings.id, c.id));
    for (const c of changes) await tx.update(bookings).set({ seatLabel: c.to }).where(eq(bookings.id, c.id));
    await tx
      .update(busConfig)
      .set({ config: { ...next, blockedSeats: blocked }, updatedAt: new Date() })
      .where(eq(busConfig.id, 1));
    return { remapped: changes.length };
  });
}

/* ------------------------------ booking codes ------------------------------ */

export type CodeStatus = "UNUSED" | "USED" | "REVOKED";
export const CODE_STATUSES: CodeStatus[] = ["UNUSED", "USED", "REVOKED"];
export const MAX_GENERATE = 500;

/** Generates `count` unique codes. The plaintext is returned ONCE here and never stored. */
export async function generateCodes(count: number, adminId: number): Promise<string[]> {
  const out: string[] = [];
  for (let attempt = 0; attempt < 6 && out.length < count; attempt++) {
    const need = count - out.length;
    const batch = new Map<string, string>(); // hash -> code (dedupes inside the batch)
    while (batch.size < need) {
      const c = generateCode();
      batch.set(hashCode(c), c);
    }
    const inserted = await db
      .insert(bookingCodes)
      .values([...batch].map(([h, c]) => ({ codeHash: h, codeHint: codeHint(c), createdBy: adminId })))
      .onConflictDoNothing({ target: bookingCodes.codeHash }) // collision with an existing code -> retry that one
      .returning({ codeHash: bookingCodes.codeHash });
    const ok = new Set(inserted.map((r) => r.codeHash));
    for (const [h, c] of batch) if (ok.has(h)) out.push(c);
  }
  if (out.length < count) throw new ApiError(500, "server", "Could not generate enough unique codes. Try again.");
  return out;
}

export async function listCodes(status?: CodeStatus) {
  const rows = await db
    .select({
      id: bookingCodes.id,
      hint: bookingCodes.codeHint,
      status: bookingCodes.status,
      createdAt: bookingCodes.createdAt,
      usedAt: bookingCodes.usedAt,
      revokedAt: bookingCodes.revokedAt,
      seat: bookings.seatLabel,
      bookingStatus: bookings.bookingStatus,
      reference: bookings.reference,
    })
    .from(bookingCodes)
    .leftJoin(bookings, eq(bookings.id, bookingCodes.bookingId))
    .where(status ? eq(bookingCodes.status, status) : undefined)
    .orderBy(desc(bookingCodes.createdAt), desc(bookingCodes.id))
    .limit(2000);
  const counts = await db
    .select({ status: bookingCodes.status, n: sql<number>`count(*)::int` })
    .from(bookingCodes)
    .groupBy(bookingCodes.status);
  const summary = { UNUSED: 0, USED: 0, REVOKED: 0 } as Record<CodeStatus, number>;
  for (const c of counts) summary[c.status as CodeStatus] = c.n;
  return {
    summary,
    codes: rows.map((r) => ({
      id: r.id,
      code: maskCode(r.hint),
      status: r.status as CodeStatus,
      createdAt: r.createdAt.toISOString(),
      usedAt: r.usedAt?.toISOString() ?? null,
      revokedAt: r.revokedAt?.toISOString() ?? null,
      seat: r.seat,
      seatReleased: r.bookingStatus === "CANCELLED",
      reference: r.reference,
    })),
  };
}

/** Only UNUSED codes can be revoked; the WHERE clause makes this safe against a concurrent booking. */
export async function revokeCode(id: number) {
  const r = await db
    .update(bookingCodes)
    .set({ status: "REVOKED", revokedAt: new Date() })
    .where(and(eq(bookingCodes.id, id), eq(bookingCodes.status, "UNUSED")))
    .returning({ id: bookingCodes.id });
  if (!r.length) throw new ApiError(409, "not_revocable", "Only unused codes can be revoked.");
}

export async function revokeCodes(ids: number[]) {
  if (!ids.length) return 0;
  const r = await db
    .update(bookingCodes)
    .set({ status: "REVOKED", revokedAt: new Date() })
    .where(and(inArray(bookingCodes.id, ids), eq(bookingCodes.status, "UNUSED")))
    .returning({ id: bookingCodes.id });
  return r.length;
}
