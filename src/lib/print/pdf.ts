/**
 * Dependency-free multi-page PDF writer for the print studio.
 * Each page uses the selected paper size / orientation; tickets are embedded as high-resolution JPEG images (the same
 * bitmaps the preview shows) and cut lines / borders are real vector strokes. Image data is appended as Blob parts, so
 * a large export never has to be copied into one giant array.
 */
import type { Layout } from "./config";

const PT = 72 / 25.4; // millimetres to PDF points

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

export interface PdfImage {
  blob: Blob;
  w: number;
  h: number;
}

export interface PdfOptions {
  title: string;
  layout: Layout;
  /** bitmap for each ticket index (same order as the layout's `cell.ticket`) */
  images: PdfImage[];
  border: boolean;
}

export function buildPdf({ title, layout, images, border }: PdfOptions): Blob {
  if (!layout.pages.length) throw new Error("There is nothing to put in the PDF.");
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

  const pw = layout.paper.w * PT;
  const ph = layout.paper.h * PT;
  const nPages = layout.pages.length;
  const nImg = images.length;
  // object ids: 1 catalog, 2 pages, 3 info, 4.. images, then (page, content) pairs
  const imgId = (i: number) => 4 + i;
  const pageId = (p: number) => 4 + nImg + p * 2;
  const total = 4 + nImg + nPages * 2;

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Count ${nPages} /Kids [${layout.pages.map((_, p) => `${pageId(p)} 0 R`).join(" ")}] >>`));
  const safeTitle = title.replace(/[^\x20-\x7E]/g, "").replace(/[()\\]/g, "");
  obj(3, () => push(`<< /Title (${safeTitle}) /Producer (Kuakata Tour Booking - Ticket Printing Studio) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}Z) >>`));

  images.forEach((im, i) =>
    obj(imgId(i), () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.blob.size} >>\nstream\n`);
      push(im.blob);
      push("\nendstream");
    }),
  );

  layout.pages.forEach((page, p) => {
    const used = [...new Set(page.cells.map((c) => c.ticket))];
    let ops = "1 1 1 rg 0 0 " + `${n(pw)} ${n(ph)} re f\n`;
    for (const c of page.cells) {
      const im = images[c.ticket];
      if (!im) throw new Error("A ticket image is missing.");
      const x = c.box.x * PT;
      const w = c.box.w * PT;
      const h = c.box.h * PT;
      const y = ph - c.box.y * PT - h;
      ops += `q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(y)} cm /Im${c.ticket} Do Q\n`;
      if (border) ops += `q 0.35 0.3 0.2 RG 0.7 w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re S Q\n`;
    }
    if (page.cut.length) {
      ops += "q 0.5 0.5 0.5 RG 0.5 w [3 3] 0 d\n";
      for (const s of page.cut) ops += `${n(s.x1 * PT)} ${n(ph - s.y1 * PT)} m ${n(s.x2 * PT)} ${n(ph - s.y2 * PT)} l S\n`;
      ops += "Q\n";
    }
    obj(pageId(p), () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(pw)} ${n(ph)}] /Resources << /XObject << ${used.map((t) => `/Im${t} ${imgId(t)} 0 R`).join(" ")} >> >> /Contents ${pageId(p) + 1} 0 R >>`,
      ),
    );
    obj(pageId(p) + 1, () => push(`<< /Length ${enc.encode(ops).length} >>\nstream\n${ops}endstream`));
  });

  const xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
