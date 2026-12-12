/**
 * Route, environment and quality configuration of the journey world.
 *
 * The route (see route.ts) is the real Satkhira -> Kuakata corridor, compressed into a LOOP-metre scenic loop made of
 * environment segments that are cross-faded with smooth weights (no hard switch anywhere).
 */
import { CH as _CH, LOOP as _LOOP, BLEND as _BLEND, SEG_START, WATER_Y as _WY, BED_Y as _BY, envWeights, wrapLoop, type EnvKey } from "./route";

export type EnvId = EnvKey;
export const ENV_IDS: EnvId[] = ["city", "suburb", "highway", "river", "coast"];
export const ENV_LABEL: Record<EnvId, string> = {
  city: "Town centre",
  suburb: "Suburban Area",
  highway: "Highway",
  river: "River & Bridge",
  coast: "Coastal Road",
};

/** Length (m) of one generated chunk. LOOP / CH must be an integer. */
export const CH = _CH;
export const LOOP = _LOOP;
export const NCH = LOOP / CH;
export const BLEND = _BLEND;
export const ENV_START = SEG_START;
export { envWeights, wrapLoop };

/** Cross-section of the (constant) 2 x 2 lane divided road: x in metres, bus lane centre = 0. */
export const ROAD_X0 = -2.0;
export const ROAD_X1 = 14.8;
export const ROAD_C = 6.4;
export const MED_X0 = 5.6;
export const MED_X1 = 7.2;
export const LANE_X = { bus: 0, pass: 3.6, onc1: 9.2, onc2: 12.8 };

export const WATER_Y = _WY;
export const BED_Y = _BY;

export function dominantEnv(w: number[]): EnvId {
  let b = 0;
  for (let i = 1; i < 5; i++) if (w[i] > w[b]) b = i;
  return ENV_IDS[b];
}

/**
 * Free-road cruising speed of the bus (m/s) = 90 km/h.
 * History: V5 drove a constant 20 m/s; the original per-scene speeds were 11-25 m/s with the expressway at 25 m/s.
 * V6 kept 20 m/s as the *target* but the traffic model then shaved it down even on empty roads, so the bus felt slow.
 * 25 m/s is the original expressway cruise; the traffic model only goes below it when vehicles / queues are actually near.
 */
export const BUS_SPEED = 25;

/* ------------------------------------------------------------------ */
/*  Graphics quality                                                   */
/* ------------------------------------------------------------------ */

export type Quality = "low" | "medium" | "high";
export type QualitySetting = Quality | "auto";

export interface QualityCfg {
  ahead: number;
  behind: number;
  fogFar: number;
  density: number;
  lodChunks: number;
  traffic: number;
  cloudOct: number;
  dprMax: number;
  shadowRes: number;
  envEvery: number;
  rowStep: number;
  waterWaves: number;
}

export const QUALITY: Record<Quality, QualityCfg> = {
  low: { ahead: 6, behind: 1, fogFar: 320, density: 0.55, lodChunks: 2, traffic: 22, cloudOct: 2, dprMax: 1.25, shadowRes: 1024, envEvery: 14, rowStep: 6, waterWaves: 3 },
  medium: { ahead: 7, behind: 2, fogFar: 400, density: 0.8, lodChunks: 3, traffic: 34, cloudOct: 3, dprMax: 1.5, shadowRes: 1024, envEvery: 8, rowStep: 5, waterWaves: 5 },
  high: { ahead: 8, behind: 2, fogFar: 470, density: 1, lodChunks: 4, traffic: 52, cloudOct: 5, dprMax: 1.75, shadowRes: 2048, envEvery: 5, rowStep: 4, waterWaves: 6 },
};

/** Picks a sensible default for the current device (phones/tablets and low-core machines get the lighter tiers). */
export function detectQuality(): Quality {
  if (typeof window === "undefined") return "medium";
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (coarse) return mem <= 4 || cores <= 6 ? "low" : "medium";
  if (mem <= 4 || cores <= 4) return "low";
  if (cores >= 8 && mem >= 8) return "high";
  return "medium";
}
