"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import type { TicketData } from "@/lib/types";
import {
  CONFIRMED_GREEN,
  downloadTicketPdf,
  downloadTicketPng,
  formatBookedAt,
  formatGender,
  formatPhone,
  formatTravelDate,
  qrMatrix,
  ticketBusType,
  ticketUrl,
} from "@/lib/ticketRender";

// Navy used for the bus mark (text on the ivory / champagne areas uses darker gold and slate inks).
const INK = "#101d3a";

/** Small bus mark (navy body, champagne windows) used in the route ornament. */
function BusMark() {
  return (
    <svg viewBox="0 0 40 30" className="h-6 w-8 sm:h-7 sm:w-10" aria-hidden>
      <rect x="2" y="2" width="36" height="21" rx="6" fill={INK} />
      <rect x="7" y="7" width="5.5" height="6" rx="1.2" fill="#ecd9a6" />
      <rect x="14.5" y="7" width="5.5" height="6" rx="1.2" fill="#ecd9a6" />
      <rect x="22" y="7" width="5.5" height="6" rx="1.2" fill="#ecd9a6" />
      <rect x="29.5" y="7" width="5.5" height="6" rx="1.2" fill="#ecd9a6" />
      <rect x="2" y="16" width="36" height="1.6" fill="#d8c18a" />
      <circle cx="11" cy="24" r="4" fill={INK} stroke="#faf8f0" strokeWidth="1.2" />
      <circle cx="29" cy="24" r="4" fill={INK} stroke="#faf8f0" strokeWidth="1.2" />
    </svg>
  );
}

/** QR code as one SVG path (runs of dark modules), crisp at any size and in print. */
function Qr({ text }: { text: string }) {
  const { d, n } = useMemo(() => {
    const m = qrMatrix(text);
    let path = "";
    m.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (!row[x]) {
          x++;
          continue;
        }
        let w = 1;
        while (x + w < row.length && row[x + w]) w++;
        path += `M${x} ${y}h${w}v1h-${w}z`;
        x += w;
      }
    });
    return { d: path, n: m.length };
  }, [text]);
  return (
    <div className="rounded-lg bg-[#fffdf6] p-2.5 ring-1 ring-[#d8c18a]">
      <svg viewBox={`0 0 ${n} ${n}`} className="block h-28 w-28 sm:h-32 sm:w-32" shapeRendering="crispEdges" role="img" aria-label="QR code linking to this ticket">
        <path d={d} fill="#050a16" />
      </svg>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#8a6f33]">{children}</p>;
}

function Detail({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      <div className="mt-1.5 font-display text-[17px] leading-snug text-[#101d3a] sm:text-xl">{children}</div>
    </div>
  );
}

/** The premium ticket, rendered from real booking data. Responsive: stacked on phones, ticket + stub on larger screens. */
export function TicketCard({ ticket: t }: { ticket: TicketData }) {
  const cancelled = t.status === "CANCELLED";
  const link = ticketUrl(t.reference);

  // The navy header band bleeds across the stub on wide layouts, so the stub content starts below it.
  // Measure where the band ends (the rule under the header) and expose it as --tk-hdr.
  const cardRef = useRef<HTMLElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    const rule = ruleRef.current;
    if (!card || !rule) return;
    const measure = () => {
      const h = rule.getBoundingClientRect().bottom - card.getBoundingClientRect().top;
      if (h > 0) card.style.setProperty("--tk-hdr", `${Math.round(h)}px`);
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(card);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro?.disconnect();
  }, []);

  return (
    <article
      ref={cardRef}
      className="print-area ticket-card relative overflow-hidden rounded-2xl shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]"
      aria-label={`Ticket ${t.reference}`}
    >
      {/* paper texture (behind everything) and champagne stub panel */}
      <div className="tk-hatch pointer-events-none absolute inset-0 -z-30" aria-hidden />
      <div className="tk-stub-bg pointer-events-none absolute inset-y-0 right-0 -z-20 hidden w-[300px] md:block" aria-hidden />
      {/* gold frame: outer ring + two fine inner lines */}
      <div
        className="pointer-events-none absolute inset-0 rounded-2xl"
        style={{ boxShadow: "inset 0 0 0 3px #d8c18a, inset 0 0 0 4px rgba(158,122,48,0.55)" }}
      />
      <div className="pointer-events-none absolute inset-[7px] rounded-[10px] border border-[#d8c18a]/80" />
      <div className="pointer-events-none absolute inset-[12px] rounded-[6px] border border-[#d8c18a]/35" />

      <div className="relative grid md:grid-cols-[1fr_300px]">
        {/* ------------------------------ main ------------------------------ */}
        <div className="px-6 pb-7 pt-8 sm:px-10 sm:pb-9 sm:pt-10">
          <header className="tk-head flex flex-wrap items-center justify-between gap-x-8 gap-y-3 text-[#f6f1e4]">
            <div className="min-w-0">
              <h2 className="font-display text-[21px] font-semibold leading-tight tracking-[0.02em] min-[420px]:text-2xl sm:text-[30px]">Satkhira Govt. College</h2>
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#bcc6da] sm:text-xs sm:tracking-[0.26em]">Accounting Department</p>
            </div>
            <div className="ml-auto text-right">
              <p className="font-display text-[13px] font-semibold tracking-[0.16em] min-[420px]:text-[15px] min-[420px]:tracking-[0.2em] sm:text-lg sm:tracking-[0.24em]">KUAKATA TOUR 2026</p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#d7b46a]">
                Boarding pass <span className="text-[#9c8450]">· {ticketBusType(t.busType)}</span>
              </p>
            </div>
          </header>

          <div ref={ruleRef} className="my-6 h-px bg-[#d7b46a]/45 sm:my-7" />

          {/* route */}
          <div className="tk-route grid grid-cols-[1fr_auto_1fr] items-end gap-3 sm:gap-6">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#8a6d2f]">Departure</p>
              <p className="mt-2 break-words font-display text-[26px] leading-none sm:text-5xl">{t.from}</p>
            </div>
            <div className="flex items-center gap-2 pb-1.5 sm:pb-3" aria-hidden>
              <span className="hidden h-px w-10 border-t border-dotted border-[#b8964a] sm:block md:w-16" />
              <BusMark />
              <span className="hidden h-px w-10 border-t border-dotted border-[#b8964a] sm:block md:w-16" />
            </div>
            <div className="min-w-0 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#8a6d2f]">Destination</p>
              <p className="mt-2 break-words font-display text-[26px] leading-none sm:text-5xl">{t.to}</p>
            </div>
          </div>

          <div className="my-6 h-px bg-[#b8964a]/45 sm:my-7" />

          <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-3">
              <Label>Passenger</Label>
              <p className="mt-1.5 break-words font-display text-2xl font-semibold leading-tight sm:text-4xl">{t.passengerName}</p>
            </div>
            <Detail label="Travel date" className="col-span-2 sm:col-span-1">
              {formatTravelDate(t.departureDate)}
            </Detail>
            <Detail label="Departure time and boarding" className="col-span-2 sm:col-span-1">
              {t.departureDetails}
            </Detail>
            <Detail label="Coach" className="col-span-2 sm:col-span-1">
              {t.busName}
              <span className="mt-0.5 block font-sans text-xs text-[#5d6781]">{t.busNumber}</span>
            </Detail>
          </div>

          <div className="my-6 h-px bg-[#b8964a]/45 sm:my-7" />

          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 md:grid-cols-2 lg:grid-cols-4">
            <Detail label="Mobile">
              <span className="break-all text-base sm:text-lg">{formatPhone(t.passengerPhone)}</span>
            </Detail>
            <Detail label="Gender">
              <span className="text-base sm:text-lg">{formatGender(t.passengerGender)}</span>
            </Detail>
            <Detail label="Booked on">
              <span className="text-base sm:text-lg">{formatBookedAt(t.bookedAt)}</span>
            </Detail>
            <Detail label="Ticket ID">
              <span className="break-all font-mono text-base font-semibold tracking-wider text-[#7a5c1c] sm:text-lg">{t.reference}</span>
            </Detail>
          </div>

          <p className="mt-7 text-[10px] font-medium uppercase tracking-[0.24em] text-[#5d6781]">Present this ticket at boarding | Non-transferable</p>
        </div>

        {/* ------------------------------ stub ------------------------------ */}
        <div className="tk-stub tk-stub-bg relative flex flex-col items-center border-t border-dashed border-[#a88a46]/60 px-6 pb-8 pt-8 text-center md:border-t-0 md:px-5 md:pb-10 md:pt-[calc(var(--tk-hdr,104px)+22px)]">
          <span className="absolute -left-3 -top-3 hidden h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:block md:left-[-13px]" aria-hidden />
          <span className="absolute -bottom-3 hidden h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:block md:left-[-13px]" aria-hidden />
          <span className="absolute -top-3 left-[-13px] h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:hidden" aria-hidden />
          <span className="absolute -top-3 right-[-13px] h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:hidden" aria-hidden />

          <p className="text-[10px] font-semibold uppercase tracking-[0.4em] text-[#8a6d2f]">Seat</p>
          <p className="font-display text-[88px] font-medium leading-none text-[#101d3a] sm:text-[104px]">{t.seatLabel}</p>
          {cancelled ? (
            <span className="mt-4 inline-block rounded-full border border-[#b03a3a] px-5 py-2 text-[11px] font-bold uppercase tracking-[0.3em] text-[#9b2c2c]">
              Cancelled
            </span>
          ) : (
            <span
              className="mt-4 inline-flex items-center gap-2.5 rounded-full px-6 py-2.5 text-[15px] font-bold leading-none tracking-[0.06em] text-white"
              style={{ backgroundColor: CONFIRMED_GREEN }}
            >
              <svg viewBox="0 0 18 18" className="h-[15px] w-[15px] shrink-0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M2.5 9.5l4.5 4.5L15.5 4.5" />
              </svg>
              <span>Confirmed</span>
            </span>
          )}
          <div className="mt-6">
            <Qr text={link} />
          </div>
          <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.26em] text-[#5d6781]">Scan to view ticket</p>
          <p className="mt-1.5 font-mono text-base font-semibold tracking-[0.12em] text-[#7a5c1c]">{t.reference}</p>
        </div>
      </div>
    </article>
  );
}

/** Download / print actions for a ticket. */
export function TicketActions({ ticket, children }: { ticket: TicketData; children?: React.ReactNode }) {
  const [busy, setBusy] = useState<"pdf" | "png" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = (kind: "pdf" | "png") => async () => {
    if (busy) return;
    setBusy(kind);
    setErr(null);
    try {
      await (kind === "pdf" ? downloadTicketPdf(ticket) : downloadTicketPng(ticket));
    } catch {
      setErr("The ticket could not be prepared for download. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="no-print mt-7">
      <div className="flex flex-wrap justify-center gap-3">
        <button onClick={run("pdf")} disabled={busy !== null} className="btn btn-gold">
          <FileText className="h-4 w-4" aria-hidden /> {busy === "pdf" ? "Preparing" : "Download ticket (PDF)"}
        </button>
        <button onClick={run("png")} disabled={busy !== null} className="btn btn-ghost">
          <Download className="h-4 w-4" aria-hidden /> {busy === "png" ? "Preparing" : "Download image"}
        </button>
        <button onClick={() => window.print()} className="btn btn-ghost">
          <Printer className="h-4 w-4" aria-hidden /> Print
        </button>
        {children}
      </div>
      {err && (
        <p role="alert" className="mt-3 text-center text-sm text-red-300">
          {err}
        </p>
      )}
    </div>
  );
}
