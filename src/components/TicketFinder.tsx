"use client";

import { AlertCircle, Loader2, Search, SearchX, ShieldCheck } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import type { TicketData } from "@/lib/types";
import { phoneKey } from "@/lib/validation";
import { TicketDialog } from "./TicketDialog";

type Method = "code" | "phone" | "name";
type Phase = "idle" | "loading" | "notfound" | "error";

const TABS: { id: Method; label: string }[] = [
  { id: "code", label: "Ticket ID / Code" },
  { id: "phone", label: "Phone number" },
  { id: "name", label: "Passenger name" },
];

const HINTS: Record<Method, string> = {
  code: "Your ticket ID (KT26-XXXXXX) is printed on your ticket. The booking code is the one-time code you used to reserve your seat.",
  phone: "For your privacy we also ask for the passenger name exactly as it was booked.",
  name: "For your privacy we also ask for the phone number or the seat number of the same booking.",
};

/** The homepage "Find Your Ticket" panel: retrieves an EXISTING booking from the database; it never searches for trips. */
export function TicketFinder() {
  const uid = useId();
  const [method, setMethod] = useState<Method>("code");
  const [v, setV] = useState({ code: "", phone: "", name: "", verify: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [tickets, setTickets] = useState<TicketData[] | null>(null);
  const lock = useRef(false);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setV((c) => ({ ...c, [k]: e.target.value }));
    setErrors((c) => ({ ...c, [k]: "" }));
  };

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    const name = v.name.replace(/\s+/g, " ").trim();
    if (method === "code") {
      if (!v.code.trim()) e.code = "Enter your ticket ID or booking code";
    } else if (method === "phone") {
      if (!phoneKey(v.phone.trim()) || !/^\+?[0-9][0-9\s-]{6,20}$/.test(v.phone.trim())) e.phone = "Enter a valid phone number";
      if (name.length < 2) e.name = "Enter the passenger name as booked";
    } else {
      if (name.length < 2) e.name = "Enter the passenger name as booked";
      if (!v.verify.trim()) e.verify = "Enter the phone number or seat number";
    }
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (lock.current) return;
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) {
      setPhase("idle");
      setMessage("");
      return;
    }
    lock.current = true;
    setPhase("loading");
    setMessage("");
    const body =
      method === "code"
        ? { method, code: v.code }
        : method === "phone"
          ? { method, phone: v.phone, name: v.name }
          : { method, name: v.name, verify: v.verify };
    try {
      const r = await fetch("/api/tickets/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
      let j: { tickets?: TicketData[]; error?: string; code?: string; fields?: Record<string, string> } = {};
      try {
        j = await r.json();
      } catch {
        /* not JSON */
      }
      if (r.ok && j.tickets?.length) {
        setTickets(j.tickets);
        setPhase("idle");
      } else if (r.status === 404) {
        setPhase("notfound");
      } else {
        if (j.fields) setErrors(j.fields);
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
  const id = (k: string) => `${uid}-${k}`;
  const field = (k: "code" | "phone" | "name" | "verify", label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <label className="label" htmlFor={id(k)}>
        {label}
      </label>
      <input
        id={id(k)}
        className="field"
        value={v[k]}
        onChange={set(k)}
        aria-invalid={!!errors[k]}
        aria-describedby={errors[k] ? `${id(k)}-err` : undefined}
        disabled={busy}
        spellCheck={false}
        {...props}
      />
      {errors[k] && (
        <p id={`${id(k)}-err`} role="alert" className="mt-1.5 text-xs text-red-300">
          {errors[k]}
        </p>
      )}
    </div>
  );

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-xl">
      <form onSubmit={submit} noValidate aria-label="Find your ticket" className="glass rounded-3xl p-5 text-left shadow-2xl shadow-black/40 sm:p-7">
        <div role="tablist" aria-label="Search by" className="mb-5 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-black/20 p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={id(`tab-${t.id}`)}
              aria-selected={method === t.id}
              disabled={busy}
              onClick={() => {
                setMethod(t.id);
                setErrors({});
                setPhase("idle");
                setMessage("");
              }}
              className={`min-h-[42px] rounded-xl px-1.5 text-[12.5px] font-semibold leading-tight transition sm:text-sm ${method === t.id ? "bg-gold/15 text-gold-soft ring-1 ring-gold/50" : "text-slate-300 hover:bg-white/5"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" aria-labelledby={id(`tab-${method}`)} className="space-y-4">
          {method === "code" &&
            field("code", "Ticket ID or booking code", { placeholder: "KT26-XXXXXX or KUAKATA-XXXXXX", autoComplete: "off", autoCapitalize: "characters", maxLength: 40, className: "field font-mono uppercase tracking-widest" })}
          {method === "phone" && (
            <>
              {field("phone", "Phone number", { placeholder: "01XXXXXXXXX", inputMode: "tel", autoComplete: "tel", maxLength: 24 })}
              {field("name", "Passenger name (as booked)", { placeholder: "Full name", autoComplete: "name", maxLength: 80 })}
            </>
          )}
          {method === "name" && (
            <>
              {field("name", "Passenger name", { placeholder: "Full name", autoComplete: "name", maxLength: 80 })}
              {field("verify", "Phone number or seat number", { placeholder: "01XXXXXXXXX or A3", autoComplete: "off", maxLength: 24 })}
            </>
          )}
        </div>

        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
          {HINTS[method]}
        </p>

        <div aria-live="polite">
          {phase === "notfound" && (
            <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-sm text-slate-200">
              <SearchX className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
              <span>
                We could not find a booking that matches those details. Check the spelling, or try another way of searching. If you booked recently, make sure you use the details from your booking.
              </span>
            </div>
          )}
          {phase === "error" && message && (
            <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-3 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <span>{message}</span>
            </div>
          )}
        </div>

        <button type="submit" disabled={busy} className="btn btn-gold mt-5 w-full py-4 text-base">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
          {busy ? "Searching" : "Find my ticket"}
        </button>
      </form>

      {tickets && (
        <TicketDialog
          tickets={tickets}
          title={tickets.length > 1 ? "Your tickets" : "Your ticket"}
          note={tickets.length > 1 ? "More than one booking matches these details. Choose a ticket below." : "Download or print your ticket below."}
          onClose={() => setTickets(null)}
        />
      )}
    </div>
  );
}
