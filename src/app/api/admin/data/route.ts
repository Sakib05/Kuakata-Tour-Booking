import { requireAdmin } from "@/server/auth";
import { run } from "@/server/http";
import { adminData } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return run(async () => {
    const admin = await requireAdmin(req);
    return { body: { ...(await adminData()), admin: admin.username } };
  });
}
