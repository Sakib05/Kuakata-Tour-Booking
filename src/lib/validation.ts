import { z } from "zod";
import { PASSENGER_SEATS, buildLayout } from "@/lib/layout";

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

const passengerFields = {
  seatLabel: z.string().trim().toUpperCase().regex(/^[A-Z][0-9]{1,2}$/, "Invalid seat number"),
  passengerName: z
    .string()
    .transform(clean)
    .pipe(
      z
        .string()
        .min(2, "Name is too short")
        .max(80, "Name is too long")
        .regex(/^[\p{L}\p{M}][\p{L}\p{M}\s.'-]*$/u, "Name contains invalid characters"),
    ),
  gender: z.enum(["male", "female"], { message: "Select passenger gender" }),
  phone: z
    .string()
    .optional()
    .transform((s) => (s ? s.trim() : ""))
    .pipe(z.string().regex(/^(\+?[0-9][0-9\s-]{6,17})?$/, "Enter a valid phone number"))
    .transform((s) => (s === "" ? null : s)),
};

/** Passenger booking: seat + passenger details + the one-time booking code issued by the administrator. */
export const bookingInputSchema = z.object({
  ...passengerFields,
  bookingCode: z
    .string({ message: "Enter your booking code" })
    .trim()
    .min(1, "Enter your booking code")
    .max(40, "That booking code is not valid"),
});

/** Administrator manual reservation (no code involved). */
export const adminBookingInputSchema = z.object(passengerFields);

export type BookingInput = z.infer<typeof bookingInputSchema>;
export type AdminBookingInput = z.infer<typeof adminBookingInputSchema>;

/** YYYY-MM-DD that is also a real calendar date (rejects 2026-02-31). */
export function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * Homepage "Retrieve Your Ticket". The ONLY accepted credential is the Ticket ID printed on the ticket (KT26-XXXXXX, six random
 * characters drawn with crypto.randomInt from a 32-character alphabet, i.e. about 1.07 billion combinations - never sequential).
 * Passenger names, phone numbers and booking codes are deliberately not accepted.
 */
export const TICKET_ID_RE = /^KT26-[A-HJ-NP-Z2-9]{6}$/;

/** Canonical Ticket ID of whatever was typed (case, spaces and a missing hyphen are forgiven), or null when it can never be valid. */
export function normalizeTicketId(input: string): string | null {
  const c = input.replace(/[\s-]+/g, "").toUpperCase();
  const id = /^KT26[A-Z0-9]{6}$/.test(c) ? `KT26-${c.slice(4)}` : null;
  return id && TICKET_ID_RE.test(id) ? id : null;
}

export const ticketLookupSchema = z.object({
  ticketId: z
    .string({ message: "Enter your Ticket ID" })
    .trim()
    .min(1, "Enter your Ticket ID")
    .max(24, "That Ticket ID is not valid")
    .transform((s, ctx) => {
      const id = normalizeTicketId(s);
      if (!id) ctx.addIssue({ code: "custom", message: "That Ticket ID is not valid. It looks like KT26-AB12CD." });
      return id ?? "";
    }),
});
export type TicketLookupInput = z.infer<typeof ticketLookupSchema>;

export const configSchema = z
  .object({
    busName: z.string().trim().min(1).max(60),
    busNumber: z.string().trim().min(1).max(40),
    busType: z.string().trim().min(1).max(60),
    departure: z.string().trim().min(1).max(120),
    departureDate: z
      .string()
      .trim()
      .optional()
      .transform((s) => (s ? s : undefined))
      .pipe(z.string().refine(isRealDate, "Enter a valid travel date").optional()),
    rows: z.number().int().min(1).max(20),
    leftSeats: z.number().int().min(0).max(3),
    rightSeats: z.number().int().min(0).max(3),
    backRowSeats: z.number().int().min(0).max(7),
    allowMultiple: z.boolean(),
    blockedSeats: z.array(z.string().max(12)).max(200),
  })
  .refine((c) => c.leftSeats + c.rightSeats >= 1, {
    message: "At least one seat per row is required",
    path: ["leftSeats"],
  })
  .refine((c) => c.backRowSeats <= c.leftSeats + c.rightSeats + 1, {
    message: "Back row can have at most (left + right + 1) seats",
    path: ["backRowSeats"],
  })
  // The coach must always carry exactly 45 passenger seats (driver excluded).
  // 3D bus, 2D seat map and booking form are all built from this one layout.
  .refine((c) => buildLayout({ ...(c as Parameters<typeof buildLayout>[0]) }).seats.length === PASSENGER_SEATS, {
    message: `This layout must contain exactly ${PASSENGER_SEATS} passenger seats`,
    path: ["rows"],
  });
