/**
 * Premium ticket artwork for download. The on-screen ticket (components/TicketCard.tsx) and this canvas drawing share one
 * visual language: deep navy header with a diamond pattern, warm ivory crosshatch body, champagne gold frame and rules,
 * serif display type and a perforated champagne stub with a QR code.
 * The downloaded files (PNG and single-page PDF) are rendered from the same booking data the API returned.
 */
import QRCode from "qrcode";
import type { TicketData } from "./types";

export const TICKET_W = 1800;
export const TICKET_H = 800;

export const GOLD = "#d7b46a";
export const GOLD_SOFT = "#ecd9a6";
export const GOLD_DIM = "#9c8450";
export const IVORY = "#f6f1e4";
/** "Accounting Department" in the header: a slightly brighter steel-blue than before (#98a3ba), still quiet next to the gold. */
export const ACCOUNTING = "#bcc6da";
/** Background of the "Confirmed" status badge. */
export const CONFIRMED_GREEN = "#14805F";
// Inks for text on the ivory / champagne areas of the premium background.
export const INK = "#101d3a";
export const GOLD_TXT = "#8a6f33";
export const GOLD_DEEP = "#7a5c1c";
export const MUTED_TXT = "#5d6781";
/** Colour of the area around the ticket in the PDF page (and behind the rounded corners of the flattened JPEG). */
const PAGE = "#f4efe2";

export const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, 'Times New Roman', 'Noto Sans Bengali', serif";
export const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans Bengali', sans-serif";
export const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace";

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

/** Bus type for the ticket: the admin-entered value without the words "Luxury Coach" (they are not printed on the ticket). */
export function ticketBusType(busType: string): string {
  return busType.replace(/\bluxury\s+coach\b/gi, "").replace(/\s{2,}/g, " ").trim();
}

/** Passenger gender as stored ("male" | "female"), shown capitalised. */
export function formatGender(g: string): string {
  return g ? g.charAt(0).toUpperCase() + g.slice(1) : "";
}

/** The mobile number exactly as the passenger entered it; a dash when the (optional) field was left empty at booking. */
export function formatPhone(p: string | null | undefined): string {
  return p && p.trim() ? p.trim() : "\u2014";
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

export type Ctx = CanvasRenderingContext2D;

/** Text with letter-spacing that works in every browser (manual glyph advance). */
export function tracked(g: Ctx, text: string, x: number, y: number, spacing: number, align: "left" | "center" | "right" = "left") {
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

export interface HeaderMetrics {
  /** left edge / right edge of the header content */
  x0: number;
  x1: number;
  /** baselines of the first (college / tour title) and second (department / boarding pass) lines */
  y1: number;
  y2: number;
  collegeSize: number;
  deptSize: number;
  tourSize: number;
  tourSpacing: number;
  subSize: number;
}

export const COLLEGE_NAME = "Satkhira Govt. College";
export const DEPARTMENT_NAME = "Accounting Department";
export const TOUR_TITLE = "KUAKATA TOUR 2026";

function trackedWidth(g: Ctx, text: string, spacing: number) {
  return [...text].reduce((a, c) => a + g.measureText(c).width, 0) + spacing * Math.max(0, [...text].length - 1);
}

/**
 * Ticket header text shared by the PDF/PNG ticket and the compact print ticket.
 * Left: college name (most prominent) with the department smaller underneath. Right: the tour title with a quiet
 * second line (boarding pass / coach type). The sizes shrink automatically if the two blocks would collide.
 */
export function drawTicketHeader(g: Ctx, t: TicketData, m: HeaderMetrics) {
  let college = m.collegeSize;
  let tour = m.tourSize;
  const gap = 56;
  const widths = () => {
    g.font = `600 ${college}px ${SERIF}`;
    const wl = g.measureText(COLLEGE_NAME).width;
    g.font = `600 ${tour}px ${SERIF}`;
    const wr = trackedWidth(g, TOUR_TITLE, m.tourSpacing * (tour / m.tourSize));
    return [wl, wr];
  };
  for (let i = 0; i < 20; i++) {
    const [wl, wr] = widths();
    if (wl + wr + gap <= m.x1 - m.x0) break;
    college -= 1;
    tour -= 0.6;
  }
  const spacing = m.tourSpacing * (tour / m.tourSize);

  g.textAlign = "left";
  g.fillStyle = IVORY;
  g.font = `600 ${college}px ${SERIF}`;
  g.fillText(COLLEGE_NAME, m.x0, m.y1);
  g.fillStyle = ACCOUNTING;
  g.font = `600 ${m.deptSize}px ${SANS}`;
  tracked(g, DEPARTMENT_NAME.toUpperCase(), m.x0, m.y2, m.deptSize * 0.2);

  g.fillStyle = IVORY;
  g.font = `600 ${tour}px ${SERIF}`;
  tracked(g, TOUR_TITLE, m.x1, m.y1, spacing, "right");
  g.font = `600 ${m.subSize}px ${SANS}`;
  const bus = `· ${ticketBusType(t.busType).toUpperCase()}`;
  const busW = Math.min(trackedWidth(g, bus, m.subSize * 0.2), 300);
  g.fillStyle = GOLD_DIM;
  tracked(g, fit(g, bus, 300), m.x1, m.y2, m.subSize * 0.2, "right");
  g.fillStyle = GOLD;
  tracked(g, "BOARDING PASS", m.x1 - busW - m.subSize * 0.7, m.y2, m.subSize * 0.2, "right");
}

export function fit(g: Ctx, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && g.measureText(`${s}...`).width > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}...`;
}

export function wrapLines(g: Ctx, text: string, maxW: number, maxLines: number): string[] {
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

/** Diamond crosshatch: two families of 45 degree hairlines, `step` px apart horizontally. */
export function hatch(g: Ctx, x: number, y: number, w: number, h: number, step: number, color: string) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = color;
  g.lineWidth = 1.1;
  g.beginPath();
  for (let d = -h; d < w + h; d += step) {
    g.moveTo(x + d, y);
    g.lineTo(x + d + h, y + h);
    g.moveTo(x + d + h, y);
    g.lineTo(x + d, y + h);
  }
  g.stroke();
  g.restore();
}

/** Minimal front-view bus mark: navy body, champagne windows and stripe, two wheels. */
export function busMark(g: Ctx, cx: number, cy: number) {
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(cx - 34, cy - 24, 68, 38, 11);
  g.fill();
  g.fillStyle = GOLD_SOFT;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.roundRect(cx - 25 + i * 16, cy - 16, 11, 12, 2.5);
    g.fill();
  }
  g.fillStyle = "#d8c18a";
  g.fillRect(cx - 34, cy - 1, 68, 3.2);
  for (const dx of [-19, 19]) {
    g.beginPath();
    g.arc(cx + dx, cy + 15, 7.5, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
    g.strokeStyle = "#faf8f0";
    g.lineWidth = 2.4;
    g.stroke();
  }
}

/** `scale` (default 1) renders the same artwork at a higher resolution for print; the design itself is unchanged. */
export function drawTicket(canvas: HTMLCanvasElement, t: TicketData, qr: boolean[][], scale = 1) {
  const W = TICKET_W;
  const H = TICKET_H;
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const g = canvas.getContext("2d")!;
  g.scale(scale, scale);
  const STUB_X = 1330;
  const cancelled = t.status === "CANCELLED";

  const R = 44; // outer corner radius
  const HEAD_B = 170; // bottom edge of the navy header band
  const ROUTE_B = 332; // bottom edge of the pale route band

  /* everything below is clipped to the rounded ticket outline (corners stay transparent in the PNG) */
  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, R);
  g.clip();

  /* warm ivory paper with a very faint diamond crosshatch */
  const paper = g.createLinearGradient(0, 0, 0, H);
  paper.addColorStop(0, "#fdfbf4");
  paper.addColorStop(1, "#f8f3e4");
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  hatch(g, 0, 0, W, H, 34, "rgba(184,150,74,0.14)");

  /* champagne stub panel */
  const stubBg = g.createLinearGradient(0, 0, 0, H);
  stubBg.addColorStop(0, "#f3ead4");
  stubBg.addColorStop(0.55, "#f1e7d0");
  stubBg.addColorStop(1, "#eddfc2");
  g.fillStyle = stubBg;
  g.fillRect(STUB_X, 0, W - STUB_X, H);
  const glow = g.createRadialGradient(1590, 470, 10, 1590, 470, 340);
  glow.addColorStop(0, "rgba(255,246,222,0.85)");
  glow.addColorStop(1, "rgba(255,246,222,0)");
  g.fillStyle = glow;
  g.fillRect(STUB_X, HEAD_B, W - STUB_X, H - HEAD_B);

  /* pale band behind the route row */
  g.fillStyle = "rgba(236,231,214,0.78)";
  g.fillRect(0, HEAD_B, STUB_X, ROUTE_B - HEAD_B);
  hatch(g, 0, HEAD_B, STUB_X, ROUTE_B - HEAD_B, 34, "rgba(184,150,74,0.10)");

  /* deep navy header across the full width, diamond pattern and champagne rule */
  const navy = g.createLinearGradient(0, 0, W, 0);
  navy.addColorStop(0, "#0c1630");
  navy.addColorStop(0.42, "#101d3a");
  navy.addColorStop(1, "#172849");
  g.fillStyle = navy;
  g.fillRect(0, 0, W, HEAD_B);
  const sheen = g.createRadialGradient(W * 0.88, 0, 10, W * 0.88, 0, 620);
  sheen.addColorStop(0, "rgba(52,88,160,0.45)");
  sheen.addColorStop(1, "rgba(52,88,160,0)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, W, HEAD_B);
  hatch(g, 0, 0, W, HEAD_B, 34, "rgba(216,193,138,0.15)");
  const rule = g.createLinearGradient(0, 0, W, 0);
  rule.addColorStop(0, "#b8964a");
  rule.addColorStop(0.5, "#ecd9a6");
  rule.addColorStop(1, "#b8964a");
  g.fillStyle = rule;
  g.fillRect(0, HEAD_B - 4, W, 4);
  g.restore();

  /* gold frame: outer ring plus two fine inner lines */
  const ring = g.createLinearGradient(0, 0, W, H);
  ring.addColorStop(0, "#c9a85c");
  ring.addColorStop(0.5, "#ecd9a6");
  ring.addColorStop(1, "#c9a85c");
  g.strokeStyle = ring;
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(3, 3, W - 6, H - 6, R - 3);
  g.stroke();
  g.strokeStyle = "rgba(216,193,138,0.8)";
  g.lineWidth = 1.6;
  g.beginPath();
  g.roundRect(17, 17, W - 34, H - 34, R - 17);
  g.stroke();
  g.strokeStyle = "rgba(216,193,138,0.38)";
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(28, 28, W - 56, H - 56, R - 28);
  g.stroke();

  /* ---------- header ---------- */
  const PAD = 96;
  const RX0 = PAD;
  const RX1 = STUB_X - 66;
  drawTicketHeader(g, t, { x0: PAD, x1: RX1, y1: 104, y2: 140, collegeSize: 46, deptSize: 17, tourSize: 32, tourSpacing: 6, subSize: 15 });

  /* ---------- route ---------- */
  g.fillStyle = "#8a6d2f";
  g.font = `600 14px ${SANS}`;
  tracked(g, "DEPARTURE", RX0, 214, 4.5);
  tracked(g, "DESTINATION", RX1, 214, 4.5, "right");
  g.fillStyle = INK;
  g.font = `500 62px ${SERIF}`;
  g.textAlign = "left";
  g.fillText(fit(g, t.from, 400), RX0, 280);
  g.textAlign = "right";
  g.fillText(fit(g, t.to, 400), RX1, 280);
  g.textAlign = "left";

  const mid = (RX0 + RX1) / 2;
  g.strokeStyle = "#b8964a";
  g.lineWidth = 1.5;
  g.setLineDash([2, 9]);
  g.beginPath();
  g.moveTo(RX0 + 320, 262);
  g.lineTo(mid - 52, 262);
  g.moveTo(mid + 52, 262);
  g.lineTo(RX1 - 320, 262);
  g.stroke();
  g.setLineDash([]);
  busMark(g, mid, 258);

  /* ---------- details ---------- */
  const col = (i: number) => PAD + i * 372;
  const label = (txt: string, x: number, y: number) => {
    g.fillStyle = GOLD_TXT;
    g.font = `600 13px ${SANS}`;
    tracked(g, txt.toUpperCase(), x, y, 3.6);
  };
  const value = (txt: string, x: number, y: number, size = 28, maxW = 340, color = INK, family = SERIF, weight = 500) => {
    g.fillStyle = color;
    g.font = `${weight} ${size}px ${family}`;
    g.fillText(fit(g, txt, maxW), x, y);
  };

  g.strokeStyle = "rgba(184,150,74,0.5)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(PAD, 332);
  g.lineTo(RX1, 332);
  g.stroke();

  label("Passenger", col(0), 380);
  value(t.passengerName, col(0), 426, 40, RX1 - PAD, INK, SERIF, 600);

  label("Travel date", col(0), 492);
  value(formatTravelDate(t.departureDate), col(0), 530, 25, 350);
  label("Departure time and boarding", col(1), 492);
  g.font = `500 25px ${SERIF}`;
  g.fillStyle = INK;
  wrapLines(g, t.departureDetails, 340, 2).forEach((ln, i) => g.fillText(ln, col(1), 530 + i * 32));
  label("Coach", col(2), 492);
  value(t.busName, col(2), 530, 25, 330);
  g.fillStyle = MUTED_TXT;
  g.font = `500 17px ${SANS}`;
  g.fillText(fit(g, t.busNumber, 330), col(2), 560);

  g.strokeStyle = "rgba(184,150,74,0.5)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(PAD, 600);
  g.lineTo(RX1, 600);
  g.stroke();

  /* four columns on the last row (Mobile, Gender, Booked on, Ticket ID) */
  const col4 = (i: number) => PAD + i * 292;
  label("Mobile", col4(0), 646);
  value(formatPhone(t.passengerPhone), col4(0), 684, 24, 272);
  label("Gender", col4(1), 646);
  value(formatGender(t.passengerGender), col4(1), 684, 24, 272);
  label("Booked on", col4(2), 646);
  value(formatBookedAt(t.bookedAt), col4(2), 684, 20, 272);
  label("Ticket ID", col4(3), 646);
  value(t.reference, col4(3), 684, 24, 272, GOLD_DEEP, MONO, 600);

  g.fillStyle = MUTED_TXT;
  g.font = `500 14px ${SANS}`;
  tracked(g, "PRESENT THIS TICKET AT BOARDING  |  NON-TRANSFERABLE", PAD, 738, 2.8);

  /* ---------- perforation ---------- */
  g.strokeStyle = "rgba(168,138,70,0.6)";
  g.lineWidth = 2.4;
  g.setLineDash([4, 11]);
  g.beginPath();
  g.moveTo(STUB_X, HEAD_B + 34);
  g.lineTo(STUB_X, H - 64);
  g.stroke();
  g.setLineDash([]);
  /* half-circle notches punched out of the top and bottom edges */
  g.save();
  g.globalCompositeOperation = "destination-out";
  for (const y of [0, H]) {
    g.beginPath();
    g.arc(STUB_X, y, 26, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  g.strokeStyle = GOLD;
  g.lineWidth = 3;
  for (const y of [0, H]) {
    g.beginPath();
    g.arc(STUB_X, y, 26, 0, Math.PI * 2);
    g.stroke();
  }

  /* ---------- stub ---------- */
  const SC = (STUB_X + W) / 2;
  g.fillStyle = GOLD;
  g.font = `600 14px ${SANS}`;
  tracked(g, "SEAT", SC, 112, 6, "center");
  g.fillStyle = INK;
  g.font = `500 150px ${SERIF}`;
  g.textAlign = "center";
  g.fillText(t.seatLabel, SC, 330);
  g.textAlign = "left";

  if (cancelled) {
    g.font = `700 16px ${SANS}`;
    const sw = 190;
    g.strokeStyle = "#b03a3a";
    g.lineWidth = 1.8;
    g.beginPath();
    g.roundRect(SC - sw / 2, 354, sw, 42, 21);
    g.stroke();
    g.fillStyle = "#9b2c2c";
    tracked(g, "CANCELLED", SC, 381, 4.5, "center");
  } else {
    /* check mark + "Confirmed" on a solid #14805F pill; the check is a vector path so it never depends on installed fonts */
    g.font = `700 18px ${SANS}`;
    const label = "Confirmed";
    const spacing = 2;
    const textW = [...label].reduce((a, c) => a + g.measureText(c).width, 0) + spacing * (label.length - 1);
    const checkW = 18;
    const gap = 11;
    const padX = 28;
    const bw = padX * 2 + checkW + gap + textW;
    const bh = 44;
    const bx = SC - bw / 2;
    const by = 354;
    g.fillStyle = CONFIRMED_GREEN;
    g.beginPath();
    g.roundRect(bx, by, bw, bh, bh / 2);
    g.fill();
    const cx0 = bx + padX;
    const cy0 = by + bh / 2;
    g.strokeStyle = "#ffffff";
    g.lineWidth = 3;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(cx0 + 1, cy0 + 0.5);
    g.lineTo(cx0 + 6.5, cy0 + 6);
    g.lineTo(cx0 + 17, cy0 - 6);
    g.stroke();
    g.lineCap = "butt";
    g.lineJoin = "miter";
    g.fillStyle = "#ffffff";
    tracked(g, label, cx0 + checkW + gap, by + bh / 2 + 6.5, spacing);
  }

  const qn = qr.length;
  const tile = 206;
  const pad = 15;
  const tx = SC - tile / 2;
  const ty = 424;
  g.fillStyle = "#fffdf6";
  g.beginPath();
  g.roundRect(tx, ty, tile, tile, 10);
  g.fill();
  g.strokeStyle = "#d8c18a";
  g.lineWidth = 1.5;
  g.stroke();
  const cell = (tile - pad * 2) / qn;
  g.fillStyle = "#050a16";
  for (let y = 0; y < qn; y++) for (let x = 0; x < qn; x++) if (qr[y][x]) g.fillRect(tx + pad + x * cell, ty + pad + y * cell, cell + 0.6, cell + 0.6);

  g.fillStyle = MUTED_TXT;
  g.font = `600 12px ${SANS}`;
  tracked(g, "SCAN TO VIEW TICKET", SC, 664, 3.5, "center");
  g.fillStyle = GOLD_DEEP;
  g.font = `600 22px ${MONO}`;
  tracked(g, t.reference, SC, 700, 2.5, "center");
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
  // JPEG has no alpha: flatten the rounded-corner ticket onto the page colour first.
  const flat = document.createElement("canvas");
  flat.width = c.width;
  flat.height = c.height;
  const fg = flat.getContext("2d")!;
  fg.fillStyle = PAGE;
  fg.fillRect(0, 0, flat.width, flat.height);
  fg.drawImage(c, 0, 0);
  const jpegUrl = flat.toDataURL("image/jpeg", 0.95);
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
  const content = `0.957 0.937 0.886 rg 0 0 ${PW} ${PH} re f q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;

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
