import type { BusConfig } from "./layout";

export interface SeatsPayload {
  config: BusConfig;
  bookedSeats: string[];
  stats: { total: number; booked: number; available: number; blocked: number };
}

export interface TicketData {
  reference: string;
  seatLabel: string;
  seatDescription: string;
  studentName: string;
  rollNumber: string;
  academicYear: string;
  status: "CONFIRMED" | "CANCELLED";
  bookedAt: string;
  busName: string;
  busNumber: string;
  busType: string;
  departure: string;
}
