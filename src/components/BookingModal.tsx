"use client";

import { X } from "lucide-react";

import { useEffect, useRef, useState } from "react";
import { type Gender, type SeatDef } from "@/lib/layout";
import { fetchTicket } from "@/lib/ticketApi";
import { GenderPicker } from "./GenderPicker";

/** How long the confirmation animation is shown after the backend has confirmed the booking. */
const CONFIRM_MS = 1000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function BookingModal({
  seat,
  onClose,
  onSuccess,
  onConflict,
}: {
  seat: SeatDef;
  onClose: () => void;
  onSuccess: (reference: string) => void;
  onConflict: () => void;
}) {
  const [form, setForm] = useState<{ passengerName: string; gender: Gender | ""; bookingCode: string; phone: string }>({
    passengerName: "",
    gender: "",
    bookingCode: "",
    phone: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  /** true only after the server has confirmed the booking: the loading animation runs, then the ticket opens */
  const [confirming, setConfirming] = useState(false);
  /** synchronous guard against double clicks / double Enter (state updates are asynchronous) */
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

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
    if (submitting.current) return;
    setFormError(null);
    if (!validate()) return;
    submitting.current = true;
    setBusy(true);
    let reference: string | null = null;
    try {
      const r = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatLabel: seat.label, ...form }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j?.booking?.reference) {
        reference = j.booking.reference as string;
      } else {
        if (j.fields) setErrors(j.fields);
        setFormError(j.error ?? "Booking failed. Please try again.");
        if (j.code === "seat_taken" || j.code === "seat_blocked") onConflict();
        if (["invalid_code", "code_used", "code_revoked"].includes(j.code)) setErrors((er) => ({ ...er, bookingCode: j.error }));
      }
    } catch {
      setFormError("Network problem. Please check your connection and try again.");
    }
    if (!reference) {
      // nothing was booked: unlock the form so the passenger can correct it and retry
      submitting.current = false;
      setBusy(false);
      return;
    }

    // The backend has confirmed the booking. Only now does the animation start (about one second); meanwhile the ticket is
    // loaded from the backend so it appears the moment the animation ends. The form stays locked (no duplicate bookings).
    setConfirming(true);
    await Promise.all([sleep(CONFIRM_MS), fetchTicket(reference)]);
    onSuccess(reference);
  };

  if (confirming)
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-ink/92 backdrop-blur-md" role="status" aria-live="polite">
        <div className="confirm-stage">
          <div className="confirm-ring" aria-hidden>
            <span className="confirm-core" />
          </div>
          <span className="sr-only">Booking confirmed. Preparing your ticket.</span>
        </div>
      </div>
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
          {busy ? "Verifying code & reserving…" : `Reserve seat ${seat.label}`}
        </button>
        <p className="mt-3 text-center text-[11px] text-slate-500">Your code is only consumed when the booking succeeds. Your details are visible only to the tour organisers.</p>
      </form>
    </div>
  );
}
