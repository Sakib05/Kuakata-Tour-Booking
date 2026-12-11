import { cookies } from "next/headers";
import { ADMIN_COOKIE, checkPassword, createSessionToken } from "@/server/auth";
import { clientIp, rateLimit } from "@/server/ratelimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!rateLimit(`login:${clientIp(req)}`, 8, 5 * 60_000))
    return Response.json({ error: "Too many login attempts. Try again in a few minutes." }, { status: 429 });
  let password = "";
  try {
    const body = (await req.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!password || !checkPassword(password))
    return Response.json({ error: "Incorrect password." }, { status: 401 });

  const { token, maxAge } = createSessionToken();
  const store = await cookies();
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: req.headers.get("x-forwarded-proto") === "https",
    path: "/",
    maxAge,
  });
  return Response.json({ ok: true });
}
