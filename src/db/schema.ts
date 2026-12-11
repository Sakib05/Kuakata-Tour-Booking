import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Single-row table (id = 1) holding the configurable bus + seat layout.
 */
export const busConfig = pgTable("bus_config", {
  id: integer("id").primaryKey(),
  busName: text("bus_name").notNull().default("Kuakata Express"),
  busNumber: text("bus_number").notNull().default("To be announced"),
  busType: text("bus_type").notNull().default("AC Luxury Coach"),
  departure: text("departure").notNull().default("To be announced"),
  rows: integer("rows").notNull().default(10),
  leftSeats: integer("left_seats").notNull().default(2),
  rightSeats: integer("right_seats").notNull().default(2),
  backRowSeats: integer("back_row_seats").notNull().default(0),
  numbering: text("numbering").notNull().default("row-letter"),
  allowMultiple: boolean("allow_multiple").notNull().default(false),
  blockedSeats: text("blocked_seats").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bookings = pgTable(
  "bookings",
  {
    id: serial("id").primaryKey(),
    reference: text("reference").notNull(),
    seatLabel: text("seat_label").notNull(),
    studentName: text("student_name").notNull(),
    rollNumber: text("roll_number").notNull(),
    academicYear: text("academic_year").notNull(),
    phone: text("phone"),
    status: text("status").notNull().default("confirmed"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("bookings_reference_uq").on(t.reference),
    // Database-level guarantee: a seat can have only ONE active booking.
    uniqueIndex("bookings_active_seat_uq")
      .on(t.seatLabel)
      .where(sql`${t.status} = 'confirmed'`),
    index("bookings_roll_idx").on(t.rollNumber),
  ],
);

export type BookingRow = typeof bookings.$inferSelect;
export type BusConfigRow = typeof busConfig.$inferSelect;
