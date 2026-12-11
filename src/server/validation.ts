import { z } from "zod";
import { ACADEMIC_YEARS } from "@/lib/layout";

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export const bookingInputSchema = z.object({
  seatLabel: z.string().trim().min(1).max(12),
  studentName: z
    .string()
    .transform(clean)
    .pipe(
      z
        .string()
        .min(2, "Name is too short")
        .max(80, "Name is too long")
        .regex(/^[\p{L}\p{M}][\p{L}\p{M}\s.'-]*$/u, "Name contains invalid characters"),
    ),
  rollNumber: z
    .string()
    .transform((s) => s.replace(/\s+/g, "").toUpperCase())
    .pipe(
      z
        .string()
        .min(1, "Roll number is required")
        .max(20, "Roll number is too long")
        .regex(/^[A-Z0-9\-_/]+$/, "Roll number may only contain letters, digits, - _ /"),
    ),
  academicYear: z.enum(ACADEMIC_YEARS, { message: "Select a valid academic year" }),
  phone: z
    .string()
    .optional()
    .transform((s) => (s ? s.trim() : ""))
    .pipe(z.string().regex(/^(\+?[0-9][0-9\s-]{6,17})?$/, "Enter a valid phone number"))
    .transform((s) => (s === "" ? null : s)),
});

export type BookingInput = z.infer<typeof bookingInputSchema>;

export const configSchema = z
  .object({
    busName: z.string().trim().min(1).max(60),
    busNumber: z.string().trim().min(1).max(40),
    busType: z.string().trim().min(1).max(60),
    departure: z.string().trim().min(1).max(120),
    rows: z.number().int().min(1).max(20),
    leftSeats: z.number().int().min(0).max(3),
    rightSeats: z.number().int().min(0).max(3),
    backRowSeats: z.number().int().min(0).max(7),
    numbering: z.enum(["row-letter", "sequential"]),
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
  });
