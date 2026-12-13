import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { readJson, run } from "@/server/http";
import { adminData, setSeatAvailability } from "@/server/store";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  seatLabel: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][0-9]{1,2}$/, "Invalid seat"),
  status: z.enum(["AVAILABLE", "UNAVAILABLE"]),
});

/** Admin only: every seat with its live status (AVAILABLE / BOOKED / UNAVAILABLE). */
export async function GET(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const { seatStatuses, stats } = await adminData();
    return { body: { seatStatuses, stats } };
  });
}

/** Admin only: mark one unbooked seat UNAVAILABLE or AVAILABLE. Booked seats are rejected with 409. */
export async function PUT(req: Request) {
  return run(async () => {
    await requireAdmin(req);
    const { seatLabel, status } = bodySchema.parse(await readJson(req));
    const result = await setSeatAvailability(seatLabel, status);
    return { body: { ok: true, ...result } };
  });
}
