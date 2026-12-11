import type { BusConfig, Gender } from "./layout";

export interface SeatsPayload {
  config: BusConfig;
  bookedSeats: string[];
  /** seat label -> gender of the passenger who booked it (no other personal data). */
  genders: Record<string, Gender>;
  stats: { total: number; booked: number; available: number; blocked: number };
}

export interface TicketData {
  reference: string;
  seatLabel: string;
  seatDescription: string;
  studentName: string;
  rollNumber: string;
  academicYear: string;
  gender: Gender;
  status: "CONFIRMED" | "CANCELLED";
  bookedAt: string;
  busName: string;
  busNumber: string;
  busType: string;
  departure: string;
}
