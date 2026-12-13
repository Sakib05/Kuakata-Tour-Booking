"use client";

import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, Download, Info, Layers, Maximize2, Printer, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { bitmapWidthPx, DESIGNS, type Layout, type PageLayout, type PrintConfig } from "@/lib/print/config";
import { CATEGORY_LABEL, type ExcludedTicket, type PrintTicket } from "@/lib/print/model";
import type { BitmapCache, BitmapRequest } from "@/lib/print/render";
import { MM_PX, PageView } from "./PageView";
import { QuickSettings, type SetCfg } from "./SettingsPanel";

export type Intent = "pdf-all" | "pdf-selected" | "print-all" | "print-selected" | null;

export const INTENT_LABEL: Record<Exclude<Intent, null>, string> = {
  "pdf-all": "Download All Tickets (PDF)",
  "pdf-selected": "Download Selected Tickets (PDF)",
  "print-all": "Print All Tickets",
  "print-selected": "Print Selected Tickets",
};

export interface Busy {
  label: string;
  done: number;
  total: number;
}

interface Props {
  cfg: PrintConfig;
  set: SetCfg;
  layout: Layout;
  tickets: PrintTicket[];
  excluded: ExcludedTicket[];
  cache: BitmapCache;
  intent: Intent;
  scopeLabel: string;
  busy: Busy | null;
  notice: { kind: "info" | "ok" | "warn" | "error"; text: string } | null;
  canRetry: boolean;
  onRetry: () => void;
  onDismissNotice: () => void;
  onBack: () => void;
  onDownload: () => void;
  onPrint: () => void;
  onCancel: () => void;
}

/** Re-renders when a bitmap finishes (or fails). */
function useCacheVersion(cache: BitmapCache) {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => cache.subscribe(bump), [cache]);
}

/** One preview page. Requests only ITS tickets' bitmaps, so pages that are not on screen cost no memory. */
function PreviewPage({ layout, page, cfg, tickets, cache, scale }: { layout: Layout; page: PageLayout; cfg: PrintConfig; tickets: PrintTicket[]; cache: BitmapCache; scale: number }) {
  useCacheVersion(cache);
  const px = bitmapWidthPx(layout.ticketW, cfg.design);
  const req = useCallback((i: number): BitmapRequest => ({ ticket: tickets[i], design: cfg.design, colour: cfg.colour, px }), [tickets, cfg.design, cfg.colour, px]);

  useEffect(() => {
    let stop = false;
    const reqs = page.cells.map((c) => req(c.ticket));
    cache.loadAll(reqs, undefined, () => stop).catch(() => {});
    return () => {
      stop = true;
    };
  }, [page, cache, req]);

  const [retryTick, retry] = useReducer((x: number) => x + 1, 0);
  void retryTick;
  const w = layout.paper.w * MM_PX * scale;
  const h = layout.paper.h * MM_PX * scale;
  return (
    <div style={{ width: w, height: h }} className="relative shrink-0 bg-white shadow-[0_10px_40px_rgba(0,0,0,0.55)] ring-1 ring-black/30">
      <div style={{ width: `${layout.paper.w}mm`, height: `${layout.paper.h}mm`, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <PageView
          layout={layout}
          page={page}
          border={cfg.border}
          guides
          margin={cfg.margin}
          imageFor={(i) => {
            const r = req(i);
            const b = cache.peek(r);
            return b ? { url: b.url } : { error: cache.error(r) };
          }}
          labelFor={(i) => `${tickets[i]?.seatLabel ?? ""} ${tickets[i]?.passengerName ?? ""}`.trim()}
          onRetry={(i) => {
            cache.load(req(i)).catch(() => {});
            retry();
          }}
        />
      </div>
    </div>
  );
}

/** Mounts its children only while near the viewport (all-pages mode on phones: avoids rendering 8+ pages at once). */
function LazyBox({ w, h, children }: { w: number; h: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVis(true);
      return;
    }
    const io = new IntersectionObserver((e) => setVis(e.some((x) => x.isIntersecting)), { rootMargin: "700px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ width: w, height: h }} className="shrink-0">
      {vis ? children : <div className="grid h-full w-full place-items-center rounded bg-white/5 text-xs text-slate-500">Page not loaded yet</div>}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: ReactNode; warn?: boolean }) {
  return (
    <div className={`rounded-xl border px-3 py-2 ${warn ? "border-amber-400/40 bg-amber-400/10" : "border-white/10 bg-white/[0.04]"}`}>
      <p className="font-display text-lg leading-tight text-white">{value}</p>
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
    </div>
  );
}

export function PreviewScreen(p: Props) {
  const { cfg, layout, tickets, cache } = p;
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState<"fit" | number>("fit");
  const [mode, setMode] = useState<"single" | "all">("single");
  const box = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState({ w: 360, h: 600 });

  const pages = layout.pages;
  const idx = Math.min(pageIdx, Math.max(0, pages.length - 1));
  const page = pages[idx];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setAvail({ w: Math.max(200, el.clientWidth - 40), h: Math.max(320, Math.round(window.innerHeight * 0.72)) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const pw = layout.paper.w * MM_PX;
  const ph = layout.paper.h * MM_PX;
  const fit = Math.max(0.12, mode === "all" ? Math.min(1, avail.w / pw) : Math.min(avail.w / pw, avail.h / ph));
  const scale = zoom === "fit" ? fit : zoom;
  const zoomBy = (f: number) => setZoom(Math.min(4, Math.max(0.12, scale * f)));

  const prev = () => setPageIdx(Math.max(0, idx - 1));
  const next = () => setPageIdx(Math.min(pages.length - 1, idx + 1));
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,select,textarea")) return;
      if (e.key === "ArrowLeft") setPageIdx((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setPageIdx((i) => Math.min(pages.length - 1, i + 1));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [pages.length]);

  const working = p.busy !== null;
  const pageTickets = (pg: PageLayout) => pg.cells.map((c) => tickets[c.ticket]).filter(Boolean);
  const pct = p.busy && p.busy.total ? Math.round((p.busy.done / p.busy.total) * 100) : 0;
  const isPdf = p.intent?.startsWith("pdf");
  const isPrint = p.intent?.startsWith("print");

  return (
    <div className="pb-24 sm:pb-6">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-gold">Live print preview</p>
          <h2 className="font-display text-2xl text-white">{p.scopeLabel}</h2>
        </div>
        <button className="btn btn-ghost" onClick={p.onBack} disabled={working}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to Settings
        </button>
      </div>

      {/* summary */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        <Stat label="Tickets" value={tickets.length} />
        <Stat label="Total pages" value={layout.totalPages} />
        <Stat label="Per page" value={layout.perPage} />
        <Stat label="Last page" value={`${layout.lastPageCount} ticket${layout.lastPageCount === 1 ? "" : "s"}`} />
        <Stat label="Paper" value={cfg.paper === "CUSTOM" ? `${layout.paper.w}×${layout.paper.h}` : cfg.paper === "LETTER" ? "Letter" : cfg.paper} />
        <Stat label="Orientation" value={<span className="capitalize">{cfg.orientation}</span>} />
        <Stat label="Design" value={cfg.design === "luxury" ? "Luxury" : "Compact"} />
        <Stat label="Excluded" value={p.excluded.length} warn={p.excluded.length > 0} />
      </div>

      <div className="mt-3">
        <QuickSettings cfg={cfg} set={p.set} />
      </div>

      {/* messages */}
      {p.intent && !working && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold-soft" role="status">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            You chose <b>{INTENT_LABEL[p.intent]}</b>. Review the pages below, then press <b>{isPdf ? "Download PDF" : "Print Now"}</b> to continue. Nothing is generated or printed until you do.
          </p>
        </div>
      )}
      {layout.errors.map((e) => (
        <div key={e} role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-950/50 px-4 py-3 text-sm text-red-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {e}
        </div>
      ))}
      {layout.warnings.map((e) => (
        <div key={e} className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {e}
        </div>
      ))}
      {p.excluded.length > 0 && (
        <details className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          <summary className="cursor-pointer font-semibold">
            {p.excluded.length} ticket{p.excluded.length > 1 ? "s were" : " was"} excluded
          </summary>
          <ul className="mt-2 space-y-1 text-xs">
            {p.excluded.map((e, i) => (
              <li key={`${e.reference}${i}`}>
                <span className="font-mono">{e.reference}</span> - {e.message}
              </li>
            ))}
          </ul>
        </details>
      )}
      {p.notice && (
        <div
          role={p.notice.kind === "error" ? "alert" : "status"}
          className={`mt-3 flex flex-wrap items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
            p.notice.kind === "error" ? "border-red-400/40 bg-red-950/50 text-red-100" : p.notice.kind === "ok" ? "border-emerald/40 bg-emerald-950/60 text-emerald-100" : p.notice.kind === "warn" ? "border-amber-400/40 bg-amber-400/10 text-amber-100" : "border-white/15 bg-white/5 text-slate-200"
          }`}
        >
          <p className="min-w-0 flex-1">{p.notice.text}</p>
          {p.notice.kind === "error" && p.canRetry && (
            <button className="btn btn-ghost btn-sm" onClick={p.onRetry}>
              <RotateCw className="h-3.5 w-3.5" aria-hidden /> Retry
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={p.onDismissNotice} aria-label="Dismiss message">
            Dismiss
          </button>
        </div>
      )}
      {p.busy && (
        <div className="mt-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-sm text-slate-200">
            <span>
              {p.busy.label}
              {p.busy.total > 0 && ` (${p.busy.done}/${p.busy.total})`}
            </span>
            <button className="btn btn-ghost btn-sm" onClick={p.onCancel}>
              Cancel
            </button>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${p.busy.total ? pct : 35}%` }} />
          </div>
        </div>
      )}

      {/* navigation + zoom */}
      <div className="sticky top-0 z-20 mt-4 -mx-4 border-y border-white/10 bg-ink-2/95 px-4 py-2 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost btn-sm" onClick={prev} disabled={idx === 0 || mode === "all"} aria-label="Previous page">
            <ChevronLeft className="h-4 w-4" aria-hidden /> Previous<span className="sr-only"> page</span>
          </button>
          <span className="min-w-[8.5rem] text-center text-sm font-semibold text-white" aria-live="polite">
            {mode === "all" ? `${pages.length} pages` : `Page ${idx + 1} of ${pages.length}`}
            {mode === "single" && page && <span className="block text-[11px] font-normal text-slate-400">{page.cells.length} ticket{page.cells.length === 1 ? "" : "s"} on this page</span>}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={next} disabled={idx >= pages.length - 1 || mode === "all"} aria-label="Next page">
            Next <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
          <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" />
          <button className="btn btn-ghost btn-sm" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out">
            <ZoomOut className="h-4 w-4" aria-hidden />
          </button>
          <span className="w-12 text-center text-xs tabular-nums text-slate-300">{Math.round(scale * 100)}%</span>
          <button className="btn btn-ghost btn-sm" onClick={() => zoomBy(1.25)} aria-label="Zoom in">
            <ZoomIn className="h-4 w-4" aria-hidden />
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setZoom("fit")} data-active={zoom === "fit"}>
            <Maximize2 className="h-4 w-4" aria-hidden /> Fit to Screen
          </button>
          <button className="btn btn-ghost btn-sm ml-auto" onClick={() => setMode(mode === "single" ? "all" : "single")}>
            <Layers className="h-4 w-4" aria-hidden /> {mode === "single" ? "Show all pages" : "Single page view"}
          </button>
        </div>
        {mode === "single" && pages.length > 1 && (
          <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Pages">
            {pages.map((pg, i) => (
              <button key={pg.number} role="tab" aria-selected={i === idx} className="chip shrink-0" data-active={i === idx} onClick={() => setPageIdx(i)}>
                {pg.number} <span className="text-[10px] opacity-70">· {pg.cells.length}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* pages */}
      <div ref={box} className="mt-4 overflow-x-auto rounded-2xl bg-slate-800/60 p-3 sm:p-5">
        {pages.length === 0 ? (
          <p className="py-16 text-center text-sm text-slate-400">There is nothing to preview. Check the layout messages above.</p>
        ) : mode === "single" && page ? (
          <div className="flex flex-col items-center gap-3">
            <PageCaption page={page} total={pages.length} list={pageTickets(page)} />
            <div className="max-w-full overflow-auto">
              <PreviewPage layout={layout} page={page} cfg={cfg} tickets={tickets} cache={cache} scale={scale} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-8">
            {pages.map((pg) => (
              <div key={pg.number} className="flex flex-col items-center gap-2">
                <PageCaption page={pg} total={pages.length} list={pageTickets(pg)} />
                <LazyBox w={layout.paper.w * MM_PX * scale} h={layout.paper.h * MM_PX * scale}>
                  <PreviewPage layout={layout} page={pg} cfg={cfg} tickets={tickets} cache={cache} scale={scale} />
                </LazyBox>
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-slate-400">
        The grey sheet edge is the paper boundary, the blue dashed line is the page margin (not printed){cfg.cutLines ? ", the grey dashed lines are cut lines (printed)." : "."} The pages show the real tickets that will be exported.
      </p>

      {/* actions */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-ink-2/95 px-4 py-3 backdrop-blur sm:static sm:mt-5 sm:rounded-2xl sm:border sm:px-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <p className="hidden min-w-0 flex-1 text-xs text-slate-400 lg:block">
            Printing never changes bookings. On phones and tablets, if the print dialog does not appear or looks wrong, download the PDF and print it from your PDF viewer.
          </p>
          <button className={`btn flex-1 sm:flex-none ${isPdf ? "btn-gold ring-2 ring-gold/60 ring-offset-2 ring-offset-ink-2" : "btn-ghost"}`} onClick={p.onDownload} disabled={working || pages.length === 0 || layout.errors.length > 0}>
            <Download className="h-4 w-4" aria-hidden /> Download PDF
          </button>
          <button className={`btn flex-1 sm:flex-none ${isPrint ? "btn-gold ring-2 ring-gold/60 ring-offset-2 ring-offset-ink-2" : "btn-ghost"}`} onClick={p.onPrint} disabled={working || pages.length === 0 || layout.errors.length > 0}>
            <Printer className="h-4 w-4" aria-hidden /> Print Now
          </button>
        </div>
      </div>
    </div>
  );
}

function PageCaption({ page, total, list }: { page: PageLayout; total: number; list: PrintTicket[] }) {
  return (
    <details className="w-full max-w-3xl text-center">
      <summary className="cursor-pointer text-sm font-semibold text-slate-200">
        Page {page.number} of {total} · {page.cells.length} ticket{page.cells.length === 1 ? "" : "s"}
        <span className="ml-2 font-normal text-slate-400">({list.map((t) => t.seatLabel).join(", ")})</span>
      </summary>
      <ol className="mx-auto mt-2 max-w-md list-inside list-decimal text-left text-xs text-slate-300">
        {list.map((t) => (
          <li key={t.reference}>
            <b>{t.seatLabel}</b> {t.passengerName} <span className="text-slate-500">· {CATEGORY_LABEL[t.category]} ·</span> <span className="font-mono">{t.reference}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

export const designName = (c: PrintConfig) => DESIGNS[c.design].label;
