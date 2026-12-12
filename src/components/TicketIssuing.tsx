"use client";

import { Loader2 } from "lucide-react";
import { createPortal } from "react-dom";

/** Shown for about one second after the booking has been saved, just before the ticket appears. */
export function TicketIssuing({ seatLabel }: { seatLabel: string }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div role="status" aria-live="polite" className="fixed inset-0 z-[60] grid place-items-center bg-[#050912]/90 px-6 backdrop-blur-md">
      <div className="sheet-in w-full max-w-xs text-center">
        <div className="relative mx-auto grid h-20 w-20 place-items-center">
          <span className="absolute inset-0 rounded-full border border-gold/20" aria-hidden />
          <Loader2 className="h-20 w-20 animate-spin text-gold [animation-duration:0.9s]" strokeWidth={1} aria-hidden />
          <span className="absolute font-display text-xl font-bold text-gold-soft">{seatLabel}</span>
        </div>
        <p className="mt-6 font-display text-2xl text-white">Issuing your ticket</p>
        <p className="mt-1.5 text-sm text-slate-400">Seat {seatLabel} is booked. Preparing your boarding pass.</p>
        <div className="mx-auto mt-6 h-[3px] w-48 overflow-hidden rounded-full bg-white/10" aria-hidden>
          <div className="issue-bar h-full w-full rounded-full bg-gradient-to-r from-gold-soft to-gold" />
        </div>
      </div>
    </div>,
    document.body,
  );
}