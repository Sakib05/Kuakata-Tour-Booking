import { requireAdmin } from "@/server/auth";
import { run } from "@/server/http";
import { generateDraft } from "@/server/seatplan";

export const dynamic = "force-dynamic";

/** Generates (or regenerates) the DRAFT seat plan from the live bookings. Never touches bookings or finalized versions. */
export async function POST(req: Request) {
  return run(async () => {
    const admin = await requireAdmin(req);
    return { body: { version: await generateDraft(admin) } };
  });
}
