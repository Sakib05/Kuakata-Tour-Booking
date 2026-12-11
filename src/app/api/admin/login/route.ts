import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { startSession } from "@/server/auth";
import { ApiError, assertSameOrigin, readJson, run } from "@/server/http";
import { clientIp, rateAllowed, rateClear, rateFail, verifyPassword } from "@/server/security";

export const dynamic = "force-dynamic";

const schema = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(200) });
const WINDOW = 15 * 60 * 1000;

export async function POST(req: Request) {
  return run(async () => {
    assertSameOrigin(req);
    const parsed = schema.safeParse(await readJson(req));
    if (!parsed.success) throw new ApiError(400, "validation", "Enter your username and password.");
    const { username, password } = parsed.data;
    const kIp = `login:ip:${clientIp(req)}`;
    const kUser = `login:user:${username.toLowerCase()}`;
    if (!rateAllowed(kIp, 10) || !rateAllowed(kUser, 6))
      throw new ApiError(429, "rate_limited", "Too many failed sign-in attempts. Try again in 15 minutes.");
    const rows = await db.select().from(admins).where(eq(admins.username, username.toLowerCase())).limit(1);
    const ok = await verifyPassword(password, rows[0]?.passwordHash ?? null);
    if (!ok || !rows[0]) {
      rateFail(kIp, WINDOW);
      rateFail(kUser, WINDOW);
      throw new ApiError(401, "unauthorized", "Incorrect username or password.");
    }
    rateClear(kUser);
    await startSession(req, rows[0].id);
    return { body: { ok: true, username: rows[0].username } };
  });
}
