/**
 * Shared (server + browser) model for the Advanced Ticket Printing Studio.
 * Pure functions only: nothing in here touches the database or the DOM.
 */
import type { Gender } from "../layout";
import type { TicketData } from "../types";

export type PassengerCategory = "TEACHER" | "FEMALE_STUDENT" | "MALE_STUDENT";

export const CATEGORY_LABEL: Record<PassengerCategory, string> = {
  TEACHER: "Teacher",
  FEMALE_STUDENT: "Female Student",
  MALE_STUDENT: "Male Student",
};

/** College seating arrangement: teachers first, then female students, then male students. */
export const CATEGORY_RANK: Record<PassengerCategory, number> = { TEACHER: 0, FEMALE_STUDENT: 1, MALE_STUDENT: 2 };

/** Teacher when an administrator marked the booking as one; otherwise a student, split by the booking's gender. */
export function categoryOf(gender: string, passengerType: string | null | undefined): PassengerCategory {
  if (passengerType === "TEACHER") return "TEACHER";
  return gender === "female" ? "FEMALE_STUDENT" : "MALE_STUDENT";
}

/** One row of the ticket-selection list (light: no QR / coach data). */
export interface PrintListRow {
  reference: string;
  passengerName: string;
  passengerPhone: string | null;
  gender: Gender;
  seatLabel: string;
  /** index of the seat in the real seat layout (front to back, left to right); 9999 if the seat no longer exists */
  seatOrder: number;
  status: "CONFIRMED" | "CANCELLED";
  category: PassengerCategory;
  bookedAt: string;
}

/** Everything the renderer needs for one ticket: the normal ticket data plus admin-only ordering fields. */
export interface PrintTicket extends TicketData {
  category: PassengerCategory;
  seatOrder: number;
}

export type ExcludedReason = "not_found" | "cancelled" | "invalid_id" | "duplicate";

export interface ExcludedTicket {
  /** what the admin selected (normalised when possible) */
  reference: string;
  reason: ExcludedReason;
  message: string;
}

export const EXCLUDE_MESSAGE: Record<ExcludedReason, string> = {
  not_found: "No booking with this Ticket ID exists any more (it may have been deleted).",
  cancelled: "This booking is cancelled, so no ticket is printed for it.",
  invalid_id: "This is not a valid Ticket ID.",
  duplicate: "Selected more than once; printed only once.",
};

/* -------------------------------- ordering -------------------------------- */

export type SortKey = "college" | "seat" | "name" | "date_asc" | "date_desc";

export const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: "college", label: "College seating: Teachers → Female → Male, then seat order" },
  { id: "seat", label: "Seat order (physical layout)" },
  { id: "name", label: "Passenger name (A–Z)" },
  { id: "date_asc", label: "Booking date (oldest first)" },
  { id: "date_desc", label: "Booking date (newest first)" },
];

interface Sortable {
  reference: string;
  passengerName: string;
  seatOrder: number;
  category: PassengerCategory;
  bookedAt: string;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/**
 * Stable, deterministic ordering. Seat order comes from the real seat layout (`seatOrder`), never from the
 * alphabetical seat label. Ticket ID is the last tie-breaker so the same selection always prints identically.
 */
export function sortTickets<T extends Sortable>(items: readonly T[], key: SortKey): T[] {
  const bySeat = (a: T, b: T) => a.seatOrder - b.seatOrder;
  const byDate = (a: T, b: T) => Date.parse(a.bookedAt) - Date.parse(b.bookedAt);
  const cmp = (a: T, b: T): number => {
    switch (key) {
      case "seat":
        return bySeat(a, b);
      case "name":
        return collator.compare(a.passengerName, b.passengerName) || bySeat(a, b);
      case "date_asc":
        return byDate(a, b) || bySeat(a, b);
      case "date_desc":
        return byDate(b, a) || bySeat(a, b);
      default:
        return CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category] || bySeat(a, b);
    }
  };
  return [...items].sort((a, b) => cmp(a, b) || a.reference.localeCompare(b.reference));
}

/** Upper bound for one export (keeps the request and the in-browser rendering bounded). */
export const MAX_PRINT_TICKETS = 500;
