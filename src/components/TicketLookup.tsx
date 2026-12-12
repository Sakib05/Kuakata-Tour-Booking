"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, ArrowRight, Loader2, Search, X } from "lucide-react";
import { Link } from "@/lib/nav";
import { fetchTicket } from "@/lib/ticketApi";
import { normalizeTicketId, TICKET_ID_EXAMPLE } from "@/lib/ticketId";
import type { TicketData } from "@/lib/types";
import { TicketActions, TicketCard } from "./TicketCard";

/** Homepage ticket retrieval: the passenger enters the Ticket ID printed on their ticket; the backend returns that one ticket. */
export function TicketLookup({ onWarm }: { onWarm?: () => void }) {
  const uid = useId();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<TicketData | null>(null);
  const lock = useRef(false);
  const opener = useRef<HTMLElement | null>(null);

  const close = () => {
    setTicket(null);
    opener.current?.focus();
  };

  useEffect(() => {
    if (!ticket) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setTicket(null);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [ticket]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (lock.current) return;
    setError(null);
    const id = normalizeTicketId(value);
    if (!value.trim()) return setError("Enter your Ticket ID to continue.");
    if (!id) return setError(`That does not look like a valid Ticket ID. Ticket IDs look like ${TICKET_ID_EXAMPLE}.`);
    lock.current = true;
    setBusy(true);
    opener.current = document.activeElement as HTMLElement | null;
    const r = await fetchTicket(id);
    lock.current = false;
    setBusy(false);
    if (r.ok) {
      setValue(r.ticket.reference);
      setTicket(r.ticket);
    } else if (r.code === "not_found") setError("We could not find a ticket with that Ticket ID. Please check it and try again.");
    else setError(r.message);
  };

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-xl">
      <div className="rounded-[28px] border border-gold/30 bg-ink/70 p-6 text-left shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-9">
        <div className="mb-6 text-center">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.3em] text-gold">Kuakata Tour 2026</p>
          <h1 className="font-display text-[1.9rem] font-medium leading-tight tracking-tight text-white sm:text-[2.5rem]">Retrieve Your Ticket</h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-300">View or download your booked ticket again with the Ticket ID shown on your confirmation.</p>
        </div>

        <form onSubmit={submit} noValidate aria-label="Retrieve your ticket">
          <label htmlFor={uid} className="sr-only">
            Ticket ID
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id={uid}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              onFocus={onWarm}
              placeholder="Enter your Ticket ID"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={24}
              inputMode="text"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${uid}-err` : undefined}
              className="field !h-14 min-w-0 flex-1 !rounded-2xl text-center font-mono text-lg uppercase tracking-[0.18em] placeholder:font-sans placeholder:text-base placeholder:normal-case placeholder:tracking-normal sm:text-left"
            />
            <button type="submit" disabled={busy} className="btn btn-gold !h-14 !rounded-2xl px-7 text-base">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Search className="h-5 w-5" aria-hidden />}
              Find Ticket
            </button>
          </div>
          {error && (
            <p id={`${uid}-err`} role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-400/35 bg-red-500/10 px-3.5 py-3 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}
        </form>

        <p className="mt-6 border-t border-white/10 pt-5 text-center text-sm text-slate-400">
          No ticket yet?{" "}
          <Link href="/book" className="inline-flex items-center gap-1 font-semibold text-gold hover:text-gold-soft" onMouseEnter={onWarm} onFocus={onWarm}>
            Reserve a seat <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </p>
      </div>

      {ticket &&
        createPortal(
        <div className="ticket-overlay fixed inset-0 z-50 overflow-y-auto bg-ink/92 backdrop-blur-md" role="dialog" aria-modal="true" aria-label={`Ticket ${ticket.reference}`}>
          <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-10">
            <div className="no-print mb-4 flex justify-end">
              <button onClick={close} className="btn btn-ghost btn-sm" aria-label="Close ticket">
                <X className="h-4 w-4" aria-hidden /> Close
              </button>
            </div>
            <div className="rise text-left">
              <TicketCard ticket={ticket} />
            </div>
            <TicketActions ticket={ticket} />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
