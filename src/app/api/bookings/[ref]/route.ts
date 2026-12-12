import { normalizeTicketId } from "@/lib/ticketId";
import { ApiError, run } from "@/server/http";
import { clientIp, rateAllowed, rateFail } from "@/server/security";
import { getTicket } from "@/server/store";

export const dynamic = "force-dynamic";

const WINDOW = 10 * 60 * 1000;
/** Failed lookups (malformed or unknown Ticket IDs) a single client may make per window - stops ID guessing / enumeration. */
const MAX_MISSES = 12;
/** Total lookups per client per minute, successful or not. */
const MAX_PER_MINUTE = 40;

/**
 * Ticket retrieval by Ticket ID (the public booking reference, e.g. KT26-7QH4ZM; 32^6 random combinations, never sequential).
 * Returns only the fields printed on a ticket. Rate limited per client; unknown and malformed IDs get the same answer.
 */
export async function GET(req: Request, ctx: { params: Promise<{ ref: string }> }) {
  return run(async () => {
    const ip = clientIp(req);
    const missKey = `ticket-miss:${ip}`;
    const burstKey = `ticket-burst:${ip}`;
    if (!rateAllowed(missKey, MAX_MISSES) || !rateAllowed(burstKey, MAX_PER_MINUTE))
      throw new ApiError(429, "rate_limited", "Too many attempts. Please wait a few minutes and try again.");
    rateFail(burstKey, 60 * 1000);

    let raw = "";
    try {
      raw = decodeURIComponent((await ctx.params).ref);
    } catch {
      /* treated as malformed below */
    }
    const id = normalizeTicketId(raw);
    if (!id) {
      rateFail(missKey, WINDOW);
      throw new ApiError(404, "not_found", "We could not find a ticket with that Ticket ID.");
    }
    try {
      return { body: { ticket: await getTicket(id) } };
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_found") rateFail(missKey, WINDOW);
      throw e;
    }
  });
}
