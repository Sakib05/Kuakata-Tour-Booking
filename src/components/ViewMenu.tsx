"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Camera, Check, ChevronDown, type LucideIcon } from "lucide-react";

export interface ViewOption<T extends string = string> {
  id: T;
  label: string;
  icon?: LucideIcon;
}

export interface ViewToggle {
  id: string;
  label: string;
  icon?: LucideIcon;
  checked: boolean;
  onToggle: () => void;
}

/**
 * One compact "Camera View" button that opens a small popover with every camera angle.
 * Picking an angle (or toggling an extra) closes the menu again. The 3D scene keeps running
 * underneath — this component only reports the choice, it never touches the animation.
 */
export function ViewMenu<T extends string>({
  options,
  active,
  onSelect,
  toggles,
  placement = "down",
  align,
  compact = false,
  title = "Camera View",
  className = "",
}: {
  options: ViewOption<T>[];
  active: T;
  onSelect: (id: T) => void;
  toggles?: ViewToggle[];
  placement?: "down" | "up";
  /** which edge of the button the menu is anchored to (default: right for "up", left for "down") */
  align?: "left" | "right";
  /** icon-only button (used inside tight toolbars) */
  compact?: boolean;
  title?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const current = options.find((o) => o.id === active);

  return (
    <div ref={root} className={`relative inline-block ${className}`}>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${title}${current ? `: ${current.label}` : ""}`}
        className="glass inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold text-white transition hover:bg-white/10 active:scale-[0.97] sm:px-4"
      >
        <Camera className="h-[18px] w-[18px]" aria-hidden />
        {!compact && <span className="hidden sm:inline">{title}</span>}
        {!compact && current && <span className="hidden max-w-[8rem] truncate text-xs font-medium text-gold-soft md:inline">{current.label}</span>}
        <ChevronDown aria-hidden className={`${compact ? "!hidden" : "hidden"} h-3.5 w-3.5 text-slate-400 transition-transform sm:block ${open ? (placement === "up" ? "" : "rotate-180") : placement === "up" ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={title}
          className={`sheet-in absolute ${(align ?? (placement === "up" ? "right" : "left")) === "right" ? "right-0" : "left-0"} z-40 w-[min(78vw,15rem)] overflow-hidden rounded-2xl border border-white/15 bg-[rgba(10,16,32,0.97)] p-1.5 shadow-2xl ${placement === "up" ? "bottom-full mb-2" : "top-full mt-2"}`}
        >
          {options.map((o) => {
            const on = o.id === active;
            return (
              <button
                key={o.id}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => {
                  onSelect(o.id);
                  close();
                }}
                className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition ${on ? "bg-gold/15 text-gold-soft" : "text-slate-200 hover:bg-white/10"}`}
              >
                {o.icon && <o.icon className="h-4 w-4 shrink-0 opacity-80" aria-hidden />}
                <span className="flex-1">{o.label}</span>
                {on && <Check className="h-4 w-4 text-gold" aria-hidden />}
              </button>
            );
          })}
          {toggles && toggles.length > 0 && (
            <>
              <div className="mx-2 my-1 h-px bg-white/10" />
              {toggles.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={t.checked}
                  onClick={() => {
                    t.onToggle();
                    close();
                  }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-slate-200 transition hover:bg-white/10"
                >
                  {t.icon && <t.icon className="h-4 w-4 shrink-0 opacity-80" aria-hidden />}
                  <span className="flex-1">{t.label}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
