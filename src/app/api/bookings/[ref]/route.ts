import { ApiError, run } from "@/server/http";
import { getTicket } from "@/server/store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ ref: string }> }) {
  return run(async () => {
    const ref = decodeURIComponent((await ctx.params).ref).toUpperCase();
    if (!/^KT26-[A-Z0-9]{6}$/.test(ref)) throw new ApiError(404, "not_found", "Ticket not found.");
    return { body: { ticket: await getTicket(ref) } };
  });
}
