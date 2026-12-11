import { ZodError } from "zod";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Json = Record<string, unknown>;
export interface Result {
  status?: number;
  body: Json;
  headers?: Record<string, string>;
}

const baseHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

function zodFields(e: ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of e.issues) {
    const k = String(issue.path[0] ?? "form");
    if (!fields[k]) fields[k] = issue.message;
  }
  return fields;
}

/** Runs a route body and converts thrown ApiErrors / validation errors into clean JSON responses. */
export async function run(fn: () => Promise<Result>): Promise<Response> {
  try {
    const r = await fn();
    return Response.json(r.body, { status: r.status ?? 200, headers: { ...baseHeaders, ...r.headers } });
  } catch (e) {
    if (e instanceof ApiError)
      return Response.json({ error: e.message, code: e.code }, { status: e.status, headers: baseHeaders });
    if (e instanceof ZodError) {
      const fields = zodFields(e);
      return Response.json(
        { error: Object.values(fields)[0] ?? "Invalid input", code: "validation", fields },
        { status: 400, headers: baseHeaders },
      );
    }
    console.error(e);
    return Response.json(
      { error: "Something went wrong. Please try again.", code: "server" },
      { status: 500, headers: baseHeaders },
    );
  }
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "bad_json", "Invalid request body.");
  }
}

/**
 * CSRF defence for cookie-authenticated / state-changing requests, on top of SameSite=Strict cookies:
 * a browser Origin header, when present, must match the host being served.
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let ok = false;
  try {
    ok = new URL(origin).host === host;
  } catch {
    ok = false;
  }
  if (!ok) throw new ApiError(403, "forbidden_origin", "Cross-site requests are not allowed.");
}

export function pgErrorCode(e: unknown): string | undefined {
  const x = e as { code?: string; cause?: { code?: string } } | null;
  return x?.code ?? x?.cause?.code;
}
