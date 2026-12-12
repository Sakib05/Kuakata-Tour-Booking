import { run } from "@/server/http";
import { tripOptions } from "@/server/trips";

export const dynamic = "force-dynamic";

/** Stops + scheduled date used to fill the homepage ticket-search form. */
export async function GET() {
  return run(async () => ({ body: { ...(await tripOptions()) } }));
}
