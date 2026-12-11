import { ZodError } from "zod";
import { BookingError } from "./bus";

export function errorResponse(e: unknown) {
  if (e instanceof BookingError) {
    return Response.json({ error: e.message, code: e.code }, { status: e.status });
  }
  if (e instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of e.issues) {
      const k = String(issue.path[0] ?? "form");
      if (!fields[k]) fields[k] = issue.message;
    }
    return Response.json(
      { error: Object.values(fields)[0] ?? "Invalid input", code: "validation", fields },
      { status: 400 },
    );
  }
  console.error(e);
  return Response.json({ error: "Something went wrong. Please try again.", code: "server" }, { status: 500 });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new BookingError(400, "bad_json", "Invalid request body.");
  }
}

export const noStore = { "Cache-Control": "no-store" };
