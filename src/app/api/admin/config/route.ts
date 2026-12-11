import { isAdmin, unauthorized } from "@/server/auth";
import { saveConfig } from "@/server/bus";
import { errorResponse, readJson } from "@/server/http";
import { configSchema } from "@/server/validation";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  if (!(await isAdmin())) return unauthorized();
  try {
    const cfg = configSchema.parse(await readJson(req));
    const res = await saveConfig(cfg);
    return Response.json({ ok: true, ...res });
  } catch (e) {
    return errorResponse(e);
  }
}
