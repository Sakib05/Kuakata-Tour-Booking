"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "@/lib/nav";
import type { TicketData } from "@/lib/types";
import { TicketActions } from "./TicketActions";
import { TicketCard } from "./TicketCard";

/** Stand-alone ticket page (#/ticket/KT26-XXXXXX): loads the ticket of that ticket ID from the database. */
export function TicketView({ reference }: { reference: string }) {
  const [t, setT] = useState<TicketData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/bookings/${encodeURIComponent(reference)}`, { cache: "no-store" })
      .then(async (r) => {
        let j: { ticket?: TicketData; error?: string } = {};
        try {
          j = await r.json();
        } catch {
          /* not JSON */
        }
        if (!alive) return;
        if (r.ok && j.ticket) setT(j.ticket);
        else setErr(j.error ?? "Ticket not found.");
      })
      .catch(() => alive && setErr("Could not load the ticket. Check your connection."));
    return () => {
      alive = false;
    };
  }, [reference]);

  if (err)
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-white/10 bg-white/5 p-8 text-center">
        <p className="font-display text-2xl text-white">Ticket not found</p>
        <p className="mt-2 text-sm text-slate-400">{err}</p>
        <Link href="/" className="btn btn-gold mt-6">
          Find your ticket
        </Link>
      </div>
    );
  if (!t) return <p className="pulse-soft text-center text-sm text-slate-400">Loading your ticket…</p>;

  const ok = t.status === "CONFIRMED";
  return (
    <div className="mx-auto w-full max-w-4xl">
      {ok && (
        <div className="no-print rise mb-8 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald/20 text-[#5fd99a]">
            <Check className="h-7 w-7" aria-hidden />
          </div>
          <h1 className="font-display text-3xl text-white sm:text-4xl">Seat {t.seatLabel} is yours, {t.passengerName.split(" ")[0]}.</h1>
          <p className="mt-2 text-sm text-slate-400">Your booking is confirmed. Download or print your ticket and keep the ticket ID handy.</p>
        </div>
      )}
      <div className="ticket-reveal">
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
