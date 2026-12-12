"use client";

import { useEffect, useState } from "react";
import { ENV_LABEL, type QualitySetting } from "./three/world/config";
import { RIVERS, STATIONS } from "./three/world/route";
import { journey, useJourney, type Notice, type TodMode } from "./three/world/store";
import { getVehicleAudio, useAudioUi } from "@/lib/vehicleAudio";

const TOD: { id: TodMode; label: string; icon: string }[] = [
  { id: "auto", label: "Auto", icon: "⏱" },
  { id: "day", label: "Day", icon: "☀️" },
  { id: "afternoon", label: "Afternoon", icon: "🌤" },
  { id: "sunset", label: "Sunset", icon: "🌇" },
  { id: "evening", label: "Evening", icon: "🌆" },
  { id: "night", label: "Night", icon: "🌙" },
];

const QUALITY: { id: QualitySetting; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

const ENV_ICON = { city: "🏙", suburb: "🏘", highway: "🛣", river: "🌉", coast: "🌴" } as const;

/** Elegant "NOW ENTERING KHULNA" banner — fires exactly when the bus passes the entry sign of a place / bridge. */
function NoticeBanner({ notice }: { notice: Notice | null }) {
  const [shown, setShown] = useState<Notice | null>(null);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (!notice) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShown(notice);
    setOut(false);
    const a = setTimeout(() => setOut(true), 4800);
    const b = setTimeout(() => setShown((s) => (s && s.n === notice.n ? null : s)), 5500);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [notice]);
  if (!shown) return null;
  let lead = "";
  let en = "";
  let bn = "";
  let sub = "";
  if (shown.kind === "enter") {
    const st = STATIONS[shown.i];
    lead = st.district ? "WELCOME TO" : "NOW ENTERING";
    en = st.en;
    bn = st.bn;
    sub = st.sub;
  } else if (shown.kind === "bridge") {
    const r = RIVERS[shown.i];
    lead = "NOW CROSSING";
    en = r.bridgeEn;
    bn = r.bridgeBn;
    sub = `${r.en} · ${r.bn}`;
  } else {
    lead = "THE ROUTE REPEATS FROM";
    en = STATIONS[0].en;
    bn = STATIONS[0].bn;
    sub = "Scenic loop · Satkhira → Kuakata";
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[4.3rem] z-30 flex justify-center px-4 sm:top-[5.2rem]" role="status" aria-live="polite">
      <div
        key={shown.n}
        className={`glass min-w-[14rem] max-w-[60vw] rounded-2xl border border-gold/40 px-5 py-2 sm:max-w-[92vw] text-center shadow-2xl transition-all duration-700 ${out ? "-translate-y-3 opacity-0" : "sheet-in opacity-100"}`}
      >
        <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-gold-soft">{lead}</p>
        <p className="mt-0.5 text-2xl font-extrabold uppercase leading-tight tracking-wide text-white sm:text-3xl">{en}</p>
        <p lang="bn" className="text-xl font-bold leading-snug text-gold" style={{ fontFamily: '"Noto Sans Bengali", "Nirmala UI", sans-serif' }}>
          {bn}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-300">{sub}</p>
      </div>
    </div>
  );
}

/** Round horn button: hold to sound the air horn (also the H key). Pointer events stop here so the camera is never dragged. */
function HornButton() {
  const a = useAudioUi();
  const au = getVehicleAudio();
  return (
    <button
      type="button"
      aria-label="Sound the bus horn (hold)"
      aria-pressed={a.horn}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        au.hornDown();
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        au.hornUp();
      }}
      onPointerCancel={() => au.hornUp()}
      onLostPointerCapture={() => au.hornUp()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: "none", WebkitTouchCallout: "none", userSelect: "none" }}
      className={`glass pointer-events-auto flex h-14 w-14 select-none flex-col items-center justify-center rounded-full text-white transition active:scale-95 sm:h-16 sm:w-16 ${a.horn ? "bg-gold/90 text-[#1a1405]" : ""}`}
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 9v6h3l7 4V5L6 9H3z" fill="currentColor" fillOpacity={0.25} />
        <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
      </svg>
      <span className="mt-0.5 text-[9px] font-bold uppercase tracking-widest">Horn</span>
    </button>
  );
}

/** Compact journey read-out (place, next town, route progress, traffic) with an expandable sound / time-of-day / graphics panel. */
export function JourneyHud() {
  const s = useJourney();
  const au = useAudioUi();
  const [open, setOpen] = useState(false);
  const p = s.place;
  const here = p.cur >= 0 ? STATIONS[p.cur] : null;
  const next = p.next >= 0 ? STATIONS[p.next] : null;
  const traffic = s.jam > 0.65 ? "Heavy traffic" : s.jam > 0.3 ? "Slow traffic" : "";
  return (
    <>
      <NoticeBanner notice={s.notice} />
      <div className="pointer-events-none absolute right-3 top-[4.6rem] z-20 flex flex-col items-end gap-2 sm:right-5 sm:top-[5.2rem]">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label="Journey settings: sound, time of day and graphics quality"
          className="glass pointer-events-auto flex min-h-10 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold text-white"
        >
          <span aria-hidden>{ENV_ICON[s.env]}</span>
          <span className="max-w-[9.5rem] truncate sm:max-w-none">{here ? here.en : "Satkhira"}</span>
          {p.road && <span className="rounded bg-[#12508f] px-1.5 py-0.5 text-[10px] font-bold tracking-wide">{p.road}</span>}
          <span className="text-slate-400" aria-hidden>
            ·
          </span>
          <span className="tabular-nums text-slate-200">{s.clock}</span>
          <span aria-hidden className="text-slate-400">
            {open ? "▴" : "▾"}
          </span>
        </button>

        <div className="glass pointer-events-none w-[min(72vw,15rem)] rounded-2xl px-3 py-2 text-white">
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300">
            <span>Satkhira</span>
            <span>Kuakata</span>
          </div>
          <div className="relative mt-1 h-1.5 rounded-full bg-white/15" role="progressbar" aria-label="Journey progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.progress * 100)}>
            <div className="absolute inset-y-0 left-0 rounded-full bg-gold" style={{ width: `${p.progress * 100}%` }} />
            {STATIONS.map((st, i) => (
              <span key={st.id} className={`absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${i <= p.cur ? "bg-gold" : "bg-white/40"}`} style={{ left: `${Math.min(100, Math.max(0, ((st.c - STATIONS[0].enter) / (STATIONS[STATIONS.length - 1].c - STATIONS[0].enter)) * 100))}%` }} />
            ))}
          </div>
          <p className="mt-1.5 truncate text-[11px] text-slate-200">
            {next ? (
              <>
                Next: <span className="font-semibold text-white">{next.en}</span> <span lang="bn" style={{ fontFamily: '"Noto Sans Bengali", sans-serif' }}>{next.bn}</span>
              </>
            ) : (
              <span className="font-semibold text-gold-soft">Kuakata Sea Beach</span>
            )}
          </p>
          {(traffic || p.bridge >= 0) && (
            <p className="mt-0.5 truncate text-[10px] font-semibold text-amber-300">{p.bridge >= 0 ? `On ${RIVERS[p.bridge].bridgeEn}` : traffic}</p>
          )}
        </div>

        {open && (
          <div className="glass sheet-in pointer-events-auto w-[min(88vw,19rem)] space-y-3 rounded-2xl p-3.5 text-white">
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Sound</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => getVehicleAudio().toggleMute()}
                  aria-pressed={au.muted}
                  className={`rounded-xl px-3 py-2 text-[11px] font-semibold transition ${au.muted ? "bg-gold text-[#1a1405]" : "bg-white/5 text-slate-200 hover:bg-white/10"}`}
                >
                  {au.muted ? "🔇 Muted" : "🔊 On"}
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
              <p className="mt-1 text-[10px] text-slate-400">Engine, road, passing traffic and horns. Hold the Horn button (or the H key) to sound the horn.</p>
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Time of day</p>
              <div className="grid grid-cols-3 gap-1.5">
                {TOD.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => journey.setTod(t.id)}
                    aria-pressed={s.todMode === t.id}
                    className={`rounded-xl px-2 py-2 text-[11px] font-semibold transition ${s.todMode === t.id ? "bg-gold text-[#1a1405]" : "bg-white/5 text-slate-200 hover:bg-white/10"}`}
                  >
                    <span aria-hidden>{t.icon}</span> {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Graphics</p>
              <div className="grid grid-cols-4 gap-1.5">
                {QUALITY.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => journey.setQuality(q.id)}
                    aria-pressed={s.qualitySetting === q.id}
                    className={`rounded-xl px-1.5 py-2 text-[11px] font-semibold transition ${s.qualitySetting === q.id ? "bg-gold text-[#1a1405]" : "bg-white/5 text-slate-200 hover:bg-white/10"}`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] text-slate-400">
                Using <span className="font-semibold text-slate-200">{s.quality}</span> quality{s.qualitySetting === "auto" ? " (detected for this device)" : ""}. Scene: {ENV_LABEL[s.env]}.
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="pointer-events-none absolute right-3 top-[58%] z-20 sm:right-5">
        <HornButton />
      </div>
    </>
  );
}
