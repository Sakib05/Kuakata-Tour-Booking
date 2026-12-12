import type { TicketData } from "./types";

export const TBA = "To be announced";

/** "Fri, 12 Jun 2026" from a YYYY-MM-DD string (no timezone shifting), or "To be announced". */
export function formatTravelDate(iso: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return TBA;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return TBA;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Booking timestamp in Bangladesh time. */
export function formatIssued(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" });
  } catch {
    return iso;
  }
}

export const isConfirmed = (t: TicketData) => t.status === "CONFIRMED";
export const statusLabel = (t: TicketData) => (isConfirmed(t) ? "CONFIRMED" : t.status === "CANCELLED" ? "CANCELLED" : String(t.status).toUpperCase());
export const genderLabel = (g: string) => (g === "female" ? "Female" : "Male");

/** Printed on the stub: the data URL of the QR code of the ticket ID. */
export async function ticketQr(reference: string, size = 240): Promise<string> {
  const QR = await import("qrcode");
  return QR.toDataURL(reference, { margin: 0, width: size, errorCorrectionLevel: "M", color: { dark: "#0b1730", light: "#00000000" } });
}
