import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { ApiError, readJson, run } from "@/server/http";
import { CODE_STATUSES, MAX_GENERATE, generateCodes, listCodes, revokeCodes, type CodeStatus } from "@/server/store";

export const dynamic = "force-dynamic";

/** List codes (masked) with optional ?status=UNUSED|USED|REVOKED filter. Full codes are never returned here. */
export async function GET(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const s = new URL(req.url).searchParams.get("status")?.toUpperCase();
    if (s && !CODE_STATUSES.includes(s as CodeStatus)) throw new ApiError(400, "bad_status", "Unknown status filter.");
    return { body: { ...(await listCodes(s as CodeStatus | undefined)) } };
  });
}

const generateSchema = z.object({
  count: z.number({ message: "Enter how many codes to generate" }).int("Whole numbers only").min(1, "Generate at least 1 code").max(MAX_GENERATE, `At most ${MAX_GENERATE} codes at a time`),
});

/** Generate N codes. The plaintext codes are in THIS response only — the database keeps hashes. */
export async function POST(req: Request) {
  return run(async () => {
    const admin = await requireAdmin(req);
    const { count } = generateSchema.parse(await readJson(req));
    const codes = await generateCodes(count, admin.id);
    return { status: 201, body: { codes, generatedAt: new Date().toISOString() } };
  });
}

const bulkRevoke = z.object({ ids: z.array(z.number().int().positive()).min(1).max(1000) });

/** Bulk revoke of UNUSED codes. */
export async function DELETE(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const { ids } = bulkRevoke.parse(await readJson(req));
    return { body: { revoked: await revokeCodes(ids) } };
  });
}
