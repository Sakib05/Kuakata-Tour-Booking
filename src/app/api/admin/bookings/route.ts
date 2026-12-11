import { adminBookingInputSchema } from "@/lib/validation";
import { requireAdmin } from "@/server/auth";
import { readJson, run } from "@/server/http";
import { createManualBooking } from "@/server/store";

export const dynamic = "force-dynamic";

/** Manual reservation entered by an administrator (no booking code involved). */
export async function POST(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const r = await createManualBooking(adminBookingInputSchema.parse(await readJson(req)));
    return { status: 201, body: { booking: { id: r.id, reference: r.reference, seatLabel: r.seatLabel } } };
  });
}
