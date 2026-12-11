import { and, eq, gt, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { adminSessions, admins } from "@/db/schema";
import { ApiError, assertSameOrigin } from "./http";
import { hashToken, newSessionToken } from "./security";

export const SESSION_COOKIE = "kt_admin";
export const SESSION_MS = 8 * 60 * 60 * 1000;

export interface AdminUser {
  id: number;
  username: string;
}

/** Looks the session cookie up in the database (hash only). Returns null for anonymous / expired sessions. */
export async function getAdmin(): Promise<AdminUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const rows = await db
    .select({ id: admins.id, username: admins.username })
    .from(adminSessions)
    .innerJoin(admins, eq(admins.id, adminSessions.adminId))
    .where(and(eq(adminSessions.tokenHash, hashToken(token)), gt(adminSessions.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

/** Guard for every admin endpoint. Mutating requests additionally pass the same-origin check. */
export async function requireAdmin(req: Request): Promise<AdminUser> {
  if (req.method !== "GET" && req.method !== "HEAD") assertSameOrigin(req);
  const a = await getAdmin();
  if (!a) throw new ApiError(401, "unauthorized", "Administrator login required.");
  return a;
}

export async function startSession(req: Request, adminId: number) {
  const token = newSessionToken();
  const expires = new Date(Date.now() + SESSION_MS);
  await db.insert(adminSessions).values({ tokenHash: hashToken(token), adminId, expiresAt: expires });
  // opportunistic cleanup of dead sessions
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));
  const https = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")) === "https";
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: https,
    path: "/",
    maxAge: SESSION_MS / 1000,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(token)));
  jar.delete(SESSION_COOKIE);
}
