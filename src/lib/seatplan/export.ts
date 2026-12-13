/** Browser-side export helpers: PDF download and print, built on the single renderer in render.ts. */
import { buildPagesPdf } from "./pdf";
import { drawPage, newPageCanvas, pageBlob, planDocument, prepareFonts, DEFAULT_DPI, type DocMeta } from "./render";
import type { PdfOptions, PlanSnapshot } from "./model";

const mmPerInch = 25.4;

/** Renders every page at print resolution. Pages are drawn one at a time so memory stays bounded on phones. */
export async function renderPageBlobs(plan: PlanSnapshot, o: PdfOptions, meta: DocMeta, dpi = DEFAULT_DPI) {
  await prepareFonts(plan);
  const doc = planDocument(plan, o);
  const k = dpi / mmPerInch;
  const out: { blob: Blob; w: number; h: number }[] = [];
  for (let i = 0; i < doc.pages.length; i++) {
    const c = newPageCanvas(doc, k);
    drawPage(c, plan, o, meta, doc, i, k);
    out.push({ blob: await pageBlob(c), w: c.width, h: c.height });
    c.width = c.height = 0; // release the bitmap early
    await new Promise((r) => setTimeout(r, 0));
  }
  return { doc, pages: out };
}

export function fileNameFor(meta: DocMeta): string {
  const v = meta.version ? `-v${meta.version}` : "";
  const s = meta.status === "FINALIZED" ? "" : `-${meta.status.toLowerCase().replace(/\s+/g, "-")}`;
  return `Kuakata-Tour-2026-Bus-Seat-Plan${v}${s}.pdf`;
}

export async function buildSeatPlanPdf(plan: PlanSnapshot, o: PdfOptions, meta: DocMeta): Promise<Blob> {
  const { doc, pages } = await renderPageBlobs(plan, o, meta);
  return buildPagesPdf({
    title: `${plan.headings.college} - Bus Seat Plan${meta.version ? ` v${meta.version}` : ""}`,
    subject: `${plan.headings.department} - ${meta.status}`,
    paper: doc.paper,
    pages,
  });
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadSeatPlanPdf(plan: PlanSnapshot, o: PdfOptions, meta: DocMeta) {
  saveBlob(await buildSeatPlanPdf(plan, o, meta), fileNameFor(meta));
}

const STYLE_ID = "kt-seatplan-page-style";
const ROOT_CLASS = "seatplan-print-root";
const BODY_CLASS = "kt-seatplan-printing";

function cleanup() {
  document.getElementById(STYLE_ID)?.remove();
  document.querySelectorAll(`.${ROOT_CLASS}`).forEach((e) => e.remove());
  document.body.classList.remove(BODY_CLASS);
}

/**
 * Opens the browser's print dialog with the document pages (same bitmaps as the PDF) at the exact paper size.
 * Resolves after the dialog has been opened; the app never claims anything was physically printed.
 */
export async function printSeatPlan(plan: PlanSnapshot, o: PdfOptions, meta: DocMeta): Promise<void> {
  cleanup();
  const { doc, pages } = await renderPageBlobs(plan, o, meta);
  const urls = pages.map((p) => URL.createObjectURL(p.blob));
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `@page { size: ${doc.paper.w}mm ${doc.paper.h}mm; margin: 0; }`;
  document.head.appendChild(style);
  const root = document.createElement("div");
  root.className = ROOT_CLASS;
  const imgs = urls.map((u) => {
    const holder = document.createElement("div");
    holder.className = "seatplan-print-page";
    holder.style.width = `${doc.paper.w}mm`;
    holder.style.height = `${doc.paper.h}mm`;
    const img = document.createElement("img");
    img.src = u;
    img.alt = "";
    holder.appendChild(img);
    root.appendChild(holder);
    return img;
  });
  document.body.appendChild(root);
  document.body.classList.add(BODY_CLASS);
  await Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => undefined) : Promise.resolve())));
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  const done = () => {
    window.removeEventListener("afterprint", done);
    cleanup();
    urls.forEach((u) => URL.revokeObjectURL(u));
  };
  window.addEventListener("afterprint", done);
  if (typeof window.print !== "function") {
    done();
    throw new Error("This browser cannot open the print dialog. Download the PDF and print it from your PDF viewer.");
  }
  window.print();
}
