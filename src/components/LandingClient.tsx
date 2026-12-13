"use client";

import { Ticket } from "lucide-react";
import { dynamic, Link } from "@/lib/nav";
import { useEffect, useState } from "react";
import { DEFAULT_CONFIG, type Gender } from "@/lib/layout";
import type { SeatsPayload } from "@/lib/types";
import { useSeats } from "@/lib/useSeats";
import { hasWebGL } from "@/lib/webgl";
import { isSceneWarm, Loader, markSceneWarm } from "./Loader";
import { TicketLookup } from "./TicketLookup";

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
    <main className="relative overflow-hidden bg-ink">
      {/* 3D road scene (background) + ticket search (centre) + Booking button (top-right) */}
      <section className="relative isolate flex h-[100dvh] flex-col">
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
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-ink/45 via-ink/10 to-ink/55" />
        </div>

        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-end px-4 pt-4 sm:px-8 sm:pt-6">
          <Link
            href="/book"
            onMouseEnter={prefetchBooking}
            onFocus={prefetchBooking}
            onTouchStart={prefetchBooking}
            className="pointer-events-auto inline-flex h-11 items-center gap-2 rounded-full border border-gold/60 bg-ink/65 px-5 text-sm font-semibold tracking-wide text-gold-soft backdrop-blur-md transition-colors hover:bg-gold hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <Ticket className="h-4 w-4" aria-hidden />
            Booking
          </Link>
        </header>

        <div className="pointer-events-none flex flex-1 flex-col items-center justify-center px-4 py-20 sm:px-8">
          <div className="rise w-full max-w-2xl text-center">
            <TicketLookup onWarm={prefetchBooking} />
          </div>
        </div>
      </section>

    </main>
  );
}
