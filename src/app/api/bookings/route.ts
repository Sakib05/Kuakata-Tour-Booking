import { reserveSeat } from "@/server/bus";
import { errorResponse, readJson } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";
import { bookingInputSchema } from "@/server/validation";
import { BookingError } from "@/server/bus";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    if (!rateLimit(`book:${clientIp(req)}`, 120, 60_000))
      throw new BookingError(429, "rate_limited", "Too many attempts. Please wait a minute and try again.");
    const input = bookingInputSchema.parse(await readJson(req));
    const b = await reserveSeat(input);
    return Response.json(
      {
        booking: {
          reference: b.reference,
          seatLabel: b.seatLabel,
          studentName: b.studentName,
          rollNumber: b.rollNumber,
          academicYear: b.academicYear,
          status: b.status,
        },
      },
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
