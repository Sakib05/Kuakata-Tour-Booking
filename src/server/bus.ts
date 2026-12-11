import { randomInt } from "crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, busConfig, type BookingRow } from "@/db/schema";
import { buildLayout, DEFAULT_CONFIG, type BusConfig, type Numbering } from "@/lib/layout";
import type { BookingInput } from "./validation";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;

export class BookingError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const LOCK_KEY = 7342026;
const lock = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

export async function getConfig(exec: Exec = db): Promise<BusConfig> {
  await exec.insert(busConfig).values({ id: 1 }).onConflictDoNothing();
  const [row] = await exec.select().from(busConfig).where(eq(busConfig.id, 1)).limit(1);
  if (!row) return DEFAULT_CONFIG;
  return {
    busName: row.busName,
    busNumber: row.busNumber,
    busType: row.busType,
    departure: row.departure,
    rows: row.rows,
    leftSeats: row.leftSeats,
    rightSeats: row.rightSeats,
    backRowSeats: row.backRowSeats,
    numbering: (row.numbering === "sequential" ? "sequential" : "row-letter") as Numbering,
    allowMultiple: row.allowMultiple,
    blockedSeats: row.blockedSeats ? row.blockedSeats.split(",").filter(Boolean) : [],
  };
}

export async function getActiveBookings(exec: Exec = db): Promise<BookingRow[]> {
  return exec.select().from(bookings).where(eq(bookings.status, "confirmed")).orderBy(asc(bookings.id));
}

export interface PublicSeatsPayload {
  config: BusConfig;
  bookedSeats: string[];
  stats: { total: number; booked: number; available: number; blocked: number };
}

/** Public payload: never includes any student information. */
export async function getPublicSeats(): Promise<PublicSeatsPayload> {
  const config = await getConfig();
  const active = await getActiveBookings();
  const { seats } = buildLayout(config);
  const valid = new Set(seats.map((s) => s.label));
  const blocked = new Set(config.blockedSeats.filter((l) => valid.has(l)));
  const bookedSeats = active.map((b) => b.seatLabel).filter((l) => valid.has(l));
  const booked = bookedSeats.length;
  const total = seats.length - blocked.size;
  return {
    config,
    bookedSeats,
    stats: { total, booked, available: Math.max(0, total - booked), blocked: blocked.size },
  };
}

function newReference(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += alphabet[randomInt(alphabet.length)];
  return `KT26-${s}`;
}

async function assertSeatBookable(tx: Tx, cfg: BusConfig, label: string, ignoreId?: number) {
  const { seats } = buildLayout(cfg);
  const seat = seats.find((s) => s.label === label);
  if (!seat) throw new BookingError(400, "invalid_seat", "That seat does not exist on this bus.");
  if (cfg.blockedSeats.includes(label))
    throw new BookingError(409, "seat_blocked", `Seat ${label} is not available for booking.`);
  const taken = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.seatLabel, label), eq(bookings.status, "confirmed")));
  if (taken.some((t) => t.id !== ignoreId))
    throw new BookingError(409, "seat_taken", `Seat ${label} has just been reserved by someone else.`);
}

export async function reserveSeat(input: BookingInput): Promise<BookingRow> {
  try {
    return await db.transaction(async (tx) => {
      await lock(tx);
      const cfg = await getConfig(tx);
      await assertSeatBookable(tx, cfg, input.seatLabel);

      if (!cfg.allowMultiple) {
        const mine = await tx
          .select({ id: bookings.id, seat: bookings.seatLabel })
          .from(bookings)
          .where(and(eq(bookings.rollNumber, input.rollNumber), eq(bookings.status, "confirmed")));
        if (mine.length > 0)
          throw new BookingError(
            409,
            "duplicate_student",
            `Roll ${input.rollNumber} already holds seat ${mine[0].seat}. Only one seat per student is allowed.`,
          );
      }

      let reference = newReference();
      for (let i = 0; i < 10; i++) {
        const clash = await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.reference, reference));
        if (clash.length === 0) break;
        reference = newReference();
      }

      const [row] = await tx
        .insert(bookings)
        .values({
          reference,
          seatLabel: input.seatLabel,
          studentName: input.studentName,
          rollNumber: input.rollNumber,
          academicYear: input.academicYear,
          phone: input.phone,
        })
        .returning();
      return row;
    });
  } catch (e) {
    if (isUniqueViolation(e))
      throw new BookingError(409, "seat_taken", `Seat ${input.seatLabel} has just been reserved by someone else.`);
    throw e;
  }
}

export async function moveBooking(id: number, newLabel: string): Promise<BookingRow> {
  try {
    return await db.transaction(async (tx) => {
      await lock(tx);
      const cfg = await getConfig(tx);
      const [b] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, id), eq(bookings.status, "confirmed")));
      if (!b) throw new BookingError(404, "not_found", "Booking not found.");
      if (b.seatLabel === newLabel) return b;
      await assertSeatBookable(tx, cfg, newLabel, id);
      const [row] = await tx.update(bookings).set({ seatLabel: newLabel }).where(eq(bookings.id, id)).returning();
      return row;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new BookingError(409, "seat_taken", `Seat ${newLabel} is already reserved.`);
    throw e;
  }
}

export async function cancelBooking(id: number): Promise<void> {
  await db.transaction(async (tx) => {
    await lock(tx);
    const res = await tx
      .update(bookings)
      .set({ status: "cancelled", cancelledAt: new Date() })
      .where(and(eq(bookings.id, id), eq(bookings.status, "confirmed")))
      .returning({ id: bookings.id });
    if (res.length === 0) throw new BookingError(404, "not_found", "Booking not found.");
  });
}

export async function updateBookingDetails(
  id: number,
  d: { studentName: string; rollNumber: string; academicYear: string; phone: string | null },
): Promise<BookingRow> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const cfg = await getConfig(tx);
    if (!cfg.allowMultiple) {
      const clash = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.rollNumber, d.rollNumber), eq(bookings.status, "confirmed")));
      if (clash.some((c) => c.id !== id))
        throw new BookingError(409, "duplicate_student", "Another booking already uses this roll number.");
    }
    const [row] = await tx
      .update(bookings)
      .set(d)
      .where(and(eq(bookings.id, id), eq(bookings.status, "confirmed")))
      .returning();
    if (!row) throw new BookingError(404, "not_found", "Booking not found.");
    return row;
  });
}

export async function getTicket(reference: string) {
  const [b] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.reference, reference.toUpperCase()))
    .limit(1);
  if (!b) return null;
  const config = await getConfig();
  return { booking: b, config };
}

/**
 * Save new bus configuration. Existing bookings are re-mapped by their physical
 * seat position (not label), so changing numbering style keeps every student in
 * the same physical seat. Fails if any booking would end up without a valid seat.
 */
export async function saveConfig(next: BusConfig): Promise<{ remapped: number }> {
  return db.transaction(async (tx) => {
    await lock(tx);
    const old = await getConfig(tx);
    const oldLayout = buildLayout(old);
    const newLayout = buildLayout(next);
    const validNew = new Set(newLayout.seats.map((s) => s.label));
    const blocked = next.blockedSeats.filter((l) => validNew.has(l));
    const blockedSet = new Set(blocked);

    const labelToKey = new Map(oldLayout.seats.map((s) => [s.label, s.key]));
    const keyToLabel = new Map(newLayout.seats.map((s) => [s.key, s.label]));

    const active = await getActiveBookings(tx);
    const changes: { id: number; to: string }[] = [];
    const conflicts: string[] = [];
    for (const b of active) {
      const key = labelToKey.get(b.seatLabel);
      const target = key ? keyToLabel.get(key) : undefined;
      if (!target || blockedSet.has(target)) conflicts.push(`${b.studentName} (seat ${b.seatLabel})`);
      else if (target !== b.seatLabel) changes.push({ id: b.id, to: target });
    }
    if (conflicts.length)
      throw new BookingError(
        409,
        "layout_conflict",
        `This layout would remove or block seats that are already booked: ${conflicts.slice(0, 6).join(", ")}${conflicts.length > 6 ? "…" : ""}. Move or cancel those bookings first.`,
      );

    // Two-phase relabel avoids transient unique-index collisions.
    for (const c of changes)
      await tx.update(bookings).set({ seatLabel: `tmp:${c.id}` }).where(eq(bookings.id, c.id));
    for (const c of changes) await tx.update(bookings).set({ seatLabel: c.to }).where(eq(bookings.id, c.id));

    await tx
      .update(busConfig)
      .set({
        busName: next.busName,
        busNumber: next.busNumber,
        busType: next.busType,
        departure: next.departure,
        rows: next.rows,
        leftSeats: next.leftSeats,
        rightSeats: next.rightSeats,
        backRowSeats: next.backRowSeats,
        numbering: next.numbering,
        allowMultiple: next.allowMultiple,
        blockedSeats: blocked.join(","),
        updatedAt: new Date(),
      })
      .where(eq(busConfig.id, 1));
    return { remapped: changes.length };
  });
}
