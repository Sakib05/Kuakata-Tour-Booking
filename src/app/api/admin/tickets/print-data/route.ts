import { z } from "zod";
import { MAX_PRINT_TICKETS } from "@/lib/print/model";
import { requireAdmin } from "@/server/auth";
import { readJson, run } from "@/server/http";
import { printTickets } from "@/server/store";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  references: z
    .array(z.string().max(40))
    .min(1, "Select at least one ticket")
    .max(MAX_PRINT_TICKETS, `You can print at most ${MAX_PRINT_TICKETS} tickets at once`),
});

/**
 * Re-validates the selected Ticket IDs against the database and returns the fresh ticket data to render.
 * Read-only (no booking is created, changed or cancelled). Administrators only; POST so the same-origin check applies.
 */
export async function POST(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const { references } = bodySchema.parse(await readJson(req));
    const { tickets, excluded } = await printTickets(references);
    return { body: { tickets, excluded, requested: references.length, generatedAt: new Date().toISOString() } };
  });
}
