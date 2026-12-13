"use client";

import { ArrowUp, Ban, Mars, Venus } from "lucide-react";

import { useMemo } from "react";
import { buildLayout, rowLetter, STATUS_COLORS, type BusConfig, type Gender, type SeatDef, type SeatVisual } from "@/lib/layout";

/**
 * Flat seat map. Used as WebGL fallback, as an alternative view on the booking
 * page, and inside the admin panel (where `titles` shows who sits where).
 */
export function SeatMap2D({
  config,
  booked,
  genders,
  selected,
  onPick,
  titles,
  blocked,
  compact,
}: {
  config: BusConfig;
  booked: string[];
  /** seat -> passenger gender; booked seats show a male / female marker */
  genders?: Record<string, Gender>;
  selected?: string | null;
  onPick?: (label: string) => void;
  titles?: Record<string, string>;
  /** override blocked seats (admin editor preview) */
  blocked?: string[];
  compact?: boolean;
}) {
  const layout = useMemo(() => buildLayout(config), [config]);
  const bookedSet = useMemo(() => new Set(booked), [booked]);
  const blockedSet = useMemo(() => new Set(blocked ?? config.blockedSeats), [blocked, config.blockedSeats]);
  const rows = useMemo(() => {
    const m = new Map<number, SeatDef[]>();
    for (const s of layout.seats) m.set(s.row, [...(m.get(s.row) ?? []), s]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [layout]);

  const visual = (s: SeatDef): SeatVisual =>
    s.label === selected ? "selected" : blockedSet.has(s.label) ? "blocked" : bookedSet.has(s.label) ? "booked" : "available";

  const size = compact ? "h-9 w-9 text-[11px]" : "h-11 w-11 text-xs";
  const L = config.leftSeats;

  const Btn = ({ s }: { s: SeatDef }) => {
    const v = visual(s);
    return (
      <button
        type="button"
        title={titles?.[s.label] ?? `${s.label} — ${v}`}
        aria-label={`Seat ${s.label}, ${v}`}
        onClick={() => onPick?.(s.label)}
        className={`${size} relative grid place-items-center rounded-t-xl rounded-b-md font-bold text-white shadow-md transition active:scale-95 ${onPick ? "cursor-pointer hover:brightness-110" : "cursor-default"} ${v === "selected" ? "ring-2 ring-white/80" : ""}`}
        style={{ background: STATUS_COLORS[v] }}
      >
        {s.label}
        {v === "booked" && genders?.[s.label] && (
          <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-white text-[10px] font-black leading-none text-[#b32d2d] shadow">
            {genders[s.label] === "female" ? <Venus className="h-3 w-3" aria-hidden /> : <Mars className="h-3 w-3" aria-hidden />}
          </span>
        )}
        {v === "blocked" && (
          <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-t-xl rounded-b-md bg-black/35">
            <Ban className="h-5 w-5 text-white/80" aria-hidden />
          </span>
        )}
        <span className="absolute inset-x-1 bottom-0.5 h-0.5 rounded bg-black/25" />
      </button>
    );
  };

  return (
    <div className="mx-auto w-fit rounded-3xl border border-white/10 bg-white/[0.04] p-4">
      <div className="mb-3 flex items-center justify-between gap-6 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
        <span className="inline-flex items-center gap-1"><ArrowUp className="h-3 w-3" aria-hidden /> Front</span>
        <span className="rounded-full border border-white/10 px-2 py-0.5">Driver</span>
      </div>
      <div className="flex flex-col gap-2">
        {rows.map(([row, seats]) => {
          const isBack = seats[0]?.side === "back";
          const left = seats.filter((s) => s.side === "left");
          const right = seats.filter((s) => s.side === "right");
          return (
            <div key={row} className="flex items-center justify-center gap-1.5">
              {isBack ? (
                seats.map((s) => <Btn key={s.key} s={s} />)
              ) : (
                <>
                  <div className="flex gap-1.5">{left.map((s) => <Btn key={s.key} s={s} />)}</div>
                  <div className={`grid place-items-center text-[10px] text-slate-500 ${compact ? "w-6" : "w-8"}`}>{rowLetter(row)}</div>
                  <div className="flex gap-1.5">{right.map((s) => <Btn key={s.key} s={s} />)}</div>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3 text-center text-[10px] uppercase tracking-widest text-slate-500">
        Rear · {L}+{config.rightSeats}
        {config.backRowSeats ? ` + ${config.backRowSeats} back` : ""} · {layout.seats.length} passenger seats
      </div>
    </div>
  );
}

export function Legend({ className = "" }: { className?: string }) {
  const items: [string, string][] = [
    ["Available", STATUS_COLORS.available],
    ["Booked", STATUS_COLORS.booked],
    ["Selected", STATUS_COLORS.selected],
    ["Unavailable", STATUS_COLORS.blocked],
  ];
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-300 ${className}`}>
      {items.map(([n, c]) => (
        <span key={n} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />
          {n}
        </span>
      ))}
    </div>
  );
}
