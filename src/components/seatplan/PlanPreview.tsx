"use client";

import { ArrowLeft, Download, Maximize2, Minus, Plus, Printer, RefreshCw, ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PdfOptions, PlanSnapshot } from "@/lib/seatplan/model";
import { downloadSeatPlanPdf, printSeatPlan } from "@/lib/seatplan/export";
import { drawPage, newPageCanvas, planDocument, prepareFonts, type DocMeta } from "@/lib/seatplan/render";
import { OptionsForm } from "./OptionsForm";

const PREVIEW_PX_PER_MM = 8;

function CanvasHost({ canvas, width, badge }: { canvas: HTMLCanvasElement; width: number; badge?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    canvas.style.width = "100%";
    canvas.style.height = "auto";
    canvas.style.display = "block";
    el.replaceChildren(canvas);
  }, [canvas]);
  return (
    <div style={{ width }} className="relative bg-white shadow-[0_10px_40px_rgba(0,0,0,0.5)]">
      <div ref={ref} />
      {/* Screen-only indicator (plain DOM). It is NOT drawn into the page bitmaps, so it never reaches the PDF or the print view. */}
      {badge && (
        <span
          data-testid="preview-badge"
          aria-hidden
          className="pointer-events-none absolute right-2 top-2 rounded-full border border-red-300/70 bg-white/85 px-2.5 py-0.5 text-[10px] font-bold tracking-widest text-red-700 shadow"
        >
          {badge}
        </span>
      )}
    </div>
  );
}

/**
 * Full-screen, PDF-style preview. It draws the pages with the SAME routine as the PDF export and the print view
 * (lib/seatplan/render.ts), from the same snapshot, so what is shown here is what is downloaded and printed.
 */
export function PlanPreview({
  plan,
  initialOptions,
  meta,
  heading,
  onClose,
  onRefresh,
  note,
}: {
  plan: PlanSnapshot;
  initialOptions: PdfOptions;
  meta: DocMeta;
  heading: string;
  onClose: () => void;
  onRefresh?: () => Promise<void> | void;
  note: (t: string, ok?: boolean) => void;
}) {
  const [opts, setOpts] = useState<PdfOptions>(initialOptions);
  const [showOpts, setShowOpts] = useState(false);
  const [canvases, setCanvases] = useState<HTMLCanvasElement[]>([]);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [boxW, setBoxW] = useState(360);
  const [busy, setBusy] = useState<"" | "pdf" | "print" | "refresh">("");
  const wrap = useRef<HTMLDivElement>(null);

  const doc = useMemo(() => planDocument(plan, opts), [plan, opts]);
  const key = useMemo(() => JSON.stringify([plan, opts, meta]), [plan, opts, meta]);

  useEffect(() => {
    let dead = false;
    (async () => {
      await prepareFonts(plan);
      if (dead) return;
      const list = doc.pages.map((_, i) => {
        const c = newPageCanvas(doc, PREVIEW_PX_PER_MM);
        drawPage(c, plan, opts, meta, doc, i, PREVIEW_PX_PER_MM);
        return c;
      });
      if (!dead) setCanvases(list);
    })();
    return () => {
      dead = true;
    };
    // `key` captures plan/opts/meta by value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    setBoxW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    wrap.current?.scrollTo({ top: 0, left: 0 });
  }, [page, canvases]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setPage((p) => Math.min(p + 1, doc.pages.length - 1));
      if (e.key === "ArrowLeft") setPage((p) => Math.max(p - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, doc.pages.length]);

  const cur = Math.min(page, doc.pages.length - 1);
  const fit = Math.min(Math.max(boxW - 24, 240), 940);
  const width = Math.round(fit * zoom);
  const c = plan.counts;

  const run = async (kind: "pdf" | "print", fn: () => Promise<void>) => {
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      note(e instanceof Error ? e.message : "That did not work. Please try again.", false);
    } finally {
      setBusy("");
    }
  };

  // portalled to <body>: an ancestor animation/transform in the admin layout would otherwise stop `fixed` covering the screen
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-[#05080f]" role="dialog" aria-modal="true" aria-label="Seat plan preview">
      <div className="border-b border-white/10 bg-ink-2 px-3 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back to settings
          </button>
          <div className="min-w-0 flex-1 basis-40">
            <p className="truncate text-sm font-semibold text-white">{heading}</p>
            <p className="truncate text-[11px] text-slate-400">
              {c.total} passengers · {c.capacity} seats · {c.unallocated} unallocated · {doc.pages.length} page{doc.pages.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onRefresh && (
              <button
                className="btn btn-ghost btn-sm"
                disabled={busy !== ""}
                onClick={async () => {
                  setBusy("refresh");
                  try {
                    await onRefresh();
                  } finally {
                    setBusy("");
                  }
                }}
              >
                <RefreshCw className={`h-4 w-4 ${busy === "refresh" ? "animate-spin" : ""}`} aria-hidden /> Refresh
              </button>
            )}
            <button className="btn btn-ghost btn-sm" data-active={showOpts} onClick={() => setShowOpts((v) => !v)} aria-expanded={showOpts}>
              <SlidersHorizontal className="h-4 w-4" aria-hidden /> Options
            </button>
            <button className="btn btn-gold btn-sm" disabled={busy !== ""} onClick={() => run("pdf", () => downloadSeatPlanPdf(plan, opts, meta))}>
              <Download className="h-4 w-4" aria-hidden /> {busy === "pdf" ? "Preparing…" : "Download PDF"}
            </button>
            <button className="btn btn-ghost btn-sm" disabled={busy !== ""} onClick={() => run("print", () => printSeatPlan(plan, opts, meta))}>
              <Printer className="h-4 w-4" aria-hidden /> {busy === "print" ? "Preparing…" : "Print"}
            </button>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Page navigation">
            <button className="btn btn-ghost btn-sm" disabled={cur <= 0} onClick={() => setPage(cur - 1)} aria-label="Previous page">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <span className="min-w-[88px] text-center text-xs font-semibold text-slate-200" aria-live="polite">
              Page {cur + 1} of {doc.pages.length}
            </span>
            <button className="btn btn-ghost btn-sm" disabled={cur >= doc.pages.length - 1} onClick={() => setPage(cur + 1)} aria-label="Next page">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Zoom">
            <button className="btn btn-ghost btn-sm" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Zoom out">
              <Minus className="h-4 w-4" aria-hidden />
            </button>
            <span className="min-w-[52px] text-center text-xs font-semibold text-slate-200">{Math.round(zoom * 100)}%</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} aria-label="Zoom in">
              <Plus className="h-4 w-4" aria-hidden />
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setZoom(1)} aria-label="Fit to width">
              <Maximize2 className="h-4 w-4" aria-hidden /> Fit
            </button>
          </div>
          <span className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
            {meta.status}
            {meta.version ? ` · v${meta.version}` : ""}
          </span>
        </div>

        {showOpts && (
          <div className="mt-3 max-h-[44dvh] overflow-y-auto rounded-2xl border border-white/10 bg-black/30 p-4">
            <p className="mb-3 text-xs text-slate-400">These options change this preview, download and print only. Save defaults from the settings page.</p>
            <OptionsForm value={opts} onChange={setOpts} />
          </div>
        )}
      </div>

      <div ref={wrap} className="flex-1 overflow-auto bg-[#0a0f1d] px-3 py-4" tabIndex={0}>
        {canvases[cur] ? (
          <div className="mx-auto w-fit">
            <CanvasHost canvas={canvases[cur]} width={width} badge={meta.status === "FINALIZED" ? undefined : `${meta.status === "LIVE PREVIEW" ? "PREVIEW" : meta.status} · screen only`} />
          </div>
        ) : (
          <p className="pulse-soft p-10 text-center text-sm text-slate-400">Preparing the document…</p>
        )}
      </div>
    </div>,
    document.body,
  );
}
