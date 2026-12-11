import { configSchema } from "@/lib/validation";
import type { BusConfig } from "@/lib/layout";
import { requireAdmin } from "@/server/auth";
import { readJson, run } from "@/server/http";
import { saveConfig } from "@/server/store";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const cfg = configSchema.parse(await readJson(req)) as BusConfig;
    return { body: { ok: true, ...(await saveConfig(cfg)) } };
  });
}
