/**
 * Minimal dependency-free PDF writer for the seat plan: one full-page JPEG per page, exact paper size in points.
 * The pages are drawn by `drawPage` (render.ts) — the same code as the preview — so the PDF is a faithful copy of it.
 * Rendering to bitmaps lets the browser shape Bangla and English text correctly without embedding fonts.
 */
const PT = 72 / 25.4;
const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

export interface PagePdfImage {
  blob: Blob;
  /** pixel size of the JPEG */
  w: number;
  h: number;
}

function pdfString(s: string): string {
  // Latin-1 safe literal string
  return `(${s.replace(/[^\x20-\x7E]/g, "").replace(/([()\\])/g, "\\$1")})`;
}

export function buildPagesPdf(opts: { title: string; subject: string; paper: { w: number; h: number }; pages: PagePdfImage[] }): Blob {
  const { pages, paper } = opts;
  if (!pages.length) throw new Error("There is nothing to put in the PDF.");
  const enc = new TextEncoder();
  const parts: (Uint8Array | Blob)[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (d: Uint8Array | Blob | string) => {
    const b = typeof d === "string" ? enc.encode(d) : d;
    parts.push(b);
    len += b instanceof Blob ? b.size : b.length;
  };
  const obj = (id: number, body: () => void) => {
    offsets[id] = len;
    push(`${id} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  const pw = paper.w * PT;
  const ph = paper.h * PT;
  const N = pages.length;
  // ids: 1 catalog, 2 pages, 3 info, then per page: image, content, page
  const imgId = (i: number) => 4 + i * 3;
  const contentId = (i: number) => 5 + i * 3;
  const pageId = (i: number) => 6 + i * 3;
  const total = 4 + N * 3;

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Count ${N} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`));
  obj(3, () =>
    push(
      `<< /Title ${pdfString(opts.title)} /Subject ${pdfString(opts.subject)} /Producer (Kuakata Tour Booking - Seat Plan Management) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}Z) >>`,
    ),
  );
  pages.forEach((p, i) => {
    obj(imgId(i), () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.blob.size} >>\nstream\n`);
      push(p.blob);
      push("\nendstream");
    });
    const content = `q ${n(pw)} 0 0 ${n(ph)} 0 0 cm /Im0 Do Q`;
    obj(contentId(i), () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(pageId(i), () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(pw)} ${n(ph)}] /Resources << /XObject << /Im0 ${imgId(i)} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${contentId(i)} 0 R >>`,
      ),
    );
  });

  const xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let id = 1; id < total; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
