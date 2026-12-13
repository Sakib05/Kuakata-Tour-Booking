"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Loader2, Search, X } from "lucide-react";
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
      <form onSubmit={submit} noValidate role="search" aria-label="Retrieve your ticket">
        <label htmlFor={uid} className="sr-only">
          Ticket ID
        </label>
        {/* One unified component: the input and the search icon button share a single rounded surface. */}
        <div
          className={`flex h-14 items-center rounded-full border bg-ink/85 pl-5 pr-1.5 shadow-lg shadow-black/30 backdrop-blur-md transition-colors focus-within:border-gold/70 sm:h-16 sm:pl-7 ${
            error ? "border-red-400/60" : "border-white/30"
          }`}
        >
          <input
            id={uid}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            onFocus={onWarm}
            placeholder="Ticket ID"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={24}
            inputMode="text"
            enterKeyHint="search"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${uid}-err` : undefined}
            className="h-full min-w-0 flex-1 bg-transparent font-mono text-base uppercase tracking-[0.14em] text-white outline-none placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-300 sm:text-lg"
          />
          <button
            type="submit"
            disabled={busy}
            aria-label="Search ticket"
            title="Search ticket"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-gold transition-colors hover:bg-white/10 hover:text-gold-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold disabled:cursor-not-allowed disabled:opacity-60 sm:h-12 sm:w-12"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Search className="h-5 w-5" aria-hidden />}
          </button>
        </div>
        {error && (
          <p id={`${uid}-err`} role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-400/35 bg-ink/80 px-3.5 py-3 text-left text-sm text-red-200 backdrop-blur-md">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
      </form>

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
