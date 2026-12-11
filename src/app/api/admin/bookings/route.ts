import { isAdmin, unauthorized } from "@/server/auth";
import { reserveSeat } from "@/server/bus";
import { errorResponse, readJson } from "@/server/http";
import { bookingInputSchema } from "@/server/validation";

export const dynamic = "force-dynamic";

/** Manual reservation by admin. */
export async function POST(req: Request) {
  if (!(await isAdmin())) return unauthorized();
  try {
    const input = bookingInputSchema.parse(await readJson(req));
    const b = await reserveSeat(input);
    return Response.json({ booking: { id: b.id, reference: b.reference, seatLabel: b.seatLabel } }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
