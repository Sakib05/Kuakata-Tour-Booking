export function Loader({ label = "Preparing your coach…", fading = false }: { label?: string; fading?: boolean }) {
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-30 grid place-items-center bg-ink transition-opacity duration-700 ${fading ? "opacity-0" : "opacity-100"}`}
      aria-live="polite"
    >
      <div className="text-center">
        <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-gold/40 bg-gold/10">
          <svg viewBox="0 0 48 48" className="h-8 w-8 text-gold" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="6" y="9" width="36" height="26" rx="6" />
            <path d="M6 24h36M14 9v15M24 9v15M34 9v15" />
            <circle cx="15" cy="38" r="3.5" />
            <circle cx="33" cy="38" r="3.5" />
          </svg>
        </div>
        <p className="font-display text-xl tracking-[0.18em] text-white">KUAKATA TOUR 2026</p>
        <p className="mt-1 text-[11px] uppercase tracking-[0.3em] text-slate-400">Accounting Department</p>
        <div className="mx-auto mt-6 h-[3px] w-44 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/3 rounded-full bg-gold" style={{ animation: "sweep 1.3s ease-in-out infinite" }} />
        </div>
        <p className="pulse-soft mt-4 text-xs text-slate-400">{label}</p>
      </div>
    </div>
  );
}
