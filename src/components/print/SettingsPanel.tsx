"use client";

import type { ReactNode } from "react";
import { DESIGNS, PAPERS, gridOptions, perPageCount, resolveGrid, type DesignId, type PaperId, type PerPage, type PrintConfig } from "@/lib/print/config";
import { SORT_OPTIONS, type SortKey } from "@/lib/print/model";

export type SetCfg = <K extends keyof PrintConfig>(k: K, v: PrintConfig[K]) => void;

export function Card({ title, hint, children, className = "" }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`glass rounded-2xl p-4 sm:p-5 ${className}`}>
      <h3 className="font-display text-lg text-white">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function Num({ label, value, onChange, min, max, step = 1, unit = "mm" }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step?: number; unit?: string }) {
  return (
    <Field label={`${label}${unit ? ` (${unit})` : ""}`}>
      <input className="field" type="number" inputMode="decimal" min={min} max={max} step={step} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.value === "" ? min : Number(e.target.value))} />
    </Field>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#e3b95a]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-semibold text-white">{label}</span>
        {hint && <span className="block text-xs text-slate-400">{hint}</span>}
      </span>
    </label>
  );
}

const PER_PAGE: { id: PerPage; label: string }[] = [
  { id: 1, label: "1 ticket per page" },
  { id: 2, label: "2 tickets per page" },
  { id: 4, label: "4 tickets per page" },
  { id: 6, label: "6 tickets per page" },
  { id: 8, label: "8 tickets per page" },
  { id: "custom", label: "Custom layout" },
];

export function LayoutSettings({ cfg, set }: { cfg: PrintConfig; set: SetCfg }) {
  const n = perPageCount(cfg);
  const g = resolveGrid(cfg);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {PER_PAGE.map((o) => (
          <button key={String(o.id)} type="button" className="chip justify-center !min-h-[44px] !text-[13px]" data-active={cfg.perPage === o.id} aria-pressed={cfg.perPage === o.id} onClick={() => set("perPage", o.id)}>
            {o.label}
          </button>
        ))}
      </div>
      {cfg.perPage === "custom" ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Num label="Rows" unit="" value={cfg.customRows} min={1} max={12} onChange={(v) => set("customRows", v)} />
          <Num label="Columns" unit="" value={cfg.customCols} min={1} max={8} onChange={(v) => set("customCols", v)} />
          <p className="col-span-2 text-xs text-slate-400">
            {cfg.customRows} × {cfg.customCols} = <b className="text-white">{n}</b> tickets per page. The page count is calculated from this grid.
          </p>
        </div>
      ) : (
        n > 1 && (
          <div className="mt-4">
            <Field label="Arrangement on the page">
              <select className="field" value={cfg.grid} onChange={(e) => set("grid", e.target.value)}>
                <option value="auto">Automatic (largest tickets) - currently {g.rows} rows × {g.cols} columns</option>
                {gridOptions(n).map((o) => (
                  <option key={`${o.rows}x${o.cols}`} value={`${o.rows}x${o.cols}`}>
                    {o.rows} row{o.rows > 1 ? "s" : ""} × {o.cols} column{o.cols > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )
      )}
    </div>
  );
}

export function PaperSettings({ cfg, set }: { cfg: PrintConfig; set: SetCfg }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Paper size">
          <select className="field" value={cfg.paper} onChange={(e) => set("paper", e.target.value as PaperId)}>
            {(Object.keys(PAPERS) as (keyof typeof PAPERS)[]).map((k) => (
              <option key={k} value={k}>
                {PAPERS[k].label}
              </option>
            ))}
            <option value="CUSTOM">Custom size…</option>
          </select>
        </Field>
        <Field label="Orientation">
          <div className="grid grid-cols-2 gap-2">
            {(["portrait", "landscape"] as const).map((o) => (
              <button key={o} type="button" className="chip justify-center !min-h-[46px] capitalize" data-active={cfg.orientation === o} aria-pressed={cfg.orientation === o} onClick={() => set("orientation", o)}>
                {o}
              </button>
            ))}
          </div>
        </Field>
      </div>
      {cfg.paper === "CUSTOM" && (
        <div className="grid grid-cols-2 gap-3">
          <Num label="Paper width" value={cfg.customW} min={60} max={600} onChange={(v) => set("customW", v)} />
          <Num label="Paper height" value={cfg.customH} min={60} max={600} onChange={(v) => set("customH", v)} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Num label="Page margin" value={cfg.margin} min={0} max={50} step={0.5} onChange={(v) => set("margin", v)} />
        <Num label="Horizontal gap" value={cfg.gapX} min={0} max={40} step={0.5} onChange={(v) => set("gapX", v)} />
        <Num label="Vertical gap" value={cfg.gapY} min={0} max={40} step={0.5} onChange={(v) => set("gapY", v)} />
        <Num label="Ticket padding" value={cfg.padding} min={0} max={30} step={0.5} onChange={(v) => set("padding", v)} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Toggle label="Show cut lines" hint="Dashed lines between tickets" checked={cfg.cutLines} onChange={(b) => set("cutLines", b)} />
        <Toggle label="Border around each ticket" hint="A thin outline on the artwork edge" checked={cfg.border} onChange={(b) => set("border", b)} />
        <Toggle label="Print background graphics (colour)" hint="Turn off for a grayscale, ink-saving copy" checked={cfg.colour} onChange={(b) => set("colour", b)} />
        <Toggle label="Never enlarge beyond natural size" hint="Off = fit-to-page: tickets are scaled up proportionally to fill their slot" checked={cfg.scaling === "shrink"} onChange={(b) => set("scaling", b ? "shrink" : "fit")} />
      </div>
      <p className="text-xs text-slate-400">Tickets are always scaled proportionally inside their slot - never stretched or cropped.</p>
    </div>
  );
}

export function DesignSettings({ cfg, set }: { cfg: PrintConfig; set: SetCfg }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {(Object.keys(DESIGNS) as DesignId[]).map((d) => (
        <button key={d} type="button" onClick={() => set("design", d)} aria-pressed={cfg.design === d} className={`rounded-2xl border p-4 text-left transition ${cfg.design === d ? "border-gold/70 bg-gold/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"}`}>
          <span className="flex items-center gap-2 text-sm font-semibold text-white">
            <span className={`grid h-4 w-4 place-items-center rounded-full border ${cfg.design === d ? "border-gold" : "border-slate-500"}`}>{cfg.design === d && <span className="h-2 w-2 rounded-full bg-gold" />}</span>
            {DESIGNS[d].label}
          </span>
          <span className="mt-1.5 block text-xs text-slate-400">{DESIGNS[d].hint}</span>
        </button>
      ))}
    </div>
  );
}

export function SortSettings({ cfg, set }: { cfg: PrintConfig; set: SetCfg }) {
  return (
    <Field label="Print order">
      <select className="field" value={cfg.sort} onChange={(e) => set("sort", e.target.value as SortKey)}>
        {SORT_OPTIONS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Compact controls shown above the preview so that a change is visible immediately without leaving the preview. */
export function QuickSettings({ cfg, set }: { cfg: PrintConfig; set: SetCfg }) {
  const sel = "field !min-h-[40px] !py-1.5 !text-sm";
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <select aria-label="Tickets per page" className={sel} value={String(cfg.perPage)} onChange={(e) => set("perPage", e.target.value === "custom" ? "custom" : (Number(e.target.value) as PerPage))}>
        {PER_PAGE.map((o) => (
          <option key={String(o.id)} value={String(o.id)}>
            {o.label}
          </option>
        ))}
      </select>
      <select aria-label="Paper size" className={sel} value={cfg.paper} onChange={(e) => set("paper", e.target.value as PaperId)}>
        {(Object.keys(PAPERS) as (keyof typeof PAPERS)[]).map((k) => (
          <option key={k} value={k}>
            {k === "LETTER" ? "Letter" : k}
          </option>
        ))}
        <option value="CUSTOM">Custom</option>
      </select>
      <select aria-label="Orientation" className={sel} value={cfg.orientation} onChange={(e) => set("orientation", e.target.value as PrintConfig["orientation"])}>
        <option value="portrait">Portrait</option>
        <option value="landscape">Landscape</option>
      </select>
      <select aria-label="Ticket design" className={sel} value={cfg.design} onChange={(e) => set("design", e.target.value as DesignId)}>
        <option value="luxury">Original Luxury</option>
        <option value="compact">Compact</option>
      </select>
      <select aria-label="Print order" className={sel} value={cfg.sort} onChange={(e) => set("sort", e.target.value as SortKey)}>
        {SORT_OPTIONS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label.split(":")[0].split(" (")[0]}
          </option>
        ))}
      </select>
      <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-slate-200">
        <input type="checkbox" className="h-4 w-4 accent-[#e3b95a]" checked={cfg.cutLines} onChange={(e) => set("cutLines", e.target.checked)} /> Cut lines
      </label>
    </div>
  );
}
