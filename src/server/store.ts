import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { randomInt } from "node:crypto";
import { db } from "@/db";
import { bookingCodes, bookings, busConfig } from "@/db/schema";
import { buildLayout, DEFAULT_CONFIG, type BusConfig, type Gender } from "@/lib/layout";
import { categoryOf, EXCLUDE_MESSAGE, type ExcludedReason, type ExcludedTicket, type PrintListRow, type PrintTicket } from "@/lib/print/model";
import { normalizeTicketId } from "@/lib/ticketId";
import { ROUTE_STOPS } from "@/lib/stops";
import type { SeatsPayload, TicketData } from "@/lib/types";
import type { AdminBookingInput } from "@/lib/validation";
import { ApiError, pgErrorCode } from "./http";
import { codeHint, generateCode, hashCode, maskCode, normalizeCode } from "./security";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;

const TRIP_NAME = "Kuakata Tour 2026";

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

/**
 * Public ticket lookup by the unguessable Ticket ID. Selects only the columns a ticket shows (no internal id or
 * booking-code link) and returns a purpose-built object, never a raw database row.
 */
export async function getTicket(reference: string): Promise<TicketData> {
  const rows = await db
    .select({
      reference: bookings.reference,
      passengerName: bookings.passengerName,
      phone: bookings.phone,
      gender: bookings.gender,
      seatLabel: bookings.seatLabel,
      status: bookings.bookingStatus,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .where(eq(bookings.reference, reference))
    .limit(1);
  const t = rows[0];
  if (!t) throw new ApiError(404, "not_found", "We could not find a ticket with that Ticket ID.");
  const config = await getConfig();
  const seat = buildLayout(config).seats.find((x) => x.label === t.seatLabel);
  return {
    reference: t.reference,
    tripName: TRIP_NAME,
    busName: config.busName,
    busNumber: config.busNumber,
    busType: config.busType,
    passengerName: t.passengerName,
    passengerPhone: t.phone ?? null,
    passengerGender: t.gender === "female" ? "female" : "male",
    seatLabel: t.seatLabel,
    seatDescription: seat?.description ?? "",
    from: ROUTE_STOPS[0].name,
    to: ROUTE_STOPS[ROUTE_STOPS.length - 1].name,
    departureDate: config.departureDate ?? null,
    departureDetails: config.departure,
    status: t.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED",
    bookedAt: t.createdAt.toISOString(),
  };
}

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
  // Share-lock the config row for the rest of the transaction: an admin changing a seat's availability takes the
  // matching FOR UPDATE lock, so "mark unavailable" and "book this seat" can never interleave and both succeed.
  await x.execute(sql`select 1 from bus_config where id = 1 for share`);
  config = await getConfig(x);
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
          passengerType: input.passengerType ?? null,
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
          .set({
            passengerName: d.passengerName,
            gender: d.gender,
            phone: d.phone,
            ...(d.passengerType ? { passengerType: d.passengerType } : {}),
          })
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
      passengerType: bookings.passengerType,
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
    seatStatuses: seatStatusMap(pub.config, pub.bookedSeats),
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

/* --------------------------- seat availability --------------------------- */

export type SeatStatus = "AVAILABLE" | "BOOKED" | "UNAVAILABLE";

/** Status of every seat, derived from live data (bus layout, `bus_config.blockedSeats`, CONFIRMED bookings). */
export function seatStatusMap(config: BusConfig, bookedLabels: Iterable<string>): Record<string, SeatStatus> {
  const booked = new Set(bookedLabels);
  const blocked = new Set(config.blockedSeats);
  const out: Record<string, SeatStatus> = {};
  for (const seat of buildLayout(config).seats)
    out[seat.label] = booked.has(seat.label) ? "BOOKED" : blocked.has(seat.label) ? "UNAVAILABLE" : "AVAILABLE";
  return out;
}

/**
 * Admin: mark one seat UNAVAILABLE (persisted in `bus_config.blockedSeats`, the field the whole app already reads) or
 * AVAILABLE again. Runs in one transaction holding the config row lock, so it serialises with bookings and layout
 * saves. A BOOKED seat is never touched. The change is idempotent and the stored list never contains duplicates.
 */
export async function setSeatAvailability(label: string, status: "AVAILABLE" | "UNAVAILABLE") {
  return db.transaction(async (tx) => {
    await getConfig(tx);
    await tx.execute(sql`select 1 from bus_config where id = 1 for update`);
    const config = await getConfig(tx);
    if (!buildLayout(config).seats.some((s) => s.label === label))
      throw new ApiError(400, "invalid_seat", "That seat does not exist on this bus.");
    const hit = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.seatLabel, label), confirmed()))
      .limit(1);
    if (hit.length)
      throw new ApiError(
        409,
        "seat_booked",
        `Seat ${label} is booked. Cancel or move the booking first; a booked seat cannot be marked ${status === "UNAVAILABLE" ? "unavailable" : "available"}.`,
      );
    const current = new Set(config.blockedSeats);
    const wasBlocked = current.has(label);
    if (status === "UNAVAILABLE") current.add(label);
    else current.delete(label);
    const changed = wasBlocked !== current.has(label);
    if (changed) {
      const valid = new Set(buildLayout(config).seats.map((s) => s.label));
      const blockedSeats = [...current].filter((l) => valid.has(l)).sort();
      await tx
        .update(busConfig)
        .set({ config: { ...config, blockedSeats }, updatedAt: new Date() })
        .where(eq(busConfig.id, 1));
    }
    return { changed, seat: label, status };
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

/* ------------------------- advanced ticket printing ------------------------- */
/* Everything below is READ-ONLY: it never inserts, updates or deletes a booking. */

const MAX_LIST = 2000;

/** Light list for the ticket-selection table: every booking (confirmed and cancelled) with its physical seat order. */
export async function printList(): Promise<{ rows: PrintListRow[]; counts: { confirmed: number; cancelled: number } }> {
  const config = await getConfig();
  const order = new Map(buildLayout(config).seats.map((s, i) => [s.label, i]));
  const rows = await db
    .select({
      reference: bookings.reference,
      passengerName: bookings.passengerName,
      phone: bookings.phone,
      gender: bookings.gender,
      seatLabel: bookings.seatLabel,
      status: bookings.bookingStatus,
      passengerType: bookings.passengerType,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .orderBy(asc(bookings.id))
    .limit(MAX_LIST);
  const out: PrintListRow[] = rows.map((b) => ({
    reference: b.reference,
    passengerName: b.passengerName,
    passengerPhone: b.phone ?? null,
    gender: b.gender === "female" ? "female" : "male",
    seatLabel: b.seatLabel,
    seatOrder: order.get(b.seatLabel) ?? 9999,
    status: b.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED",
    category: categoryOf(b.gender, b.passengerType),
    bookedAt: b.createdAt.toISOString(),
  }));
  return {
    rows: out,
    counts: {
      confirmed: out.filter((r) => r.status === "CONFIRMED").length,
      cancelled: out.filter((r) => r.status === "CANCELLED").length,
    },
  };
}

/**
 * Fresh, validated ticket data for the selected Ticket IDs, using one query for all bookings and one for the coach
 * configuration. Invalid, unknown, duplicate and cancelled IDs are NOT printed; each one is reported with a reason.
 */
export async function printTickets(refs: string[]): Promise<{ tickets: PrintTicket[]; excluded: ExcludedTicket[] }> {
  const excluded: ExcludedTicket[] = [];
  const skip = (reference: string, reason: ExcludedReason) =>
    excluded.push({ reference, reason, message: EXCLUDE_MESSAGE[reason] });

  const wanted: string[] = [];
  const seen = new Set<string>();
  for (const raw of refs) {
    const id = normalizeTicketId(raw);
    if (!id) {
      skip(typeof raw === "string" ? raw.slice(0, 40) : "?", "invalid_id");
    } else if (seen.has(id)) {
      skip(id, "duplicate");
    } else {
      seen.add(id);
      wanted.push(id);
    }
  }
  if (!wanted.length) return { tickets: [], excluded };

  const config = await getConfig();
  const seatInfo = new Map(buildLayout(config).seats.map((s, i) => [s.label, { order: i, description: s.description }]));
  const rows = await db
    .select({
      reference: bookings.reference,
      passengerName: bookings.passengerName,
      phone: bookings.phone,
      gender: bookings.gender,
      seatLabel: bookings.seatLabel,
      status: bookings.bookingStatus,
      passengerType: bookings.passengerType,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .where(inArray(bookings.reference, wanted));
  const byRef = new Map(rows.map((r) => [r.reference, r]));

  const tickets: PrintTicket[] = [];
  for (const id of wanted) {
    const b = byRef.get(id);
    if (!b) {
      skip(id, "not_found");
      continue;
    }
    if (b.status !== "CONFIRMED") {
      skip(id, "cancelled");
      continue;
    }
    const seat = seatInfo.get(b.seatLabel);
    tickets.push({
      reference: b.reference,
      tripName: TRIP_NAME,
      busName: config.busName,
      busNumber: config.busNumber,
      busType: config.busType,
      passengerName: b.passengerName,
      passengerPhone: b.phone ?? null,
      passengerGender: b.gender === "female" ? "female" : "male",
      seatLabel: b.seatLabel,
      seatDescription: seat?.description ?? "",
      from: ROUTE_STOPS[0].name,
      to: ROUTE_STOPS[ROUTE_STOPS.length - 1].name,
      departureDate: config.departureDate ?? null,
      departureDetails: config.departure,
      status: "CONFIRMED",
      bookedAt: b.createdAt.toISOString(),
      category: categoryOf(b.gender, b.passengerType),
      seatOrder: seat?.order ?? 9999,
    });
  }
  return { tickets, excluded };
}
