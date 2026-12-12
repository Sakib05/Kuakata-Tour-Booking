"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, ChevronDown, Clock, CloudMoon, CloudSun, House, Moon, Route, Sun, Sunset, TreePalm, Volume2, VolumeX, Waves, type LucideIcon } from "lucide-react";
import { ENV_LABEL, type EnvId, type QualitySetting } from "./three/world/config";
import { RIVERS, STATIONS } from "./three/world/route";
import { journey, useJourney, type Notice, type TodMode } from "./three/world/store";
import { getVehicleAudio, useAudioUi } from "@/lib/vehicleAudio";

const TOD: { id: TodMode; label: string; Icon: LucideIcon }[] = [
  { id: "auto", label: "Auto", Icon: Clock },
  { id: "day", label: "Day", Icon: Sun },
  { id: "afternoon", label: "Afternoon", Icon: CloudSun },
  { id: "sunset", label: "Sunset", Icon: Sunset },
  { id: "evening", label: "Evening", Icon: CloudMoon },
  { id: "night", label: "Night", Icon: Moon },
];

const QUALITY: { id: QualitySetting; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

const ENV_ICON: Record<EnvId, LucideIcon> = { city: Building2, suburb: House, highway: Route, river: Waves, coast: TreePalm };

const BN_FONT = '"Noto Sans Bengali", "Nirmala UI", sans-serif';

/** Compact "Now entering Khulna" banner — fires exactly when the bus passes the entry sign of a place / bridge. */
function NoticeBanner({ notice }: { notice: Notice | null }) {
  const [shown, setShown] = useState<Notice | null>(null);
  const [out, setOut] = useState(false);
  // the store is global: ignore a notice that was already there when this screen opened (e.g. left over from the landing-page hero)
  const stale = useRef(notice?.n ?? 0);
  useEffect(() => {
    if (!notice || notice.n === stale.current) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown(notice);
    setOut(false);
    const a = setTimeout(() => setOut(true), 4200);
    const b = setTimeout(() => setShown((s) => (s && s.n === notice.n ? null : s)), 4900);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [notice]);
  if (!shown) return null;
  let lead = "";
  let en = "";
  let bn = "";
  if (shown.kind === "enter") {
    const st = STATIONS[shown.i];
    lead = st.district ? "Welcome to" : "Now entering";
    en = st.en;
    bn = st.bn;
  } else if (shown.kind === "bridge") {
    const r = RIVERS[shown.i];
    lead = "Now crossing";
    en = r.bridgeEn;
    bn = r.bridgeBn;
  } else {
    lead = "Route restarts at";
    en = STATIONS[0].en;
    bn = STATIONS[0].bn;
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[6.6rem] z-30 flex justify-center px-4 sm:top-[7.4rem]" role="status" aria-live="polite">
      <div
        key={shown.n}
        className={`glass flex max-w-[92vw] items-baseline gap-2.5 rounded-xl px-4 py-2 shadow-lg transition-all duration-700 ${out ? "-translate-y-2 opacity-0" : "sheet-in opacity-100"}`}
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-300">{lead}</span>
        <span className="truncate text-base font-semibold text-white sm:text-lg">{en}</span>
        <span lang="bn" className="truncate text-sm font-semibold text-gold-soft sm:text-base" style={{ fontFamily: BN_FONT }}>
          {bn}
        </span>
      </div>
    </div>
  );
}

/**
 * Compact journey read-out (one small pill: place, speed, progress) that expands into a panel with the next stop,
 * sound, time of day and graphics. Everything secondary lives in that collapsed panel so the 3D view stays clear.
 */
export function JourneyHud() {
  const s = useJourney();
  const au = useAudioUi();
  const [open, setOpen] = useState(false);
  const p = s.place;
  const here = p.cur >= 0 ? STATIONS[p.cur] : null;
  const next = p.next >= 0 ? STATIONS[p.next] : null;
  const traffic = s.jam > 0.65 ? "Heavy traffic" : s.jam > 0.3 ? "Slow traffic" : "Clear road";
  const EnvIcon = ENV_ICON[s.env];
  return (
    <>
      <NoticeBanner notice={s.notice} />
      <div className="pointer-events-none absolute left-3 top-[3.75rem] z-20 flex max-w-[calc(100vw-1.5rem)] flex-col items-start gap-2 sm:left-5 sm:top-[4.75rem]">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label="Journey details and settings"
          className="glass pointer-events-auto relative flex h-10 max-w-full items-center gap-2 overflow-hidden rounded-full pl-3 pr-3 text-xs font-semibold text-white"
        >
          <EnvIcon className="h-4 w-4 shrink-0 text-gold-soft" aria-hidden />
          <span className="max-w-[7.5rem] truncate sm:max-w-[12rem]">{here ? here.en : "Satkhira"}</span>
          {p.road && <span className="hidden rounded bg-[#12508f] px-1.5 py-0.5 text-[10px] font-bold tracking-wide sm:inline">{p.road}</span>}
          <span className="tabular-nums text-slate-300" aria-label="Speed" data-testid="speed">
            {s.kmh} <span className="text-[10px] text-slate-400">km/h</span>
          </span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
          <span
            className="absolute inset-x-0 bottom-0 h-[2px] bg-white/10"
            role="progressbar"
            aria-label="Journey progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(p.progress * 100)}
          >
            <span className="absolute inset-y-0 left-0 bg-gold" style={{ width: `${p.progress * 100}%` }} />
          </span>
        </button>

        {open && (
          <div className="glass sheet-in pointer-events-auto w-[min(88vw,19rem)] space-y-3 rounded-2xl p-3.5 text-white shadow-xl">
            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Next stop</span>
                <span className="truncate font-semibold">
                  {next ? (
                    <>
                      {next.en}{" "}
                      <span lang="bn" className="text-gold-soft" style={{ fontFamily: BN_FONT }}>
                        {next.bn}
                      </span>
                    </>
                  ) : (
                    "Kuakata Sea Beach"
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Road</span>
                <span className="font-semibold">
                  {p.bridge >= 0 ? RIVERS[p.bridge].bridgeEn : ENV_LABEL[s.env]}
                  {p.road ? ` · ${p.road}` : ""}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Traffic</span>
                <span className={`font-semibold ${s.jam > 0.3 ? "text-amber-300" : "text-emerald-300"}`}>{traffic}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Time</span>
                <span className="font-semibold tabular-nums">
                  {s.clock} · {s.period}
                </span>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Sound</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => getVehicleAudio().toggleMute()}
                  aria-pressed={au.muted}
                  aria-label={au.muted ? "Unmute" : "Mute"}
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${au.muted ? "bg-gold text-[#1a1405]" : "bg-white/5 text-slate-200 hover:bg-white/10"}`}
                >
                  {au.muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(au.volume * 100)}
                  onChange={(e) => getVehicleAudio().setVolume(Number(e.target.value) / 100)}
                  aria-label="Volume"
                  className="h-2 flex-1 accent-[#e3b95a]"
                />
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Time of day</p>
              <div className="grid grid-cols-3 gap-1.5">
                {TOD.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => journey.setTod(t.id)}
                    aria-pressed={s.todMode === t.id}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-1.5 py-2 text-[11px] font-semibold transition ${s.todMode === t.id ? "bg-gold text-[#1a1405]" : "bg-white/5 text-slate-200 hover:bg-white/10"}`}
                  >
                    <t.Icon className="h-3.5 w-3.5" aria-hidden />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Graphics</p>
              <div className="grid grid-cols-4 gap-1.5">
                {QUALITY.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => journey.setQuality(q.id)}
                    aria-pressed={s.qualitySetting === q.id}
                    className={`rounded-lg px-1.5 py-2 text-[11px] font-semibold transition ${s.qualitySetting === q.id ? "bg-gold text-[#1a1405]" : "bg-white/5 text-slate-200 hover:bg-white/10"}`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[10px] leading-snug text-slate-500">Drag to look around. Pinch or scroll to zoom.</p>
          </div>
        )}
      </div>
    </>
  );
}
