import type { Gender } from "@/lib/layout";

const OPTIONS: { id: Gender; label: string; icon: string }[] = [
  { id: "male", label: "Male", icon: "♂" },
  { id: "female", label: "Female", icon: "♀" },
];

/** Two-option passenger gender selector. Nothing is pre-selected: the passenger must choose. */
export function GenderPicker({
  value,
  onChange,
  error,
  id = "gender",
}: {
  value: Gender | "";
  onChange: (g: Gender) => void;
  error?: string;
  id?: string;
}) {
  return (
    <div>
      <span className="label" id={`${id}-label`}>
        Passenger gender
      </span>
      <div role="radiogroup" aria-labelledby={`${id}-label`} className="grid grid-cols-2 gap-2">
        {OPTIONS.map((o) => {
          const on = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.id)}
              className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition active:scale-[0.97] ${
                on
                  ? "border-gold/70 bg-gold/15 text-gold-soft shadow-[0_0_0_1px_rgba(227,185,90,0.35)]"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              <span aria-hidden className="text-lg leading-none">
                {o.icon}
              </span>
              {o.label}
            </button>
          );
        })}
      </div>
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
    </div>
  );
}
