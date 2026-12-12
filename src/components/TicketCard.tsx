"use client";

import { useMemo, useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import type { TicketData } from "@/lib/types";
import { downloadTicketPdf, downloadTicketPng, formatBookedAt, formatTravelDate, qrMatrix, ticketUrl } from "@/lib/ticketRender";

const GOLD = "#d7b46a";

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
    <div className="rounded-lg bg-[#f4efe2] p-2.5">
      <svg viewBox={`0 0 ${n} ${n}`} className="block h-28 w-28 sm:h-32 sm:w-32" shapeRendering="crispEdges" role="img" aria-label="QR code linking to this ticket">
        <path d={d} fill="#050a16" />
      </svg>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#9c8450]">{children}</p>;
}

function Detail({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      <div className="mt-1.5 font-display text-[17px] leading-snug text-[#f6f1e4] sm:text-xl">{children}</div>
    </div>
  );
}

/** The premium ticket, rendered from real booking data. Responsive: stacked on phones, ticket + stub on larger screens. */
export function TicketCard({ ticket: t }: { ticket: TicketData }) {
  const cancelled = t.status === "CANCELLED";
  const link = ticketUrl(t.reference);

  return (
    <article
      className="print-area ticket-card relative overflow-hidden rounded-2xl text-[#f6f1e4] shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]"
      style={{ background: "linear-gradient(135deg,#111d36 0%,#0b1426 55%,#050a16 100%)" }}
      aria-label={`Ticket ${t.reference}`}
    >
      {/* double gold frame */}
      <div className="pointer-events-none absolute inset-[5px] rounded-[13px] border border-[#d7b46a]" />
      <div className="pointer-events-none absolute inset-[10px] rounded-[9px] border border-[#d7b46a]/35" />
      {/* guilloche hairlines */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{ backgroundImage: `repeating-radial-gradient(circle at -4% 120%, transparent 0 22px, ${GOLD} 22px 23px)` }}
      />

      <div className="relative grid md:grid-cols-[1fr_300px]">
        {/* ------------------------------ main ------------------------------ */}
        <div className="px-6 pb-7 pt-8 sm:px-10 sm:pb-9 sm:pt-10">
          <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex items-center gap-4">
              <span className="grid h-11 w-11 shrink-0 rotate-45 place-items-center border border-[#d7b46a]">
                <span className="-rotate-45 font-display text-lg text-[#d7b46a]">K</span>
              </span>
              <div>
                <p className="font-display text-[15px] font-semibold tracking-[0.14em] min-[420px]:text-lg min-[420px]:tracking-[0.2em] sm:text-[22px] sm:tracking-[0.24em]">KUAKATA TOUR 2026</p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.3em] text-[#d7b46a]">Luxury coach | Boarding pass</p>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-[#98a3ba]">Accounting Department</p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#9c8450]">{t.busType}</p>
            </div>
          </header>

          <div className="my-6 h-px bg-[#d7b46a]/45 sm:my-7" />

          {/* route */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3 sm:gap-6">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#d7b46a]">Departure</p>
              <p className="mt-2 break-words font-display text-[26px] leading-none sm:text-5xl">{t.from}</p>
            </div>
            <div className="flex items-center gap-2 pb-1.5 sm:pb-3" aria-hidden>
              <span className="hidden h-px w-10 border-t border-dotted border-[#d7b46a] sm:block md:w-16" />
              <span className="grid h-6 w-6 place-items-center rounded-full border border-[#d7b46a]/70">
                <span className="h-2 w-2 rotate-45 bg-[#d7b46a]" />
              </span>
              <span className="hidden h-px w-10 border-t border-dotted border-[#d7b46a] sm:block md:w-16" />
            </div>
            <div className="min-w-0 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-[#d7b46a]">Destination</p>
              <p className="mt-2 break-words font-display text-[26px] leading-none sm:text-5xl">{t.to}</p>
            </div>
          </div>

          <div className="my-6 h-px bg-white/10 sm:my-7" />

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
              <span className="mt-0.5 block font-sans text-xs text-[#98a3ba]">{t.busNumber}</span>
            </Detail>
          </div>

          <div className="my-6 h-px bg-white/10 sm:my-7" />

          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
            <Detail label="Seat position" className="col-span-2 sm:col-span-1">
              <span className="text-base sm:text-lg">{t.seatDescription || "Passenger seat"}</span>
            </Detail>
            <Detail label="Booked on">
              <span className="text-base sm:text-lg">{formatBookedAt(t.bookedAt)}</span>
            </Detail>
            <Detail label="Ticket ID">
              <span className="break-all font-mono text-base font-semibold tracking-wider text-[#ecd9a6] sm:text-lg">{t.reference}</span>
            </Detail>
          </div>

          <p className="mt-7 text-[10px] font-medium uppercase tracking-[0.24em] text-[#98a3ba]/80">Present this ticket at boarding | Non-transferable</p>
        </div>

        {/* ------------------------------ stub ------------------------------ */}
        <div className="relative flex flex-col items-center border-t border-dashed border-[#d7b46a]/55 px-6 pb-8 pt-8 text-center md:border-l md:border-t-0 md:px-5 md:py-10">
          <span className="absolute -left-3 -top-3 hidden h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:block md:left-[-13px]" aria-hidden />
          <span className="absolute -bottom-3 hidden h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:block md:left-[-13px]" aria-hidden />
          <span className="absolute -top-3 left-[-13px] h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:hidden" aria-hidden />
          <span className="absolute -top-3 right-[-13px] h-6 w-6 rounded-full border border-[#d7b46a] bg-ink md:hidden" aria-hidden />

          <p className="text-[10px] font-semibold uppercase tracking-[0.4em] text-[#d7b46a]">Seat</p>
          <p className="font-display text-[88px] font-medium leading-none text-[#ecd9a6] sm:text-[104px]">{t.seatLabel}</p>
          <span
            className={`mt-4 inline-block rounded-full border px-5 py-2 text-[11px] font-bold uppercase tracking-[0.3em] ${
              cancelled ? "border-[#d27a7a] text-[#e6a0a0]" : "border-[#d7b46a] text-[#d7b46a]"
            }`}
          >
            {cancelled ? "Cancelled" : "Confirmed"}
          </span>
          <div className="mt-6">
            <Qr text={link} />
          </div>
          <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.26em] text-[#98a3ba]">Scan to view ticket</p>
          <p className="mt-1.5 font-mono text-base font-semibold tracking-[0.12em] text-[#ecd9a6]">{t.reference}</p>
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
