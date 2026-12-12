import type { BusConfig, Gender } from "./layout";

export interface SeatsPayload {
  config: BusConfig;
  bookedSeats: string[];
  /** seat label -> gender of the passenger who booked it (no other personal data). */
  genders: Record<string, Gender>;
  stats: { total: number; booked: number; available: number; blocked: number };
}

export interface RouteStop {
  id: string;
  name: string;
  sub: string;
}

/**
 * Everything a ticket needs - and nothing more. No internal database id and no booking-code data. The passenger's own
 * mobile number and gender are printed on the ticket, so they are included. Built server-side from the booking record
 * plus the admin-managed coach configuration.
 */
export interface TicketData {
  /** public, unguessable Ticket ID / booking reference (KT26-XXXXXX) */
  reference: string;
  tripName: string;
  busName: string;
  busNumber: string;
  busType: string;
  passengerName: string;
  /** mobile number the passenger entered when booking (null when the optional field was left empty) */
  passengerPhone: string | null;
  /** gender the passenger selected when booking */
  passengerGender: Gender;
  seatLabel: string;
  seatDescription: string;
  /** departure location and destination (start and end of the real route) */
  from: string;
  to: string;
  /** scheduled travel date (YYYY-MM-DD) or null when the organisers have not announced it yet */
  departureDate: string | null;
  /** departure time / boarding point as entered by the organisers */
  departureDetails: string;
  status: "CONFIRMED" | "CANCELLED";
  /** ISO timestamp of the booking */
  bookedAt: string;
}
