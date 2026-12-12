/**
 * Premium ticket artwork for download. The on-screen ticket (components/TicketCard.tsx) and this canvas drawing share one
 * visual language: deep navy, champagne gold, serif display type, hairline rules and a perforated stub with a QR code.
 * The downloaded files (PNG and single-page PDF) are rendered from the same booking data the API returned.
 */
import QRCode from "qrcode";
import type { TicketData } from "./types";

export const TICKET_W = 1800;
export const TICKET_H = 800;

const NAVY_0 = "#050a16";
const NAVY_1 = "#0b1426";
const NAVY_2 = "#111d36";
const GOLD = "#d7b46a";
const GOLD_SOFT = "#ecd9a6";
const GOLD_DIM = "#9c8450";
const IVORY = "#f6f1e4";
const MUTED = "#98a3ba";

const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, 'Times New Roman', serif";
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace";

/* ------------------------------ formatting ------------------------------ */

export function formatTravelDate(iso: string | null): string {
  if (!iso) return "To be announced";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function formatBookedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" }) +
    " BST"
  );
}

export const ticketUrl = (reference: string) =>
  `${typeof window !== "undefined" ? window.location.origin : ""}/#/ticket/${encodeURIComponent(reference)}`;

/** QR matrix for the ticket link: rows of booleans (true = dark module). */
export function qrMatrix(text: string): boolean[][] {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const rows: boolean[][] = [];
  for (let y = 0; y < n; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < n; x++) row.push(qr.modules.get(x, y) === 1);
    rows.push(row);
  }
  return rows;
}

/* -------------------------------- drawing -------------------------------- */

type Ctx = CanvasRenderingContext2D;

/** Text with letter-spacing that works in every browser (manual glyph advance). */
function tracked(g: Ctx, text: string, x: number, y: number, spacing: number, align: "left" | "center" | "right" = "left") {
  const chars = [...text];
  const widths = chars.map((c) => g.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cx = align === "left" ? x : align === "center" ? x - total / 2 : x - total;
  const prev = g.textAlign;
  g.textAlign = "left";
  chars.forEach((c, i) => {
    g.fillText(c, cx, y);
    cx += widths[i] + spacing;
  });
  g.textAlign = prev;
}

function fit(g: Ctx, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && g.measureText(`${s}...`).width > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}...`;
}

function wrapLines(g: Ctx, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width <= maxW || !cur) cur = t;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = fit(g, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`, maxW);
    return kept;
  }
  return lines;
}

function diamond(g: Ctx, x: number, y: number, r: number, fill = true) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.closePath();
  if (fill) g.fill();
  else g.stroke();
}

export function drawTicket(canvas: HTMLCanvasElement, t: TicketData, qr: boolean[][]) {
  const W = TICKET_W;
  const H = TICKET_H;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const STUB_X = 1330;
  const cancelled = t.status === "CANCELLED";

  /* base */
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, NAVY_2);
  bg.addColorStop(0.55, NAVY_1);
  bg.addColorStop(1, NAVY_0);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  /* subtle guilloche: concentric hairline arcs from the lower-left, clipped to the main panel */
  g.save();
  g.beginPath();
  g.rect(0, 0, STUB_X, H);
  g.clip();
  g.strokeStyle = "rgba(215,180,106,0.055)";
  g.lineWidth = 1.2;
  for (let r = 120; r < 1500; r += 26) {
    g.beginPath();
    g.arc(-80, H + 120, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();

  /* champagne glow behind the seat number on the stub */
  const glow = g.createRadialGradient(1565, 200, 10, 1565, 200, 330);
  glow.addColorStop(0, "rgba(215,180,106,0.13)");
  glow.addColorStop(1, "rgba(215,180,106,0)");
  g.fillStyle = glow;
  g.fillRect(STUB_X, 0, W - STUB_X, H);

  /* double frame */
  g.strokeStyle = GOLD;
  g.lineWidth = 2.5;
  g.strokeRect(26, 26, W - 52, H - 52);
  g.strokeStyle = "rgba(215,180,106,0.38)";
  g.lineWidth = 1.2;
  g.strokeRect(38, 38, W - 76, H - 76);
  g.fillStyle = GOLD;
  for (const [cx, cy] of [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]]) diamond(g, cx, cy, 8);

  /* ---------- header ---------- */
  const PAD = 96;
  const RX0 = PAD;
  const RX1 = STUB_X - 66;
  g.strokeStyle = GOLD;
  g.lineWidth = 2;
  diamond(g, PAD + 22, 112, 22, false);
  g.fillStyle = GOLD;
  g.font = `600 22px ${SERIF}`;
  g.textAlign = "center";
  g.fillText("K", PAD + 22, 120);
  g.textAlign = "left";

  g.fillStyle = IVORY;
  g.font = `600 34px ${SERIF}`;
  tracked(g, "KUAKATA TOUR 2026", PAD + 66, 108, 7);
  g.fillStyle = GOLD;
  g.font = `600 15px ${SANS}`;
  tracked(g, "LUXURY COACH  |  BOARDING PASS", PAD + 66, 136, 4.5);

  g.fillStyle = MUTED;
  g.font = `600 15px ${SANS}`;
  tracked(g, "ACCOUNTING DEPARTMENT", RX1, 108, 4, "right");
  g.fillStyle = GOLD_DIM;
  g.font = `500 15px ${SANS}`;
  g.font = `600 15px ${SANS}`;
  tracked(g, fit(g, t.busType.toUpperCase(), 420), RX1, 136, 3.5, "right");

  g.strokeStyle = "rgba(215,180,106,0.45)";
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(PAD, 168);
  g.lineTo(RX1, 168);
  g.stroke();

  /* ---------- route ---------- */
  g.fillStyle = GOLD;
  g.font = `600 14px ${SANS}`;
  tracked(g, "DEPARTURE", RX0, 214, 4.5);
  tracked(g, "DESTINATION", RX1, 214, 4.5, "right");
  g.fillStyle = IVORY;
  g.font = `500 62px ${SERIF}`;
  g.textAlign = "left";
  g.fillText(fit(g, t.from, 400), RX0, 280);
  g.textAlign = "right";
  g.fillText(fit(g, t.to, 400), RX1, 280);
  g.textAlign = "left";

  const mid = (RX0 + RX1) / 2;
  g.strokeStyle = GOLD;
  g.lineWidth = 1.5;
  g.setLineDash([2, 9]);
  g.beginPath();
  g.moveTo(RX0 + 320, 262);
  g.lineTo(mid - 30, 262);
  g.moveTo(mid + 30, 262);
  g.lineTo(RX1 - 320, 262);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = GOLD;
  diamond(g, mid, 262, 9);
  g.strokeStyle = "rgba(215,180,106,0.7)";
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(mid, 262, 19, 0, Math.PI * 2);
  g.stroke();

  /* ---------- details ---------- */
  const col = (i: number) => PAD + i * 372;
  const label = (txt: string, x: number, y: number) => {
    g.fillStyle = GOLD_DIM;
    g.font = `600 13px ${SANS}`;
    tracked(g, txt.toUpperCase(), x, y, 3.6);
  };
  const value = (txt: string, x: number, y: number, size = 28, maxW = 340, color = IVORY, family = SERIF, weight = 500) => {
    g.fillStyle = color;
    g.font = `${weight} ${size}px ${family}`;
    g.fillText(fit(g, txt, maxW), x, y);
  };

  g.strokeStyle = "rgba(255,255,255,0.08)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(PAD, 332);
  g.lineTo(RX1, 332);
  g.stroke();

  label("Passenger", col(0), 380);
  value(t.passengerName, col(0), 426, 40, RX1 - PAD, IVORY, SERIF, 600);

  label("Travel date", col(0), 492);
  value(formatTravelDate(t.departureDate), col(0), 530, 25, 350);
  label("Departure time and boarding", col(1), 492);
  g.font = `500 25px ${SERIF}`;
  g.fillStyle = IVORY;
  wrapLines(g, t.departureDetails, 340, 2).forEach((ln, i) => g.fillText(ln, col(1), 530 + i * 32));
  label("Coach", col(2), 492);
  value(t.busName, col(2), 530, 25, 330);
  g.fillStyle = MUTED;
  g.font = `500 17px ${SANS}`;
  g.fillText(fit(g, t.busNumber, 330), col(2), 560);

  g.strokeStyle = "rgba(255,255,255,0.08)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(PAD, 600);
  g.lineTo(RX1, 600);
  g.stroke();

  label("Seat position", col(0), 646);
  g.font = `500 21px ${SERIF}`;
  g.fillStyle = IVORY;
  wrapLines(g, t.seatDescription || "Passenger seat", 340, 2).forEach((ln, i) => g.fillText(ln, col(0), 682 + i * 28));
  label("Booked on", col(1), 646);
  value(formatBookedAt(t.bookedAt), col(1), 684, 22, 340);
  label("Ticket ID", col(2), 646);
  value(t.reference, col(2), 684, 26, 340, GOLD_SOFT, MONO, 600);

  g.fillStyle = "rgba(152,163,186,0.8)";
  g.font = `500 14px ${SANS}`;
  tracked(g, "PRESENT THIS TICKET AT BOARDING  |  NON-TRANSFERABLE", PAD, 738, 2.8);

  /* ---------- perforation ---------- */
  g.strokeStyle = "rgba(215,180,106,0.55)";
  g.lineWidth = 2;
  g.setLineDash([3, 12]);
  g.beginPath();
  g.moveTo(STUB_X, 66);
  g.lineTo(STUB_X, H - 66);
  g.stroke();
  g.setLineDash([]);
  for (const y of [38, H - 38]) {
    g.beginPath();
    g.arc(STUB_X, y, 20, 0, Math.PI * 2);
    g.fillStyle = NAVY_0;
    g.fill();
    g.strokeStyle = GOLD;
    g.lineWidth = 2;
    g.stroke();
  }

  /* ---------- stub ---------- */
  const SC = (STUB_X + W) / 2;
  g.fillStyle = GOLD;
  g.font = `600 14px ${SANS}`;
  tracked(g, "SEAT", SC, 112, 6, "center");
  g.fillStyle = GOLD_SOFT;
  g.font = `500 168px ${SERIF}`;
  g.textAlign = "center";
  g.fillText(t.seatLabel, SC, 268);
  g.textAlign = "left";

  g.font = `700 16px ${SANS}`;
  const sw = 190;
  g.strokeStyle = cancelled ? "#d27a7a" : GOLD;
  g.lineWidth = 1.8;
  g.beginPath();
  g.roundRect(SC - sw / 2, 298, sw, 44, 22);
  g.stroke();
  g.fillStyle = cancelled ? "#e6a0a0" : GOLD;
  tracked(g, cancelled ? "CANCELLED" : "CONFIRMED", SC, 326, 4.5, "center");

  const qn = qr.length;
  const tile = 236;
  const pad = 18;
  const tx = SC - tile / 2;
  const ty = 378;
  g.fillStyle = "#f4efe2";
  g.beginPath();
  g.roundRect(tx, ty, tile, tile, 10);
  g.fill();
  const cell = (tile - pad * 2) / qn;
  g.fillStyle = NAVY_0;
  for (let y = 0; y < qn; y++) for (let x = 0; x < qn; x++) if (qr[y][x]) g.fillRect(tx + pad + x * cell, ty + pad + y * cell, cell + 0.6, cell + 0.6);

  g.fillStyle = MUTED;
  g.font = `600 12px ${SANS}`;
  tracked(g, "SCAN TO VIEW TICKET", SC, 646, 3.5, "center");
  g.fillStyle = GOLD_SOFT;
  g.font = `600 22px ${MONO}`;
  tracked(g, t.reference, SC, 684, 2.5, "center");
}

/* -------------------------------- downloads -------------------------------- */

function trigger(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function render(t: TicketData): HTMLCanvasElement {
  const c = document.createElement("canvas");
  drawTicket(c, t, qrMatrix(ticketUrl(t.reference)));
  return c;
}

const safeName = (t: TicketData) => `Kuakata-Tour-2026-Ticket-${t.reference}`;

export async function downloadTicketPng(t: TicketData) {
  await document.fonts?.ready;
  const c = render(t);
  const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/png"));
  if (!blob) throw new Error("Could not create the image");
  const url = URL.createObjectURL(blob);
  trigger(url, `${safeName(t)}.png`);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** One-page PDF (A4 landscape, ticket artwork embedded as a high-quality JPEG) - dependency-free writer. */
export async function downloadTicketPdf(t: TicketData) {
  await document.fonts?.ready;
  const c = render(t);
  const jpegUrl = c.toDataURL("image/jpeg", 0.95);
  const bin = atob(jpegUrl.slice(jpegUrl.indexOf(",") + 1));
  const jpeg = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);

  const PW = 842;
  const PH = 595;
  const m = 28;
  const scale = Math.min((PW - 2 * m) / TICKET_W, (PH - 2 * m) / TICKET_H);
  const w = TICKET_W * scale;
  const h = TICKET_H * scale;
  const x = (PW - w) / 2;
  const y = (PH - h) / 2;
  const content = `0.02 0.04 0.09 rg 0 0 ${PW} ${PH} re f q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;

  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (d: Uint8Array | string) => {
    const b = typeof d === "string" ? enc.encode(d) : d;
    parts.push(b);
    len += b.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = len;
    push(`${n} 0 obj\n`);
    body();
    push("\nendobj\n");
  };
  push("%PDF-1.4\n");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));
  obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4, () => {
    push(`<< /Type /XObject /Subtype /Image /Width ${TICKET_W} /Height ${TICKET_H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    push(jpeg);
    push("\nendstream");
  });
  obj(5, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  obj(6, () => push(`<< /Title (Kuakata Tour 2026 Ticket ${t.reference}) /Producer (Kuakata Tour Booking) >>`));
  const xref = len;
  push(`xref\n0 7\n0000000000 65535 f \n`);
  for (let i = 1; i <= 6; i++) push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF`);

  const blob = new Blob(parts as BlobPart[], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  trigger(url, `${safeName(t)}.pdf`);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
