import { requireAdmin } from "@/server/auth";
import { ApiError, run } from "@/server/http";
import { revokeCode } from "@/server/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return run(async () => {
    await requireAdmin(req);
    const id = Number((await ctx.params).id);
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, "bad_id", "Invalid code id.");
    await revokeCode(id);
    return { body: { ok: true } };
  });
}
