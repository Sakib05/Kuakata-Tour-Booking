"use client";

import { X } from "lucide-react";

import { useEffect, useRef, useState } from "react";
import { type Gender, type SeatDef } from "@/lib/layout";
import type { TicketData } from "@/lib/types";
import { GenderPicker } from "./GenderPicker";
import { TicketDialog } from "./TicketDialog";
import { TicketIssuing } from "./TicketIssuing";

/** How long the "issuing your ticket" animation is shown after the booking has been saved. */
const ISSUE_MS = 1000;
/** A request that has not answered after this long is abandoned (the passenger is told to check before retrying). */
const REQUEST_TIMEOUT_MS = 30000;
type Phase = "form" | "saving" | "issuing" | "ticket";

export function BookingModal({
  seat,
  onClose,
  onBooked,
  onConflict,
}: {
  seat: SeatDef;
  onClose: () => void;
  /** called as soon as the booking is saved in the database (seat map refresh, audio, ...) */
  onBooked: (ticket: TicketData) => void;
  onConflict: () => void;
}) {
  const [form, setForm] = useState<{ passengerName: string; gender: Gender | ""; bookingCode: string; phone: string }>({
    passengerName: "",
    gender: "",
    bookingCode: "",
    phone: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>("form");
  const [ticket, setTicket] = useState<TicketData | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  /** synchronous guard: React state updates are async, so a double click could otherwise send two requests */
  const lock = useRef(false);
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = phase === "saving" || phase === "issuing";

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (phase === "form") first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose, phase]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const er: Record<string, string> = {};
    if (form.passengerName.trim().length < 2) er.passengerName = "Enter the passenger's full name";
    if (!form.gender) er.gender = "Select the passenger's gender";
    if (!form.bookingCode.trim()) er.bookingCode = "Enter your booking code";
    if (form.phone.trim() && !/^\+?[0-9][0-9\s-]{6,17}$/.test(form.phone.trim())) er.phone = "Enter a valid phone number";
    setErrors(er);
    return Object.keys(er).length === 0;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lock.current || busy) return; // duplicate submission while a request is being processed
    setFormError(null);
    if (!validate()) return;
    lock.current = true;
    setPhase("saving");
    const ctl = new AbortController();
    const abort = setTimeout(() => ctl.abort(), REQUEST_TIMEOUT_MS);
    try {
      const r = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatLabel: seat.label, ...form }),
        signal: ctl.signal,
      });
      let j: { ticket?: TicketData; error?: string; code?: string; fields?: Record<string, string> } = {};
      try {
        j = await r.json();
      } catch {
        /* non-JSON error page */
      }
      if (!alive.current) return;
      if (r.ok && j.ticket) {
        // The booking is committed. Only now does the ~1 s loading animation start, and the ticket shown afterwards is the very
        // object the server built from the saved row.
        const saved = j.ticket;
        setTicket(saved);
        setPhase("issuing");
        onBooked(saved);
        timer.current = setTimeout(() => alive.current && setPhase("ticket"), ISSUE_MS);
        return; // the lock stays closed: this booking is done
      }
      lock.current = false;
      setPhase("form");
      if (r.ok) {
        setFormError("The server sent an unexpected answer. Please check Retrieve Your Ticket on the home page before trying again.");
        return;
      }
      if (j.fields) setErrors(j.fields);
      setFormError(j.error ?? "Booking failed. Please try again.");
      if (j.code === "seat_taken" || j.code === "seat_blocked") onConflict();
      if (["invalid_code", "code_used", "code_revoked"].includes(j.code ?? "")) setErrors((er) => ({ ...er, bookingCode: j.error ?? "Invalid booking code" }));
    } catch (err) {
      if (!alive.current) return;
      lock.current = false;
      setPhase("form");
      setFormError(
        (err as { name?: string })?.name === "AbortError"
          ? "The server took too long to answer. Before trying again, check Retrieve Your Ticket on the home page in case the booking went through."
          : "Network problem. Please check your connection and try again.",
      );
    } finally {
      clearTimeout(abort);
    }
  };

  if (phase === "issuing" && ticket) return <TicketIssuing seatLabel={ticket.seatLabel} />;
  if (phase === "ticket" && ticket)
    return (
      <TicketDialog
        tickets={[ticket]}
        title="Your ticket is ready"
        note="Your booking is confirmed and saved. Download or print the ticket and keep your ticket ID safe; you can always retrieve it from the home page."
        closeLabel="Done"
        onClose={onClose}
      />
    );

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/65 backdrop-blur-sm sm:place-items-center" onClick={() => !busy && onClose()}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        noValidate
        className="sheet-in max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-ink-2 p-6 shadow-2xl sm:rounded-3xl"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gold">Confirm booking</p>
            <h2 className="mt-1 font-display text-2xl text-white">Seat {seat.label}</h2>
            <p className="mt-0.5 text-xs text-slate-400">{seat.description}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-ghost btn-sm" aria-label="Close">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="bn">
              Passenger name
            </label>
            <input id="bn" ref={first} className="field" value={form.passengerName} onChange={set("passengerName")} autoComplete="name" maxLength={80} placeholder="Full name" />
            {errors.passengerName && <p className="mt-1 text-xs text-red-300">{errors.passengerName}</p>}
          </div>
          <GenderPicker value={form.gender} onChange={(g) => setForm((f) => ({ ...f, gender: g }))} error={errors.gender} id="bg" />
          <div>
            <label className="label" htmlFor="bc">
              Booking code
            </label>
            <input
              id="bc"
              className="field font-mono uppercase tracking-widest"
              value={form.bookingCode}
              onChange={set("bookingCode")}
              maxLength={40}
              placeholder="KUAKATA-XXXXXX"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />
            {errors.bookingCode ? (
              <p className="mt-1 text-xs text-red-300">{errors.bookingCode}</p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-500">One-time code from the tour organisers. Each code books exactly one seat.</p>
            )}
          </div>
          <div>
            <label className="label" htmlFor="bp">
              Phone number <span className="font-normal normal-case tracking-normal text-slate-500">(optional)</span>
            </label>
            <input id="bp" className="field" value={form.phone} onChange={set("phone")} inputMode="tel" autoComplete="tel" maxLength={18} placeholder="01XXXXXXXXX" />
            {errors.phone && <p className="mt-1 text-xs text-red-300">{errors.phone}</p>}
          </div>
        </div>

        {formError && (
          <div role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200">
            {formError}
          </div>
        )}

        <button type="submit" disabled={busy} className="btn btn-gold mt-6 w-full py-4 text-base">
          {phase === "saving" ? "Verifying code & reserving…" : `Reserve seat ${seat.label}`}
        </button>
        <p className="mt-3 text-center text-[11px] text-slate-500">Your code is only consumed when the booking succeeds. Your details are visible only to the tour organisers.</p>
      </form>
    </div>
  );
}
