"use client";

import { dynamic, Link } from "@/lib/nav";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Box, Bus, ChevronLeft, ChevronRight, Eye, House, Map as MapIcon, MousePointerClick, ScanEye, Ticket, Undo2, Volume2, VolumeX, X, type LucideIcon } from "lucide-react";
import { JourneyAudio } from "@/lib/audio";
import { getVehicleAudio, useAudioUi } from "@/lib/vehicleAudio";
import { buildLayout, DEFAULT_CONFIG, STATUS_COLORS, type Gender, type SeatDef, type SeatStatus } from "@/lib/layout";
import { useSeats } from "@/lib/useSeats";
import { hasWebGL } from "@/lib/webgl";
import { BookingModal } from "./BookingModal";
import { JourneyHud } from "./JourneyHud";
import { isSceneWarm, Loader, markSceneWarm } from "./Loader";
import { Legend, SeatMap2D } from "./SeatMap2D";
import { ViewMenu } from "./ViewMenu";
import type { PresetName, ViewName } from "./three/CameraRig";

const BusCanvas = dynamic(() => import("./three/BusCanvas"), { ssr: false });

// One continuous journey world: city -> suburbs -> highway -> river bridge -> coast (see three/world).
const SCENERY = "journey" as const;

// Outside the bus (full-bus overview) camera angles — all reachable from the single "Camera View" menu.
const PRESETS: { id: PresetName; label: string; icon: LucideIcon }[] = [
  { id: "default", label: "3D view", icon: Box },
  { id: "top", label: "Top", icon: ArrowUp },
  { id: "left", label: "Left", icon: ArrowLeft },
  { id: "right", label: "Right", icon: ArrowRight },
  { id: "front", label: "Front", icon: Bus },
  { id: "rear", label: "Rear", icon: ArrowDown },
];

// Seat (first-person) camera angles — same single menu while experiencing a seat.
const VIEWS: { id: ViewName; label: string; icon: LucideIcon }[] = [
  { id: "front", label: "Front", icon: ScanEye },
  { id: "left", label: "Left window", icon: ArrowLeft },
  { id: "right", label: "Right window", icon: ArrowRight },
  { id: "interior", label: "Look back", icon: Undo2 },
];

const NO_GENDERS: Record<string, Gender> = {};

export function BookingExperience() {
  const { data, refresh } = useSeats(null, 5000);
  const config = data?.config ?? DEFAULT_CONFIG;
  const booked = data?.bookedSeats;
  const genders = data?.genders ?? NO_GENDERS;
  const layout = useMemo(() => buildLayout(config), [config]);

  const [webgl, setWebgl] = useState(true);
  const [viewMode, setViewMode] = useState<"3d" | "map">("3d");
  const [ready, setReady] = useState(false);
  // once the 3D scene has been shown in this tab, coming back to it never shows the loading screen again
  const [loaderGone, setLoaderGone] = useState(isSceneWarm);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<"overview" | "seat">("overview");
  const [view, setView] = useState<{ name: ViewName; n: number }>({ name: "front", n: 0 });
  const [preset, setPreset] = useState<{ name: PresetName; n: number }>({ name: "default", n: 0 });
  const [ghost, setGhost] = useState(true);
  const muted = useAudioUi().muted;
  const [toast, setToast] = useState<{ msg: string; tone: "info" | "error" } | null>(null);
  const [booking, setBooking] = useState(false);
  // The seat the open booking dialog belongs to. It must outlive the seat selection: once the booking is saved the seat counts as taken,
  // the selection is cleared, but the issuing animation and the ticket still have to stay on screen.
  const [bookingSeat, setBookingSeat] = useState<SeatDef | null>(null);
  const justBooked = useRef<string | null>(null);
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
      const mine = justBooked.current === selected; // our own booking has just been saved: not a conflict
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelected(null);
      setMode("overview");
      if (!mine) setBooking(false);
      audio.current?.setPlaying(false);
      if (taken && !mine) flash(`Seat ${selected} was just reserved by someone else.`, "error");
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
    audio.current?.setPlaying(true);
  };
  const exitSeat = () => {
    setMode("overview");
    audio.current?.setPlaying(false);
  };
  const toggleMute = () => {
    getVehicleAudio().toggleMute();
  };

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
            onReady={() => {
              markSceneWarm();
              setReady(true);
            }}
            onLost={() => {
              setWebgl(false);
              flash("3D graphics stopped. Switched to the 2D seat map.", "error");
            }}
          />
          {!loaderGone && <Loader fading={ready} />}
          {ready && <JourneyHud />}
        </div>
      ) : (
        <div className="absolute inset-0 overflow-y-auto bg-gradient-to-b from-ink-2 to-ink px-4 pb-52 pt-[4.5rem] sm:pt-24">
          {!webgl && <p className="mx-auto mb-4 max-w-md rounded-lg border border-white/10 bg-white/5 p-2.5 text-center text-xs text-slate-300">3D is not available on this device. Showing the 2D seat map.</p>}
          <div className="mx-auto mb-3 w-fit">
            <Legend />
          </div>
          <SeatMap2D config={config} booked={booked ?? []} genders={genders} selected={selected} onPick={onPick} />
        </div>
      )}

      {/* ------------------------------ top bar ------------------------------ */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-5">
        <div className="flex items-start justify-between gap-2">
          {inSeat ? (
            <button onClick={exitSeat} className="pointer-events-auto btn btn-gold !min-h-11 !px-4" aria-label="Back to full bus">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              <span>Back</span>
            </button>
          ) : (
            <Link href="/" aria-label="Back to home" className="pointer-events-auto glass inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-white sm:px-4">
              <ArrowLeft className="h-[18px] w-[18px]" aria-hidden />
              <span className="hidden font-display tracking-[0.14em] sm:inline">KUAKATA 2026</span>
            </Link>
          )}
          <div className="pointer-events-auto flex items-center gap-2">
            {inSeat ? (
              <button onClick={toggleMute} className="glass grid h-11 w-11 place-items-center rounded-full text-white" aria-pressed={muted} aria-label={muted ? "Unmute sound" : "Mute sound"}>
                {muted ? <VolumeX className="h-[18px] w-[18px]" aria-hidden /> : <Volume2 className="h-[18px] w-[18px]" aria-hidden />}
              </button>
            ) : (
              <>
                {showCanvas && (
                  <ViewMenu
                    options={PRESETS}
                    active={preset.name}
                    onSelect={(id) => setPreset((c) => ({ name: id, n: c.n + 1 }))}
                    toggles={[
                      {
                        id: "roof",
                        icon: ghost ? House : Eye,
                        label: ghost ? "Roof: make solid" : "Roof: make see-through",
                        checked: ghost,
                        onToggle: () => setGhost((g) => !g),
                      },
                    ]}
                    align="right"
                  />
                )}
                {webgl && (
                  <div className="glass flex h-11 items-center rounded-full p-1" role="group" aria-label="View mode">
                    {(["3d", "map"] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => setViewMode(m)}
                        aria-pressed={viewMode === m}
                        aria-label={m === "3d" ? "3D view" : "Seat map"}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${viewMode === m ? "bg-gold text-[#1a1405]" : "text-slate-300"}`}
                      >
                        {m === "3d" ? <Box className="h-4 w-4" aria-hidden /> : <MapIcon className="h-4 w-4" aria-hidden />}
                        <span className="hidden sm:inline">{m === "3d" ? "3D" : "Map"}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* availability (always visible, compact) */}
      {!inSeat && showCanvas && (
        <div className="glass pointer-events-none absolute right-3 top-[3.75rem] z-20 flex h-10 items-center gap-3 rounded-full px-3.5 text-xs font-semibold sm:right-5 sm:top-[4.75rem]" aria-label={`${free} seats available, ${Math.max(0, total - free)} booked`}>
          <span className="inline-flex items-center gap-1.5 text-white">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: STATUS_COLORS.available }} />
            {free}
            <span className="hidden font-medium text-slate-400 sm:inline">available</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-white">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: STATUS_COLORS.booked }} />
            {Math.max(0, total - free)}
            <span className="hidden font-medium text-slate-400 sm:inline">booked</span>
          </span>
        </div>
      )}

      {/* ------------------------------ toast ------------------------------ */}
      {toast && (
        <div
          role="status"
          className={`sheet-in pointer-events-none absolute left-1/2 top-[6.6rem] z-40 w-[min(92vw,24rem)] -translate-x-1/2 rounded-xl border px-4 py-2.5 text-center text-sm font-medium shadow-xl backdrop-blur sm:top-[7.4rem] ${toast.tone === "error" ? "border-red-400/40 bg-red-950/85 text-red-100" : "border-white/15 bg-ink-2/90 text-white"}`}
        >
          {toast.msg}
        </div>
      )}

      {/* ------------------------------ bottom panel ------------------------------ */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5">
        <div className="mx-auto max-w-xl md:mx-0 md:ml-auto md:max-w-md">
          {!inSeat && !seat && (
            <div className="flex justify-center md:justify-end">
              <p className="glass pointer-events-none inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold text-slate-200">
                <MousePointerClick className="h-4 w-4 text-gold-soft" aria-hidden />
                Select a green seat
              </p>
            </div>
          )}

          {!inSeat && seat && (
            <div key={seat.label} className="glass sheet-in pointer-events-auto rounded-2xl p-3 shadow-xl sm:p-4">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-seat-selected/20 font-display text-xl font-semibold text-white ring-1 ring-seat-selected/50">{seat.label}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold capitalize text-white">{seat.short}</p>
                  <p className="text-xs font-medium text-[#5fd99a]">Available</p>
                </div>
                <button className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-300 hover:bg-white/10" onClick={() => setSelected(null)} aria-label="Clear selection">
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <div className={`mt-3 grid gap-2 ${webgl ? "grid-cols-2" : "grid-cols-1"}`}>
                {webgl && (
                  <button className="btn btn-ghost" onClick={experience}>
                    <Eye className="h-4 w-4" aria-hidden /> Preview
                  </button>
                )}
                <button className="btn btn-gold" onClick={() => { setBookingSeat(seat); setBooking(true); }}>
                  <Ticket className="h-4 w-4" aria-hidden /> Book seat
                </button>
              </div>
            </div>
          )}

          {inSeat && seat && (
            <div className="glass sheet-in pointer-events-auto flex items-center gap-2 rounded-2xl p-2 shadow-xl sm:p-2.5">
              <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/5 text-white transition hover:bg-white/10 disabled:opacity-40" onClick={() => navigate(-1)} disabled={navIndex <= 0} aria-label="Previous seat">
                <ChevronLeft className="h-5 w-5" aria-hidden />
              </button>
              <div className="min-w-0 flex-1 text-center leading-tight">
                <p className="font-display text-lg text-white">{seat.label}</p>
                <p className="text-[11px] tabular-nums text-slate-400">
                  {navIndex + 1} / {navSeats.length}
                </p>
              </div>
              <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/5 text-white transition hover:bg-white/10 disabled:opacity-40" onClick={() => navigate(1)} disabled={navIndex < 0 || navIndex >= navSeats.length - 1} aria-label="Next seat">
                <ChevronRight className="h-5 w-5" aria-hidden />
              </button>
              <ViewMenu options={VIEWS} active={view.name} onSelect={(id) => setView((c) => ({ name: id, n: c.n + 1 }))} placement="up" compact />
              <button className="btn btn-gold !min-h-11 shrink-0 !px-4" onClick={() => { setBookingSeat(seat); setBooking(true); }}>
                <Ticket className="h-4 w-4" aria-hidden /> Book
              </button>
            </div>
          )}
        </div>
      </div>

      {booking && bookingSeat && (
        <BookingModal
          seat={bookingSeat}
          onClose={() => {
            setBooking(false);
            setBookingSeat(null);
            justBooked.current = null;
          }}
          onConflict={() => {
            refresh();
          }}
          onBooked={(ticket) => {
            justBooked.current = ticket.seatLabel;
            try {
              localStorage.setItem("kt26:lastTicket", ticket.reference);
            } catch {}
            audio.current?.setPlaying(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}
