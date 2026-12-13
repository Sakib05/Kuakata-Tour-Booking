import { requireAdmin } from "@/server/auth";
import { run } from "@/server/http";
import { printList } from "@/server/store";

export const dynamic = "force-dynamic";

/** Ticket-selection list for the Advanced Ticket Printing studio. Administrators only, read-only. */
export async function GET(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const { rows, counts } = await printList();
    return { body: { rows, counts } };
  });
}
