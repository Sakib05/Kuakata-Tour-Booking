/**
 * The REAL route of the journey: Satkhira -> Khulna -> Bagerhat -> Pirojpur -> Jhalokathi -> Barishal -> Patuakhali ->
 * Kalapara -> Kuakata (Bangladesh).
 *
 * Sources used to fix the sequence (see ROUTE_NOTES.md):
 *  - Seven Star Paribahan route history: Benapole, Jessore, Khulna, Bagerhat, Pirojpur, Jhalokathi, Barishal -> Kuakata.
 *  - RHD national highways: N760 Khulna-Satkhira (via Chuknagar), N807 Barishal-Jhalokathi-Pirojpur-Bagerhat-Khulna,
 *    N8 Barishal-Patuakhali (Payra / Lebukhali bridge, Kirtankhola bridge).
 *  - Patuakhali district portal: Patuakhali - Kalapara - Kuakata.
 *
 * The 3D world is a *compressed, scenic* representation of that corridor: place order, road names and bridges are real,
 * but no distances or travel times are claimed anywhere in the UI.
 *
 * This file also owns the road GEOMETRY: a smooth horizontal curvature profile (gentle left / right bends),
 * a vertical profile (rolling terrain, bridge approaches) and the per-frame "bend table" that maps the straight
 * road-space the world is generated in (x = lateral, z = -distance) onto the curved road, in the bus' frame.
 */
import { clamp, mulberry32, sstep, vnoise } from "./math";

export type EnvKey = "city" | "suburb" | "highway" | "river" | "coast";

/* ------------------------------------------------------------------ */
/*  Environment segments (one loop)                                    */
/* ------------------------------------------------------------------ */

export const CH = 60;
export const LOOP = 12000;
export const BLEND = 260;

const SEG: [EnvKey, number][] = [
  ["city", 520], // Satkhira town
  ["suburb", 460], // Satkhira outskirts
  ["highway", 800], // N760
  ["suburb", 400], // Chuknagar (Dumuria)
  ["highway", 540], // N760
  ["city", 860], // Khulna
  ["river", 760], // Rupsha river bridge
  ["suburb", 640], // Bagerhat
  ["highway", 700], // N807
  ["suburb", 440], // Pirojpur
  ["highway", 420], // N807
  ["suburb", 440], // Jhalokathi
  ["highway", 400], // N807
  ["city", 640], // Barishal
  ["river", 760], // Kirtankhola river bridge
  ["highway", 400], // N8
  ["river", 800], // Payra (Lebukhali) bridge
  ["suburb", 520], // Patuakhali
  ["highway", 380], // Patuakhali -> Kalapara
  ["suburb", 380], // Kalapara
  ["coast", 0], // Kuakata (rest of the loop)
];
{
  let sum = 0;
  for (let i = 0; i < SEG.length - 1; i++) sum += SEG[i][1];
  SEG[SEG.length - 1][1] = LOOP - sum;
}
export const SEG_ENV: EnvKey[] = SEG.map((s) => s[0]);
export const SEG_START: number[] = [];
{
  let a = 0;
  for (const s of SEG) {
    SEG_START.push(a);
    a += s[1];
  }
}
export const COAST_START = SEG_START[SEG_START.length - 1];
const ENV_ORDER: EnvKey[] = ["city", "suburb", "highway", "river", "coast"];

export const wrapLoop = (j: number) => ((j % LOOP) + LOOP) % LOOP;

/** Smooth environment weights at journey distance j (sum = 1). Index order: city, suburb, highway, river, coast. */
export function envWeights(j: number, out: number[]): number[] {
  let u = wrapLoop(j);
  const h = BLEND / 2;
  if (u > LOOP - h) u -= LOOP;
  out[0] = out[1] = out[2] = out[3] = out[4] = 0;
  const n = SEG.length;
  let tPrev = sstep(SEG_START[0] - h, SEG_START[0] + h, u);
  const t0 = tPrev;
  for (let i = 0; i < n; i++) {
    const tNext = i + 1 < n ? sstep(SEG_START[i + 1] - h, SEG_START[i + 1] + h, u) : 0;
    let w = tPrev - tNext;
    if (i === n - 1) w += 1 - t0;
    out[ENV_ORDER.indexOf(SEG_ENV[i])] += w;
    tPrev = tNext;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Rivers & bridges (real crossings on the route)                     */
/* ------------------------------------------------------------------ */

export interface River {
  c: number;
  hw: number;
  bank: number;
  en: string;
  bn: string;
  bridgeEn: string;
  bridgeBn: string;
  pylon: boolean;
  /** extra deck lift (m) of the approaches, so the road visibly climbs onto the bridge */
  lift: number;
}
const segMid = (i: number) => SEG_START[i] + SEG[i][1] / 2;
export const RIVERS: River[] = [
  { c: segMid(6), hw: 150, bank: 70, en: "Rupsha River", bn: "রূপসা নদী", bridgeEn: "Rupsha Bridge", bridgeBn: "রূপসা সেতু", pylon: false, lift: 3.2 },
  { c: segMid(14), hw: 150, bank: 70, en: "Kirtankhola River", bn: "কীর্তনখোলা নদী", bridgeEn: "Kirtankhola Bridge", bridgeBn: "কীর্তনখোলা সেতু", pylon: false, lift: 3.2 },
  { c: segMid(16), hw: 200, bank: 70, en: "Payra River", bn: "পায়রা নদী", bridgeEn: "Payra (Lebukhali) Bridge", bridgeBn: "পায়রা (লেবুখালী) সেতু", pylon: true, lift: 5.5 },
];
export const bridgeA = (r: River) => r.c - r.hw - r.bank;
export const bridgeB = (r: River) => r.c + r.hw + r.bank;
export const WATER_Y = -3;
export const BED_Y = -6.6;

export function riverFactor(u: number) {
  let f = 0;
  for (const r of RIVERS) f = Math.max(f, sstep(r.hw + r.bank, r.hw, Math.abs(u - r.c)));
  return f;
}
export function onBridgeU(u: number, m = 4) {
  for (const r of RIVERS) if (u > bridgeA(r) - m && u < bridgeB(r) + m) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/*  Places                                                             */
/* ------------------------------------------------------------------ */

export interface Station {
  id: string;
  en: string;
  bn: string;
  /** district headquarters get "WELCOME TO", other places "NOW ENTERING" */
  district: boolean;
  sub: string;
  /** centre of the built-up area (loop metres) */
  c: number;
  /** where the entry sign / notification fires */
  enter: number;
  /** congestion: half width of the busy area and its peak intensity 0..1 */
  jamHw: number;
  jam: number;
}

export const STATIONS: Station[] = [
  { id: "satkhira", en: "Satkhira", bn: "সাতক্ষীরা", district: true, sub: "Satkhira District", c: 280, enter: 60, jamHw: 170, jam: 0.75 },
  { id: "chuknagar", en: "Chuknagar", bn: "চুকনগর", district: false, sub: "Dumuria, Khulna", c: SEG_START[3] + 200, enter: SEG_START[3] - 20, jamHw: 120, jam: 0.6 },
  { id: "khulna", en: "Khulna", bn: "খুলনা", district: true, sub: "Khulna Division", c: SEG_START[5] + 430, enter: SEG_START[5] + 40, jamHw: 340, jam: 1 },
  { id: "bagerhat", en: "Bagerhat", bn: "বাগেরহাট", district: true, sub: "Bagerhat District", c: SEG_START[7] + 320, enter: SEG_START[7] + 40, jamHw: 200, jam: 0.85 },
  { id: "pirojpur", en: "Pirojpur", bn: "পিরোজপুর", district: true, sub: "Pirojpur District", c: SEG_START[9] + 220, enter: SEG_START[9] + 20, jamHw: 150, jam: 0.7 },
  { id: "jhalokathi", en: "Jhalokathi", bn: "ঝালকাঠি", district: true, sub: "Jhalokathi District", c: SEG_START[11] + 220, enter: SEG_START[11] + 20, jamHw: 150, jam: 0.65 },
  { id: "barishal", en: "Barishal", bn: "বরিশাল", district: true, sub: "Barishal Division", c: SEG_START[13] + 320, enter: SEG_START[13] + 30, jamHw: 260, jam: 1 },
  { id: "patuakhali", en: "Patuakhali", bn: "পটুয়াখালী", district: true, sub: "Patuakhali District", c: SEG_START[17] + 260, enter: SEG_START[17] + 20, jamHw: 170, jam: 0.75 },
  { id: "kalapara", en: "Kalapara", bn: "কলাপাড়া", district: false, sub: "Patuakhali District", c: SEG_START[19] + 190, enter: SEG_START[19] + 10, jamHw: 130, jam: 0.6 },
  { id: "kuakata", en: "Kuakata", bn: "কুয়াকাটা", district: true, sub: "Sea beach · Patuakhali District", c: SEG_START[20] + 440, enter: SEG_START[20] + 60, jamHw: 170, jam: 0.5 },
];

/** Extra (non-town) congestion zones: bridge approaches where queues are plausible. */
interface JamZone {
  c: number;
  hw: number;
  jam: number;
}
const BRIDGE_JAMS: JamZone[] = RIVERS.map((r, i) => ({ c: bridgeA(r) - 50, hw: 70, jam: i === 2 ? 0.35 : 0.5 }));

/** National-highway tag shown on direction signs (RHD designations, verified). */
export function roadTag(u: number): string {
  const kh = STATIONS[2].c;
  const br = STATIONS[6].c;
  const pt = STATIONS[7].c;
  if (u < kh) return "N760";
  if (u < br + 20) return "N807";
  if (u < pt) return "N8";
  return "";
}

/** Fixed footbridges / overpasses (loop metres) near the towns / on the highways. */
export const FOOT_U = [140, 400, SEG_START[3] + 150, STATIONS[2].c - 140, STATIONS[2].c + 160, STATIONS[3].c, STATIONS[4].c, STATIONS[5].c, STATIONS[6].c - 120, STATIONS[7].c];
export const OVER_U = [SEG_START[2] + 420, SEG_START[4] + 300, SEG_START[8] + 350, SEG_START[12] + 200, SEG_START[18] + 190];

/* ------------------------------------------------------------------ */
/*  Traffic zones                                                      */
/* ------------------------------------------------------------------ */

const _w = [0, 0, 0, 0, 0];
const BASE_DENS = [0.5, 0.36, 0.2, 0.2, 0.24];
const _pe = (u: number) => {
  envWeights(u, _w);
  let d = 0;
  for (let i = 0; i < 5; i++) d += BASE_DENS[i] * _w[i];
  return d;
};

export interface TrafficZone {
  /** 0..1 how many vehicles are around */
  density: number;
  /** 0..1 congestion (slow / stop-and-go) */
  jam: number;
}
const _tz: TrafficZone = { density: 0, jam: 0 };
export function trafficAt(u: number): TrafficZone {
  u = wrapLoop(u);
  let jam = 0;
  for (const s of STATIONS) jam = Math.max(jam, s.jam * sstep(s.jamHw * 1.9, s.jamHw * 0.8, Math.abs(u - s.c)));
  for (const z of BRIDGE_JAMS) jam = Math.max(jam, z.jam * sstep(z.hw * 1.8, z.hw * 0.7, Math.abs(u - z.c)));
  _tz.jam = jam;
  _tz.density = clamp(_pe(u) + jam * 0.75, 0.08, 1);
  return _tz;
}

/* ------------------------------------------------------------------ */
/*  Road geometry tables                                               */
/* ------------------------------------------------------------------ */

const STEP = 4;
const N = LOOP / STEP;
const kappa = new Float32Array(N + 1);
const psiTab = new Float32Array(N + 1);
const hTab = new Float32Array(N + 1);
let psiTotal = 0;

function bridgeMask(u: number, ramp: number) {
  let m = 1;
  for (const r of RIVERS) m = Math.min(m, sstep(0, ramp, Math.abs(u - r.c) - (r.hw + r.bank)));
  return m;
}

(function buildGeometry() {
  const rnd = mulberry32(20260517);
  let s = 150;
  let sign = 1;
  const w = [0, 0, 0, 0, 0];
  while (s < LOOP - 400) {
    const len = 260 + rnd() * 380;
    if (rnd() < 0.72) sign = -sign;
    envWeights(s + len / 2, w);
    const scale = 0.35 * w[0] + 0.7 * w[1] + 1.0 * w[2] + 0.5 * w[3] + 0.9 * w[4];
    const radius = 480 + rnd() * 620; // 480 .. 1100 m: gentle highway bends
    const mag = (sign * scale) / radius;
    for (let i = Math.floor(s / STEP); i < Math.min(N, Math.ceil((s + len) / STEP)); i++) {
      const t = (i * STEP - s) / len;
      if (t < 0 || t > 1) continue;
      kappa[i] += mag * (0.5 - 0.5 * Math.cos(2 * Math.PI * t));
    }
    s += len + 120 + rnd() * 420;
  }
  let acc = 0;
  for (let i = 0; i < N; i++) {
    kappa[i] *= bridgeMask(i * STEP, 140); // bridges and their immediate approaches are straight
    psiTab[i] = acc;
    acc += kappa[i] * STEP;
  }
  psiTab[N] = acc;
  kappa[N] = kappa[0];
  psiTotal = acc;

  // vertical profile: gentle rolling terrain + approach ramps that carry the road up onto each bridge deck
  for (let i = 0; i <= N; i++) {
    const u = i * STEP;
    envWeights(u, w);
    const sc = 0.35 * w[0] + 0.7 * w[1] + 1.0 * w[2] + 0.2 * w[3] + 0.6 * w[4];
    let h = (vnoise(0.37, u / 300, LOOP / 300) - 0.5) * 2 * 2.4 * sc * bridgeMask(u, 220);
    for (const r of RIVERS) {
      const A = bridgeA(r);
      const B = bridgeB(r);
      h += r.lift * (sstep(A - 340, A - 30, u) - sstep(B + 30, B + 340, u));
    }
    hTab[i] = h;
  }
  hTab[N] = hTab[0];
})();

const tab = (t: Float32Array, s: number) => {
  const x = wrapLoop(s) / STEP;
  const i = Math.floor(x);
  const f = x - i;
  return t[i] + (t[Math.min(N, i + 1)] - t[i]) * f;
};
/** Absolute heading (radians, + = turning right) at route distance s, continuous across loop wraps. */
export const headingAt = (s: number) => tab(psiTab, s) + Math.floor(s / LOOP) * psiTotal;
export const curvatureAt = (s: number) => tab(kappa, s);
export const elevationAt = (s: number) => tab(hTab, s);

/* ------------------------------------------------------------------ */
/*  Bend table: straight road-space -> curved road in the bus frame    */
/* ------------------------------------------------------------------ */

export const BEND_N = 72;
export const BEND_D0 = -176;
export const BEND_DS = 16;
export const BEND_I0 = 11;

export interface BendState {
  /** vec4 per node: x = centre-line x, y = height, z = centre-line z, w = heading */
  table: Float32Array;
  /** lateral position of the bus on the carriageway (m, lane centre of the bus lane = 0) */
  lat: number;
  yaw: number;
  s0: number;
}
export const createBend = (): BendState => ({ table: new Float32Array(BEND_N * 4), lat: 0, yaw: 0, s0: 0 });

export function fillBend(b: BendState, s0: number, lat: number, yaw: number) {
  b.s0 = s0;
  b.lat = lat;
  b.yaw = yaw;
  const T = b.table;
  const psi0 = headingAt(s0);
  const h0 = elevationAt(s0);
  const hp = (elevationAt(s0 + 3) - elevationAt(s0 - 3)) / 6;
  const SUB = 4;
  const per = BEND_DS / SUB;
  let px = 0;
  let pz = 0;
  const put = (i: number, x: number, z: number) => {
    const d = BEND_D0 + i * BEND_DS;
    T[i * 4] = x;
    T[i * 4 + 1] = elevationAt(s0 + d) - h0 - hp * d;
    T[i * 4 + 2] = z;
    T[i * 4 + 3] = headingAt(s0 + d) - psi0 - yaw;
  };
  put(BEND_I0, 0, 0);
  for (let i = BEND_I0 + 1; i < BEND_N; i++) {
    for (let k = 0; k < per; k++) {
      const d = BEND_D0 + (i - 1) * BEND_DS + (k + 0.5) * SUB;
      const phi = headingAt(s0 + d) - psi0 - yaw;
      px += Math.sin(phi) * SUB;
      pz -= Math.cos(phi) * SUB;
    }
    put(i, px, pz);
  }
  px = 0;
  pz = 0;
  for (let i = BEND_I0 - 1; i >= 0; i--) {
    for (let k = 0; k < per; k++) {
      const d = BEND_D0 + (i + 1) * BEND_DS - (k + 0.5) * SUB;
      const phi = headingAt(s0 + d) - psi0 - yaw;
      px -= Math.sin(phi) * SUB;
      pz += Math.cos(phi) * SUB;
    }
    put(i, px, pz);
  }
}

/** CPU twin of the vertex-shader bend (used by traffic audio, signs ...). `out` = [x, y, z] world position. */
export function bendPoint(b: BendState, x: number, y: number, d: number, out: number[]) {
  const T = b.table;
  let f = (d - BEND_D0) / BEND_DS;
  const fc = clamp(f, 0, BEND_N - 1.001);
  const i = Math.floor(fc);
  const t = fc - i;
  const a = i * 4;
  const c = a + 4;
  let cx = T[a] + (T[c] - T[a]) * t;
  const cy = T[a + 1] + (T[c + 1] - T[a + 1]) * t;
  let cz = T[a + 2] + (T[c + 2] - T[a + 2]) * t;
  const phi = T[a + 3] + (T[c + 3] - T[a + 3]) * t;
  f = (f - fc) * BEND_DS;
  cx += Math.sin(phi) * f;
  cz -= Math.cos(phi) * f;
  const lx = x - b.lat;
  out[0] = cx + lx * Math.cos(phi);
  out[1] = y + cy;
  out[2] = cz + lx * Math.sin(phi);
  return out;
}

/* ------------------------------------------------------------------ */
/*  "Where are we" read-out for the HUD                                */
/* ------------------------------------------------------------------ */

export interface PlaceInfo {
  /** index of the last place whose entry point was passed (-1 = before the first) */
  cur: number;
  next: number;
  /** 0..1 position along the scenic route (Satkhira -> Kuakata) */
  progress: number;
  road: string;
  bridge: number;
  inTown: boolean;
}
const FIRST = STATIONS[0].enter;
const LAST_C = STATIONS[STATIONS.length - 1].c;
export function placeAt(j: number): PlaceInfo {
  const u = wrapLoop(j);
  let cur = -1;
  for (let i = 0; i < STATIONS.length; i++) if (u >= STATIONS[i].enter) cur = i;
  let bridge = -1;
  RIVERS.forEach((r, i) => {
    if (u > bridgeA(r) - 30 && u < bridgeB(r)) bridge = i;
  });
  const next = cur + 1 < STATIONS.length ? cur + 1 : -1;
  let inTown = false;
  if (cur >= 0) inTown = Math.abs(u - STATIONS[cur].c) < STATIONS[cur].jamHw * 1.3;
  return { cur, next, progress: clamp((u - FIRST) / (LAST_C - FIRST), 0, 1), road: roadTag(u), bridge, inTown };
}
