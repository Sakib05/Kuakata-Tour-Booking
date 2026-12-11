import { z } from "zod";
import { isAdmin, unauthorized } from "@/server/auth";
import { BookingError, cancelBooking, moveBooking, updateBookingDetails } from "@/server/bus";
import { errorResponse, readJson } from "@/server/http";
import { bookingInputSchema } from "@/server/validation";

export const dynamic = "force-dynamic";

async function parseId(ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new BookingError(400, "bad_id", "Invalid booking id.");
  return n;
}

const patchSchema = z.object({
  seatLabel: z.string().trim().min(1).max(12).optional(),
  details: bookingInputSchema.omit({ seatLabel: true }).optional(),
});

/** Change seat and/or edit student details. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return unauthorized();
  try {
    const id = await parseId(ctx);
    const body = patchSchema.parse(await readJson(req));
    if (body.details) await updateBookingDetails(id, body.details);
    if (body.seatLabel) await moveBooking(id, body.seatLabel);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Cancel a reservation (keeps an audit row with status "cancelled"). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return unauthorized();
  try {
    await cancelBooking(await parseId(ctx));
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
