"use client";

import { Bus, Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { COLLEGE_NAME, DEPARTMENT_NAME, TOUR_NAME } from "@/lib/brand";
import { formatIssued, formatTravelDate, genderLabel, isConfirmed, statusLabel, ticketQr } from "@/lib/ticketFormat";
import type { TicketData } from "@/lib/types";

const LATTICE =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='36' height='36'><path d='M0 18 18 0 36 18 18 36Z' fill='none' stroke='%23e3b95a' stroke-opacity='0.14'/></svg>\")";
const LATTICE_BODY =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='34' height='34'><path d='M0 0 34 34M34 0 0 34' stroke='%23b88a2e' stroke-opacity='0.07'/></svg>\")";

function Field({ label, children, className = "", mono }: { label: string; children: React.ReactNode; className?: string; mono?: boolean }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="text-[9.5px] font-bold uppercase tracking-[0.24em] text-[#8a7a52]">{label}</p>
      <p className={`mt-1 break-words font-bold leading-snug text-[#0b1730] ${mono ? "font-mono text-[15px] tracking-wide" : "font-display text-[17px] @2xl:text-[19px]"}`}>{children}</p>
    </div>
  );
}

/**
 * The premium luxury-coach ticket. Everything shown is read from the `ticket` prop, which comes from the database via the
 * booking / lookup API. The layout follows the width of its own container (container queries), so it is a stacked
 * boarding pass on a phone and a landscape ticket with a tear-off stub on a desktop or when printed.
 */
export function TicketCard({ ticket: t, className = "" }: { ticket: TicketData; className?: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    ticketQr(t.reference)
      .then((u) => alive && setQr(u))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [t.reference]);

  const ok = isConfirmed(t);

  return (
    <div className={`ticket-wrap print-area @container w-full text-left ${className}`}>
      <article className="ticket-shell" aria-label={`Ticket ${t.reference}, seat ${t.seatLabel}`}>
        <div className="rounded-[24px] bg-[#fbf7ec] text-[#0b1730]" style={{ backgroundImage: LATTICE_BODY }}>
          <div className="relative overflow-hidden rounded-[22px]">
            {/* ---------------------------------- header ---------------------------------- */}
            <header className="relative bg-gradient-to-r from-[#0b1730] to-[#16305c] px-5 pb-5 pt-5 @2xl:px-9 @2xl:pb-6 @2xl:pt-7" style={{ backgroundImage: `${LATTICE}, linear-gradient(90deg,#0b1730,#16305c)` }}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.34em] text-[#e3b95a] @md:text-[11px]">Luxury coach &middot; Boarding pass</p>
                  <h2 className="mt-2 font-display text-[1.35rem] font-bold uppercase leading-[1.1] tracking-[0.06em] text-white @md:text-[1.75rem] @2xl:text-[2.6rem]">{COLLEGE_NAME}</h2>
                  <div className="my-2.5 h-[3px] w-14 bg-[#e3b95a] @2xl:my-3" aria-hidden />
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f2dca0] @md:text-xs @2xl:text-[13px] @2xl:tracking-[0.26em]">
                    {DEPARTMENT_NAME} <span className="mx-1 text-[#e3b95a]">&middot;</span> {TOUR_NAME}
                  </p>
                </div>
                <div className="hidden shrink-0 @md:block" aria-hidden>
                  <div className="grid h-[58px] w-[58px] place-items-center rounded-full border-2 border-[#e3b95a] @2xl:h-[84px] @2xl:w-[84px]">
                    <div className="grid h-[48px] w-[48px] place-items-center rounded-full border border-[#e3b95a]/60 font-display text-[28px] font-bold text-[#e3b95a] @2xl:h-[72px] @2xl:w-[72px] @2xl:text-[42px]">K</div>
                  </div>
                </div>
              </div>
            </header>
            <div className="h-[5px] bg-[#d4a94a]" />

            <div className="grid @2xl:grid-cols-[1fr_var(--stub-w)]">
              {/* ---------------------------------- main ---------------------------------- */}
              <div className="relative">
                {/* route */}
                <div className="flex items-end justify-between gap-3 bg-[#0b1730]/[0.04] px-5 py-4 @2xl:px-9 @2xl:py-5">
                  <div className="min-w-0">
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.24em] text-[#8a7a52]">Departure</p>
                    <p className="mt-1 truncate font-display text-[1.35rem] font-bold leading-none @2xl:text-[2rem]">{t.from}</p>
                  </div>
                  <div className="relative mb-1 flex min-w-8 flex-1 items-center justify-center" aria-hidden>
                    <span className="absolute inset-x-0 top-1/2 border-t-2 border-dotted border-[#d4a94a]" />
                    <span className="relative grid h-8 w-12 place-items-center rounded-lg bg-[#0b1730] text-[#f2dca0] @2xl:h-9 @2xl:w-14">
                      <Bus className="h-[18px] w-[18px]" />
                    </span>
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.24em] text-[#8a7a52]">Destination</p>
                    <p className="mt-1 truncate font-display text-[1.35rem] font-bold leading-none @2xl:text-[2rem]">{t.to}</p>
                  </div>
                </div>
                <div className="mx-5 h-px bg-[#d4a94a]/70 @2xl:mx-9" />

                <div className="grid grid-cols-2 gap-x-5 gap-y-4 px-5 py-5 @2xl:grid-cols-6 @2xl:px-9 @2xl:py-6">
                  <div className="col-span-2 min-w-0 @2xl:col-span-4">
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.24em] text-[#8a7a52]">Passenger</p>
                    <p className="mt-1 break-words font-display text-[1.6rem] font-bold leading-tight @2xl:text-[2.1rem]">{t.passengerName}</p>
                  </div>
                  <Field className="col-span-2" label="Phone">
                    {t.phone ?? "Not provided"}
                  </Field>

                  <Field className="col-span-1 @2xl:col-span-2" label="Departure date">
                    {formatTravelDate(t.departureDate)}
                  </Field>
                  <Field className="col-span-1 @2xl:col-span-2" label="Departure time & point">
                    {t.departure}
                  </Field>
                  <Field className="col-span-2 @2xl:col-span-2" label="Gender">
                    {genderLabel(t.gender)}
                  </Field>

                  <Field className="col-span-2" label="Coach">
                    {t.busName} &middot; {t.busType}
                  </Field>
                  <Field className="col-span-1 @2xl:col-span-2" label="Bus number">
                    {t.busNumber}
                  </Field>
                  <Field className="col-span-1 @2xl:col-span-2" label="Booking code" mono>
                    {t.bookingCode ?? "Issued by organiser"}
                  </Field>

                  <Field className="col-span-2 @2xl:col-span-4" label="Seat location">
                    <span className="text-[14px] font-medium">{t.seatDescription || "Reserved seat"}</span>
                  </Field>
                  <Field className="col-span-2" label="Issued">
                    <span className="text-[14px] font-medium">{formatIssued(t.bookedAt)}</span>
                  </Field>
                </div>

                {!ok && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden" aria-hidden>
                    <span className="-rotate-12 select-none text-[3.4rem] font-extrabold uppercase tracking-[0.2em] text-[#c23b3b]/15 @2xl:text-[6rem]">{statusLabel(t)}</span>
                  </div>
                )}
              </div>

              {/* ---------------------------------- stub ---------------------------------- */}
              <aside className="ticket-stub relative flex h-[var(--stub-h)] items-center justify-between gap-3 border-t-2 border-dashed border-[#cdbd8c] bg-[#f1e8cf] px-5 py-4 @2xl:h-auto @2xl:flex-col @2xl:justify-center @2xl:gap-3 @2xl:border-l-2 @2xl:border-t-0 @2xl:px-4 @2xl:py-6">
                <div className="text-center">
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.3em] text-[#8a7a52]">Seat</p>
                  <p className="font-display text-[3.4rem] font-bold leading-none @2xl:text-[5.5rem]">{t.seatLabel}</p>
                  <span className={`mt-2 inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11px] font-extrabold tracking-[0.14em] text-white ${ok ? "bg-[#14805f]" : "bg-[#c23b3b]"}`}>
                    {ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
                    {statusLabel(t)}
                  </span>
                </div>
                <div className="flex flex-col items-center text-center">
                  <div className="grid h-[92px] w-[92px] place-items-center rounded-xl bg-white p-2 @2xl:h-[122px] @2xl:w-[122px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {qr ? <img src={qr} alt={`QR code of ticket ${t.reference}`} className="h-full w-full" /> : <span className="h-full w-full animate-pulse rounded bg-[#0b1730]/10" />}
                  </div>
                  <p className="mt-2 text-[9px] font-bold uppercase tracking-[0.26em] text-[#8a7a52]">Ticket ID</p>
                  <p className="font-mono text-[15px] font-bold tracking-[0.1em] @2xl:text-[17px]">{t.reference}</p>
                </div>
              </aside>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
