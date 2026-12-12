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

/** Choices for the ticket-search form (stops of the route + the scheduled date, if the organiser set one). */
export interface TripOptions {
  stops: RouteStop[];
  /** scheduled travel date of the trip (YYYY-MM-DD) or null when it has not been announced yet */
  scheduledDate: string | null;
  /** today's date in Bangladesh (YYYY-MM-DD) — earliest date that can be searched */
  today: string;
}

export interface TripResult {
  id: string;
  busName: string;
  busNumber: string;
  busType: string;
  /** departure details entered by the organiser (time / meeting point) */
  departure: string;
  /** the date that was searched */
  date: string;
  dateStatus: "scheduled" | "to-be-announced";
  from: RouteStop;
  to: RouteStop;
  /** all stops the coach passes between (and including) the searched departure point and destination */
  stopsBetween: RouteStop[];
  totalSeats: number;
  availableSeats: number;
  soldOut: boolean;
}

export type TripSearchReason = "wrong-direction" | "other-date" | "none";

export interface TripSearchResponse {
  trips: TripResult[];
  /** why nothing was found (only when `trips` is empty) */
  reason?: TripSearchReason;
  message?: string;
  /** the date the trip actually runs on, when the searched date did not match */
  scheduledDate?: string | null;
}

export interface TicketData {
  reference: string;
  seatLabel: string;
  seatDescription: string;
  passengerName: string;
  gender: Gender;
  status: "CONFIRMED" | "CANCELLED" | string;
  bookedAt: string;
  busName: string;
  busNumber: string;
  busType: string;
  departure: string;
}
