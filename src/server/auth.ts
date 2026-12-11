import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "kt_admin";
const SESSION_SECONDS = 60 * 60 * 8;

function adminPassword(): string {
  return process.env.ADMIN_PASSWORD || "Kuakata@2026";
}

function secret(): string {
  return process.env.ADMIN_SESSION_SECRET || `kt::${adminPassword()}::session`;
}

function sha(s: string) {
  return createHash("sha256").update(s).digest();
}

export function checkPassword(input: string): boolean {
  return timingSafeEqual(sha(input), sha(adminPassword()));
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export function createSessionToken(): { token: string; maxAge: number } {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = `admin.${exp}`;
  return { token: `${payload}.${sign(payload)}`, maxAge: SESSION_SECONDS };
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = sign(payload);
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  const exp = Number(parts[1]);
  return Number.isFinite(exp) && exp > Date.now() / 1000;
}

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(ADMIN_COOKIE)?.value);
}

export function unauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}
