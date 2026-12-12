import { ticketLookupSchema } from "@/lib/validation";
import { ApiError, assertSameOrigin, readJson, run } from "@/server/http";
import { clientIp, rateAllowed, rateFail, rateRetryAfter } from "@/server/security";
import { findTicket } from "@/server/store";

export const dynamic = "force-dynamic";

// Brute-force protection. Only lookups that find NOTHING count against a limit, so a passenger who finds their ticket is never blocked.
const WINDOW = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_IP = 8; // invalid or unknown Ticket IDs per client address
const MAX_MISSES_GLOBAL = 400; // all clients together (stops distributed guessing)

/**
 * POST /api/tickets/lookup  { ticketId: "KT26-XXXXXX" }
 * Returns the single ticket that owns this exact, unguessable Ticket ID. Everything else answers with a uniform "not found".
 * The response contains only what is printed on the ticket (no database ids, no full phone number, no admin data).
 */
export async function POST(req: Request) {
  return run(async () => {
    assertSameOrigin(req);
    const ip = `lookup:ip:${clientIp(req)}`;
    if (!rateAllowed(ip, MAX_ATTEMPTS_PER_IP)) throw tooMany(ip);
    if (!rateAllowed("lookup:global", MAX_MISSES_GLOBAL)) throw tooMany("lookup:global");

    const parsed = ticketLookupSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      // A malformed ID is still a guess: count it so the endpoint cannot be used for free probing.
      rateFail(ip, WINDOW);
      throw new ApiError(400, "validation", parsed.error.issues[0]?.message ?? "Enter your Ticket ID.");
    }

    const ticket = await findTicket(parsed.data);
    if (!ticket) {
      rateFail(ip, WINDOW);
      rateFail("lookup:global", WINDOW * 4);
      throw new ApiError(404, "not_found", "No ticket was found for that Ticket ID. Check the ID printed on your ticket and try again.");
    }
    return { body: { ticket } };
  });
}

function tooMany(key: string) {
  const wait = Math.max(1, rateRetryAfter(key));
  const mins = Math.ceil(wait / 60);
  return new ApiError(429, "rate_limited", `Too many unsuccessful searches. Please wait about ${mins} minute${mins === 1 ? "" : "s"} and try again.`);
}
