"use client";

import { PAPER_MM, type ContentMode, type Orientation, type PaperId, type PdfOptions } from "@/lib/seatplan/model";

const TOGGLES: [keyof PdfOptions, string][] = [
  ["showCategory", "Show passenger category"],
  ["showGender", "Show gender"],
  ["showDate", "Show generated date"],
  ["showVersion", "Show version number"],
  ["showSignatures", "Show signature fields"],
  ["showUnallocated", "Show unallocated seats"],
  ["showTicketSeat", "Show seat printed on ticket (extra column)"],
];

const CONTENT: [ContentMode, string][] = [
  ["both", "Visual layout + passenger list"],
  ["layout", "Visual seat layout only"],
  ["list", "Passenger list only"],
];

/** Paper / orientation / content / optional-field controls. Used by the settings panel and by the preview. */
export function OptionsForm({ value, onChange }: { value: PdfOptions; onChange: (v: PdfOptions) => void }) {
  const set = <K extends keyof PdfOptions>(k: K, v: PdfOptions[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label className="label" htmlFor="sp-paper">
          Paper size
        </label>
        <select id="sp-paper" className="field" value={value.paper} onChange={(e) => set("paper", e.target.value as PaperId)}>
          {(Object.keys(PAPER_MM) as PaperId[]).map((p) => (
            <option key={p} value={p}>
              {PAPER_MM[p].label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="sp-orient">
          Orientation
        </label>
        <select id="sp-orient" className="field" value={value.orientation} onChange={(e) => set("orientation", e.target.value as Orientation)}>
          <option value="portrait">Portrait</option>
          <option value="landscape">Landscape</option>
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="sp-content">
          Document content
        </label>
        <select id="sp-content" className="field" value={value.content} onChange={(e) => set("content", e.target.value as ContentMode)}>
          {CONTENT.map(([id, l]) => (
            <option key={id} value={id}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="label">Optional fields</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {TOGGLES.map(([k, l]) => (
            <label key={k} className="flex min-h-[40px] cursor-pointer items-center gap-3 rounded-xl px-2 text-sm text-slate-200 hover:bg-white/5">
              <input type="checkbox" className="h-5 w-5 accent-[#e3b95a]" checked={value[k] as boolean} onChange={(e) => set(k, e.target.checked as never)} />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
