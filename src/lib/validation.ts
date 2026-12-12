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

/** Homepage ticket search: departure point, destination and travel date. */
export const tripSearchSchema = z
  .object({
    from: z.string().trim().min(1, "Select a departure point"),
    to: z.string().trim().min(1, "Select a destination"),
    date: z
      .string()
      .trim()
      .min(1, "Select a travel date")
      .refine(isRealDate, "Enter a valid travel date"),
  })
  .refine((v) => v.from !== v.to, { message: "Departure and destination must be different", path: ["to"] });

export type TripSearchInput = z.infer<typeof tripSearchSchema>;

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
