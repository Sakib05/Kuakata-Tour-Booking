"use client";

import { AlertCircle, Loader2, Search, ShieldCheck } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import type { TicketData } from "@/lib/types";
import { normalizeTicketId } from "@/lib/validation";
import { TicketDialog } from "./TicketDialog";

type Phase = "idle" | "loading" | "notfound" | "error";

/**
 * Homepage "Retrieve Your Ticket" panel. It retrieves ONE existing booking by its unique Ticket ID from the database.
 * It never searches for trips, routes, dates or availability.
 */
export function TicketFinder() {
  const uid = useId();
  const [value, setValue] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [ticket, setTicket] = useState<TicketData | null>(null);
  const lock = useRef(false);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (lock.current) return;
    setMessage("");
    if (!value.trim()) {
      setFieldError("Enter your Ticket ID");
      setPhase("idle");
      return;
    }
    const id = normalizeTicketId(value);
    if (!id) {
      setFieldError("That Ticket ID is not valid. It looks like KT26-AB12CD.");
      setPhase("idle");
      return;
    }
    setFieldError("");
    lock.current = true;
    setPhase("loading");
    try {
      const r = await fetch("/api/tickets/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId: id }),
        cache: "no-store",
      });
      let j: { ticket?: TicketData; error?: string } = {};
      try {
        j = await r.json();
      } catch {
        /* not JSON */
      }
      if (r.ok && j.ticket) {
        setTicket(j.ticket);
        setPhase("idle");
      } else if (r.status === 404) {
        setMessage(j.error ?? "No ticket was found for that Ticket ID.");
        setPhase("notfound");
      } else {
        setMessage(j.error ?? "The search could not be completed. Please try again.");
        setPhase("error");
      }
    } catch {
      setMessage("Could not reach the server. Check your connection and try again.");
      setPhase("error");
    } finally {
      lock.current = false;
    }
  }

  const busy = phase === "loading";
  const inputId = `${uid}-ticket-id`;
  const problem = phase === "notfound" || phase === "error";

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-xl">
      <form onSubmit={submit} noValidate aria-label="Retrieve your ticket" className="glass rounded-3xl p-5 text-left shadow-2xl shadow-black/40 sm:p-7">
        <label className="label" htmlFor={inputId}>
          Ticket ID
        </label>
        <input
          id={inputId}
          name="ticketId"
          className="field font-mono uppercase tracking-[0.18em]"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setFieldError("");
            if (phase !== "loading") setPhase("idle");
          }}
          placeholder="Enter your Ticket ID"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={24}
          disabled={busy}
          aria-invalid={!!fieldError || problem}
          aria-describedby={`${inputId}-help`}
        />
        <p id={`${inputId}-help`} className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
          Your Ticket ID is printed on your ticket and looks like KT26-AB12CD.
        </p>

        <div aria-live="polite">
          {fieldError && (
            <p role="alert" className="mt-3 text-sm text-red-300">
              {fieldError}
            </p>
          )}
          {problem && message && (
            <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-3 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <span>{message}</span>
            </div>
          )}
        </div>

        <button type="submit" disabled={busy} className="btn btn-gold mt-5 w-full py-4 text-base">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
          {busy ? "Searching" : "Find Ticket"}
        </button>
      </form>

      {ticket && <TicketDialog tickets={[ticket]} title="Your ticket" note="Download or print your ticket below." onClose={() => setTicket(null)} />}
    </div>
  );
}
