"use client";

import { useState } from "react";
import { ENV_LABEL, type QualitySetting } from "./three/world/config";
import { journey, useJourney, type TodMode } from "./three/world/store";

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

/** Compact journey read-out (where we are + time of day) with an expandable time-of-day / graphics-quality panel. */
export function JourneyHud() {
  const s = useJourney();
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-none absolute right-3 top-[4.6rem] z-20 flex flex-col items-end gap-2 sm:right-5 sm:top-[5.2rem]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Journey settings: time of day and graphics quality"
        className="glass pointer-events-auto flex min-h-10 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold text-white"
      >
        <span aria-hidden>{ENV_ICON[s.env]}</span>
        <span className="max-w-[9.5rem] truncate sm:max-w-none">{ENV_LABEL[s.env]}</span>
        <span className="text-slate-400" aria-hidden>
          ·
        </span>
        <span className="tabular-nums text-slate-200">{s.clock}</span>
        <span className="hidden text-slate-400 sm:inline">{s.period}</span>
        <span aria-hidden className="text-slate-400">
          {open ? "▴" : "▾"}
        </span>
      </button>

      {open && (
        <div className="glass sheet-in pointer-events-auto w-[min(88vw,19rem)] space-y-3 rounded-2xl p-3.5 text-white">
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
              Using <span className="font-semibold text-slate-200">{s.quality}</span> quality{s.qualitySetting === "auto" ? " (detected for this device)" : ""}.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
