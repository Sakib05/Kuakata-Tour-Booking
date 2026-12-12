/**
 * Application-level simulation state.
 *
 * WHY THIS FILE EXISTS
 * Previously the bus' `Motion` (route offset, speed, ...) lived in a `useRef` inside <BusScene>, and the traffic / time of
 * day lived inside the `WorldRuntime` that is created by the <Canvas>. Both therefore died whenever the page that owned the
 * canvas unmounted, so Home -> Book -> Home (or any other navigation) re-created the simulation and the bus restarted at
 * the beginning of the route.
 *
 * Now ALL simulation state lives here, in a module-level singleton that outlives every page and every canvas:
 *   - `motion`   the bus (offset along the route, speed, lateral position, own-motion phase, ...)
 *   - `traffic`  every simulated vehicle + the bus' overtaking / horn state + the random number generator
 *   - `world`    time of day, world clock and the place-notification trackers
 * Canvases / world runtimes are only *views*: they attach to this state when they mount and keep writing into the very same
 * objects, so there is exactly one source of truth and nothing is ever re-initialised on mount. While no canvas is mounted the
 * simulation is simply paused, and it resumes from the exact same state.
 *
 * The state is also mirrored into sessionStorage (throttled, plus on pagehide / tab hide) so an accidental refresh resumes the
 * journey instead of restarting it. It is only ever *read* once, when the singleton is first created.
 */
import * as THREE from "three";
import { createMotion, type Motion } from "./types";
import type { Veh } from "./traffic";

export interface TrafficSimState {
  /** false until the first TrafficSystem has populated the road */
  initialized: boolean;
  veh: Veh[];
  /** the player's bus as a vehicle in the traffic model */
  busV: Veh | null;
  lat: number;
  yaw: number;
  latTarget: number;
  latFrom: number;
  latT: number;
  busCd: number;
  busHornCd: number;
  busHornEval: number;
  nextId: number;
  spawnT: number[];
  spawnR: number[];
  hornGlobalCd: number;
  /** traffic clock (drives the stop-and-go waves) */
  time: number;
  lastOffset: number;
  /** PRNG state (mulberry32) */
  rng: number;
}

export interface WorldSimState {
  /** hour of day (null = not started yet, the world picks its default) */
  hour: number | null;
  /** world animation clock (water, clouds) */
  time: number;
  /** place-notification trackers, kept so a returning visitor is not re-greeted with "Now entering ..." */
  lastCur: number;
  lastBridge: number;
  lastU: number;
}

export interface Simulation {
  motion: Motion;
  traffic: TrafficSimState;
  world: WorldSimState;
}

export const createTrafficState = (): TrafficSimState => ({
  initialized: false,
  veh: [],
  busV: null,
  lat: 0,
  yaw: 0,
  latTarget: 0,
  latFrom: 0,
  latT: 1,
  busCd: 4,
  busHornCd: 8,
  busHornEval: 1,
  nextId: 1,
  spawnT: [0, 0, 0, 0],
  spawnR: [0.5, 0.5, 0.5, 0.5],
  hornGlobalCd: 3,
  time: 0,
  lastOffset: Number.NaN,
  rng: 4242,
});

const createWorldState = (): WorldSimState => ({ hour: null, time: 0, lastCur: -2, lastBridge: -1, lastU: -1 });

/** mulberry32 whose state lives in the (persistable) traffic state instead of a closure. */
export function nextRandom(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* ------------------------------------------------------------------ */
/*  Singleton                                                          */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = "kuakata.simulation.v1";
const SAVE_EVERY = 1.0;

let sim: Simulation | null = null;
let sinceSave = 0;
let listening = false;

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

interface StoredVeh extends Omit<Veh, "color"> {
  color: [number, number, number];
}

const packVeh = (v: Veh): StoredVeh => ({ ...v, color: [v.color.r, v.color.g, v.color.b] });
const unpackVeh = (v: StoredVeh): Veh => ({ ...v, color: new THREE.Color().setRGB(v.color[0], v.color[1], v.color[2], THREE.LinearSRGBColorSpace) });

function serialize(s: Simulation): string {
  const t = s.traffic;
  return JSON.stringify({
    v: 1,
    motion: s.motion,
    world: s.world,
    traffic: { ...t, lastOffset: Number.isFinite(t.lastOffset) ? t.lastOffset : null, veh: t.veh.map(packVeh), busV: t.busV ? packVeh(t.busV) : null },
  });
}

function restore(raw: string): Simulation | null {
  const d = JSON.parse(raw);
  if (!d || d.v !== 1 || !d.motion || !d.traffic || !d.world) return null;
  const base = createMotion(0);
  const motion: Motion = { ...base };
  for (const k of Object.keys(base) as (keyof Motion)[]) {
    const val = d.motion[k];
    if (typeof base[k] === "boolean") (motion[k] as boolean) = typeof val === "boolean" ? val : (base[k] as boolean);
    else (motion[k] as number) = num(val, base[k] as number);
  }
  const tb = createTrafficState();
  const td = d.traffic;
  const traffic: TrafficSimState = {
    ...tb,
    initialized: td.initialized === true,
    veh: Array.isArray(td.veh) ? (td.veh as StoredVeh[]).map(unpackVeh) : [],
    busV: td.busV ? unpackVeh(td.busV as StoredVeh) : null,
    lat: num(td.lat, 0),
    yaw: num(td.yaw, 0),
    latTarget: num(td.latTarget, 0),
    latFrom: num(td.latFrom, 0),
    latT: num(td.latT, 1),
    busCd: num(td.busCd, 4),
    busHornCd: num(td.busHornCd, 8),
    busHornEval: num(td.busHornEval, 1),
    nextId: num(td.nextId, 1),
    spawnT: Array.isArray(td.spawnT) && td.spawnT.length === 4 ? td.spawnT.map((x: unknown) => num(x, 0)) : tb.spawnT,
    spawnR: Array.isArray(td.spawnR) && td.spawnR.length === 4 ? td.spawnR.map((x: unknown) => num(x, 0.5)) : tb.spawnR,
    hornGlobalCd: num(td.hornGlobalCd, 3),
    time: num(td.time, 0),
    lastOffset: td.lastOffset === null ? Number.NaN : num(td.lastOffset, Number.NaN),
    rng: num(td.rng, 4242),
  };
  const wd = d.world;
  const world: WorldSimState = {
    hour: wd.hour === null ? null : num(wd.hour, 15.3),
    time: num(wd.time, 0),
    lastCur: num(wd.lastCur, -2),
    lastBridge: num(wd.lastBridge, -1),
    lastU: num(wd.lastU, -1),
  };
  // an inconsistent snapshot (traffic claims to be initialised but has no bus vehicle) is discarded rather than half-used
  if (traffic.initialized && !traffic.busV) return null;
  return { motion, traffic, world };
}

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  const flush = () => persistSimulation();
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

/** The one and only simulation. Created lazily (client only); restored from sessionStorage if a previous page load left one. */
export function getSimulation(): Simulation {
  if (sim) return sim;
  let restored: Simulation | null = null;
  if (typeof window !== "undefined") {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) restored = restore(raw);
    } catch {
      /* corrupt / unavailable storage: start fresh */
    }
    listen();
  }
  sim = restored ?? { motion: createMotion(0), traffic: createTrafficState(), world: createWorldState() };
  // read-only QA handle (like __KT_JUMP / __KT_DEBUG): lets the automated navigation tests compare the exact bus state
  if (typeof window !== "undefined") (window as unknown as { __KT_SIM?: Simulation }).__KT_SIM = sim;
  return sim;
}

/** Writes the current state to sessionStorage right now. */
export function persistSimulation() {
  if (!sim || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, serialize(sim));
  } catch {
    /* quota / private mode: persistence is best effort */
  }
}

/** Called every frame by the active world; saves at most once per second. */
export function tickSimulationPersistence(dt: number) {
  sinceSave += dt;
  if (sinceSave >= SAVE_EVERY) {
    sinceSave = 0;
    persistSimulation();
  }
}

/** Explicit restart (never called by navigation). Mutates in place so any attached view keeps pointing at the same objects. */
export function resetSimulation() {
  const s = getSimulation();
  Object.assign(s.motion, createMotion(0));
  Object.assign(s.traffic, createTrafficState());
  Object.assign(s.world, createWorldState());
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
