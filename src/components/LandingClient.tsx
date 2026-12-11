"use client";

import { dynamic, Link, useRouter } from "@/lib/nav";
import { useEffect, useState } from "react";
import { DEFAULT_CONFIG, type Gender } from "@/lib/layout";
import type { SeatsPayload } from "@/lib/types";
import { useSeats } from "@/lib/useSeats";
import { hasWebGL } from "@/lib/webgl";
import { Loader } from "./Loader";

const NO_BOOKED: string[] = [];
const NO_GENDERS: Record<string, Gender> = {};
const HeroCanvas = dynamic(() => import("./three/HeroCanvas"), { ssr: false });

/** Warm the booking route + 3D chunk (shared three.js code is already cached by the hero) before the user taps. */
let prefetched = false;
function prefetchBooking() {
  if (prefetched) return;
  prefetched = true;
  void import("./BookingExperience");
  void import("./three/BusCanvas");
}

function FallbackBus() {
  return (
    <div className="absolute inset-0 grid place-items-center opacity-90">
      <svg viewBox="0 0 520 220" className="w-[88%] max-w-xl text-gold" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
        <rect x="20" y="40" width="480" height="130" rx="26" fill="rgba(227,185,90,0.08)" />
        <path d="M20 112h480" />
        {[60, 140, 220, 300, 380].map((x) => (
          <rect key={x} x={x} y="56" width="62" height="42" rx="8" />
        ))}
        <rect x="448" y="56" width="40" height="42" rx="8" />
        <circle cx="110" cy="176" r="24" fill="#070c18" />
        <circle cx="400" cy="176" r="24" fill="#070c18" />
      </svg>
    </div>
  );
}

export function LandingClient({ initial }: { initial: SeatsPayload | null }) {
  const { data } = useSeats(initial, 15000);
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [ref, setRef] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWebgl(hasWebGL());
  }, []);
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setGone(true), 800);
    // Once the hero is on screen and the browser is idle, quietly fetch the booking experience.
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const idle = w.requestIdleCallback ? w.requestIdleCallback(prefetchBooking, { timeout: 4000 }) : window.setTimeout(prefetchBooking, 2500);
    return () => {
      clearTimeout(id);
      if (!w.requestIdleCallback) clearTimeout(idle);
    };
  }, [ready]);

  const config = data?.config ?? DEFAULT_CONFIG;

  return (
    <main className="relative overflow-x-clip bg-ink">
      {/* ------------------------------ HERO ------------------------------ */}
      <section className="relative isolate flex min-h-[100dvh] flex-col">
        <div className="absolute inset-x-0 top-0 -z-10 h-[62dvh] md:inset-0 md:h-auto">
          {webgl ? (
            <>
              <HeroCanvas config={config} booked={data?.bookedSeats ?? NO_BOOKED} genders={data?.genders ?? NO_GENDERS} onReady={() => setReady(true)} />
              {!gone && <Loader fading={ready} label={ready ? "Ready" : "Warming up the engine…"} />}
            </>
          ) : (
            <FallbackBus />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink via-ink/10 to-ink/50 md:bg-gradient-to-r md:from-ink md:via-ink/55 md:to-transparent" />
        </div>

        <header className="pointer-events-none flex items-center justify-between px-5 pt-5 sm:px-10 sm:pt-7">
          <div className="pointer-events-auto flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-gold/50 bg-gold/10 font-display text-lg text-gold">K</span>
            <div className="leading-tight">
              <p className="font-display text-sm tracking-[0.2em] text-white">KUAKATA TOUR 2026</p>
              <p className="text-[10px] uppercase tracking-[0.28em] text-slate-300">Accounting Department</p>
            </div>
          </div>
          <Link href="/book" className="book-cta pointer-events-auto" aria-label="Book your seat" onPointerEnter={prefetchBooking} onTouchStart={prefetchBooking} onFocus={prefetchBooking}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 11V6a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v5" />
              <path d="M3 11h14a2 2 0 0 1 2 2v3H5a2 2 0 0 1-2-2v-3Z" />
              <path d="M7 19v2M15 19v2" />
            </svg>
            <span>Book Your Seat</span>
          </Link>
        </header>

        <div className="pointer-events-none mt-auto px-5 pb-8 pt-[38dvh] sm:px-10 md:mt-0 md:flex md:flex-1 md:items-center md:pb-0 md:pt-0">
          <div className="max-w-xl rise">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-soft">
              <span className="h-1.5 w-1.5 rounded-full bg-gold" /> Educational Trip · Kuakata, Bangladesh
            </p>
            <h1 className="font-display text-[2.6rem] font-medium leading-[1.02] tracking-tight text-white sm:text-6xl">
              Choose your seat.
              <br />
              <span className="text-gold">Feel the journey.</span>
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-slate-300">
              Step aboard a virtual coach before the trip begins. Spin it around, pick a seat, look out of your window as the
              Bangladeshi countryside rolls by — then reserve it in seconds.
            </p>
            <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-3">
              <Link href="/book" className="btn btn-gold px-7 py-4 text-base" onPointerEnter={prefetchBooking} onTouchStart={prefetchBooking} onFocus={prefetchBooking}>
                Explore Bus &amp; Book Seat
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 10h12M11 5l5 5-5 5" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ----------------------------- FOOTER ----------------------------- */}
      <footer className="mx-auto flex max-w-3xl flex-col items-center gap-4 px-5 pb-8 pt-2 sm:px-10">
        <form
          className="glass flex w-full max-w-md items-center gap-2 rounded-full p-1.5 pl-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (ref.trim()) router.push(`/ticket/${encodeURIComponent(ref.trim().toUpperCase())}`);
          }}
        >
          <input
            className="min-w-0 flex-1 bg-transparent text-sm uppercase tracking-widest text-white outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-500"
            placeholder="Already booked? Enter KT26-XXXXXX"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            maxLength={14}
            aria-label="Booking reference"
          />
          <button className="btn btn-ghost btn-sm" type="submit">
            View ticket
          </button>
        </form>
        <p className="text-center text-xs text-slate-500">
          Kuakata Tour 2026 · Accounting Department · Private educational trip — not a commercial service.
        </p>
      </footer>
    </main>
  );
}
