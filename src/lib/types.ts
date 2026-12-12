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
 * Everything printed on a ticket. Every value comes from the database / the admin-managed bus configuration / the route
 * definition at the moment the ticket is requested - nothing here is hard-coded per passenger.
 */
export interface TicketData {
  /** Ticket ID (booking reference), e.g. KT26-AB12CD */
  reference: string;
  /** Masked one-time booking code (KUAKATA-••••92), or null for reservations entered by an administrator */
  bookingCode: string | null;
  seatLabel: string;
  seatDescription: string;
  passengerName: string;
  phone: string | null;
  gender: Gender;
  status: "CONFIRMED" | "CANCELLED" | string;
  bookedAt: string;
  busName: string;
  busNumber: string;
  busType: string;
  /** departure time / meeting point text entered by the organiser */
  departure: string;
  /** scheduled travel date (YYYY-MM-DD), null until the organiser announces it */
  departureDate: string | null;
  /** first and last stop of the route the coach drives */
  from: string;
  to: string;
}
