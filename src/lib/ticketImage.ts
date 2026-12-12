import { COLLEGE_NAME, DEPARTMENT_NAME, TOUR_NAME } from "./brand";
import { formatIssued, formatTravelDate, genderLabel, isConfirmed, statusLabel, ticketQr } from "./ticketFormat";
import type { TicketData } from "./types";

/**
 * Draws the premium ticket on a canvas and returns it as a PNG. It mirrors the on-screen <TicketCard> (same palette, same
 * fields, same perforated stub) so a downloaded ticket looks exactly like the one on the page.
 */

const W = 1600;
const H = 800;
const SCALE = 2;
const STUB_X = 1210;
const NAVY = "#0b1730";
const NAVY2 = "#16305c";
const GOLD = "#d4a94a";
const GOLD_SOFT = "#f2dca0";
const IVORY = "#fbf7ec";
const INK = "#0b1730";
const MUTED = "#8a7a52";
const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif";
const SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

export async function renderTicketCanvas(t: TicketData): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext("2d") as Ctx;
  g.scale(SCALE, SCALE);
  const qr = await loadImage(await ticketQr(t.reference, 360)).catch(() => null);

  const track = (px: number) => {
    if ("letterSpacing" in g) g.letterSpacing = `${px}px`;
  };
  const text = (s: string, x: number, y: number, o: { font: string; color: string; align?: CanvasTextAlign; track?: number; max?: number }) => {
    let font = o.font;
    g.font = font;
    track(o.track ?? 0);
    if (o.max) {
      // shrink to fit
      let size = parseInt(/(\d+)px/.exec(font)![1], 10);
      while (g.measureText(s).width > o.max && size > 12) {
        size -= 1;
        font = font.replace(/\d+px/, `${size}px`);
        g.font = font;
      }
    }
    g.fillStyle = o.color;
    g.textAlign = o.align ?? "left";
    g.textBaseline = "alphabetic";
    g.fillText(s, x, y);
    track(0);
  };
  const label = (s: string, x: number, y: number, align: CanvasTextAlign = "left") =>
    text(s.toUpperCase(), x, y, { font: `700 15px ${SANS}`, color: MUTED, track: 3, align });
  const value = (s: string, x: number, y: number, max: number, size = 30) => text(s, x, y, { font: `700 ${size}px ${SERIF}`, color: INK, max });

  // ---- card with perforation notches (cut out of the bitmap itself, so they are transparent) ----
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  };
  const border = g.createLinearGradient(0, 0, W, H);
  border.addColorStop(0, "#f2dca0");
  border.addColorStop(0.5, "#b88a2e");
  border.addColorStop(1, "#f2dca0");
  rr(0, 0, W, H, 40);
  g.fillStyle = border;
  g.fill();
  rr(5, 5, W - 10, H - 10, 35);
  g.fillStyle = IVORY;
  g.fill();

  g.save();
  rr(5, 5, W - 10, H - 10, 35);
  g.clip();

  // faint lattice on the ivory body
  g.strokeStyle = "rgba(184,138,46,0.07)";
  g.lineWidth = 1;
  for (let i = -H; i < W; i += 34) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + H, H);
    g.stroke();
    g.beginPath();
    g.moveTo(i + H, 0);
    g.lineTo(i, H);
    g.stroke();
  }

  // header
  const hg = g.createLinearGradient(0, 0, W, 0);
  hg.addColorStop(0, NAVY);
  hg.addColorStop(1, NAVY2);
  g.fillStyle = hg;
  g.fillRect(0, 0, W, 218);
  g.strokeStyle = "rgba(227,185,90,0.13)";
  for (let x = -20; x < W + 40; x += 36) {
    for (let y = -18; y < 238; y += 36) {
      g.beginPath();
      g.moveTo(x, y + 18);
      g.lineTo(x + 18, y);
      g.lineTo(x + 36, y + 18);
      g.lineTo(x + 18, y + 36);
      g.closePath();
      g.stroke();
    }
  }
  g.fillStyle = GOLD;
  g.fillRect(0, 218, W, 5);

  text("LUXURY COACH  ·  BOARDING PASS", 70, 62, { font: `700 18px ${SANS}`, color: GOLD, track: 5 });
  text(COLLEGE_NAME.toUpperCase(), 70, 138, { font: `700 68px ${SERIF}`, color: "#ffffff", track: 3, max: 1100 });
  g.fillStyle = GOLD;
  g.fillRect(70, 160, 90, 3);
  text(`${DEPARTMENT_NAME.toUpperCase()}   ·   ${TOUR_NAME.toUpperCase()}`, 70, 196, { font: `600 22px ${SANS}`, color: GOLD_SOFT, track: 4 });
  // monogram
  g.strokeStyle = GOLD;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(W - 120, 106, 56, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 1;
  g.beginPath();
  g.arc(W - 120, 106, 47, 0, Math.PI * 2);
  g.stroke();
  text("K", W - 120, 128, { font: `700 62px ${SERIF}`, color: GOLD, align: "center" });

  // route band
  g.fillStyle = "rgba(11,23,48,0.04)";
  g.fillRect(0, 223, STUB_X, 118);
  label("Departure", 70, 262);
  value(t.from, 70, 316, 420, 46);
  label("Destination", STUB_X - 70, 262, "right");
  g.textAlign = "right";
  text(t.to, STUB_X - 70, 316, { font: `700 46px ${SERIF}`, color: INK, align: "right", max: 420 });
  // dotted line with a coach in the middle
  const mx = (70 + STUB_X - 70) / 2;
  g.strokeStyle = GOLD;
  g.lineWidth = 2.5;
  g.setLineDash([2, 9]);
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(540, 292);
  g.lineTo(mx - 52, 292);
  g.moveTo(mx + 52, 292);
  g.lineTo(STUB_X - 540 + 70, 292);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = NAVY;
  rr(mx - 38, 268, 76, 38, 10);
  g.fill();
  g.fillStyle = GOLD_SOFT;
  for (let i = 0; i < 4; i++) {
    rr(mx - 30 + i * 15, 275, 11, 11, 2);
    g.fill();
  }
  g.fillStyle = GOLD;
  g.fillRect(mx - 38, 292, 76, 3);
  g.fillStyle = NAVY;
  for (const dx of [-22, 22]) {
    g.beginPath();
    g.arc(mx + dx, 308, 6.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = IVORY;
    g.lineWidth = 2;
    g.stroke();
  }
  g.fillStyle = GOLD;
  g.fillRect(70, 341, STUB_X - 140, 1.5);

  // fields
  const c1 = 70;
  const c2 = 560;
  const c3 = 880;
  label("Passenger", c1, 392);
  value(t.passengerName, c1, 446, 560, 44);
  label("Phone", c3, 392);
  value(t.phone ?? "Not provided", c3, 442, STUB_X - c3 - 50, 30);

  label("Departure date", c1, 506);
  value(formatTravelDate(t.departureDate), c1, 548, c2 - c1 - 30, 27);
  label("Departure time & point", c2, 506);
  value(t.departure, c2, 548, c3 - c2 + 150, 27);
  label("Gender", c3 + 330, 506);
  value(genderLabel(t.gender), c3 + 330, 548, 120, 27);

  label("Coach", c1, 612);
  value(`${t.busName} · ${t.busType}`, c1, 654, c2 - c1 - 30, 24);
  label("Bus number", c2, 612);
  value(t.busNumber, c2, 654, c3 - c2 - 30, 24);
  label("Booking code", c3, 612);
  text(t.bookingCode ?? "Issued by organiser", c3, 654, { font: `700 24px ${MONO}`, color: INK, max: STUB_X - c3 - 50 });

  label("Seat location", c1, 716);
  text(t.seatDescription || "Reserved seat", c1, 752, { font: `500 21px ${SANS}`, color: INK, max: c3 - c1 - 40 });
  label("Issued", c3, 716);
  text(formatIssued(t.bookedAt), c3, 752, { font: `600 21px ${SANS}`, color: INK, max: STUB_X - c3 - 50 });

  // stub
  g.fillStyle = "#f1e8cf";
  g.fillRect(STUB_X, 223, W - STUB_X, H);
  const cx = STUB_X + (W - STUB_X) / 2;
  label("Seat", cx, 280, "center");
  text(t.seatLabel, cx, 400, { font: `700 140px ${SERIF}`, color: INK, align: "center", max: 300 });
  const ok = isConfirmed(t);
  g.fillStyle = ok ? "#14805f" : "#c23b3b";
  rr(cx - 100, 424, 200, 48, 24);
  g.fill();
  text(statusLabel(t), cx, 456, { font: `800 18px ${SANS}`, color: "#ffffff", align: "center", track: 3 });
  if (qr) {
    g.fillStyle = "#ffffff";
    rr(cx - 84, 498, 168, 168, 12);
    g.fill();
    g.drawImage(qr, cx - 72, 510, 144, 144);
  }
  label("Ticket ID", cx, 706, "center");
  text(t.reference, cx, 746, { font: `700 30px ${MONO}`, color: INK, align: "center", track: 2 });

  // cancelled stamp
  if (!ok) {
    g.save();
    g.translate(STUB_X / 2, 540);
    g.rotate(-0.22);
    g.globalAlpha = 0.16;
    text("CANCELLED", 0, 0, { font: `800 170px ${SANS}`, color: "#c23b3b", align: "center", track: 8 });
    g.restore();
  }

  // perforation
  g.strokeStyle = "#cdbd8c";
  g.lineWidth = 3;
  g.setLineDash([3, 11]);
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(STUB_X, 262);
  g.lineTo(STUB_X, H - 40);
  g.stroke();
  g.setLineDash([]);

  // inner hairline frame
  g.strokeStyle = "rgba(184,138,46,0.55)";
  g.lineWidth = 1.5;
  rr(16, 16, W - 32, H - 32, 26);
  g.stroke();
  g.restore();

  // notches (true transparency)
  g.globalCompositeOperation = "destination-out";
  for (const y of [0, H]) {
    g.beginPath();
    g.arc(STUB_X, y, 22, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  return canvas;
}

export async function downloadTicketPng(t: TicketData) {
  const canvas = await renderTicketCanvas(t);
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("Could not create the ticket image.");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `KuakataTour2026-Ticket-${t.reference}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
