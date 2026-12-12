import { tripSearchSchema } from "@/lib/validation";
import { run } from "@/server/http";
import { searchTrips } from "@/server/trips";

export const dynamic = "force-dynamic";

/** GET /api/trips/search?from=satkhira&to=kuakata&date=2026-06-12 */
export async function GET(req: Request) {
  return run(async () => {
    const q = new URL(req.url).searchParams;
    const input = tripSearchSchema.parse({ from: q.get("from") ?? "", to: q.get("to") ?? "", date: q.get("date") ?? "" });
    return { body: { ...(await searchTrips(input)) } };
  });
}
