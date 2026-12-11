import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings } from "@/db/schema";
import { isAdmin, unauthorized } from "@/server/auth";
import { getActiveBookings, getPublicSeats } from "@/server/bus";
import { errorResponse, noStore } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return unauthorized();
  try {
    const [pub, active, [cancelled]] = await Promise.all([
      getPublicSeats(),
      getActiveBookings(),
      db.select({ n: count() }).from(bookings).where(eq(bookings.status, "cancelled")),
    ]);
    return Response.json(
      {
        config: pub.config,
        stats: { ...pub.stats, cancelled: cancelled?.n ?? 0 },
        bookings: active.map((b) => ({
          id: b.id,
          reference: b.reference,
          seatLabel: b.seatLabel,
          studentName: b.studentName,
          rollNumber: b.rollNumber,
          academicYear: b.academicYear,
          phone: b.phone,
          createdAt: b.createdAt,
        })),
      },
      { headers: noStore },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
