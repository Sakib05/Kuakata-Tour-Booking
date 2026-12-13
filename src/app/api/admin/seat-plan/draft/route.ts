import { requireAdmin } from "@/server/auth";
import { run } from "@/server/http";
import { discardDraft } from "@/server/seatplan";

export const dynamic = "force-dynamic";

/** Discards the current DRAFT (finalized versions are never deletable). */
export async function DELETE(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    await discardDraft();
    return { body: { ok: true } };
  });
}
