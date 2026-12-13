/**
 * Compact print design: the existing luxury boarding pass (navy header, ivory crosshatch paper, champagne frame and
 * perforated stub, same fonts / colours / "Confirmed" badge) reflowed into a taller card so that 4-8 tickets fit one
 * page with a large, scannable QR code. It shows every field of the luxury ticket plus the passenger category.
 * Pure drawing code: it reads ticket data and never touches the database.
 */
import {
  ACCOUNTING,
  CONFIRMED_GREEN,
  GOLD,
  GOLD_DEEP,
  GOLD_DIM,
  GOLD_TXT,
  INK,
  IVORY,
  MONO,
  MUTED_TXT,
  SANS,
  SERIF,
  busMark,
  fit,
  formatBookedAt,
  formatGender,
  formatPhone,
  formatTravelDate,
  hatch,
  ticketBusType,
  tracked,
  wrapLines,
} from "./ticketRender";
import { CATEGORY_LABEL, type PassengerCategory } from "./print/model";
import type { TicketData } from "./types";

export const COMPACT_W = 1400;
export const COMPACT_H = 900;

export function drawCompactTicket(canvas: HTMLCanvasElement, t: TicketData, qr: boolean[][], category: PassengerCategory | null, scale = 1) {
  const W = COMPACT_W;
  const H = COMPACT_H;
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const g = canvas.getContext("2d")!;
  g.scale(scale, scale);
  const STUB_X = 1000;
  const HEAD_B = 120;
  const ROUTE_B = 226;
  const R = 40;
  const cancelled = t.status === "CANCELLED";

  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, R);
  g.clip();

  const paper = g.createLinearGradient(0, 0, 0, H);
  paper.addColorStop(0, "#fdfbf4");
  paper.addColorStop(1, "#f8f3e4");
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  hatch(g, 0, 0, W, H, 30, "rgba(184,150,74,0.14)");

  const stubBg = g.createLinearGradient(0, 0, 0, H);
  stubBg.addColorStop(0, "#f3ead4");
  stubBg.addColorStop(0.55, "#f1e7d0");
  stubBg.addColorStop(1, "#eddfc2");
  g.fillStyle = stubBg;
  g.fillRect(STUB_X, 0, W - STUB_X, H);
  const glow = g.createRadialGradient(1200, 560, 10, 1200, 560, 300);
  glow.addColorStop(0, "rgba(255,246,222,0.85)");
  glow.addColorStop(1, "rgba(255,246,222,0)");
  g.fillStyle = glow;
  g.fillRect(STUB_X, HEAD_B, W - STUB_X, H - HEAD_B);

  g.fillStyle = "rgba(236,231,214,0.78)";
  g.fillRect(0, HEAD_B, STUB_X, ROUTE_B - HEAD_B);
  hatch(g, 0, HEAD_B, STUB_X, ROUTE_B - HEAD_B, 30, "rgba(184,150,74,0.10)");

  const navy = g.createLinearGradient(0, 0, W, 0);
  navy.addColorStop(0, "#0c1630");
  navy.addColorStop(0.42, "#101d3a");
  navy.addColorStop(1, "#172849");
  g.fillStyle = navy;
  g.fillRect(0, 0, W, HEAD_B);
  const sheen = g.createRadialGradient(W * 0.88, 0, 10, W * 0.88, 0, 520);
  sheen.addColorStop(0, "rgba(52,88,160,0.45)");
  sheen.addColorStop(1, "rgba(52,88,160,0)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, W, HEAD_B);
  hatch(g, 0, 0, W, HEAD_B, 30, "rgba(216,193,138,0.15)");
  const rule = g.createLinearGradient(0, 0, W, 0);
  rule.addColorStop(0, "#b8964a");
  rule.addColorStop(0.5, "#ecd9a6");
  rule.addColorStop(1, "#b8964a");
  g.fillStyle = rule;
  g.fillRect(0, HEAD_B - 4, W, 4);
  g.restore();

  /* gold frame */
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
  g.roundRect(16, 16, W - 32, H - 32, R - 16);
  g.stroke();
  g.strokeStyle = "rgba(216,193,138,0.38)";
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(26, 26, W - 52, H - 52, R - 26);
  g.stroke();

  /* ---------- header ---------- */
  const PAD = 64;
  const RX1 = STUB_X - 48;
  g.textAlign = "left";
  g.fillStyle = IVORY;
  g.font = `600 31px ${SERIF}`;
  tracked(g, "KUAKATA TOUR 2026", PAD, 70, 4);
  g.fillStyle = GOLD;
  g.font = `600 15px ${SANS}`;
  tracked(g, "BOARDING PASS", PAD, 98, 4.5);
  g.fillStyle = ACCOUNTING;
  g.font = `600 14px ${SANS}`;
  tracked(g, "ACCOUNTING DEPARTMENT", RX1, 70, 3, "right");
  g.fillStyle = GOLD_DIM;
  g.font = `600 15px ${SANS}`;
  tracked(g, fit(g, ticketBusType(t.busType).toUpperCase(), 360), RX1, 98, 3.2, "right");

  /* ---------- route ---------- */
  g.fillStyle = "#8a6d2f";
  g.font = `600 14px ${SANS}`;
  tracked(g, "DEPARTURE", PAD, 158, 4);
  tracked(g, "DESTINATION", RX1, 158, 4, "right");
  g.fillStyle = INK;
  g.font = `500 46px ${SERIF}`;
  g.textAlign = "left";
  g.fillText(fit(g, t.from, 300), PAD, 206);
  g.textAlign = "right";
  g.fillText(fit(g, t.to, 300), RX1, 206);
  g.textAlign = "left";
  const mid = (PAD + RX1) / 2;
  g.strokeStyle = "#b8964a";
  g.lineWidth = 1.5;
  g.setLineDash([2, 9]);
  g.beginPath();
  g.moveTo(PAD + 230, 192);
  g.lineTo(mid - 50, 192);
  g.moveTo(mid + 50, 192);
  g.lineTo(RX1 - 230, 192);
  g.stroke();
  g.setLineDash([]);
  busMark(g, mid, 188);

  g.strokeStyle = "rgba(184,150,74,0.5)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(PAD, ROUTE_B);
  g.lineTo(RX1, ROUTE_B);
  g.stroke();

  /* ---------- passenger ---------- */
  const label = (txt: string, x: number, y: number) => {
    g.fillStyle = GOLD_TXT;
    g.font = `600 13px ${SANS}`;
    tracked(g, txt.toUpperCase(), x, y, 3.4);
  };
  const value = (txt: string, x: number, y: number, size = 26, maxW = 280, color = INK, family = SERIF, weight = 500) => {
    g.fillStyle = color;
    g.font = `${weight} ${size}px ${family}`;
    g.fillText(fit(g, txt, maxW), x, y);
  };

  label("Passenger", PAD, 268);
  const nameW = RX1 - PAD;
  let size = 56;
  g.font = `600 ${size}px ${SERIF}`;
  while (size > 32 && g.measureText(t.passengerName).width > nameW) {
    size -= 2;
    g.font = `600 ${size}px ${SERIF}`;
  }
  g.fillStyle = INK;
  g.fillText(fit(g, t.passengerName, nameW), PAD, 268 + 14 + size * 0.85);

  /* ---------- details grid: 3 columns ---------- */
  const COLW = (RX1 - PAD) / 3;
  const cx = (i: number) => PAD + i * COLW;
  const row1 = 392;
  const row2 = 498;
  const row3 = 604;
  g.strokeStyle = "rgba(184,150,74,0.5)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(PAD, 352);
  g.lineTo(RX1, 352);
  g.stroke();

  label("Travel date", cx(0), row1);
  g.font = `500 25px ${SERIF}`;
  g.fillStyle = INK;
  wrapLines(g, formatTravelDate(t.departureDate), COLW - 20, 2).forEach((ln, i) => g.fillText(ln, cx(0), row1 + 38 + i * 30));
  label("Departure and boarding", cx(1), row1);
  g.font = `500 25px ${SERIF}`;
  g.fillStyle = INK;
  wrapLines(g, t.departureDetails, COLW - 20, 2).forEach((ln, i) => g.fillText(ln, cx(1), row1 + 38 + i * 30));
  label("Coach", cx(2), row1);
  value(t.busName, cx(2), row1 + 38, 25, COLW - 10);
  g.fillStyle = MUTED_TXT;
  g.font = `500 17px ${SANS}`;
  g.fillText(fit(g, t.busNumber, COLW - 10), cx(2), row1 + 66);

  label("Mobile", cx(0), row2);
  value(formatPhone(t.passengerPhone), cx(0), row2 + 38, 25, COLW - 20);
  label("Gender", cx(1), row2);
  value(formatGender(t.passengerGender), cx(1), row2 + 38, 25, COLW - 20);
  label("Category", cx(2), row2);
  value(category ? CATEGORY_LABEL[category] : "-", cx(2), row2 + 38, 25, COLW - 10);

  label("Booked on", cx(0), row3);
  value(formatBookedAt(t.bookedAt), cx(0), row3 + 36, 21, COLW - 14);
  label("Ticket ID", cx(1), row3);
  value(t.reference, cx(1), row3 + 40, 36, COLW * 2 - 10, GOLD_DEEP, MONO, 700);

  g.strokeStyle = "rgba(184,150,74,0.5)";
  g.beginPath();
  g.moveTo(PAD, 720);
  g.lineTo(RX1, 720);
  g.stroke();
  g.fillStyle = MUTED_TXT;
  g.font = `500 15px ${SANS}`;
  tracked(g, "PRESENT THIS TICKET AT BOARDING  |  NON-TRANSFERABLE", PAD, 770, 2.6);
  g.font = `500 14px ${SANS}`;
  g.fillText(fit(g, `${t.tripName}  ·  ${t.from} to ${t.to}`, RX1 - PAD), PAD, 806);

  /* ---------- perforation + notches ---------- */
  g.strokeStyle = "rgba(168,138,70,0.6)";
  g.lineWidth = 2.4;
  g.setLineDash([4, 11]);
  g.beginPath();
  g.moveTo(STUB_X, HEAD_B + 34);
  g.lineTo(STUB_X, H - 60);
  g.stroke();
  g.setLineDash([]);
  g.save();
  g.globalCompositeOperation = "destination-out";
  for (const y of [0, H]) {
    g.beginPath();
    g.arc(STUB_X, y, 24, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  g.strokeStyle = GOLD;
  g.lineWidth = 3;
  for (const y of [0, H]) {
    g.beginPath();
    g.arc(STUB_X, y, 24, 0, Math.PI * 2);
    g.stroke();
  }

  /* ---------- stub ---------- */
  const SC = (STUB_X + W) / 2;
  g.fillStyle = "#8a6d2f";
  g.font = `600 14px ${SANS}`;
  tracked(g, "SEAT", SC, 170, 6, "center");
  g.fillStyle = INK;
  g.font = `500 138px ${SERIF}`;
  g.textAlign = "center";
  g.fillText(t.seatLabel, SC, 306);
  g.textAlign = "left";

  if (cancelled) {
    g.font = `700 16px ${SANS}`;
    const sw = 190;
    g.strokeStyle = "#b03a3a";
    g.lineWidth = 1.8;
    g.beginPath();
    g.roundRect(SC - sw / 2, 334, sw, 42, 21);
    g.stroke();
    g.fillStyle = "#9b2c2c";
    tracked(g, "CANCELLED", SC, 361, 4.5, "center");
  } else {
    g.font = `700 18px ${SANS}`;
    const text = "Confirmed";
    const spacing = 2;
    const textW = [...text].reduce((a, c) => a + g.measureText(c).width, 0) + spacing * (text.length - 1);
    const checkW = 18;
    const gap = 11;
    const padX = 28;
    const bw = padX * 2 + checkW + gap + textW;
    const bh = 44;
    const bx = SC - bw / 2;
    const by = 334;
    g.fillStyle = CONFIRMED_GREEN;
    g.beginPath();
    g.roundRect(bx, by, bw, bh, bh / 2);
    g.fill();
    const x0 = bx + padX;
    const y0 = by + bh / 2;
    g.strokeStyle = "#ffffff";
    g.lineWidth = 3;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(x0 + 1, y0 + 0.5);
    g.lineTo(x0 + 6.5, y0 + 6);
    g.lineTo(x0 + 17, y0 - 6);
    g.stroke();
    g.lineCap = "butt";
    g.lineJoin = "miter";
    g.fillStyle = "#ffffff";
    tracked(g, text, x0 + checkW + gap, by + bh / 2 + 6.5, spacing);
  }

  const qn = qr.length;
  const tile = 288;
  const pad = 20;
  const tx = SC - tile / 2;
  const ty = 414;
  g.fillStyle = "#fffdf6";
  g.beginPath();
  g.roundRect(tx, ty, tile, tile, 12);
  g.fill();
  g.strokeStyle = "#d8c18a";
  g.lineWidth = 1.5;
  g.stroke();
  const cell = (tile - pad * 2) / qn;
  g.fillStyle = "#050a16";
  for (let y = 0; y < qn; y++) for (let x = 0; x < qn; x++) if (qr[y][x]) g.fillRect(tx + pad + x * cell, ty + pad + y * cell, cell + 0.6, cell + 0.6);

  g.fillStyle = MUTED_TXT;
  g.font = `600 13px ${SANS}`;
  tracked(g, "SCAN TO VIEW TICKET", SC, 742, 3.4, "center");
  g.fillStyle = GOLD_DEEP;
  g.font = `700 30px ${MONO}`;
  tracked(g, t.reference, SC, 800, 2, "center");
}
