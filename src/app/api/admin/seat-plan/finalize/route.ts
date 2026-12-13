import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { readJson, run } from "@/server/http";
import { FinalizeError, finalizeDraft } from "@/server/seatplan";

export const dynamic = "force-dynamic";

const body = z.object({ id: z.number().int().positive() });

/**
 * Validates and locks the draft as the official version (previous finalized version becomes SUPERSEDED).
 * Validation failures answer 422 with the list of issues; a draft that no longer matches the bookings answers 409.
 */
export async function POST(req: Request) {
  return run(async () => {
    const admin = await requireAdmin(req);
    const { id } = body.parse(await readJson(req));
    try {
      return { body: { version: await finalizeDraft(id, admin) } };
    } catch (e) {
      if (e instanceof FinalizeError) return { status: e.status, body: { error: e.message, code: e.code, issues: e.issues } };
      throw e;
    }
  });
}
