"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TicketData } from "@/lib/types";
import { TicketActions } from "./TicketActions";
import { TicketCard } from "./TicketCard";

/** Full-screen ticket viewer with download / print. Used after a booking and after a ticket lookup. */
export function TicketDialog({
  tickets,
  onClose,
  title,
  note,
  closeLabel = "Close",
}: {
  tickets: TicketData[];
  onClose: () => void;
  title: string;
  note?: string;
  closeLabel?: string;
}) {
  const [i, setI] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const t = tickets[Math.min(i, tickets.length - 1)];

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Portal: an animated / transformed ancestor (e.g. the hero's .rise) would otherwise become the containing block of this fixed overlay.
  if (typeof document === "undefined") return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="print-reset fixed inset-0 z-[60] overflow-y-auto bg-[#050912]/90 backdrop-blur-md">
      <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-center px-3 py-6 sm:px-6 sm:py-10">
        <div className="no-print mb-6 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-gold">Kuakata Tour 2026</p>
            <h2 className="mt-1 font-display text-2xl text-white sm:text-3xl">{title}</h2>
            {note && <p className="mt-1.5 max-w-xl text-sm text-slate-400">{note}</p>}
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="btn btn-ghost btn-sm shrink-0" aria-label={closeLabel}>
            <X className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{closeLabel}</span>
          </button>
        </div>

        {tickets.length > 1 && (
          <div className="no-print mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Tickets found">
            {tickets.map((x, n) => (
              <button key={x.reference} type="button" role="tab" aria-selected={n === i} data-active={n === i} className="chip" onClick={() => setI(n)}>
                Seat {x.seatLabel} &middot; {x.reference}
              </button>
            ))}
          </div>
        )}

        <div className="ticket-reveal">
          <TicketCard ticket={t} />
        </div>

        <TicketActions ticket={t} />
      </div>
    </div>,
    document.body,
  );
}
