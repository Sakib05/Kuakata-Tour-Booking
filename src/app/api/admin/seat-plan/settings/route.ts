import { requireAdmin } from "@/server/auth";
import { readJson, run } from "@/server/http";
import { saveSettings } from "@/server/seatplan";

export const dynamic = "force-dynamic";

/** Saves the allocation mode, pinned seats, document headings and PDF options. Administrators only. */
export async function PUT(req: Request) {
  return run(async () => {
    const admin = await requireAdmin(req);
    const settings = await saveSettings(await readJson(req), admin);
    return { body: { settings } };
  });
}
