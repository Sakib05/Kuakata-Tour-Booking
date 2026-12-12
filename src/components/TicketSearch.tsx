"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeftRight, ArrowRight, Bus, CalendarDays, CircleCheck, Loader2, MapPin, Search, SearchX } from "lucide-react";
import { Link } from "@/lib/nav";
import type { TripOptions, TripResult, TripSearchResponse } from "@/lib/types";

type Fields = { from: string; to: string; date: string };
type FieldErrors = Partial<Record<keyof Fields, string>>;
type Phase = "idle" | "loading" | "done" | "error";

const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Client-side mirror of the server rules, so obvious mistakes are shown instantly (the server validates again). */
function validate(f: Fields, today: string | null): FieldErrors {
  const e: FieldErrors = {};
  if (!f.from) e.from = "Select a departure point";
  if (!f.to) e.to = "Select a destination";
  else if (f.to === f.from) e.to = "Departure and destination must be different";
  if (!f.date) e.date = "Select a travel date";
  else if (today && f.date < today) e.date = "Travel date cannot be in the past";
  return e;
}

export function TicketSearch({ onWarm }: { onWarm?: () => void }) {
  const uid = useId();
  const [options, setOptions] = useState<TripOptions | null>(null);
  const [optionsError, setOptionsError] = useState(false);
  const [f, setF] = useState<Fields>({ from: "", to: "", date: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<TripSearchResponse | null>(null);
  const [searched, setSearched] = useState<Fields | null>(null);
  const [message, setMessage] = useState("");
  const resultRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/trips/options", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<TripOptions>) : Promise.reject(new Error("bad"))))
      .then((o) => {
        if (!alive) return;
        setOptions(o);
        // sensible defaults taken from the data: the coach starts at the first stop and ends at the last one
        setF((c) => ({
          from: c.from || o.stops[0]?.id || "",
          to: c.to || o.stops[o.stops.length - 1]?.id || "",
          date: c.date || (o.scheduledDate && o.scheduledDate >= o.today ? o.scheduledDate : o.today),
        }));
      })
      .catch(() => alive && setOptionsError(true));
    return () => {
      alive = false;
    };
  }, []);

  const set = <K extends keyof Fields>(k: K, v: string) => {
    setF((c) => ({ ...c, [k]: v }));
    setErrors((c) => ({ ...c, [k]: undefined, ...(k === "from" ? { to: undefined } : {}) }));
  };

  const swap = () => {
    setF((c) => ({ ...c, from: c.to, to: c.from }));
    setErrors({});
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs = validate(f, options?.today ?? null);
    setErrors(errs);
    if (Object.keys(errs).length) {
      setPhase("idle");
      setResult(null);
      setMessage("Please correct the highlighted fields.");
      return;
    }
    const mine = ++seq.current;
    setPhase("loading");
    setMessage("");
    setResult(null);
    try {
      const qs = new URLSearchParams({ from: f.from, to: f.to, date: f.date });
      const r = await fetch(`/api/trips/search?${qs}`, { cache: "no-store" });
      const body = (await r.json()) as TripSearchResponse & { error?: string; fields?: FieldErrors };
      if (mine !== seq.current) return;
      if (!r.ok) {
        if (body.fields) setErrors(body.fields);
        setMessage(body.error ?? "The search could not be completed.");
        setPhase("error");
        return;
      }
      setResult(body);
      setSearched({ ...f });
      setPhase("done");
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    } catch {
      if (mine !== seq.current) return;
      setMessage("Could not reach the server. Check your connection and try again.");
      setPhase("error");
    }
  }

  const stops = options?.stops ?? [];
  const nameOf = (id: string) => stops.find((s) => s.id === id)?.name ?? id;
  const busy = phase === "loading";
  const ready = !!options;

  const err = (k: keyof Fields) => (errors[k] ? `${uid}-${k}-err` : undefined);

  return (
    <div className="pointer-events-auto w-full">
      <form onSubmit={submit} noValidate aria-label="Search for tickets" className="glass rounded-3xl p-4 text-left shadow-2xl shadow-black/40 sm:p-5">
        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr_1fr_auto] md:items-start">
          <div>
            <label className="label" htmlFor={`${uid}-from`}>
              From
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gold" aria-hidden />
              <select
                id={`${uid}-from`}
                className="field !pl-10"
                value={f.from}
                onChange={(e) => set("from", e.target.value)}
                disabled={!ready}
                aria-invalid={!!errors.from}
                aria-describedby={err("from")}
              >
                <option value="">{ready ? "Select departure point" : "Loading stops"}</option>
                {stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            {errors.from && (
              <p id={err("from")} role="alert" className="mt-1.5 text-xs text-red-300">
                {errors.from}
              </p>
            )}
          </div>

          <div className="hidden md:block">
            <span className="label invisible" aria-hidden>
              Swap
            </span>
            <button type="button" onClick={swap} disabled={!ready} className="grid h-[46px] w-[46px] place-items-center rounded-full border border-white/10 bg-white/5 text-slate-200 transition hover:bg-white/10 disabled:opacity-50" aria-label="Swap departure point and destination">
              <ArrowLeftRight className="h-4 w-4" aria-hidden />
            </button>
          </div>

          <div>
            <label className="label" htmlFor={`${uid}-to`}>
              To
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-seat-selected" aria-hidden />
              <select
                id={`${uid}-to`}
                className="field !pl-10"
                value={f.to}
                onChange={(e) => set("to", e.target.value)}
                disabled={!ready}
                aria-invalid={!!errors.to}
                aria-describedby={err("to")}
              >
                <option value="">{ready ? "Select destination" : "Loading stops"}</option>
                {stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            {errors.to && (
              <p id={err("to")} role="alert" className="mt-1.5 text-xs text-red-300">
                {errors.to}
              </p>
            )}
          </div>

          <div>
            <label className="label" htmlFor={`${uid}-date`}>
              Travel date
            </label>
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" aria-hidden />
              <input
                id={`${uid}-date`}
                type="date"
                className="field !h-[46px] !pl-10"
                value={f.date}
                min={options?.today}
                onChange={(e) => set("date", e.target.value)}
                disabled={!ready}
                aria-invalid={!!errors.date}
                aria-describedby={err("date")}
              />
            </div>
            {errors.date && (
              <p id={err("date")} role="alert" className="mt-1.5 text-xs text-red-300">
                {errors.date}
              </p>
            )}
          </div>

          <div>
            <div className="hidden md:block" aria-hidden>
              <span className="label invisible">Search</span>
            </div>
            <button type="submit" disabled={!ready || busy} className="btn btn-gold h-[46px] w-full px-6 md:w-auto">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
              <span>{busy ? "Searching" : "Search tickets"}</span>
            </button>
          </div>
        </div>

        {optionsError && (
          <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              The route list could not be loaded.{" "}
              <button type="button" className="underline" onClick={() => window.location.reload()}>
                Reload the page
              </button>
              .
            </span>
          </p>
        )}
        {message && phase !== "done" && !optionsError && (
          <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{message}</span>
          </p>
        )}
      </form>

      <div ref={resultRef} aria-live="polite" className="mt-4 text-left">
        {phase === "done" && result && searched && (
          <>
            {result.trips.length > 0 ? (
              <div className="space-y-3">
                <p className="px-1 text-sm text-slate-300">
                  {result.trips.length === 1 ? "1 trip" : `${result.trips.length} trips`} found for {nameOf(searched.from)} to {nameOf(searched.to)} on {fmtDate(searched.date)}
                </p>
                {result.trips.map((t) => (
                  <TripCard key={t.id} trip={t} onWarm={onWarm} />
                ))}
              </div>
            ) : (
              <div className="glass flex items-start gap-3 rounded-2xl p-4 sm:p-5">
                <SearchX className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden />
                <div className="text-sm leading-relaxed text-slate-300">
                  <p className="font-semibold text-white">No trips available</p>
                  <p className="mt-1">{result.message ?? "No trips match this search."}</p>
                  {result.reason === "other-date" && result.scheduledDate && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm mt-3"
                      onClick={() => {
                        setF((c) => ({ ...c, date: result.scheduledDate! }));
                        setPhase("idle");
                        setResult(null);
                      }}
                    >
                      <CalendarDays className="h-4 w-4" aria-hidden />
                      Use {fmtDate(result.scheduledDate)}
                    </button>
                  )}
                  {result.reason === "wrong-direction" && (
                    <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={swap}>
                      <ArrowLeftRight className="h-4 w-4" aria-hidden />
                      Swap departure point and destination
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TripCard({ trip: t, onWarm }: { trip: TripResult; onWarm?: () => void }) {
  const via = t.stopsBetween.slice(1, -1);
  return (
    <article className="glass rounded-2xl p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Bus className="h-4 w-4 shrink-0 text-gold" aria-hidden />
            <span className="truncate font-semibold text-white">{t.busName}</span>
            <span className="text-slate-500">/</span>
            <span className="truncate">{t.busType}</span>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 font-display text-xl text-white">
            {t.from.name}
            <ArrowRight className="h-4 w-4 text-gold" aria-hidden />
            {t.to.name}
          </p>
          <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm text-slate-300 sm:grid-cols-2">
            <div className="flex gap-2">
              <dt className="text-slate-500">Date</dt>
              <dd>{t.dateStatus === "scheduled" ? fmtDate(t.date) : `${fmtDate(t.date)} (date to be confirmed)`}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500">Departure</dt>
              <dd>{t.departure}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500">Bus number</dt>
              <dd>{t.busNumber}</dd>
            </div>
            {via.length > 0 && (
              <div className="flex gap-2">
                <dt className="text-slate-500">Via</dt>
                <dd>{via.map((s) => s.name).join(", ")}</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:items-end">
          <p className={`inline-flex items-center gap-2 text-sm font-semibold ${t.soldOut ? "text-red-300" : "text-emerald-300"}`}>
            <CircleCheck className="h-4 w-4" aria-hidden />
            {t.soldOut ? "Fully booked" : `${t.availableSeats} of ${t.totalSeats} seats available`}
          </p>
          {t.soldOut ? (
            <span className="btn btn-ghost cursor-not-allowed opacity-50" aria-disabled>
              No seats left
            </span>
          ) : (
            <Link href="/book" className="btn btn-gold" onPointerEnter={onWarm} onTouchStart={onWarm} onFocus={onWarm}>
              Select seats
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>
      {t.dateStatus === "to-be-announced" && <p className="mt-3 border-t border-white/10 pt-3 text-xs text-slate-400">The organiser has not announced the travel date yet. Seats can already be reserved and apply to the whole tour.</p>}
    </article>
  );
}
