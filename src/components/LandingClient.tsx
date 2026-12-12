"use client";

import { dynamic, Link } from "@/lib/nav";
import { useEffect, useState } from "react";
import { Armchair } from "lucide-react";
import { DEFAULT_CONFIG, type Gender } from "@/lib/layout";
import type { SeatsPayload } from "@/lib/types";
import { useSeats } from "@/lib/useSeats";
import { hasWebGL } from "@/lib/webgl";
import { isSceneWarm, Loader, markSceneWarm } from "./Loader";
import { TicketFinder } from "./TicketFinder";
import { COLLEGE_NAME, DEPARTMENT_NAME, TOUR_NAME } from "@/lib/brand";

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
  const [ready, setReady] = useState(false);
  // when the 3D scene has already been shown in this tab (page navigation), the loading screen is skipped entirely
  const [gone, setGone] = useState(isSceneWarm);
  const [webgl, setWebgl] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWebgl(hasWebGL());
  }, []);
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setGone(true), 600);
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
      {/* ------------------------------ HERO + TICKET SEARCH ------------------------------ */}
      <section className="relative isolate flex min-h-[100dvh] flex-col">
        <div className="absolute inset-0 -z-10">
          {webgl ? (
            <>
              <HeroCanvas
                config={config}
                booked={data?.bookedSeats ?? NO_BOOKED}
                genders={data?.genders ?? NO_GENDERS}
                onReady={() => {
                  markSceneWarm();
                  setReady(true);
                }}
              />
              {!gone && <Loader fading={ready} />}
            </>
          ) : (
            <FallbackBus />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ink/75 via-ink/35 to-ink/90" />
        </div>

        <header className="pointer-events-none flex items-center justify-between gap-3 px-5 pt-5 sm:px-10 sm:pt-7">
          <div className="pointer-events-auto flex min-w-0 items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-gold/50 bg-gold/10 font-display text-lg text-gold">K</span>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm tracking-[0.2em] text-white">{TOUR_NAME.toUpperCase()}</p>
              <p className="truncate text-[10px] uppercase tracking-[0.24em] text-slate-300">
                {COLLEGE_NAME} &middot; {DEPARTMENT_NAME}
              </p>
            </div>
          </div>
          <Link href="/book" className="book-cta pointer-events-auto shrink-0" onMouseEnter={prefetchBooking} onFocus={prefetchBooking} onTouchStart={prefetchBooking}>
            <Armchair className="h-4 w-4" aria-hidden /> Book a seat
          </Link>
        </header>

        <div className="pointer-events-none flex flex-1 flex-col items-center justify-center px-4 pb-10 pt-8 sm:px-8">
          <div className="rise w-full max-w-3xl text-center">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.24em] text-gold-soft">Ticket retrieval &middot; {TOUR_NAME}</p>
            <h1 className="font-display text-[2.1rem] font-medium leading-[1.08] tracking-tight text-white sm:text-5xl">
              Retrieve Your <span className="text-gold">Ticket</span>
            </h1>
            <p className="mx-auto mb-7 mt-3 max-w-md text-[15px] leading-relaxed text-slate-300">Already booked? Enter your Ticket ID to view and download your ticket again.</p>
            <TicketFinder />
          </div>
        </div>
      </section>

      {/* ----------------------------- FOOTER ----------------------------- */}
      <footer className="mx-auto flex max-w-3xl flex-col items-center gap-2 px-5 pb-8 pt-6 sm:px-10">
        <p className="text-center text-xs text-slate-500">
          {TOUR_NAME} &middot; {COLLEGE_NAME} &middot; {DEPARTMENT_NAME} &middot; Private educational trip
        </p>
      </footer>
    </main>
  );
}
