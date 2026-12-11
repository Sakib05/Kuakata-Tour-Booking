import { buildLayout } from "@/lib/layout";
import { getTicket } from "@/server/bus";
import { errorResponse, noStore } from "@/server/http";
import { clientIp, rateLimit } from "@/server/ratelimit";

export const dynamic = "force-dynamic";

/** The booking reference acts as an unguessable ticket token. */
export async function GET(req: Request, ctx: { params: Promise<{ reference: string }> }) {
  try {
    if (!rateLimit(`ticket:${clientIp(req)}`, 40, 60_000))
      return Response.json({ error: "Too many requests." }, { status: 429 });
    const { reference } = await ctx.params;
    if (!/^KT26-[A-Z0-9]{6}$/i.test(reference))
      return Response.json({ error: "Ticket not found." }, { status: 404 });
    const t = await getTicket(reference);
    if (!t) return Response.json({ error: "Ticket not found." }, { status: 404 });
    const seat = buildLayout(t.config).seats.find((s) => s.label === t.booking.seatLabel);
    return Response.json(
      {
        ticket: {
          reference: t.booking.reference,
          seatLabel: t.booking.seatLabel,
          seatDescription: seat?.description ?? "",
          studentName: t.booking.studentName,
          rollNumber: t.booking.rollNumber,
          academicYear: t.booking.academicYear,
          status: t.booking.status === "confirmed" ? "CONFIRMED" : "CANCELLED",
          bookedAt: t.booking.createdAt,
          busName: t.config.busName,
          busNumber: t.config.busNumber,
          busType: t.config.busType,
          departure: t.config.departure,
        },
      },
      { headers: noStore },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
