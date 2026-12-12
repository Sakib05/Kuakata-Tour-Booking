"use client";

import { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import { cacheTicket, fetchTicket, getCachedTicket } from "@/lib/ticketApi";
import type { TicketData } from "@/lib/types";
import { TicketActions, TicketCard } from "./TicketCard";

/** `/ticket/:id` page: always loads the ticket from the backend (a copy fetched moments ago after booking is shown instantly). */
export function TicketView({ reference }: { reference: string }) {
  const [t, setT] = useState<TicketData | null>(() => getCachedTicket(reference));
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetchTicket(reference, ac.signal).then((r) => {
      if (ac.signal.aborted) return;
      if (r.ok) {
        cacheTicket(r.ticket);
        setT(r.ticket);
        setErr(null);
      } else if (r.code !== "aborted") setErr(r.message);
    });
    return () => ac.abort();
  }, [reference]);

  if (err && !t)
    return (
      <div role="alert" className="mx-auto max-w-md rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
        <p className="font-display text-2xl text-white">Ticket not found</p>
        <p className="mt-2 text-sm text-slate-400">{err}</p>
        <Link href="/" className="btn btn-gold mt-6">
          Back to home
        </Link>
      </div>
    );
  if (!t)
    return (
      <div role="status" className="grid place-items-center py-24">
        <span className="loader-ring" aria-hidden />
        <span className="sr-only">Loading your ticket</span>
      </div>
    );

  const ok = t.status === "CONFIRMED";
  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="no-print rise mb-8 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-gold">{ok ? "Booking confirmed" : "Booking cancelled"}</p>
        <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
          {ok ? `Seat ${t.seatLabel} is reserved for ${t.passengerName.split(" ")[0]}` : "This ticket is no longer valid"}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">Keep your Ticket ID safe. You can retrieve and download this ticket again from the home page at any time.</p>
      </div>
      <div className="rise">
        <TicketCard ticket={t} />
      </div>
      <TicketActions ticket={t}>
        <Link href="/" className="btn btn-ghost">
          Home
        </Link>
      </TicketActions>
    </div>
  );
}
