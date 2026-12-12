import { bookingInputSchema } from "@/lib/validation";
import { assertSameOrigin, ApiError, readJson, run } from "@/server/http";
import { clientIp, rateAllowed, rateFail } from "@/server/security";
import { createBookingWithCode, ticketsFromRows } from "@/server/store";

export const dynamic = "force-dynamic";

const WINDOW = 10 * 60 * 1000;
const MAX_FAILED_CODES = 15;

/** Passenger booking. Requires a valid, unused, unrevoked booking code; the code is consumed atomically with the booking. */
export async function POST(req: Request) {
  return run(async () => {
    assertSameOrigin(req);
    const key = `code:${clientIp(req)}`;
    if (!rateAllowed(key, MAX_FAILED_CODES))
      throw new ApiError(429, "rate_limited", "Too many invalid booking codes. Please wait a few minutes and try again.");
    const input = bookingInputSchema.parse(await readJson(req));
    try {
      const r = await createBookingWithCode(input);
      // The ticket is built from the row that was just committed to the database (never from the submitted form).
      const [ticket] = await ticketsFromRows([r]);
      return {
        status: 201,
        body: {
          booking: {
            reference: r.reference,
            seatLabel: r.seatLabel,
            passengerName: r.passengerName,
            gender: r.gender,
            status: r.bookingStatus,
          },
          ticket,
        },
      };
    } catch (e) {
      if (e instanceof ApiError && ["invalid_code", "code_used", "code_revoked"].includes(e.code)) rateFail(key, WINDOW);
      throw e;
    }
  });
}
