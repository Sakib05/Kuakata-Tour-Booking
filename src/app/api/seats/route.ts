import { run } from "@/server/http";
import { publicSeats } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return run(async () => ({ body: { ...(await publicSeats()) } }));
}
