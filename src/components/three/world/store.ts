"use client";

/**
 * Tiny external store that connects the 3D world (which lives inside the R3F render loop) with the React HUD.
 * The render loop only writes to it when a *label* changes (a few times a minute), never per frame.
 */
import { useSyncExternalStore } from "react";
import { detectQuality, type EnvId, type Quality, type QualitySetting } from "./config";
import type { PlaceInfo } from "./route";

export type TodMode = "auto" | "day" | "afternoon" | "sunset" | "evening" | "night";

export const TOD_HOURS: Record<Exclude<TodMode, "auto">, number> = {
  day: 12,
  afternoon: 16,
  sunset: 18.4,
  evening: 19.4,
  night: 23,
};

export interface Notice {
  /** increments for every new notice so the UI can re-trigger its animation */
  n: number;
  kind: "enter" | "bridge" | "restart";
  /** station index (enter) or river index (bridge) */
  i: number;
}

export interface JourneyState {
  place: PlaceInfo;
  jam: number;
  /** bus speed in km/h, rounded to steps of 4 so React only updates on visible changes */
  kmh: number;
  notice: Notice | null;
  qualitySetting: QualitySetting;
  quality: Quality;
  todMode: TodMode;
  env: EnvId;
  period: string;
  clock: string;
}

const LS_KEY = "kuakata.graphics";
let noticeN = 0;
let state: JourneyState = {
  place: { cur: -1, next: 0, progress: 0, road: "N760", bridge: -1, inTown: false },
  jam: 0,
  kmh: 0,
  notice: null,
  qualitySetting: "auto",
  quality: "medium",
  todMode: "auto",
  env: "city",
  period: "Afternoon",
  clock: "15:00",
};
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function set(patch: Partial<JourneyState>) {
  state = { ...state, ...patch };
  emit();
}

/** Reads the saved preference + device capabilities once on the client. */
export function hydrateJourneyStore() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  let saved: QualitySetting = "auto";
  try {
    const s = window.localStorage.getItem(LS_KEY);
    if (s === "low" || s === "medium" || s === "high" || s === "auto") saved = s;
  } catch {
    /* private mode */
  }
  state = { ...state, qualitySetting: saved, quality: saved === "auto" ? detectQuality() : saved };
}

export const journey = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  setQuality(q: QualitySetting) {
    try {
      window.localStorage.setItem(LS_KEY, q);
    } catch {
      /* ignore */
    }
    set({ qualitySetting: q, quality: q === "auto" ? detectQuality() : q });
  },
  setTod(m: TodMode) {
    set({ todMode: m });
  },
  /** Where the bus is on the real route (called ~4x / second; only publishes on a visible change). */
  place(p: PlaceInfo, jam: number, notice: { kind: Notice["kind"]; i: number } | null, speed = 0) {
    const o = state.place;
    const jamBucket = Math.round(jam * 5) / 5;
    const prog = Math.round(p.progress * 400) / 400;
    const kmh = Math.round((speed * 3.6) / 4) * 4;
    if (!notice && o.cur === p.cur && o.road === p.road && o.bridge === p.bridge && o.inTown === p.inTown && state.jam === jamBucket && state.kmh === kmh && Math.round(o.progress * 400) / 400 === prog) return;
    set({ place: { ...p, progress: prog }, jam: jamBucket, kmh, ...(notice ? { notice: { n: ++noticeN, ...notice } } : {}) });
  },
  /** Called from the render loop; only triggers React when something visible actually changed. */
  report(p: { env: EnvId; period: string; clock: string }) {
    if (p.env !== state.env || p.period !== state.period || p.clock !== state.clock) set(p);
  },
};

export function useJourney(): JourneyState {
  return useSyncExternalStore(journey.subscribe, journey.get, journey.get);
}

/** Subscribes to the resolved quality tier only (so the 3D world is not re-rendered by clock / label updates). */
export function useJourneyQuality(): Quality {
  return useSyncExternalStore(
    journey.subscribe,
    () => journey.get().quality,
    () => "medium" as Quality,
  );
}
