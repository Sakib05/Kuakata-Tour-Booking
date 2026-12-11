"use client";

import { dynamic, Link, useRouter } from "@/lib/nav";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { JourneyAudio } from "@/lib/audio";
import { buildLayout, DEFAULT_CONFIG, type Gender, type SeatStatus } from "@/lib/layout";
import { useSeats } from "@/lib/useSeats";
import { hasWebGL } from "@/lib/webgl";
import { BookingModal } from "./BookingModal";
import { Loader } from "./Loader";
import { Legend, SeatMap2D } from "./SeatMap2D";
import { ViewMenu } from "./ViewMenu";
import type { PresetName, ViewName } from "./three/CameraRig";
import { MODES } from "./three/scenery";

const BusCanvas = dynamic(() => import("./three/BusCanvas"), { ssr: false });

// The journey is always the green countryside now (the journey-category picker was removed).
const SCENERY = "countryside" as const;

// Outside the bus (full-bus overview) camera angles — all reachable from the single "Camera View" menu.
const PRESETS: { id: PresetName; label: string; icon: string }[] = [
  { id: "default", label: "3D view", icon: "🧊" },
  { id: "top", label: "Top", icon: "⬆️" },
  { id: "left", label: "Left", icon: "⬅️" },
  { id: "right", label: "Right", icon: "➡️" },
  { id: "front", label: "Front", icon: "🚌" },
  { id: "rear", label: "Rear", icon: "🔙" },
];

// Seat (first-person) camera angles — same single menu while experiencing a seat.
const VIEWS: { id: ViewName; label: string; icon: string }[] = [
  { id: "front", label: "Front", icon: "👀" },
  { id: "left", label: "Left window", icon: "◀️" },
  { id: "right", label: "Right window", icon: "▶️" },
  { id: "interior", label: "Interior", icon: "🪑" },
];

const NO_GENDERS: Record<string, Gender> = {};

export function BookingExperience() {
  const router = useRouter();
  const { data, refresh } = useSeats(null, 5000);
  const config = data?.config ?? DEFAULT_CONFIG;
  const booked = data?.bookedSeats;
  const genders = data?.genders ?? NO_GENDERS;
  const layout = useMemo(() => buildLayout(config), [config]);

  const [webgl, setWebgl] = useState(true);
  const [viewMode, setViewMode] = useState<"3d" | "map">("3d");
  const [ready, setReady] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<"overview" | "seat">("overview");
  const [view, setView] = useState<{ name: ViewName; n: number }>({ name: "front", n: 0 });
  const [preset, setPreset] = useState<{ name: PresetName; n: number }>({ name: "default", n: 0 });
  const [ghost, setGhost] = useState(true);
  const [muted, setMuted] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: "info" | "error" } | null>(null);
  const [booking, setBooking] = useState(false);
  const audio = useRef<JourneyAudio | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWebgl(hasWebGL());
    audio.current = new JourneyAudio();
    return () => audio.current?.dispose();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setLoaderGone(true), 800);
    return () => clearTimeout(id);
  }, [ready]);

  const flash = useCallback((msg: string, tone: "info" | "error" = "info") => {
    setToast({ msg, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const status = useMemo(() => {
    const m: Record<string, SeatStatus> = {};
    for (const l of config.blockedSeats) m[l] = "blocked";
    for (const l of booked ?? []) m[l] = "booked";
    return m;
  }, [config.blockedSeats, booked]);

  const seat = useMemo(() => layout.seats.find((s) => s.label === selected) ?? null, [layout, selected]);

  // If the selected seat gets taken by someone else (or vanishes after a layout change)
  useEffect(() => {
    if (!selected) return;
    const gone = !layout.seats.some((s) => s.label === selected);
    const taken = status[selected] === "booked" || status[selected] === "blocked";
    if (gone || taken) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelected(null);
      setMode("overview");
      setBooking(false);
      audio.current?.setPlaying(false);
      if (taken) flash(`Seat ${selected} was just reserved by someone else.`, "error");
    }
  }, [status, selected, layout, flash]);

  // Seats the passenger can actually experience / book, in physical order (row by row, left to right).
  const navSeats = useMemo(() => layout.seats.filter((s) => !status[s.label]), [layout, status]);
  const navIndex = useMemo(() => navSeats.findIndex((s) => s.label === selected), [navSeats, selected]);
  const selectedRef = useRef(selected);
  const navSeatsRef = useRef(navSeats);
  useEffect(() => {
    selectedRef.current = selected;
    navSeatsRef.current = navSeats;
  });
  /** dir 1 = next seat, -1 = previous seat. Returns false at the first / last seat. */
  const navigate = useCallback((dir: 1 | -1) => {
    const list = navSeatsRef.current;
    const i = list.findIndex((s) => s.label === selectedRef.current);
    const next = i < 0 ? undefined : list[i + dir];
    if (!next) return false;
    selectedRef.current = next.label;
    setSelected(next.label);
    return true;
  }, []);

  const onPick = useCallback(
    (label: string) => {
      const st = status[label];
      if (st === "booked") return flash(`Seat ${label} is already reserved.`, "error");
      if (st === "blocked") return flash(`Seat ${label} is not available for booking.`, "error");
      setSelected(label);
    },
    [status, flash],
  );

  const experience = () => {
    if (!seat) return;
    setViewMode("3d");
    setMode("seat");
    setView((v) => ({ name: "front", n: v.n + 1 }));
    // The bus is already moving on its own; entering a seat (a user gesture) just adds the ambient journey sound.
    audio.current?.start();
    audio.current?.setMuted(muted);
    audio.current?.setIntensity(MODES[SCENERY].speed / 26);
    audio.current?.setPlaying(true);
  };
  const exitSeat = () => {
    setMode("overview");
    audio.current?.setPlaying(false);
  };
  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    audio.current?.setMuted(m);
  };

  const inSeatMode = mode === "seat" && !!seat;
  useEffect(() => {
    if (!inSeatMode || booking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") navigate(1);
      else if (e.key === "ArrowLeft") navigate(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inSeatMode, booking, navigate]);

  const total = data?.stats.total ?? 0;
  const free = data?.stats.available ?? 0;
  const showCanvas = webgl && viewMode === "3d";
  const inSeat = mode === "seat" && !!seat;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-ink">
      {/* ------------------------------ 3D / 2D ------------------------------ */}
      {showCanvas ? (
        <div className="absolute inset-0">
          <BusCanvas
            layout={layout}
            status={status}
            genders={genders}
            selected={selected}
            mode={inSeat ? "seat" : "overview"}
            view={view}
            preset={preset}
            playing
            scenery={SCENERY}
            ghost={ghost}
            onPick={onPick}
            onNavigate={navigate}
            onReady={() => setReady(true)}
            onLost={() => {
              setWebgl(false);
              flash("3D graphics stopped. Switched to the 2D seat map.", "error");
            }}
          />
          {!loaderGone && <Loader fading={ready} />}
        </div>
      ) : (
        <div className="absolute inset-0 overflow-y-auto bg-gradient-to-b from-ink-2 to-ink px-4 pb-80 pt-28">
          {!webgl && (
            <p className="mx-auto mb-5 max-w-md rounded-xl border border-gold/30 bg-gold/10 p-3 text-center text-xs text-gold-soft">
              3D graphics are not available on this device, so here is the 2D seat map. Booking works exactly the same.
            </p>
          )}
          <SeatMap2D config={config} booked={booked ?? []} genders={genders} selected={selected} onPick={onPick} />
        </div>
      )}

      {/* ------------------------------ top bar ------------------------------ */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-5">
        <div className="flex items-start justify-between gap-2">
          {inSeat ? (
            <button onClick={exitSeat} className="pointer-events-auto btn btn-gold">
              <span aria-hidden>←</span> Back to full bus
            </button>
          ) : (
            <Link href="/" className="pointer-events-auto glass inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white">
              <span aria-hidden>←</span>
              <span className="font-display tracking-[0.14em]">KUAKATA 2026</span>
            </Link>
          )}
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="glass hidden items-center gap-3 rounded-full px-4 py-2.5 text-xs font-semibold sm:flex">
              <span className="text-[#5fd99a]">● {free} free</span>
              <span className="text-[#ff8a8a]">● {Math.max(0, total - free)} booked</span>
            </div>
            {inSeat ? (
              <button onClick={toggleMute} className="btn btn-ghost glass" aria-pressed={muted} aria-label={muted ? "Unmute sound" : "Mute sound"}>
                {muted ? "🔇 Muted" : "🔊 Sound"}
              </button>
            ) : (
              webgl && (
                <div className="glass flex rounded-full p-1">
                  {(["3d", "map"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setViewMode(m)}
                      className={`rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${viewMode === m ? "bg-gold text-[#1a1405]" : "text-slate-300"}`}
                    >
                      {m === "3d" ? "3D" : "Map"}
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        </div>

        {!inSeat && (
          <div className="mt-3 space-y-2">
            {showCanvas && (
              <div className="pointer-events-auto">
                <ViewMenu
                  options={PRESETS}
                  active={preset.name}
                  onSelect={(id) => setPreset((c) => ({ name: id, n: c.n + 1 }))}
                  toggles={[
                    {
                      id: "roof",
                      icon: ghost ? "🏠" : "🔍",
                      label: ghost ? "Roof: make solid" : "Roof: make see-through",
                      checked: ghost,
                      onToggle: () => setGhost((g) => !g),
                    },
                  ]}
                />
              </div>
            )}
            <div className="glass pointer-events-auto inline-block rounded-2xl px-3 py-2">
              <Legend />
            </div>
          </div>
        )}
      </div>

      {/* ------------------------------ toast ------------------------------ */}
      {toast && (
        <div
          role="status"
          className={`sheet-in pointer-events-none absolute left-1/2 top-[7.5rem] z-40 w-[min(92vw,26rem)] -translate-x-1/2 rounded-2xl border px-4 py-3 text-center text-sm font-medium shadow-2xl backdrop-blur ${toast.tone === "error" ? "border-red-400/50 bg-red-950/80 text-red-100" : "border-white/20 bg-ink-2/90 text-white"}`}
        >
          {toast.msg}
        </div>
      )}

      {/* ------------------------------ bottom panel ------------------------------ */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5">
        <div className="mx-auto max-w-xl md:mx-0 md:ml-auto">
          {!inSeat && !seat && (
            <div className="glass sheet-in pointer-events-auto rounded-3xl px-5 py-4 text-center">
              <p className="text-sm font-semibold text-white">Tap a green seat to select it</p>
              <p className="mt-1 text-xs text-slate-400">
                {showCanvas ? "Drag to rotate · pinch or scroll to zoom · red seats are already taken" : "Red seats are already taken"}
              </p>
            </div>
          )}

          {!inSeat && seat && (
            <div key={seat.label} className="glass sheet-in pointer-events-auto rounded-3xl p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">Selected seat</p>
                  <h2 className="font-display text-4xl leading-none text-white">
                    {seat.label}
                    <span className="ml-3 align-middle rounded-full bg-seat-free/20 px-2.5 py-1 font-sans text-[11px] font-bold uppercase tracking-wider text-[#5fd99a]">
                      Available
                    </span>
                  </h2>
                  <p className="mt-2 text-sm text-slate-300">{seat.description}</p>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setSelected(null)} aria-label="Clear selection">
                  ✕
                </button>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {webgl ? (
                  <button className="btn btn-blue" onClick={experience}>
                    👁 Experience This Seat
                  </button>
                ) : (
                  <p className="self-center text-xs text-slate-400">Seat preview needs 3D graphics.</p>
                )}
                <button className="btn btn-gold" onClick={() => setBooking(true)}>
                  Confirm Booking
                </button>
              </div>
            </div>
          )}

          {inSeat && seat && (
            <div className="glass sheet-in pointer-events-auto space-y-3 rounded-3xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">Seat {seat.label} · {seat.short}</p>
                  <p className="text-xs text-slate-500">Swipe ← → to change seat · drag up/down to tilt · pinch to zoom</p>
                </div>
              </div>

              <div className="flex items-center gap-2" role="group" aria-label="Change seat">
                <button className="btn btn-ghost btn-sm min-w-24" onClick={() => navigate(-1)} disabled={navIndex <= 0} aria-label="Previous seat">
                  ‹ Prev
                </button>
                <p className="min-w-0 flex-1 text-center text-xs font-semibold text-slate-300">
                  <span className="font-display text-lg text-white">{seat.label}</span>
                  <span className="ml-2 text-slate-400">
                    {navIndex + 1} / {navSeats.length}
                  </span>
                </p>
                <button className="btn btn-ghost btn-sm min-w-24" onClick={() => navigate(1)} disabled={navIndex < 0 || navIndex >= navSeats.length - 1} aria-label="Next seat">
                  Next ›
                </button>
              </div>

              <ViewMenu options={VIEWS} active={view.name} onSelect={(id) => setView((c) => ({ name: id, n: c.n + 1 }))} placement="up" />

              <button className="btn btn-gold w-full py-3.5" onClick={() => setBooking(true)}>
                Book Seat
              </button>
            </div>
          )}
        </div>
      </div>

      {booking && seat && (
        <BookingModal
          seat={seat}
          onClose={() => setBooking(false)}
          onConflict={() => {
            refresh();
          }}
          onSuccess={(ref) => {
            try {
              localStorage.setItem("kt26:lastTicket", ref);
            } catch {}
            audio.current?.setPlaying(false);
            router.push(`/ticket/${ref}`);
          }}
        />
      )}
    </div>
  );
}
