/**
 * Seat Plan document renderer (browser only).
 *
 * ONE drawing routine (`drawPage`) paints every page of the document onto a canvas. The on-screen preview, the PDF
 * export and the print view all use it, so what the admin previews is exactly what is exported and printed. All
 * geometry is in millimetres; `pxPerMm` only decides the resolution.
 *
 * The bus diagram is generated from the snapshot's real seat coordinates (`PlanSeat.x / z`, produced by the same
 * `buildLayout` engine that draws the 3D bus). Nothing is hard-coded to 45 seats.
 */
import { DRIVER_SEAT_DZ, WHEEL_DZ } from "../layout";
import {
  CATEGORY_LABEL,
  formatPlanDate,
  formatPlanDay,
  pageSize,
  type PassengerCategory,
  type PdfOptions,
  type PlanPassenger,
  type PlanSnapshot,
} from "./model";

/* --------------------------------- typography -------------------------------- */

const SANS = "Arial, 'Helvetica Neue', Helvetica, 'Liberation Sans', 'Noto Sans Bengali', sans-serif";
const SERIF = "Georgia, 'Times New Roman', 'Liberation Serif', 'Noto Sans Bengali', serif";
const PT = 25.4 / 72; // 1 pt in mm
type G = CanvasRenderingContext2D;

const INK = "#0f172a";
const MUTED = "#475569";
const RULE = "#94a3b8";

interface Look {
  fill: string;
  stroke: string;
  text: string;
  badge: string;
}
/** Neutral slate / soft rose / blue. Each also has a one-letter badge so the chart still reads in black-and-white print. */
export const LOOK: Record<PassengerCategory, Look> = {
  TEACHER: { fill: "#475569", stroke: "#1e293b", text: "#ffffff", badge: "T" },
  FEMALE_STUDENT: { fill: "#f8cfda", stroke: "#a02a4d", text: "#4a1020", badge: "F" },
  MALE_STUDENT: { fill: "#2f6db5", stroke: "#173a6b", text: "#ffffff", badge: "M" },
};

const font = (pt: number, weight: 400 | 600 | 700 = 400, family = SANS) => `${weight} ${(pt * PT).toFixed(3)}px ${family}`;

/* ---------------------------------- model ---------------------------------- */

export type StatusLabel = "LIVE PREVIEW" | "DRAFT" | "FINALIZED" | "SUPERSEDED";

export interface DocMeta {
  status: StatusLabel;
  /** null for the live preview (not stored yet) */
  version: number | null;
  generatedAt: string;
  finalizedAt?: string | null;
}

export type PageSpec =
  | { kind: "layout" }
  | { kind: "list"; from: number; to: number; first: boolean; last: boolean; tailOnly: boolean };

export interface DocPlan {
  paper: { w: number; h: number };
  pages: PageSpec[];
}

interface Metrics {
  w: number;
  h: number;
  f: number;
  m: number;
  headerH: number;
  contH: number;
  footH: number;
  summaryH: number;
  rowH: number;
  headH: number;
  sigH: number;
  bottom: number;
}

function metricsFor(paper: { w: number; h: number }): Metrics {
  const f = Math.min(1.15, Math.max(0.72, Math.min(paper.w, paper.h) / 210));
  const m = 10 * f;
  return {
    w: paper.w,
    h: paper.h,
    f,
    m,
    headerH: 31 * f,
    contH: 15 * f,
    footH: 9 * f,
    summaryH: 9 * f,
    rowH: 6.1 * f,
    headH: 7 * f,
    sigH: 33 * f,
    bottom: paper.h - m - 9 * f,
  };
}

const unallocatedLabels = (plan: PlanSnapshot) => {
  const used = new Set(plan.passengers.map((p) => p.seat));
  return plan.seats.filter((s) => !s.blocked && !used.has(s.label)).map((s) => s.label);
};

function perLine(M: Metrics) {
  return Math.max(4, Math.floor((M.w - 2 * M.m) / (6.4 * M.f)));
}

function tailHeight(M: Metrics, plan: PlanSnapshot, o: PdfOptions): number {
  const un = o.showUnallocated ? unallocatedLabels(plan).length : 0;
  const lines = un ? Math.ceil(un / perLine(M)) : 0;
  return 8 * M.f + (un ? 5.5 * M.f + lines * 4.6 * M.f : 0) + (o.showSignatures ? M.sigH : 0);
}

/** Page structure of the document. Pure arithmetic on the options + snapshot, shared by preview, PDF and print. */
export function planDocument(plan: PlanSnapshot, o: PdfOptions): DocPlan {
  const paper = pageSize(o);
  const M = metricsFor(paper);
  const pages: PageSpec[] = [];
  if (o.content !== "list") pages.push({ kind: "layout" });
  if (o.content !== "layout") {
    const N = plan.passengers.length;
    const capFirst = Math.max(1, Math.floor((M.bottom - (M.m + M.headerH + M.summaryH) - M.headH) / M.rowH));
    const capNext = Math.max(1, Math.floor((M.bottom - (M.m + M.contH) - M.headH) / M.rowH));
    const tail = tailHeight(M, plan, o);
    let at = 0;
    let first = true;
    for (;;) {
      const cap = first ? capFirst : capNext;
      const take = Math.min(cap, N - at);
      const top = first ? M.m + M.headerH + M.summaryH : M.m + M.contH;
      const used = top + M.headH + take * M.rowH;
      const last = at + take >= N;
      if (!last) {
        pages.push({ kind: "list", from: at, to: at + take, first, last: false, tailOnly: false });
        at += take;
        first = false;
        continue;
      }
      if (used + tail + 3 * M.f <= M.bottom) {
        pages.push({ kind: "list", from: at, to: at + take, first, last: true, tailOnly: false });
      } else {
        pages.push({ kind: "list", from: at, to: at + take, first, last: false, tailOnly: false });
        pages.push({ kind: "list", from: N, to: N, first: false, last: true, tailOnly: true });
      }
      break;
    }
  }
  return { paper, pages };
}

/* ---------------------------------- helpers ---------------------------------- */

function ellipsize(g: G, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (g.measureText(text.slice(0, mid).trimEnd() + "…").width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + "…";
}

/** Word wrap that also breaks words longer than the line. Returns null when it does not fit in `maxLines`. */
function wrap(g: G, text: string, maxW: number, maxLines: number): string[] | null {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  const pushWord = (w: string) => {
    if (g.measureText(w).width <= maxW) return w;
    // break an over-long word by characters
    let part = "";
    for (const ch of Array.from(w)) {
      if (g.measureText(part + ch).width > maxW && part) {
        lines.push(part);
        part = ch;
      } else part += ch;
    }
    return part;
  };
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width <= maxW) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = pushWord(w);
    }
    if (lines.length > maxLines) return null;
  }
  if (cur) lines.push(cur);
  return lines.length <= maxLines ? lines : null;
}

function rrect(g: G, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

function hatch(g: G, x: number, y: number, w: number, h: number, step: number, color: string) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = color;
  g.lineWidth = 0.18;
  for (let i = -h; i < w; i += step) {
    g.beginPath();
    g.moveTo(x + i, y + h);
    g.lineTo(x + i + h, y);
    g.stroke();
  }
  g.restore();
}

function text(g: G, s: string, x: number, y: number, pt: number, opt: { weight?: 400 | 600 | 700; color?: string; align?: CanvasTextAlign; family?: string; base?: CanvasTextBaseline; maxW?: number } = {}) {
  g.font = font(pt, opt.weight ?? 400, opt.family);
  g.fillStyle = opt.color ?? INK;
  g.textAlign = opt.align ?? "left";
  g.textBaseline = opt.base ?? "alphabetic";
  g.fillText(opt.maxW ? ellipsize(g, s, opt.maxW) : s, x, y);
}

const categoryOrderLabel = (c: PassengerCategory) => CATEGORY_LABEL[c];

/* ----------------------------- page furniture ----------------------------- */

function statusColor(s: StatusLabel) {
  return s === "FINALIZED" ? "#166534" : s === "SUPERSEDED" ? "#92400e" : "#b91c1c";
}

function header(g: G, M: Metrics, plan: PlanSnapshot, title: string, meta: DocMeta, o: PdfOptions): number {
  const cx = M.w / 2;
  let y = M.m + 5.2 * M.f;
  text(g, plan.headings.college, cx, y, 16 * M.f, { weight: 700, family: SERIF, align: "center", maxW: M.w - 2 * M.m });
  y += 5.6 * M.f;
  text(g, plan.headings.department, cx, y, 12 * M.f, { weight: 600, family: SERIF, align: "center", color: MUTED, maxW: M.w - 2 * M.m });
  y += 3.2 * M.f;
  g.strokeStyle = INK;
  g.lineWidth = 0.5;
  g.beginPath();
  g.moveTo(M.m, y);
  g.lineTo(M.w - M.m, y);
  g.stroke();
  g.lineWidth = 0.18;
  g.beginPath();
  g.moveTo(M.m, y + 0.9);
  g.lineTo(M.w - M.m, y + 0.9);
  g.stroke();
  y += 6.4 * M.f;
  // title: shrink a little before wrapping to a second line
  let pt = 13 * M.f;
  g.font = font(pt, 700);
  while (g.measureText(title).width > M.w - 2 * M.m && pt > 9 * M.f) {
    pt -= 0.5;
    g.font = font(pt, 700);
  }
  text(g, title, cx, y, pt, { weight: 700, align: "center", maxW: M.w - 2 * M.m });
  y += 5 * M.f;
  const bits: string[] = [];
  if (plan.bus.name) bits.push(plan.bus.name);
  if (plan.bus.number && !/to be announced/i.test(plan.bus.number)) bits.push(`Bus No. ${plan.bus.number}`);
  if (plan.bus.departureDate) bits.push(`Travel date: ${formatPlanDay(plan.bus.departureDate)}`);
  if (bits.length) text(g, bits.join("   |   "), cx, y, 8.6 * M.f, { align: "center", color: MUTED, maxW: M.w - 2 * M.m });
  void o;
  void meta;
  return M.m + M.headerH;
}

function footer(g: G, M: Metrics, plan: PlanSnapshot, meta: DocMeta, o: PdfOptions, page: number, pages: number) {
  const y = M.h - M.m - 3.2 * M.f;
  g.strokeStyle = RULE;
  g.lineWidth = 0.2;
  g.beginPath();
  g.moveTo(M.m, y - 3.6 * M.f);
  g.lineTo(M.w - M.m, y - 3.6 * M.f);
  g.stroke();
  const left: string[] = [`${plan.headings.college}, ${plan.headings.department}`];
  const mid: string[] = [];
  if (o.showVersion) mid.push(meta.version ? `Version ${meta.version} (${meta.status})` : meta.status);
  text(g, left.join(""), M.m, y + 1.2 * M.f, 7.6 * M.f, { color: MUTED, maxW: (M.w - 2 * M.m) * 0.5 });
  if (mid.length) text(g, mid.join(" "), M.w / 2 + (M.w - 2 * M.m) * 0.08, y + 1.2 * M.f, 7.6 * M.f, { color: statusColor(meta.status), weight: 600, align: "center" });
  text(g, `Page ${page} of ${pages}`, M.w - M.m, y + 1.2 * M.f, 8 * M.f, { align: "right", weight: 600 });
}

function watermark(g: G, M: Metrics, meta: DocMeta) {
  if (meta.status === "FINALIZED") return;
  g.save();
  g.translate(M.w / 2, M.h / 2);
  g.rotate(-Math.atan2(M.h, M.w) * 0.8);
  g.globalAlpha = 0.09;
  const label = meta.status === "SUPERSEDED" ? "SUPERSEDED" : meta.status === "DRAFT" ? "DRAFT" : "PREVIEW";
  text(g, label, 0, 0, 120 * M.f, { weight: 700, align: "center", base: "middle", color: "#7f1d1d" });
  g.restore();
}

/* ------------------------------ page 1: diagram ------------------------------ */

function summaryStrip(g: G, M: Metrics, y: number, plan: PlanSnapshot, meta: DocMeta, o: PdfOptions): number {
  const c = plan.counts;
  const cells: [string, string][] = [
    ["TOTAL PASSENGERS", String(c.total)],
    ["TOTAL SEAT CAPACITY", String(c.capacity)],
  ];
  if (o.showUnallocated) cells.push(["UNALLOCATED SEATS", String(c.unallocated)]);
  if (o.showVersion) cells.push(["VERSION", meta.version ? `v${meta.version}` : "Not saved"]);
  if (o.showDate) cells.push(["GENERATED", formatPlanDate(meta.generatedAt)]);
  const gap = 2 * M.f;
  const widths = cells.map(([l]) => (l === "GENERATED" ? 1.9 : l === "VERSION" ? 0.9 : 1));
  const total = widths.reduce((a, b) => a + b, 0);
  const avail = M.w - 2 * M.m - gap * (cells.length - 1);
  const h = 11 * M.f;
  let x = M.m;
  cells.forEach(([label, value], i) => {
    const w = (avail * widths[i]) / total;
    g.fillStyle = "#f1f5f9";
    g.strokeStyle = RULE;
    g.lineWidth = 0.22;
    rrect(g, x, y, w, h, 1);
    g.fill();
    g.stroke();
    text(g, label, x + w / 2, y + 3.6 * M.f, 6.2 * M.f, { weight: 600, color: MUTED, align: "center", maxW: w - 2 });
    const big = label === "GENERATED" ? 8.4 : 12.5;
    text(g, value, x + w / 2, y + 8.6 * M.f, big * M.f, { weight: 700, align: "center", maxW: w - 2 });
    x += w + gap;
  });
  return y + h;
}

function legend(g: G, M: Metrics, y: number, plan: PlanSnapshot, o: PdfOptions): number {
  const c = plan.counts;
  const items: { label: string; kind: PassengerCategory | "empty" | "driver" }[] = [
    { label: `Teachers (${c.teacher})`, kind: "TEACHER" },
    { label: `Female Students (${c.femaleStudent})`, kind: "FEMALE_STUDENT" },
    { label: `Male Students (${c.maleStudent})`, kind: "MALE_STUDENT" },
  ];
  if (o.showUnallocated) items.push({ label: `Unallocated (${c.unallocated})`, kind: "empty" });
  items.push({ label: "Driver", kind: "driver" });
  const sw = 6.5 * M.f;
  const sh = 4.2 * M.f;
  const pt = 8.2 * M.f;
  g.font = font(pt, 600);
  const widths = items.map((i) => sw + 1.8 + g.measureText(i.label).width + 5 * M.f);
  const total = widths.reduce((a, b) => a + b, 0) - 5 * M.f;
  const avail = M.w - 2 * M.m;
  const rows: number[][] = [[]];
  if (total <= avail) rows[0] = items.map((_, i) => i);
  else {
    let w = 0;
    items.forEach((_, i) => {
      if (w + widths[i] > avail && rows[rows.length - 1].length) {
        rows.push([]);
        w = 0;
      }
      rows[rows.length - 1].push(i);
      w += widths[i];
    });
  }
  let yy = y + 2.5 * M.f;
  for (const r of rows) {
    const rw = r.reduce((a, i) => a + widths[i], 0) - 5 * M.f;
    let x = (M.w - rw) / 2;
    for (const i of r) {
      const it = items[i];
      const ty = yy;
      if (it.kind === "driver") {
        g.fillStyle = "#e2e8f0";
        g.strokeStyle = "#334155";
        g.lineWidth = 0.3;
        rrect(g, x, ty, sw, sh, 0.8);
        g.fill();
        g.stroke();
        text(g, "D", x + sw / 2, ty + sh / 2, 7 * M.f, { weight: 700, align: "center", base: "middle" });
      } else if (it.kind === "empty") {
        g.fillStyle = "#fff";
        g.strokeStyle = "#64748b";
        g.lineWidth = 0.3;
        g.setLineDash([0.9, 0.7]);
        rrect(g, x, ty, sw, sh, 0.8);
        g.fill();
        g.stroke();
        g.setLineDash([]);
      } else {
        const L = LOOK[it.kind];
        g.fillStyle = L.fill;
        g.strokeStyle = L.stroke;
        g.lineWidth = 0.3;
        rrect(g, x, ty, sw, sh, 0.8);
        g.fill();
        g.stroke();
        text(g, L.badge, x + sw / 2, ty + sh / 2, 7 * M.f, { weight: 700, align: "center", base: "middle", color: L.text });
      }
      text(g, it.label, x + sw + 1.8, ty + sh / 2, pt, { weight: 600, base: "middle" });
      x += widths[i];
    }
    yy += sh + 2.2 * M.f;
  }
  return yy + 0.5;
}

interface SeatBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Name + seat number inside one seat rectangle. The seat number is always drawn first and never shrunk below a legible size. */
function drawSeat(g: G, b: SeatBox, label: string, p: PlanPassenger | null, blocked: boolean, o: PdfOptions, f: number) {
  const { x, y, w, h } = b;
  const r = Math.min(w, h) * 0.12;
  if (blocked) {
    g.fillStyle = "#eef0f3";
    g.strokeStyle = "#9ca3af";
    g.lineWidth = 0.25;
    rrect(g, x, y, w, h, r);
    g.fill();
    hatch(g, x, y, w, h, 1.6, "#cbd0d8");
    g.stroke();
  } else if (p) {
    const L = LOOK[p.category];
    g.fillStyle = L.fill;
    g.strokeStyle = L.stroke;
    g.lineWidth = 0.32;
    rrect(g, x, y, w, h, r);
    g.fill();
    g.stroke();
  } else {
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#64748b";
    g.lineWidth = 0.28;
    g.setLineDash([1, 0.8]);
    rrect(g, x, y, w, h, r);
    g.fill();
    g.stroke();
    g.setLineDash([]);
  }
  const pad = Math.max(0.6, Math.min(w, h) * 0.06);
  const ink = blocked ? "#6b7280" : p ? LOOK[p.category].text : "#475569";
  const lpt = Math.max(5.5, Math.min(12 * f, (h * 0.34) / PT, (w * 0.3) / PT));
  g.font = font(lpt, 700);
  g.fillStyle = ink;
  g.textAlign = "left";
  g.textBaseline = "top";
  g.fillText(label, x + pad + 0.2, y + pad * 0.8);
  const lh = lpt * PT * 1.12;
  if (p) {
    g.font = font(lpt * 0.82, 700);
    g.textAlign = "right";
    g.globalAlpha = 0.85;
    g.fillText(LOOK[p.category].badge, x + w - pad - 0.2, y + pad * 0.8 + lpt * PT * 0.04);
    g.globalAlpha = 1;
  }
  // name
  const areaW = w - 2 * pad;
  const areaTop = y + pad * 0.8 + lh;
  const areaH = y + h - pad - areaTop;
  let caption = "";
  if (p) caption = p.name;
  else if (blocked) caption = "Not in use";
  else if (o.showUnallocated) caption = "Unallocated";
  if (!caption || areaH <= 1) return;
  g.textAlign = "center";
  g.textBaseline = "top";
  g.fillStyle = ink;
  const maxPt = Math.min(lpt * 0.95, 9.5 * f);
  const minPt = 4.6;
  const weight: 400 | 600 = p ? 600 : 400;
  for (let pt = maxPt; pt >= minPt - 0.01; pt -= 0.25) {
    g.font = font(pt, weight);
    const lineH = pt * PT * 1.14;
    const maxLines = Math.max(1, Math.floor(areaH / lineH + 0.02));
    const lines = wrap(g, caption, areaW, Math.min(maxLines, 3));
    if (lines) {
      const used = lines.length * lineH;
      let ty = areaTop + Math.max(0, (areaH - used) / 2);
      for (const ln of lines) {
        g.fillText(ln, x + w / 2, ty);
        ty += lineH;
      }
      return;
    }
  }
  // does not fit even at the smallest size: show as many lines as fit, ellipsized (full name is on the list page)
  g.font = font(minPt, weight);
  const lineH = minPt * PT * 1.14;
  const maxLines = Math.max(1, Math.floor(areaH / lineH + 0.02));
  const all = wrap(g, caption, areaW, 99) ?? [caption];
  const shown = all.slice(0, maxLines);
  if (all.length > maxLines) shown[shown.length - 1] = ellipsize(g, shown[shown.length - 1] + "…", areaW);
  let ty = areaTop;
  for (const ln of shown) {
    g.fillText(ln, x + w / 2, ty);
    ty += lineH;
  }
}

const CAB_COMPRESS = 0.64;

function drawBus(g: G, M: Metrics, area: SeatBox, plan: PlanSnapshot, o: PdfOptions, landscape: boolean) {
  const geo = plan.geometry;
  const cabC = geo.cab * CAB_COMPRESS;
  const alongM = cabC + (geo.length - geo.cab);
  const acrossM = geo.width;
  // reserve space for the FRONT / REAR captions
  const capFront = (landscape ? 19 : 9.5) * M.f;
  const capRear = (landscape ? 9 : 5) * M.f;
  const bus: SeatBox = landscape
    ? { x: area.x + capFront, y: area.y + 1, w: area.w - capFront - capRear, h: area.h - 2 }
    : { x: area.x + 1, y: area.y + capFront, w: area.w - 2, h: area.h - capFront - capRear };
  const kA = (landscape ? bus.w : bus.h) / alongM;
  const kX = (landscape ? bus.h : bus.w) / acrossM;

  // (x metres across, vc compressed metres along) -> page mm
  const P = (x: number, vc: number) =>
    landscape ? { x: bus.x + vc * kA, y: bus.y + bus.h / 2 - x * kX } : { x: bus.x + bus.w / 2 + x * kX, y: bus.y + vc * kA };
  const vcOf = (z: number) => {
    const v = z + geo.length / 2;
    return v < geo.cab ? v * CAB_COMPRESS : cabC + (v - geo.cab);
  };
  const rect = (xc: number, vc: number, wAcross: number, hAlong: number): SeatBox => {
    const c = P(xc, vc);
    const w = landscape ? hAlong * kA : wAcross * kX;
    const h = landscape ? wAcross * kX : hAlong * kA;
    return { x: c.x - w / 2, y: c.y - h / 2, w, h };
  };

  // body
  g.save();
  rrect(g, bus.x, bus.y, bus.w, bus.h, Math.min(bus.w, bus.h) * 0.045);
  g.fillStyle = "#fbfcfd";
  g.fill();
  g.lineWidth = 0.7;
  g.strokeStyle = INK;
  g.stroke();
  g.restore();

  // cab area and the wall behind the driver
  const cabRect = landscape ? { x: bus.x, y: bus.y, w: cabC * kA, h: bus.h } : { x: bus.x, y: bus.y, w: bus.w, h: cabC * kA };
  g.save();
  rrect(g, bus.x, bus.y, bus.w, bus.h, Math.min(bus.w, bus.h) * 0.045);
  g.clip();
  g.fillStyle = "#eef2f6";
  g.fillRect(cabRect.x, cabRect.y, cabRect.w, cabRect.h);
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 0.4;
  g.beginPath();
  if (landscape) {
    g.moveTo(cabRect.x + cabRect.w, bus.y);
    g.lineTo(cabRect.x + cabRect.w, bus.y + bus.h);
  } else {
    g.moveTo(bus.x, cabRect.y + cabRect.h);
    g.lineTo(bus.x + bus.w, cabRect.y + cabRect.h);
  }
  g.stroke();
  // windscreen (front edge, thicker)
  g.lineWidth = 1.3;
  g.beginPath();
  if (landscape) {
    g.moveTo(bus.x + 0.2, bus.y + bus.h * 0.1);
    g.lineTo(bus.x + 0.2, bus.y + bus.h * 0.9);
  } else {
    g.moveTo(bus.x + bus.w * 0.1, bus.y + 0.2);
    g.lineTo(bus.x + bus.w * 0.9, bus.y + 0.2);
  }
  g.stroke();

  // aisle strip between the two seat blocks (normal rows only)
  const normal = plan.seats.filter((s) => s.side !== "back");
  if (normal.length && geo.aisleW > 0.05) {
    const z0 = Math.min(...normal.map((s) => s.z)) - geo.pitch / 2;
    const z1 = Math.max(...normal.map((s) => s.z)) + geo.pitch / 2;
    const a = rect(geo.aisleX, (vcOf(z0) + vcOf(z1)) / 2, geo.aisleW, vcOf(z1) - vcOf(z0));
    g.fillStyle = "#eef2f6";
    g.fillRect(a.x, a.y, a.w, a.h);
    g.save();
    g.translate(a.x + a.w / 2, a.y + a.h / 2);
    if (!landscape) g.rotate(-Math.PI / 2);
    text(g, "A I S L E", 0, 0, 7.5 * M.f, { weight: 600, color: "#94a3b8", align: "center", base: "middle" });
    g.restore();
  }

  // driver seat + steering wheel (driver sits on the right of the passengers, behind the windscreen)
  const dsz = DRIVER_SEAT_DZ * CAB_COMPRESS;
  const ds = rect(geo.driverX, dsz, geo.seatW * 1.05, geo.pitch * 0.7);
  g.fillStyle = "#e2e8f0";
  g.strokeStyle = "#334155";
  g.lineWidth = 0.4;
  rrect(g, ds.x, ds.y, ds.w, ds.h, Math.min(ds.w, ds.h) * 0.14);
  g.fill();
  g.stroke();
  text(g, "DRIVER", ds.x + ds.w / 2, ds.y + ds.h / 2, Math.max(5.2, Math.min(8 * M.f, (ds.w * 0.8) / (6 * 0.62 * PT))), { weight: 700, align: "center", base: "middle", color: "#1e293b" });
  const wc = P(geo.driverX - (landscape ? 0 : 0), WHEEL_DZ * CAB_COMPRESS);
  g.strokeStyle = "#1e293b";
  g.lineWidth = 0.6;
  g.beginPath();
  const wr = Math.min(ds.w, ds.h) * 0.3;
  g.arc(wc.x, wc.y, wr, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#1e293b";
  g.beginPath();
  g.arc(wc.x, wc.y, wr * 0.18, 0, Math.PI * 2);
  g.fill();

  // seats
  const byLabel = new Map(plan.passengers.map((p) => [p.seat, p]));
  for (const s of plan.seats) {
    const b = rect(s.x, vcOf(s.z), geo.seatW * 0.94, geo.pitch * 0.9);
    drawSeat(g, b, s.label, byLabel.get(s.label) ?? null, s.blocked, o, M.f);
  }

  // FRONT / REAR captions with direction arrows
  g.fillStyle = INK;
  g.strokeStyle = INK;
  if (landscape) {
    const cy = bus.y + bus.h / 2;
    const ax = area.x + capFront - 3;
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(ax, cy);
    g.lineTo(area.x + 1.5, cy);
    g.stroke();
    g.beginPath();
    g.moveTo(area.x + 1.5, cy);
    g.lineTo(area.x + 4.5, cy - 1.8);
    g.lineTo(area.x + 4.5, cy + 1.8);
    g.closePath();
    g.fill();
    text(g, "FRONT", area.x + capFront / 2 - 1.5, cy - 3.2, 9.5 * M.f, { weight: 700, align: "center" });
    text(g, "REAR", bus.x + bus.w + capRear / 2, bus.y + bus.h / 2, 7.2 * M.f, { weight: 700, align: "center", base: "middle", color: MUTED });
  } else {
    const cx = bus.x + bus.w / 2;
    const ay = area.y + 0.4;
    // arrow (pointing to the front) above the caption
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(cx, ay + 2.6);
    g.lineTo(cx, ay + 4.6);
    g.stroke();
    g.beginPath();
    g.moveTo(cx, ay);
    g.lineTo(cx - 1.8, ay + 3);
    g.lineTo(cx + 1.8, ay + 3);
    g.closePath();
    g.fill();
    text(g, "FRONT OF BUS", cx, area.y + capFront - 1.3 * M.f, 9.5 * M.f, { weight: 700, align: "center" });
    text(g, "REAR", cx, bus.y + bus.h + 3.4 * M.f, 7.2 * M.f, { weight: 700, align: "center", color: MUTED });
  }
}

function drawLayoutPage(g: G, M: Metrics, plan: PlanSnapshot, o: PdfOptions, meta: DocMeta) {
  let y = header(g, M, plan, plan.headings.title, meta, o) + 1;
  y = summaryStrip(g, M, y, plan, meta, o) + 1.5 * M.f;
  y = legend(g, M, y, plan, o);
  const area: SeatBox = { x: M.m, y: y + 1, w: M.w - 2 * M.m, h: M.bottom - y - 1 };
  drawBus(g, M, area, plan, o, M.w > M.h);
}

/* ------------------------------ list page(s) ------------------------------ */

interface Col {
  key: string;
  title: string;
  w: number;
  align: CanvasTextAlign;
}

function columns(M: Metrics, o: PdfOptions): Col[] {
  const f = M.f;
  const fixed: Col[] = [{ key: "sl", title: "SL", w: 12 * f, align: "center" }];
  const rest: Col[] = [];
  if (o.showCategory) rest.push({ key: "cat", title: "Category", w: 34 * f, align: "left" });
  if (o.showGender) rest.push({ key: "gen", title: "Gender", w: 20 * f, align: "left" });
  rest.push({ key: "seat", title: "Seat Number", w: 26 * f, align: "center" });
  if (o.showTicketSeat) rest.push({ key: "tseat", title: "Ticket Seat", w: 24 * f, align: "center" });
  const used = [...fixed, ...rest].reduce((a, c) => a + c.w, 0);
  const name: Col = { key: "name", title: "Passenger Name", w: M.w - 2 * M.m - used, align: "left" };
  return [fixed[0], name, ...rest];
}

function drawListPage(g: G, M: Metrics, plan: PlanSnapshot, o: PdfOptions, meta: DocMeta, spec: Extract<PageSpec, { kind: "list" }>) {
  const f = M.f;
  let y: number;
  if (spec.first) {
    y = header(g, M, plan, plan.headings.listTitle, meta, o);
    const c = plan.counts;
    const bits = [`Total passengers: ${c.total}`, `Seat capacity: ${c.capacity}`];
    if (o.showUnallocated) bits.push(`Unallocated: ${c.unallocated}`);
    if (o.showDate) bits.push(`Generated: ${formatPlanDate(meta.generatedAt)}`);
    if (o.showVersion) bits.push(meta.version ? `Version ${meta.version}` : "Version: not saved");
    text(g, bits.join("    |    "), M.w / 2, y + 4.6 * f, 8.4 * f, { weight: 600, align: "center", color: MUTED, maxW: M.w - 2 * M.m });
    y += M.summaryH;
  } else {
    let t = M.m + 5 * f;
    text(g, plan.headings.listTitle + " (continued)", M.w / 2, t, 11 * f, { weight: 700, align: "center", maxW: M.w - 2 * M.m });
    t += 3.4 * f;
    g.strokeStyle = INK;
    g.lineWidth = 0.4;
    g.beginPath();
    g.moveTo(M.m, t);
    g.lineTo(M.w - M.m, t);
    g.stroke();
    y = M.m + M.contH;
  }

  const cols = columns(M, o);
  let endY = y;
  if (!spec.tailOnly) {
    // head
    let x = M.m;
    g.fillStyle = "#1e293b";
    g.fillRect(M.m, y, M.w - 2 * M.m, M.headH);
    for (const c of cols) {
      const tx = c.align === "center" ? x + c.w / 2 : x + 2 * f;
      text(g, c.title, tx, y + M.headH / 2, 8.8 * f, { weight: 700, color: "#ffffff", align: c.align, base: "middle", maxW: c.w - 3 * f });
      x += c.w;
    }
    y += M.headH;
    const rows = plan.passengers.slice(spec.from, spec.to);
    rows.forEach((p, i) => {
      const idx = spec.from + i;
      const ry = y + i * M.rowH;
      if (idx % 2 === 1) {
        g.fillStyle = "#f1f5f9";
        g.fillRect(M.m, ry, M.w - 2 * M.m, M.rowH);
      }
      const prev = idx > 0 ? plan.passengers[idx - 1] : null;
      const groupStart = prev && prev.category !== p.category;
      g.strokeStyle = groupStart ? "#475569" : "#d3dae3";
      g.lineWidth = groupStart ? 0.45 : 0.15;
      g.beginPath();
      g.moveTo(M.m, ry);
      g.lineTo(M.w - M.m, ry);
      g.stroke();
      let cx = M.m;
      for (const c of cols) {
        const val =
          c.key === "sl" ? String(idx + 1)
          : c.key === "name" ? p.name
          : c.key === "cat" ? categoryOrderLabel(p.category)
          : c.key === "gen" ? (p.gender === "female" ? "Female" : "Male")
          : c.key === "seat" ? p.seat
          : p.bookedSeat;
        const tx = c.align === "center" ? cx + c.w / 2 : cx + 2 * f;
        g.font = font(10 * f, c.key === "seat" ? 700 : 400);
        let pt = 10 * f;
        if (c.key === "name")
          while (g.measureText(val).width > c.w - 4 * f && pt > 8.2 * f) {
            pt -= 0.4;
            g.font = font(pt, 400);
          }
        text(g, val, tx, ry + M.rowH / 2, pt, { weight: c.key === "seat" ? 700 : 400, align: c.align, base: "middle", maxW: c.w - 3 * f });
        cx += c.w;
      }
    });
    if (!rows.length) text(g, "No confirmed passengers.", M.w / 2, y + 6 * f, 9.5 * f, { align: "center", color: MUTED });
    const tableH = Math.max(rows.length, 1) * M.rowH;
    // frame + column rules
    g.strokeStyle = "#64748b";
    g.lineWidth = 0.3;
    g.strokeRect(M.m, y - M.headH, M.w - 2 * M.m, tableH + M.headH);
    let lx = M.m;
    g.lineWidth = 0.15;
    for (const c of cols.slice(0, -1)) {
      lx += c.w;
      g.beginPath();
      g.moveTo(lx, y - M.headH);
      g.lineTo(lx, y + tableH);
      g.stroke();
    }
    endY = y + tableH;
  }

  if (!spec.last) return;
  // totals, unallocated seats, signatures
  let ty = endY + 6 * f;
  const c = plan.counts;
  text(g, `Total: ${c.total} passenger(s)  —  Teachers ${c.teacher}, Female Students ${c.femaleStudent}, Male Students ${c.maleStudent}`, M.m, ty, 9 * f, { weight: 700, maxW: M.w - 2 * M.m });
  ty += 5.5 * f;
  if (o.showUnallocated && c.unallocated > 0) {
    const labels = unallocatedLabels(plan);
    text(g, `Unallocated seats (${labels.length}):`, M.m, ty, 8.8 * f, { weight: 600, color: MUTED });
    ty += 4.6 * f;
    const n = perLine(M);
    for (let i = 0; i < labels.length; i += n) {
      text(g, labels.slice(i, i + n).join(", "), M.m, ty, 8.8 * f, { color: MUTED });
      ty += 4.6 * f;
    }
  }
  if (o.showSignatures) {
    const sy = M.bottom - M.sigH + 3 * f;
    const half = (M.w - 2 * M.m) / 2;
    const fields = ["Prepared By:", "Verified By:", "Approved By:", "Date:"];
    fields.forEach((label, i) => {
      const cx = M.m + (i % 2) * half;
      const cy = sy + Math.floor(i / 2) * 15 * f + 9 * f;
      text(g, label, cx, cy, 9.6 * f, { weight: 600 });
      g.font = font(9.6 * f, 600);
      const lw = g.measureText(label).width;
      g.strokeStyle = INK;
      g.lineWidth = 0.25;
      g.beginPath();
      g.moveTo(cx + lw + 2, cy + 0.6);
      g.lineTo(cx + half - 8 * f, cy + 0.6);
      g.stroke();
    });
  }
}

/* --------------------------------- public API --------------------------------- */

export const DEFAULT_DPI = 200;

/** Draws one page. The canvas must already have the right pixel size (paper mm × pxPerMm). */
export function drawPage(canvas: HTMLCanvasElement, plan: PlanSnapshot, o: PdfOptions, meta: DocMeta, doc: DocPlan, pageIndex: number, pxPerMm: number) {
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Canvas is not available in this browser.");
  const M = metricsFor(doc.paper);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(pxPerMm, 0, 0, pxPerMm, 0, 0);
  g.lineJoin = "round";
  g.lineCap = "butt";
  const spec = doc.pages[pageIndex];
  if (spec.kind === "layout") drawLayoutPage(g, M, plan, o, meta);
  else drawListPage(g, M, plan, o, meta, spec);
  footer(g, M, plan, meta, o, pageIndex + 1, doc.pages.length);
  watermark(g, M, meta);
}

export function newPageCanvas(doc: DocPlan, pxPerMm: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.round(doc.paper.w * pxPerMm);
  c.height = Math.round(doc.paper.h * pxPerMm);
  return c;
}

const BN = /[\u0980-\u09FF]/;

/** Makes sure the Bengali web font is loaded before text is measured (passenger names may be Bangla). */
export async function prepareFonts(plan: PlanSnapshot): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const all = plan.passengers.map((p) => p.name).join(" ") + plan.headings.college + plan.headings.department + plan.headings.title;
  try {
    if (BN.test(all)) {
      const sample = all.match(/[\u0980-\u09FF]+/g)?.slice(0, 30).join(" ") ?? "";
      await Promise.all([
        document.fonts.load('500 40px "Noto Sans Bengali"', sample),
        document.fonts.load('700 40px "Noto Sans Bengali"', sample),
      ]);
    }
    await document.fonts.ready;
  } catch {
    /* best effort */
  }
}

export async function pageBlob(canvas: HTMLCanvasElement, quality = 0.93): Promise<Blob> {
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode the page image."))), "image/jpeg", quality));
}
