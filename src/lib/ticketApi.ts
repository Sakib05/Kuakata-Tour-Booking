import type { TicketData } from "./types";

export type TicketResult = { ok: true; ticket: TicketData } | { ok: false; code: string; message: string };

/** Tickets that were just fetched in this tab (e.g. right after booking) so the ticket page can show them without a flash. */
const cache = new Map<string, TicketData>();
export const getCachedTicket = (ref: string) => cache.get(ref) ?? null;
export const cacheTicket = (t: TicketData) => void cache.set(t.reference, t);

/** Asks the backend for a ticket. Never throws: every failure is returned as a clear, user-facing message. */
export async function fetchTicket(reference: string, signal?: AbortSignal): Promise<TicketResult> {
  try {
    const r = await fetch(`/api/bookings/${encodeURIComponent(reference)}`, { cache: "no-store", signal });
    const j = (await r.json().catch(() => ({}))) as { ticket?: TicketData; error?: string; code?: string };
    if (r.ok && j.ticket) {
      cacheTicket(j.ticket);
      return { ok: true, ticket: j.ticket };
    }
    return {
      ok: false,
      code: j.code ?? (r.status === 404 ? "not_found" : "server"),
      message: j.error ?? "We could not load this ticket. Please try again.",
    };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return { ok: false, code: "aborted", message: "" };
    return { ok: false, code: "network", message: "Network problem. Please check your connection and try again." };
  }
}
