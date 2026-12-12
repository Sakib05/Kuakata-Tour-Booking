import { ApiError, run } from "@/server/http";
import { TICKET_ID_RE } from "@/lib/validation";
import { clientIp, rateAllowed, rateFail } from "@/server/security";
import { getTicket } from "@/server/store";

export const dynamic = "force-dynamic";

const WINDOW = 15 * 60 * 1000;
const MAX_MISSES = 12;

/** Ticket by ticket ID (the ID is an unguessable secret; wrong guesses are rate limited per client address). */
export async function GET(req: Request, ctx: { params: Promise<{ ref: string }> }) {
  return run(async () => {
    const key = `ref:${clientIp(req)}`;
    if (!rateAllowed(key, MAX_MISSES)) throw new ApiError(429, "rate_limited", "Too many unsuccessful attempts. Please wait a few minutes and try again.");
    const ref = decodeURIComponent((await ctx.params).ref).toUpperCase();
    try {
      if (!TICKET_ID_RE.test(ref)) throw new ApiError(404, "not_found", "Ticket not found.");
      return { body: { ticket: await getTicket(ref) } };
    } catch (e) {
      if (e instanceof ApiError && e.code === "not_found") rateFail(key, WINDOW);
      throw e;
    }
  });
}
