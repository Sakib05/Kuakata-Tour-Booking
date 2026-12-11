"use client";

import { useEffect, useRef, useState } from "react";
import { ACADEMIC_YEARS, type Gender, type SeatDef } from "@/lib/layout";
import { GenderPicker } from "./GenderPicker";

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
  const [form, setForm] = useState<{ studentName: string; rollNumber: string; academicYear: string; gender: Gender | ""; phone: string }>({
    studentName: "",
    rollNumber: "",
    academicYear: "",
    gender: "",
    phone: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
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
    if (form.studentName.trim().length < 2) er.studentName = "Enter your full name";
    if (!/^[A-Za-z0-9\-_/\s]{1,20}$/.test(form.rollNumber.trim())) er.rollNumber = "Enter a valid roll number";
    if (!form.academicYear) er.academicYear = "Select your academic year";
    if (!form.gender) er.gender = "Select the passenger's gender";
    if (form.phone.trim() && !/^\+?[0-9][0-9\s-]{6,17}$/.test(form.phone.trim())) er.phone = "Enter a valid phone number";
    setErrors(er);
    return Object.keys(er).length === 0;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const r = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seatLabel: seat.label, ...form }),
      });
      const j = await r.json();
      if (r.ok) {
        onSuccess(j.booking.reference);
        return;
      }
      if (j.fields) setErrors(j.fields);
      setFormError(j.error ?? "Booking failed. Please try again.");
      if (j.code === "seat_taken" || j.code === "seat_blocked") onConflict();
    } catch {
      setFormError("Network problem. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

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
            ✕
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="bn">
              Student name
            </label>
            <input id="bn" ref={first} className="field" value={form.studentName} onChange={set("studentName")} autoComplete="name" maxLength={80} placeholder="Full name" />
            {errors.studentName && <p className="mt-1 text-xs text-red-300">{errors.studentName}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="br">
                Roll number
              </label>
              <input id="br" className="field" value={form.rollNumber} onChange={set("rollNumber")} maxLength={20} placeholder="e.g. 2301045" inputMode="text" autoCapitalize="characters" />
              {errors.rollNumber && <p className="mt-1 text-xs text-red-300">{errors.rollNumber}</p>}
            </div>
            <div>
              <label className="label" htmlFor="by">
                Academic year
              </label>
              <select id="by" className="field" value={form.academicYear} onChange={set("academicYear")}>
                <option value="">Select…</option>
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              {errors.academicYear && <p className="mt-1 text-xs text-red-300">{errors.academicYear}</p>}
            </div>
          </div>
          <GenderPicker value={form.gender} onChange={(g) => setForm((f) => ({ ...f, gender: g }))} error={errors.gender} id="bg" />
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
          {busy ? "Reserving your seat…" : `Reserve seat ${seat.label}`}
        </button>
        <p className="mt-3 text-center text-[11px] text-slate-500">Your details are visible only to the tour organisers.</p>
      </form>
    </div>
  );
}
