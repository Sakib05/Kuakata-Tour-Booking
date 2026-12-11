import { z } from "zod";
import { adminBookingInputSchema } from "@/lib/validation";
import { requireAdmin } from "@/server/auth";
import { ApiError, readJson, run } from "@/server/http";
import { cancelBooking, updateBooking } from "@/server/store";

export const dynamic = "force-dynamic";

async function bookingId(ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, "bad_id", "Invalid booking id.");
  return id;
}

const patchSchema = z.object({
  seatLabel: z.string().trim().toUpperCase().regex(/^[A-Z][0-9]{1,2}$/).optional(),
  details: adminBookingInputSchema.omit({ seatLabel: true }).optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return run(async () => {
    await requireAdmin(req);
    const id = await bookingId(ctx);
    await updateBooking(id, patchSchema.parse(await readJson(req)));
    return { body: { ok: true } };
  });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return run(async () => {
    await requireAdmin(req);
    await cancelBooking(await bookingId(ctx));
    return { body: { ok: true } };
  });
}
