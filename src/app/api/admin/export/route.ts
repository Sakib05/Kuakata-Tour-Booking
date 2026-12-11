import { buildLayout } from "@/lib/layout";
import { isAdmin, unauthorized } from "@/server/auth";
import { getActiveBookings, getConfig } from "@/server/bus";
import { errorResponse } from "@/server/http";

export const dynamic = "force-dynamic";

function cell(v: string | null | undefined): string {
  let s = v ?? "";
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET() {
  if (!(await isAdmin())) return unauthorized();
  try {
    const [cfg, active] = await Promise.all([getConfig(), getActiveBookings()]);
    const order = new Map(buildLayout(cfg).seats.map((s, i) => [s.label, i]));
    active.sort((a, b) => (order.get(a.seatLabel) ?? 999) - (order.get(b.seatLabel) ?? 999));
    const lines = [
      ["Seat", "Student Name", "Roll Number", "Academic Year", "Phone", "Booking Reference", "Status", "Booked At"]
        .map(cell)
        .join(","),
      ...active.map((b) =>
        [b.seatLabel, b.studentName, b.rollNumber, b.academicYear, b.phone, b.reference, b.status, b.createdAt.toISOString()]
          .map(cell)
          .join(","),
      ),
    ];
    const csv = "\uFEFF" + lines.join("\r\n") + "\r\n";
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="kuakata-tour-2026-bookings.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
