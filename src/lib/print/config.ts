/**
 * Print configuration + page geometry (all lengths in millimetres, origin top-left of the sheet).
 * ONE function (`computeLayout`) positions every ticket and cut line; the on-screen preview, the browser print view and
 * the PDF writer all consume its output, so the three can never disagree.
 */
import type { SortKey } from "./model";

export type PaperId = "A4" | "A5" | "LETTER" | "CUSTOM";
export type Orientation = "portrait" | "landscape";
export type DesignId = "luxury" | "compact";
export type PerPage = 1 | 2 | 4 | 6 | 8 | "custom";

export const PAPERS: Record<Exclude<PaperId, "CUSTOM">, { label: string; w: number; h: number }> = {
  A4: { label: "A4 (210 × 297 mm)", w: 210, h: 297 },
  A5: { label: "A5 (148 × 210 mm)", w: 148, h: 210 },
  LETTER: { label: "Letter (8.5 × 11 in)", w: 215.9, h: 279.4 },
};

/** Pixel size of each artwork (see lib/ticketRender.ts and lib/ticketCompact.ts), the width of a comfortable "natural" print, and the QR share of the width. */
export const DESIGNS: Record<DesignId, { label: string; hint: string; w: number; h: number; naturalMm: number; qrFrac: number }> = {
  luxury: {
    label: "Original Luxury Design",
    hint: "The existing luxury boarding pass, scaled proportionally.",
    w: 1800,
    h: 800,
    naturalMm: 200,
    qrFrac: 176 / 1800,
  },
  compact: {
    label: "Compact Print Design",
    hint: "Same look, reflowed to be taller so more tickets fit a page with a bigger QR code.",
    w: 1400,
    h: 900,
    naturalMm: 150,
    qrFrac: 260 / 1400,
  },
};

export interface PrintConfig {
  paper: PaperId;
  customW: number;
  customH: number;
  orientation: Orientation;
  perPage: PerPage;
  customRows: number;
  customCols: number;
  /** "auto" picks the arrangement that gives the largest tickets; otherwise "RxC" e.g. "3x2" */
  grid: string;
  margin: number;
  gapX: number;
  gapY: number;
  padding: number;
  cutLines: boolean;
  border: boolean;
  /** true = full colour artwork (backgrounds print); false = grayscale ink-saving copy */
  colour: boolean;
  /** "fit": scale each ticket to fill its cell; "shrink": same, but never larger than the design's natural size */
  scaling: "fit" | "shrink";
  design: DesignId;
  sort: SortKey;
}

export const DEFAULT_CONFIG: PrintConfig = {
  paper: "A4",
  customW: 210,
  customH: 297,
  orientation: "portrait",
  perPage: 6,
  customRows: 3,
  customCols: 2,
  grid: "auto",
  margin: 10,
  gapX: 4,
  gapY: 4,
  padding: 1,
  cutLines: true,
  border: false,
  colour: true,
  scaling: "fit",
  design: "compact",
  sort: "college",
};

const clamp = (n: number, lo: number, hi: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo);

/** Clamp every numeric field to a sane range so the layout maths can never receive nonsense. */
export function sanitize(c: PrintConfig): PrintConfig {
  return {
    ...c,
    customW: clamp(c.customW, 60, 600),
    customH: clamp(c.customH, 60, 600),
    customRows: Math.round(clamp(c.customRows, 1, 12)),
    customCols: Math.round(clamp(c.customCols, 1, 8)),
    margin: clamp(c.margin, 0, 50),
    gapX: clamp(c.gapX, 0, 40),
    gapY: clamp(c.gapY, 0, 40),
    padding: clamp(c.padding, 0, 30),
  };
}

export function paperSize(c: PrintConfig): { w: number; h: number } {
  const base = c.paper === "CUSTOM" ? { w: c.customW, h: c.customH } : PAPERS[c.paper];
  const short = Math.min(base.w, base.h);
  const long = Math.max(base.w, base.h);
  return c.orientation === "portrait" ? { w: short, h: long } : { w: long, h: short };
}

export function perPageCount(c: PrintConfig): number {
  return c.perPage === "custom" ? c.customRows * c.customCols : c.perPage;
}

export interface Grid {
  rows: number;
  cols: number;
}

/** Every rows x cols arrangement holding exactly `n` tickets per page. */
export function gridOptions(n: number): Grid[] {
  const out: Grid[] = [];
  for (let r = 1; r <= n; r++) if (n % r === 0) out.push({ rows: r, cols: n / r });
  return out;
}

export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Cell {
  /** index into the ordered ticket list */
  ticket: number;
  /** grid cell */
  x: number;
  y: number;
  w: number;
  h: number;
  /** where the ticket artwork is drawn (proportional, centred in the cell minus padding) */
  box: { x: number; y: number; w: number; h: number };
}

export interface PageLayout {
  /** 1-based */
  number: number;
  cells: Cell[];
  cut: Seg[];
}

export interface Layout {
  paper: { w: number; h: number };
  rows: number;
  cols: number;
  perPage: number;
  totalPages: number;
  pages: PageLayout[];
  cellW: number;
  cellH: number;
  /** width of the printed ticket artwork in mm (0 when the layout is invalid) */
  ticketW: number;
  ticketH: number;
  /** printed QR code width in mm */
  qrMm: number;
  /** tickets on the last page */
  lastPageCount: number;
  errors: string[];
  warnings: string[];
}

function boxIn(cell: { x: number; y: number; w: number; h: number }, c: PrintConfig) {
  const d = DESIGNS[c.design];
  const aspect = d.w / d.h;
  const aw = Math.max(0.1, cell.w - 2 * c.padding);
  const ah = Math.max(0.1, cell.h - 2 * c.padding);
  let w = Math.min(aw, ah * aspect);
  if (c.scaling === "shrink") w = Math.min(w, d.naturalMm);
  const h = w / aspect;
  return { x: cell.x + (cell.w - w) / 2, y: cell.y + (cell.h - h) / 2, w, h };
}

function cellSize(paper: { w: number; h: number }, g: Grid, c: PrintConfig) {
  const cw = (paper.w - 2 * c.margin - (g.cols - 1) * c.gapX) / g.cols;
  const ch = (paper.h - 2 * c.margin - (g.rows - 1) * c.gapY) / g.rows;
  return { cw, ch };
}

/** The arrangement of `n` slots giving the largest tickets (ties: the squarer grid). */
export function bestGrid(n: number, c: PrintConfig): Grid {
  const paper = paperSize(c);
  let best: Grid = { rows: n, cols: 1 };
  let bestW = -1;
  for (const g of gridOptions(n)) {
    const { cw, ch } = cellSize(paper, g, c);
    if (cw <= 0 || ch <= 0) continue;
    const w = boxIn({ x: 0, y: 0, w: cw, h: ch }, c).w;
    const squarer = Math.abs(g.rows - g.cols) < Math.abs(best.rows - best.cols);
    if (w > bestW + 0.01 || (Math.abs(w - bestW) <= 0.01 && squarer)) {
      best = g;
      bestW = w;
    }
  }
  return best;
}

export function resolveGrid(c: PrintConfig): Grid {
  if (c.perPage === "custom") return { rows: c.customRows, cols: c.customCols };
  const n = perPageCount(c);
  const m = /^(\d+)x(\d+)$/.exec(c.grid);
  if (m && Number(m[1]) * Number(m[2]) === n) return { rows: Number(m[1]), cols: Number(m[2]) };
  return bestGrid(n, c);
}

const key = (n: number) => Math.round(n * 100);

/** Positions of `ticketCount` tickets on pages. The last page holds only the remaining tickets (no empty slots are drawn). */
export function computeLayout(input: PrintConfig, ticketCount: number): Layout {
  const c = sanitize(input);
  const paper = paperSize(c);
  const g = resolveGrid(c);
  const perPage = g.rows * g.cols;
  const errors: string[] = [];
  const warnings: string[] = [];
  const { cw, ch } = cellSize(paper, g, c);
  const empty = (): Layout => ({
    paper,
    rows: g.rows,
    cols: g.cols,
    perPage,
    totalPages: ticketCount > 0 ? Math.ceil(ticketCount / perPage) : 0,
    pages: [],
    cellW: Math.max(0, cw),
    cellH: Math.max(0, ch),
    ticketW: 0,
    ticketH: 0,
    qrMm: 0,
    lastPageCount: 0,
    errors,
    warnings,
  });

  if (cw < 20 || ch < 15) {
    errors.push("The margins, spacing and number of tickets leave no room on the page. Reduce the margin or spacing, or use fewer tickets per page.");
    return empty();
  }

  const probe = boxIn({ x: 0, y: 0, w: cw, h: ch }, c);
  const d = DESIGNS[c.design];
  const qrMm = probe.w * d.qrFrac;
  if (probe.w < 50) warnings.push(`Tickets are only ${probe.w.toFixed(0)} mm wide - text will be very small.`);
  if (qrMm < 13) warnings.push(`The QR code would print about ${qrMm.toFixed(0)} mm wide and may be hard to scan. Use fewer tickets per page or the Compact design.`);
  if (c.padding * 2 >= Math.min(cw, ch)) warnings.push("Ticket padding is larger than the ticket slot.");

  const totalPages = ticketCount > 0 ? Math.ceil(ticketCount / perPage) : 0;
  const pages: PageLayout[] = [];
  for (let p = 0; p < totalPages; p++) {
    const first = p * perPage;
    const n = Math.min(perPage, ticketCount - first);
    const cells: Cell[] = [];
    const seen = new Set<string>();
    const cut: Seg[] = [];
    const add = (x1: number, y1: number, x2: number, y2: number) => {
      const k = `${key(x1)},${key(y1)},${key(x2)},${key(y2)}`;
      if (seen.has(k)) return;
      seen.add(k);
      cut.push({ x1, y1, x2, y2 });
    };
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / g.cols);
      const col = i % g.cols;
      const cell = { x: c.margin + col * (cw + c.gapX), y: c.margin + row * (ch + c.gapY), w: cw, h: ch };
      cells.push({ ticket: first + i, ...cell, box: boxIn(cell, c) });
      // cut rectangle = the cell grown by half the gap (neighbouring cells share the very same line)
      const ex = col === 0 ? Math.min(c.gapX / 2, c.margin) : c.gapX / 2;
      const ex2 = col === g.cols - 1 ? Math.min(c.gapX / 2, c.margin) : c.gapX / 2;
      const ey = row === 0 ? Math.min(c.gapY / 2, c.margin) : c.gapY / 2;
      const ey2 = row === g.rows - 1 ? Math.min(c.gapY / 2, c.margin) : c.gapY / 2;
      const l = cell.x - ex;
      const r = cell.x + cell.w + ex2;
      const t = cell.y - ey;
      const b = cell.y + cell.h + ey2;
      add(l, t, r, t);
      add(l, b, r, b);
      add(l, t, l, b);
      add(r, t, r, b);
    }
    pages.push({ number: p + 1, cells, cut: c.cutLines ? cut : [] });
  }

  return {
    paper,
    rows: g.rows,
    cols: g.cols,
    perPage,
    totalPages,
    pages,
    cellW: cw,
    cellH: ch,
    ticketW: probe.w,
    ticketH: probe.h,
    qrMm,
    lastPageCount: pages.length ? pages[pages.length - 1].cells.length : 0,
    errors,
    warnings,
  };
}

/** Pixel width to render each ticket at (about 200 dpi of its printed width, bucketed so small tweaks reuse bitmaps). */
export function bitmapWidthPx(ticketWmm: number, design: DesignId): number {
  const want = Math.ceil(((ticketWmm / 25.4) * 200) / 100) * 100;
  return Math.min(2600, Math.max(900, want, design === "compact" ? 1000 : 1200));
}
