import { ticketLookupSchema } from "@/lib/validation";
import { ApiError, assertSameOrigin, readJson, run } from "@/server/http";
import { clientIp, rateAllowed, rateFail, rateRetryAfter } from "@/server/security";
import { findTickets } from "@/server/store";

export const dynamic = "force-dynamic";

// Brute-force protection. Only lookups that find NOTHING count against a limit, so a passenger who finds their ticket is never blocked.
const WINDOW = 15 * 60 * 1000;
const MAX_MISSES_PER_IP = 8; // per client address
const MAX_MISSES_PER_TARGET = 10; // per phone number / ticket ID / passenger name, from any address (stops distributed guessing)
const MAX_MISSES_GLOBAL = 400; // all clients together

/**
 * POST /api/tickets/lookup  { method: "code" | "phone" | "name", ... }
 * Returns the ticket(s) of the passenger who can prove the booking details, otherwise a deliberately uniform "not found".
 */
export async function POST(req: Request) {
  return run(async () => {
    assertSameOrigin(req);
    const ip = `lookup:ip:${clientIp(req)}`;
    if (!rateAllowed(ip, MAX_MISSES_PER_IP)) throw tooMany(ip);
    if (!rateAllowed("lookup:global", MAX_MISSES_GLOBAL)) throw tooMany("lookup:global");

    const input = ticketLookupSchema.parse(await readJson(req));
    const target =
      input.method === "code"
        ? `lookup:code:${input.code.replace(/\s+/g, "").toUpperCase()}`
        : input.method === "phone"
          ? `lookup:phone:${input.phone.replace(/\D/g, "").slice(-10)}`
          : `lookup:name:${input.name.replace(/\s+/g, " ").toLowerCase()}`;
    if (!rateAllowed(target, MAX_MISSES_PER_TARGET)) throw tooMany(target);

    const tickets = await findTickets(input);
    if (!tickets.length) {
      rateFail(ip, WINDOW);
      rateFail(target, WINDOW);
      rateFail("lookup:global", WINDOW * 4);
      throw new ApiError(404, "not_found", "We could not find a booking that matches those details.");
    }
    return { body: { tickets } };
  });
}

function tooMany(key: string) {
  const wait = Math.max(1, rateRetryAfter(key));
  const mins = Math.ceil(wait / 60);
  return new ApiError(429, "rate_limited", `Too many unsuccessful searches. Please wait about ${mins} minute${mins === 1 ? "" : "s"} and try again.`);
}
