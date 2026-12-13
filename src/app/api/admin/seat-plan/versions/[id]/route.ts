import { requireAdmin } from "@/server/auth";
import { ApiError, run } from "@/server/http";
import { getVersion } from "@/server/seatplan";

export const dynamic = "force-dynamic";

/** One stored version including its full snapshot (for preview / PDF / print). Administrators only. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return run(async () => {
    await requireAdmin(req);
    const id = Number((await ctx.params).id);
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, "bad_id", "Invalid version id.");
    return { body: { version: await getVersion(id) } };
  });
}
