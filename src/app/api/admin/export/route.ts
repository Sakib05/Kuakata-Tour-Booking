import { requireAdmin } from "@/server/auth";
import { ApiError } from "@/server/http";
import { exportRows } from "@/server/store";

export const dynamic = "force-dynamic";

function cell(v: string | null | undefined): string {
  let s = v ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // neutralise spreadsheet formulas
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(req: Request) {
  try {
    await requireAdmin(req);
  } catch (e) {
    if (e instanceof ApiError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const rows = await exportRows();
  const lines = [
    ["Seat", "Passenger Name", "Gender", "Phone", "Booking Reference", "Status", "Booked At"].map(cell).join(","),
    ...rows.map((b) =>
      [b.seatLabel, b.passengerName, b.gender, b.phone, b.reference, b.bookingStatus, b.createdAt.toISOString()]
        .map(cell)
        .join(","),
    ),
  ];
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="kuakata-tour-2026-bookings.csv"',
      "Cache-Control": "no-store",
    },
  });
}
