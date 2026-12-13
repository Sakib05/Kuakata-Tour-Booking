import { requireAdmin } from "@/server/auth";
import { run } from "@/server/http";
import { overview } from "@/server/seatplan";

export const dynamic = "force-dynamic";

/** Seat Plan Management overview: settings, the live plan computed from current bookings, version list. Administrators only. */
export async function GET(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    return { body: { ...(await overview()) } };
  });
}
