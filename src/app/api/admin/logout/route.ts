import { endSession } from "@/server/auth";
import { assertSameOrigin, run } from "@/server/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return run(async () => {
    assertSameOrigin(req);
    await endSession();
    return { body: { ok: true } };
  });
}
