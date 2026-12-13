"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Layout } from "@/lib/print/config";
import { PageView } from "./PageView";

export interface PrintJob {
  layout: Layout;
  border: boolean;
  /** object URL per ticket index */
  urls: string[];
  labels: string[];
  /** bumped for every print attempt so the effect re-runs */
  id: number;
}

const STYLE_ID = "kt-bulk-page-style";
const BODY_CLASS = "kt-bulk-printing";

/** Removes the temporary print stylesheet and body class (idempotent). */
export function cleanupPrintMode() {
  document.getElementById(STYLE_ID)?.remove();
  document.body.classList.remove(BODY_CLASS);
}

/**
 * Dedicated print view. It is portalled to <body>, invisible on screen, and the ONLY thing visible in @media print
 * (see "Bulk ticket printing" in globals.css). A temporary @page rule sets the exact paper size with zero browser margin,
 * which also suppresses the browser's own header / footer text. The pages are the same <PageView> as the preview.
 */
export function PrintRoot({ job, onDone, onUnsupported }: { job: PrintJob; onDone: () => void; onUnsupported: (msg: string) => void }) {
  useEffect(() => {
    const { w, h } = job.layout.paper;
    cleanupPrintMode();
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `@page { size: ${w}mm ${h}mm; margin: 0; }`;
    document.head.appendChild(style);
    document.body.classList.add(BODY_CLASS);

    let cancelled = false;
    const finish = () => {
      cleanupPrintMode();
      window.removeEventListener("afterprint", finish);
      if (!cancelled) onDone();
    };
    window.addEventListener("afterprint", finish);

    (async () => {
      try {
        const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".bulk-print-root img"));
        await Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => undefined) : Promise.resolve())));
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        if (cancelled) return;
        if (typeof window.print !== "function") throw new Error("unsupported");
        window.print();
      } catch {
        cleanupPrintMode();
        if (!cancelled) onUnsupported("This browser could not open the print dialog. Download the PDF and print it from your PDF viewer instead.");
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", finish);
      cleanupPrintMode();
    };
    // one run per print attempt
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id]);

  return createPortal(
    <div className="bulk-print-root" aria-hidden>
      {job.layout.pages.map((p) => (
        <PageView
          key={p.number}
          layout={job.layout}
          page={p}
          border={job.border}
          print
          imageFor={(i) => ({ url: job.urls[i] })}
          labelFor={(i) => job.labels[i]}
        />
      ))}
    </div>,
    document.body,
  );
}
