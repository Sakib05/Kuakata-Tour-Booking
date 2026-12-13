"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import type { Layout, PageLayout } from "@/lib/print/config";

/** CSS pixels per millimetre. */
export const MM_PX = 96 / 25.4;

export interface SlotImage {
  url?: string;
  error?: string;
}

interface PageViewProps {
  layout: Layout;
  page: PageLayout;
  border: boolean;
  /** preview only: dashed margin guide */
  guides?: boolean;
  margin?: number;
  /** print output: no placeholders, page height trimmed by a hair so browsers never add a blank page */
  print?: boolean;
  imageFor: (ticketIndex: number) => SlotImage | undefined;
  labelFor?: (ticketIndex: number) => string;
  onRetry?: (ticketIndex: number) => void;
}

/**
 * ONE sheet of paper, drawn in millimetres. The live preview scales it with CSS transform; the browser print view
 * renders the very same component at 1:1. Positions come from lib/print/config.ts `computeLayout`, exactly like the PDF.
 */
export function PageView({ layout, page, border, guides, margin = 0, print, imageFor, labelFor, onRetry }: PageViewProps) {
  const { w, h } = layout.paper;
  return (
    <div
      className={print ? "bulk-print-page" : undefined}
      style={{ position: "relative", width: `${w}mm`, height: `${print ? h - 0.4 : h}mm`, overflow: "hidden", background: "#fff" }}
    >
      {page.cells.map((c) => {
        const im = imageFor(c.ticket);
        const style = { position: "absolute" as const, left: `${c.box.x}mm`, top: `${c.box.y}mm`, width: `${c.box.w}mm`, height: `${c.box.h}mm` };
        if (im?.url)
          // eslint-disable-next-line @next/next/no-img-element
          return <img key={c.ticket} src={im.url} alt={labelFor?.(c.ticket) ?? `Ticket ${c.ticket + 1}`} draggable={false} style={{ ...style, display: "block" }} />;
        return (
          <div key={c.ticket} style={style} className="grid place-items-center rounded border border-dashed border-slate-300 bg-slate-50 text-center text-slate-500">
            {im?.error ? (
              <div className="px-2" style={{ fontSize: "3.2mm" }}>
                <AlertTriangle style={{ width: "6mm", height: "6mm" }} className="mx-auto text-red-500" aria-hidden />
                <p className="mt-1 font-semibold text-red-600">Could not render {labelFor?.(c.ticket)}</p>
                {onRetry && (
                  <button type="button" className="mt-1 inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-white" onClick={() => onRetry(c.ticket)}>
                    <RotateCw style={{ width: "3.4mm", height: "3.4mm" }} aria-hidden /> Retry
                  </button>
                )}
              </div>
            ) : (
              <p className="pulse-soft" style={{ fontSize: "3.4mm" }}>
                Rendering {labelFor?.(c.ticket)}…
              </p>
            )}
          </div>
        );
      })}
      <svg style={{ position: "absolute", left: 0, top: 0, width: `${w}mm`, height: `${h}mm` }} viewBox={`0 0 ${w} ${h}`} aria-hidden>
        {guides && margin > 0 && <rect x={margin} y={margin} width={w - 2 * margin} height={h - 2 * margin} fill="none" stroke="#3b82f6" strokeWidth={0.3} strokeDasharray="1.5 1.5" opacity={0.7} />}
        {border && page.cells.map((c) => <rect key={c.ticket} x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} fill="none" stroke="#594d33" strokeWidth={0.247} />)}
        {page.cut.map((s, i) => (
          <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#808080" strokeWidth={0.176} strokeDasharray="1.058 1.058" />
        ))}
      </svg>
    </div>
  );
}
