/**
 * Route, environment and quality configuration of the journey world.
 *
 * The route is a closed loop of LOOP metres made of five environments that are cross-faded with smooth weights
 * (no hard switch anywhere): Modern City -> Suburban -> Modern Highway -> River & Bridge -> Coastal -> (City again).
 */
import { sstep } from "./math";

export type EnvId = "city" | "suburb" | "highway" | "river" | "coast";
export const ENV_IDS: EnvId[] = ["city", "suburb", "highway", "river", "coast"];
export const ENV_LABEL: Record<EnvId, string> = {
  city: "Modern City",
  suburb: "Suburban Area",
  highway: "Modern Highway",
  river: "River & Bridge",
  coast: "Coastal Road",
};

/** Length (m) of one generated chunk. LOOP / CH must be an integer. */
export const CH = 60;
export const LOOP = 4800;
export const NCH = LOOP / CH;
/** Start (m) of each environment along the route and the cross-fade length centred on every boundary. */
export const ENV_START = [0, 700, 1500, 2500, 3700];
export const BLEND = 260;

/** Cross-section of the (constant) 2 x 2 lane divided road: x in metres, bus lane centre = 0. */
export const ROAD_X0 = -2.0;
export const ROAD_X1 = 14.8;
export const ROAD_C = 6.4;
export const MED_X0 = 5.6;
export const MED_X1 = 7.2;
export const LANE_X = { bus: 0, pass: 3.6, onc1: 9.2, onc2: 12.8 };

/** River crossing (journey metres within one loop). */
export const RIVER_C = 3100;
export const RIVER_HW = 230;
export const RIVER_BANK = 90;
export const BRIDGE_A = RIVER_C - RIVER_HW - RIVER_BANK;
export const BRIDGE_B = RIVER_C + RIVER_HW + RIVER_BANK;
export const WATER_Y = -3;
export const BED_Y = -6.6;

export const wrapLoop = (j: number) => ((j % LOOP) + LOOP) % LOOP;

/** Smooth environment weights at journey distance j (sum = 1). */
export function envWeights(j: number, out: number[]): number[] {
  let u = wrapLoop(j);
  if (u > LOOP - BLEND / 2) u -= LOOP;
  const h = BLEND / 2;
  const t0 = sstep(ENV_START[0] - h, ENV_START[0] + h, u);
  const t1 = sstep(ENV_START[1] - h, ENV_START[1] + h, u);
  const t2 = sstep(ENV_START[2] - h, ENV_START[2] + h, u);
  const t3 = sstep(ENV_START[3] - h, ENV_START[3] + h, u);
  const t4 = sstep(ENV_START[4] - h, ENV_START[4] + h, u);
  out[0] = t0 - t1;
  out[1] = t1 - t2;
  out[2] = t2 - t3;
  out[3] = t3 - t4;
  out[4] = t4 + (1 - t0);
  return out;
}

export function dominantEnv(w: number[]): EnvId {
  let b = 0;
  for (let i = 1; i < 5; i++) if (w[i] > w[b]) b = i;
  return ENV_IDS[b];
}

/** Nominal speed of the bus (m/s) — the traffic model is expressed relative to this. */
export const BUS_SPEED = 20;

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
  low: { ahead: 6, behind: 1, fogFar: 320, density: 0.55, lodChunks: 2, traffic: 8, cloudOct: 2, dprMax: 1.25, shadowRes: 1024, envEvery: 14, rowStep: 6, waterWaves: 3 },
  medium: { ahead: 7, behind: 2, fogFar: 400, density: 0.8, lodChunks: 3, traffic: 14, cloudOct: 3, dprMax: 1.5, shadowRes: 1024, envEvery: 8, rowStep: 5, waterWaves: 5 },
  high: { ahead: 8, behind: 2, fogFar: 470, density: 1, lodChunks: 4, traffic: 22, cloudOct: 5, dprMax: 1.75, shadowRes: 2048, envEvery: 5, rowStep: 4, waterWaves: 6 },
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
