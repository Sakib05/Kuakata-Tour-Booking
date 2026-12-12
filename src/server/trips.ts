import { ROUTE_STOPS } from "@/lib/stops";
import type { RouteStop, TripOptions, TripSearchResponse } from "@/lib/types";
import type { TripSearchInput } from "@/lib/validation";
import { ApiError } from "./http";
import { publicSeats } from "./store";

/** Today's date in Bangladesh (YYYY-MM-DD) — the tour runs on Bangladesh time. */
export function todayInDhaka(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export async function tripOptions(): Promise<TripOptions> {
  const { config } = await publicSeats();
  return { stops: ROUTE_STOPS, scheduledDate: config.departureDate ?? null, today: todayInDhaka() };
}

const stopById = (id: string): RouteStop | undefined => ROUTE_STOPS.find((s) => s.id === id);

/**
 * Looks up the trips that match a search, from the real data of the booking system:
 *  - the coach (name, number, type, departure details, optional scheduled date) comes from the admin-managed bus configuration,
 *  - the stops come from the route the 3D journey is built on,
 *  - the seat counts come from the live bookings table (the same numbers the seat-selection page uses).
 * The coach runs one way, Satkhira -> Kuakata, so the departure point must come before the destination.
 */
export async function searchTrips(input: TripSearchInput): Promise<TripSearchResponse> {
  const from = stopById(input.from);
  const to = stopById(input.to);
  if (!from) throw new ApiError(400, "validation", "Select a departure point from the list");
  if (!to) throw new ApiError(400, "validation", "Select a destination from the list");
  if (input.date < todayInDhaka()) throw new ApiError(400, "validation", "Travel date cannot be in the past");

  const i = ROUTE_STOPS.indexOf(from);
  const j = ROUTE_STOPS.indexOf(to);
  if (i >= j) {
    return {
      trips: [],
      reason: "wrong-direction",
      message: `The coach travels from Satkhira to Kuakata only, so it does not run from ${from.name} to ${to.name}. Choose a destination further along the route.`,
    };
  }

  const seats = await publicSeats();
  const { config } = seats;
  if (config.departureDate && config.departureDate !== input.date) {
    return {
      trips: [],
      reason: "other-date",
      scheduledDate: config.departureDate,
      message: "There is no trip on the selected date.",
    };
  }

  return {
    trips: [
      {
        id: "kuakata-express",
        busName: config.busName,
        busNumber: config.busNumber,
        busType: config.busType,
        departure: config.departure,
        date: input.date,
        dateStatus: config.departureDate ? "scheduled" : "to-be-announced",
        from,
        to,
        stopsBetween: ROUTE_STOPS.slice(i, j + 1),
        totalSeats: seats.stats.total,
        availableSeats: seats.stats.available,
        soldOut: seats.stats.available <= 0,
      },
    ],
  };
}
