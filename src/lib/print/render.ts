/**
 * Turns tickets into crisp JPEG bitmaps using the SAME canvas drawing code as the single-ticket download
 * (lib/ticketRender.ts for the luxury design, lib/ticketCompact.ts for the compact one). Both the live preview, the
 * browser print view and the PDF use these exact bitmaps, so what you preview is what you print.
 * QR codes are drawn as vector squares (never a screenshot), then rasterised at ~200 dpi of the printed size.
 */
import { drawCompactTicket } from "../ticketCompact";
import { drawTicket, qrMatrix, ticketUrl } from "../ticketRender";
import { DESIGNS, type DesignId } from "./config";
import type { PrintTicket } from "./model";

export interface Bitmap {
  blob: Blob;
  url: string;
  w: number;
  h: number;
}

export interface BitmapRequest {
  ticket: PrintTicket;
  design: DesignId;
  colour: boolean;
  /** pixel width of the bitmap */
  px: number;
}

const BN = /[\u0980-\u09FF]/;

/** Loads the Bengali web font when any passenger text needs it, so the canvas does not fall back to a missing glyph box. */
export async function prepareFonts(tickets: readonly PrintTicket[]): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const text = tickets.map((t) => `${t.passengerName}${t.departureDetails}${t.busName}`).join("");
  try {
    if (BN.test(text)) {
      const sample = text.match(/[\u0980-\u09FF]+/g)?.slice(0, 20).join(" ") ?? "";
      await Promise.all([document.fonts.load('500 40px "Noto Sans Bengali"', sample), document.fonts.load('700 40px "Noto Sans Bengali"', sample)]);
    }
    await document.fonts.ready;
  } catch {
    /* fonts are best effort; the system fallback font still renders the text */
  }
}

const qrCache = new Map<string, boolean[][]>();
function qrFor(reference: string) {
  const k = ticketUrl(reference);
  let m = qrCache.get(k);
  if (!m) {
    m = qrMatrix(k);
    qrCache.set(k, m);
  }
  return m;
}

function toGray(g: CanvasRenderingContext2D, w: number, h: number) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  g.putImageData(img, 0, 0);
}

/** Draws one ticket and encodes it as a JPEG (flattened on white; the rounded corners become paper). */
export async function renderTicketBlob(req: BitmapRequest): Promise<{ blob: Blob; w: number; h: number }> {
  const spec = DESIGNS[req.design];
  const scale = req.px / spec.w;
  const qr = qrFor(req.ticket.reference); // throws if the QR code cannot be generated
  const canvas = document.createElement("canvas");
  if (req.design === "compact") drawCompactTicket(canvas, req.ticket, qr, req.ticket.category, scale);
  else drawTicket(canvas, req.ticket, qr, scale);
  const g = canvas.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "destination-over";
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = "source-over";
  if (!req.colour) toGray(g, canvas.width, canvas.height);
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.93));
  const out = { w: canvas.width, h: canvas.height };
  canvas.width = canvas.height = 0; // release the pixel memory immediately (matters on phones)
  if (!blob) throw new Error("The browser could not encode the ticket image.");
  return { blob, ...out };
}

const fnv = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

export const variantOf = (r: Pick<BitmapRequest, "design" | "colour" | "px">) => `${r.design}|${r.colour ? "c" : "g"}|${r.px}`;
export const keyOf = (r: BitmapRequest) => `${r.ticket.reference}|${fnv(JSON.stringify(r.ticket))}|${variantOf(r)}`;

export const yieldToUi = () => new Promise<void>((res) => setTimeout(res, 0));

/**
 * Cache of rendered bitmaps. Each ticket is rendered at most once per (data, design, colour, size) variant. Bitmaps of
 * other variants are dropped (and their object URLs revoked) whenever a new variant is requested, which keeps memory
 * bounded on phones.
 */
export class BitmapCache {
  private done = new Map<string, Bitmap>();
  private pending = new Map<string, Promise<Bitmap>>();
  private failed = new Map<string, string>();
  private variant = "";
  private listeners = new Set<() => void>();

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((f) => f());
  }

  peek(r: BitmapRequest): Bitmap | undefined {
    return this.done.get(keyOf(r));
  }
  error(r: BitmapRequest): string | undefined {
    return this.failed.get(keyOf(r));
  }

  private prune(variant: string) {
    if (variant === this.variant) return;
    this.variant = variant;
    for (const [k, b] of this.done) {
      if (!k.endsWith(`|${variant}`)) {
        URL.revokeObjectURL(b.url);
        this.done.delete(k);
      }
    }
    for (const k of this.failed.keys()) if (!k.endsWith(`|${variant}`)) this.failed.delete(k);
  }

  load(r: BitmapRequest): Promise<Bitmap> {
    const k = keyOf(r);
    this.prune(variantOf(r));
    const hit = this.done.get(k);
    if (hit) return Promise.resolve(hit);
    const run = this.pending.get(k);
    if (run) return run;
    this.failed.delete(k);
    const p = (async () => {
      try {
        const { blob, w, h } = await renderTicketBlob(r);
        const bmp: Bitmap = { blob, url: URL.createObjectURL(blob), w, h };
        if (variantOf(r) === this.variant) this.done.set(k, bmp);
        return bmp;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Rendering failed";
        this.failed.set(k, msg);
        throw e;
      } finally {
        this.pending.delete(k);
        this.emit();
      }
    })();
    this.pending.set(k, p);
    return p;
  }

  /** Renders many tickets one after another, yielding to the UI between tickets so the page stays responsive. */
  async loadAll(reqs: BitmapRequest[], onProgress?: (done: number, total: number) => void, shouldStop?: () => boolean): Promise<Bitmap[]> {
    const out: Bitmap[] = [];
    for (let i = 0; i < reqs.length; i++) {
      if (shouldStop?.()) throw new Error("cancelled");
      out.push(await this.load(reqs[i]));
      onProgress?.(i + 1, reqs.length);
      await yieldToUi();
    }
    return out;
  }

  dispose() {
    for (const b of this.done.values()) URL.revokeObjectURL(b.url);
    this.done.clear();
    this.pending.clear();
    this.failed.clear();
    this.listeners.clear();
  }
}
