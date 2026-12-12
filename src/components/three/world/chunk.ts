import * as THREE from "three";
import { CH, LOOP, NCH, WATER_Y, envWeights, wrapLoop } from "./config";
import { FOOT_U, OVER_U, RIVERS, bridgeA, bridgeB, onBridgeU } from "./route";
import { clamp, hash2, mulberry32 } from "./math";
import { groundY, riverFactor } from "./terrain";

export type KindId =
  | "treeA"
  | "treeB"
  | "palm"
  | "shrub"
  | "bTower"
  | "bMid"
  | "bShop"
  | "bHouse"
  | "gable"
  | "box"
  | "cyl"
  | "metalBox"
  | "metalCyl"
  | "lampDouble"
  | "lampSingle"
  | "gantry"
  | "overpass"
  | "footbridge"
  | "pylon"
  | "boat"
  | "pool"
  | "shadowRound"
  | "shadowSq"
  | "glowBox"
  | "sign_dir1"
  | "sign_dir2"
  | "sign_speed80"
  | "sign_speed60"
  | "sign_info"
  | "sign_ad1"
  | "sign_ad2"
  | "sign_ad3";

export const KIND_IDS: KindId[] = [
  "treeA", "treeB", "palm", "shrub", "bTower", "bMid", "bShop", "bHouse", "gable", "box", "cyl", "metalBox", "metalCyl",
  "lampDouble", "lampSingle", "gantry", "overpass", "footbridge", "pylon", "boat", "pool", "shadowRound", "shadowSq", "glowBox",
  "sign_dir1", "sign_dir2", "sign_speed80", "sign_speed60", "sign_info", "sign_ad1", "sign_ad2", "sign_ad3",
];

export interface KindData {
  m: Float32Array;
  c: Float32Array;
  n: number;
}
export interface ChunkData {
  k: number;
  kinds: Partial<Record<KindId, KindData>>;
}

const colorCache = new Map<string, [number, number, number]>();
const _col = new THREE.Color();
function rgb(hex: string): [number, number, number] {
  let v = colorCache.get(hex);
  if (!v) {
    _col.set(hex);
    v = [_col.r, _col.g, _col.b];
    colorCache.set(hex, v);
  }
  return v;
}

class Emitter {
  private m = new Map<KindId, number[]>();
  private c = new Map<KindId, number[]>();
  /** (x, y) in world metres, zl = distance along the route inside this chunk; box-like kinds are centred in x/z, based at y. */
  add(kind: KindId, x: number, y: number, zl: number, sx: number, sy: number, sz: number, ry = 0, color = "#ffffff") {
    let m = this.m.get(kind);
    let c = this.c.get(kind);
    if (!m || !c) {
      m = [];
      c = [];
      this.m.set(kind, m);
      this.c.set(kind, c);
    }
    const cs = Math.cos(ry);
    const sn = Math.sin(ry);
    m.push(cs * sx, 0, -sn * sx, 0, 0, sy, 0, 0, sn * sz, 0, cs * sz, 0, x, y, -zl, 1);
    const k = rgb(color);
    c.push(k[0], k[1], k[2]);
  }
  finish(k: number): ChunkData {
    const kinds: ChunkData["kinds"] = {};
    this.m.forEach((m, id) => {
      kinds[id] = { m: new Float32Array(m), c: new Float32Array(this.c.get(id)!), n: m.length / 16 };
    });
    return { k, kinds };
  }
}

/* ------------------------------------------------------------------ */
/*  Palettes                                                           */
/* ------------------------------------------------------------------ */

const PAL = {
  tower: ["#9aa7b3", "#c9ced2", "#6f7d8a", "#b5a998", "#8e98a0", "#d7d3c8"],
  mid: ["#d8d2c4", "#cbbfa8", "#b9b2a6", "#e3dccb", "#c4a88c", "#d9c8b0"],
  shop: ["#e0c9a0", "#d8b48a", "#c8d0c8", "#e8cfc0", "#d4cbb8", "#bcc6cc"],
  house: ["#efe4cc", "#d7e5d0", "#f2d8c4", "#cfe0ea", "#e6c9a8", "#f0ede6", "#e9d9a8"],
  roof: ["#9c5a3f", "#8a8f96", "#6b5a50", "#7e3f35", "#a8693a", "#5f6b74"],
  awning: ["#d94f3d", "#2f8f83", "#e8b73a", "#3f6fb5", "#c24a7a", "#e5822f"],
  leaf: ["#3f7a35", "#4a8a3c", "#356b30", "#5a9440", "#2f5f2c", "#6a9a3c", "#4f8638"],
  palm: ["#4f8f3a", "#5ba043", "#3f7f35", "#6aa646"],
  shed: ["#c9ced1", "#b4bec6", "#a8b2a2", "#cdc2a8"],
  hotel: ["#f1ece0", "#ece3d0", "#e3ecee", "#f4e7d3"],
  shack: ["#b49568", "#a98a5e", "#c2a679", "#9d8157"],
  thatch: ["#a98f5a", "#97804d", "#b39a62"],
  tin: ["#7f8a8f", "#8d6b52", "#75866f", "#9a9a94"],
  conc: "#a6a49c",
};

/* ------------------------------------------------------------------ */
/*  Lot probability tables: [env][row] -> none,tower,mid,shop,house,station,shed,hotel,shack                           */
/* ------------------------------------------------------------------ */

type Row = number[];
const LOTS: Row[][] = [
  // city
  [
    [0.04, 0.16, 0.34, 0.46, 0, 0, 0, 0, 0],
    [0.08, 0.42, 0.4, 0.1, 0, 0, 0, 0, 0],
    [0.08, 0.8, 0.12, 0, 0, 0, 0, 0, 0],
  ],
  // suburb
  [
    [0.2, 0, 0.1, 0.2, 0.38, 0.03, 0, 0, 0.09],
    [0.32, 0, 0.1, 0.04, 0.46, 0, 0, 0, 0.08],
    [0.6, 0, 0.08, 0, 0.32, 0, 0, 0, 0],
  ],
  // highway
  [
    [0.88, 0, 0, 0, 0.02, 0.01, 0.09, 0, 0],
    [0.8, 0, 0.03, 0, 0.05, 0, 0.12, 0, 0],
    [0.93, 0, 0.02, 0, 0.05, 0, 0, 0, 0],
  ],
  // river
  [
    [0.88, 0, 0, 0, 0.06, 0, 0, 0, 0.06],
    [0.84, 0, 0, 0, 0.1, 0, 0, 0, 0.06],
    [0.94, 0, 0, 0, 0.06, 0, 0, 0, 0],
  ],
  // coast
  [
    [0.5, 0, 0, 0.04, 0.05, 0, 0, 0.2, 0.21],
    [0.58, 0, 0, 0, 0.1, 0, 0, 0.22, 0.1],
    [0.78, 0, 0, 0, 0.12, 0, 0, 0.1, 0],
  ],
];
const NONE = 0, TOWER = 1, MID = 2, SHOP = 3, HOUSE = 4, STATION = 5, SHED = 6, HOTEL = 7, SHACK = 8;


interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export function generateChunk(k: number, density: number): ChunkData {
  const kk = ((k % NCH) + NCH) % NCH;
  const rnd = mulberry32(kk * 7919 + 101);
  const R = (a: number, b: number) => a + (b - a) * rnd();
  const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
  const j0 = k * CH;
  const loopBase = Math.floor(j0 / LOOP) * LOOP;
  const E = new Emitter();
  const w = [0, 0, 0, 0, 0];
  const W = (jl: number) => envWeights(j0 + jl, w);
  const gy = (x: number, jl: number) => groundY(x, j0 + jl);
  const onBridge = (jl: number) => onBridgeU(wrapLoop(j0 + jl));
  const rects: Rect[] = [];
  const free = (x: number, zl: number, m = 2) => rects.every((r) => x < r.x0 - m || x > r.x1 + m || zl < r.z0 - m || zl > r.z1 + m);

  /* ---------------- road furniture ---------------- */

  // street lamps (median double-arm + sidewalk singles) with soft light pools
  const LS = 36;
  for (let s = Math.ceil((j0 - 12) / LS); s * LS + 12 < j0 + CH; s++) {
    const jl = s * LS + 12 - j0;
    if (jl < 0) continue;
    const e = W(jl);
    const pr = clamp(e[0] + e[1] * 0.85 + e[2] + e[3] + e[4] * 0.55, 0, 1);
    if (hash2(s, 11) < pr) {
      E.add("lampDouble", 6.4, 0.15, jl, 1, 1, 1, 0);
      E.add("pool", 2.6, 0.05, jl, 9, 1, 9, 0, "#ffd9a6");
      E.add("pool", 10.2, 0.05, jl, 9, 1, 9, 0, "#ffd9a6");
    }
  }
  for (let s = Math.ceil((j0 - 30) / LS); s * LS + 30 < j0 + CH; s++) {
    const jl = s * LS + 30 - j0;
    if (jl < 0) continue;
    const e = W(jl);
    if (onBridge(jl)) continue;
    const pr = clamp(e[0] * 0.95 + e[1] * 0.55, 0, 1);
    if (hash2(s, 23) < pr) {
      const sw = Math.min(1, e[0] + e[1] * 0.55);
      E.add("lampSingle", -4.3, 0.12 * sw, jl, 1, 1, 1, 0);
      E.add("pool", -0.4, 0.05, jl, 8, 1, 8, 0, "#ffd9a6");
      if (hash2(s, 29) < 0.7) {
        E.add("lampSingle", 17.4, 0.12 * sw, jl + 14, 1, 1, 1, Math.PI);
        E.add("pool", 12.8, 0.05, jl + 14, 8, 1, 8, 0, "#ffd9a6");
      }
    }
  }

  // median: planting (city / suburb / coast) or concrete barrier (highway / river)
  for (let s = Math.ceil(j0 / 6); s * 6 < j0 + CH; s++) {
    const jl = s * 6 + 3 - j0;
    if (jl < 0 || jl >= CH) continue;
    const e = W(jl);
    if (e[2] + e[3] > 0.5) {
      E.add("box", 6.4, 0.15, jl, 0.55, 0.88, 6.02, 0, "#b9b7ae");
    } else {
      for (const off of [-1.5, 1.5]) {
        const zl = jl + off;
        const ls = Math.round((j0 + zl - 12) / LS);
        if (Math.abs(j0 + zl - (ls * LS + 12)) < 1.4) continue;
        if (e[4] > 0.45 && hash2(s * 2 + (off > 0 ? 1 : 0), 5) < 0.3) {
          E.add("palm", 6.4, 0.15, zl, 6.5, 6.5, 6.5, hash2(s, 8) * 6.28, pick(PAL.palm));
          continue;
        }
        if (hash2(s * 2 + (off > 0 ? 1 : 0), 6) < 0.8) {
          const sc = 0.9 + hash2(s, 9) * 0.8;
          E.add("shrub", 6.4, 0.15, zl, sc, sc * 0.9, sc, 0, pick(PAL.leaf));
        }
      }
    }
  }

  // guard rails on the open highway
  for (let s = Math.ceil(j0 / 6); s * 6 < j0 + CH; s++) {
    const jl = s * 6 + 3 - j0;
    if (jl < 0 || jl >= CH || onBridge(jl)) continue;
    const e = W(jl);
    if (e[2] < 0.5) continue;
    for (const x of [-3.4, 16.2]) {
      E.add("metalBox", x, 0.42, jl, 0.1, 0.32, 6.02, 0, "#c3c8cc");
      for (const o of [-3, 0, 3]) E.add("metalCyl", x, 0, jl + o, 0.1, 0.78, 0.1, 0, "#7c8288");
    }
  }

  // zebra crossings in towns
  for (let s = Math.ceil((j0 - 130) / 240); s * 240 + 130 < j0 + CH; s++) {
    const jl = s * 240 + 130 - j0;
    if (jl < 0) continue;
    const e = W(jl);
    if (e[0] + e[1] < 0.55) continue;
    for (let i = 0; i < 9; i++) {
      E.add("box", -1.5 + i * 0.75, 0, jl, 0.42, 0.05, 3.0, 0, "#ecebe4");
      E.add("box", 7.9 + i * 0.75, 0, jl, 0.42, 0.05, 3.0, 0, "#ecebe4");
    }
    E.add("box", 1.8, 0, jl + 2.6, 7.2, 0.05, 0.4, 0, "#ecebe4");
  }

  // utility poles + wires
  for (let s = Math.ceil((j0 - 7) / 40); s * 40 + 7 < j0 + CH; s++) {
    const jl = s * 40 + 7 - j0;
    if (jl < 0) continue;
    const e = W(jl);
    if (onBridge(jl)) continue;
    if (e[1] + e[4] * 0.8 + e[3] * 0.5 + e[0] * 0.1 < 0.4) continue;
    E.add("cyl", -8.4, 0, jl, 0.24, 8.6, 0.24, 0, "#8d8a80");
    E.add("box", -8.4, 7.8, jl, 2.2, 0.14, 0.14, 0, "#6b685f");
    for (const dx of [-0.95, 0, 0.95]) E.add("box", -8.4 + dx, 7.85, jl + 20, 0.03, 0.03, 40, 0, "#222222");
  }

  // gantries with direction signs
  for (let s = Math.ceil((j0 - 200) / 480); s * 480 + 200 < j0 + CH; s++) {
    const jl = s * 480 + 200 - j0;
    if (jl < 0) continue;
    const e = W(jl);
    if (e[2] + e[3] < 0.6 || onBridge(jl)) continue;
    E.add("gantry", 0, 0, jl, 1, 1, 1, 0);
    E.add(hash2(s, 3) < 0.5 ? "sign_dir1" : "sign_dir2", 1.8, 5.5, jl - 0.22, 7.2, 2.7, 1, 0);
  }

  // roadside speed / info signs
  for (let s = Math.ceil((j0 - 90) / 190); s * 190 + 90 < j0 + CH; s++) {
    const jl = s * 190 + 90 - j0;
    if (jl < 0 || onBridge(jl)) continue;
    const e = W(jl);
    const h = hash2(s, 41);
    if (h < 0.55) {
      const x = e[0] + e[1] > 0.5 ? -3.2 : -3.9;
      E.add("metalCyl", x, 0.1, jl, 0.09, 2.7, 0.09, 0, "#8a9097");
      E.add(e[2] + e[3] > 0.5 ? "sign_speed80" : "sign_speed60", x, 2.6, jl - 0.08, 0.95, 0.95, 1, 0);
    } else if (h < 0.75 && e[2] > 0.5) {
      for (const dx of [-1.0, 1.0]) E.add("metalCyl", -4.2 + dx, 0, jl, 0.1, 3.0, 0.1, 0, "#8a9097");
      E.add("sign_info", -4.2, 3.2, jl - 0.1, 3.0, 1.1, 1, 0);
    }
  }

  // billboards
  for (let s = Math.ceil((j0 - 150) / 420); s * 420 + 150 < j0 + CH; s++) {
    const jl = s * 420 + 150 - j0;
    if (jl < 0) continue;
    const e = W(jl);
    if (e[1] + e[2] < 0.5) continue;
    const left = hash2(s, 7) < 0.5;
    const x = left ? -18 : 26;
    const g = gy(x, jl);
    if (g < -0.3 || g > 3) continue;
    for (const dz of [-3.4, 3.4]) E.add("metalCyl", x, g - 0.5, jl + dz, 0.38, 8.8, 0.38, 0, "#6b7075");
    E.add("box", x, g + 7.4, jl, 10.4, 4.5, 0.35, 0, "#40454a");
    E.add((["sign_ad1", "sign_ad2", "sign_ad3"] as KindId[])[Math.floor(hash2(s, 9) * 3)], x, g + 9.6, jl - 0.2, 10, 4.1, 1, 0);
  }

  /* ---------------- fixed landmarks ---------------- */

  for (const u of FOOT_U) {
    const jl = loopBase + u - j0;
    if (jl >= 0 && jl < CH) E.add("footbridge", 0, 0, jl, 1, 1, 1, 0);
  }
  for (const u of OVER_U) {
    const jl = loopBase + u - j0;
    if (jl >= 0 && jl < CH) E.add("overpass", 0, 0, jl, 1, 1, 1, 0);
  }
  for (const r of RIVERS) {
    const jl = loopBase + r.c - j0;
    if (r.pylon && jl >= 0 && jl < CH) E.add("pylon", 0, 0, jl, 1, 1, 1, 0);
  }

  // bridge deck, parapets and piers (one per river crossing of the route)
  for (const r of RIVERS) {
    const A = bridgeA(r);
    const B = bridgeB(r);
    const a = Math.max(j0, loopBase + A);
    const b = Math.min(j0 + CH, loopBase + B);
    if (b > a + 0.1) {
      const c = (a + b) / 2 - j0;
      const len = b - a;
      E.add("box", 6.4, -1.0, c, 18.4, 0.97, len, 0, "#a9a79f");
      E.add("box", 6.4, -2.2, c, 11.5, 1.2, len, 0, "#8f8d86");
      for (const x of [-2.35, 15.15]) E.add("box", x, -0.03, c, 0.5, 1.05, len, 0, "#b8b6ae");
      E.add("metalBox", -2.35, 1.0, c, 0.1, 0.1, len, 0, "#9aa0a5");
      E.add("metalBox", 15.15, 1.0, c, 0.1, 0.1, len, 0, "#9aa0a5");
    }
    for (let s = Math.ceil((j0 - 24) / 48); s * 48 + 24 < j0 + CH; s++) {
      const jp = s * 48;
      const u = wrapLoop(jp);
      if (u < A + 24 || u > B - 24) continue;
      const jl = jp - j0;
      if (jl < 0 || jl >= CH) continue;
      for (const x of [0.5, 12.3]) E.add("box", x, -8.2, jl, 1.5, 6.2, 1.5, 0, PAL.conc);
      E.add("box", 6.4, -2.0, jl, 14.6, 1.0, 2.1, 0, PAL.conc);
    }
  }

  // boats on the river
  {
    const e = W(CH / 2);
    const u = wrapLoop(j0 + CH / 2);
    if (e[3] > 0.5 && riverFactor(u) > 0.8 && rnd() < 0.55) {
      const left = rnd() < 0.5;
      const x = left ? R(-130, -25) : R(30, 150);
      const jl = R(5, CH - 5);
      if (gy(x, jl) < WATER_Y - 0.5) E.add("boat", x, WATER_Y - 0.12, jl, 1, 1, 1, R(-0.4, 0.4) + (rnd() < 0.5 ? 0 : Math.PI));
    }
  }

  /* ---------------- building lots ---------------- */

  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      let jl = R(0, 5);
      const sb = row === 0 ? R(1.5, 4.5) : row === 1 ? R(42, 58) : R(100, 230);
      while (jl < CH - 12) {
        const e = W(jl + 10);
        // blend the five environments' probabilities for this row
        const prob = new Array<number>(9).fill(0);
        for (let i = 0; i < 5; i++) for (let t = 0; t < 9; t++) prob[t] += e[i] * LOTS[i][row][t];
        let r = rnd();
        let type = NONE;
        for (let t = 0; t < 9; t++) {
          r -= prob[t];
          if (r <= 0) {
            type = t;
            break;
          }
        }
        if (type !== NONE && rnd() > density + (row === 0 ? 0.25 : 0)) type = NONE;
        let lw: number;
        let d: number;
        switch (type) {
          case TOWER: lw = R(22, 32); d = R(16, 24); break;
          case MID: lw = R(20, 28); d = R(14, 20); break;
          case SHOP: lw = R(14, 22); d = R(11, 16); break;
          case HOUSE: lw = R(15, 22); d = R(10, 14); break;
          case STATION: lw = 38; d = 24; break;
          case SHED: lw = R(40, 56); d = R(22, 30); break;
          case HOTEL: lw = R(26, 36); d = R(14, 20); break;
          case SHACK: lw = R(9, 13); d = R(6, 8); break;
          default: lw = R(12, 24); d = 10;
        }
        if (jl + lw > CH) break;
        const step = lw + R(1, 6);
        if (type === NONE) {
          jl += step;
          continue;
        }
        const zc = jl + lw / 2;
        const xc = side < 0 ? -(7.0 + sb + d / 2) : 20.0 + sb + d / 2;
        const gs = [gy(xc, zc), gy(xc - d * 0.4, zc - lw * 0.4), gy(xc + d * 0.4, zc - lw * 0.4), gy(xc - d * 0.4, zc + lw * 0.4), gy(xc + d * 0.4, zc + lw * 0.4)];
        const hmin = Math.min(...gs);
        const hmax = Math.max(...gs);
        if (hmin < -0.6 || hmax - hmin > (row === 2 ? 7 : 2.4)) {
          jl += step;
          continue;
        }
        const base = hmin - 0.4;
        const ext = hmax - base;
        const front = side < 0 ? xc + d / 2 : xc - d / 2; // facade facing the road
        const inward = side < 0 ? 1 : -1;
        const bw = type === TOWER || type === MID || type === HOTEL ? lw * 0.82 : type === SHED ? lw * 0.9 : type === STATION ? lw : lw * 0.86;
        let height = 4;
        switch (type) {
          case TOWER: {
            const nF = Math.max(8, Math.round(R(11, 30) * (0.5 + 0.5 * e[0]) * (row === 2 ? 1.3 : 1)));
            height = nF * 3.6;
            const col = pick(PAL.tower);
            E.add("bTower", xc, base, zc, bw, height + ext, d, 0, col);
            if (rnd() < 0.5) {
              E.add("bTower", xc, base + height + ext, zc, bw * 0.68, 3.6 * 2, d * 0.68, 0, col);
              height += 7.2;
            }
            E.add("box", xc, base + height + ext, zc, bw * 0.45, 2.4, d * 0.45, 0, "#8a8f94");
            if (rnd() < 0.45) E.add("metalCyl", xc, base + height + ext + 2.4, zc, 0.3, R(8, 22), 0.3, 0, "#9aa0a5");
            break;
          }
          case MID: {
            const nF = Math.round(R(4, 9) * (0.6 + 0.4 * e[0]));
            height = nF * 3.4;
            E.add("bMid", xc, base, zc, bw, height + ext, d, 0, pick(PAL.mid));
            E.add("box", xc + R(-2, 2), base + height + ext, zc + R(-3, 3), 3.4, 2.2, 3.0, 0, "#9a9a94");
            E.add("cyl", xc + R(-3, 3), base + height + ext, zc + R(-3, 3), 1.6, 1.8, 1.6, 0, "#7d8a92");
            break;
          }
          case HOTEL: {
            const nF = Math.round(R(3, 6));
            height = nF * 3.4;
            E.add("bMid", xc, base, zc, bw, height + ext, d, 0, pick(PAL.hotel));
            E.add("box", xc, base + height + ext, zc, bw * 1.04, 0.5, d * 1.04, 0, "#d9d2c0");
            break;
          }
          case SHOP: {
            const nF = 1 + Math.floor(rnd() * 3);
            height = nF * 3.6;
            const col = pick(PAL.shop);
            E.add("bShop", xc, base, zc, bw, height + ext, d, 0, col);
            const ac = pick(PAL.awning);
            E.add("box", front + inward * 0.85, base + ext + 3.25, zc, 1.7, 0.14, bw * 0.94, 0, ac);
            E.add("glowBox", front + inward * 0.06, base + ext + 2.62, zc, 0.1, 0.55, bw * 0.62, 0, pick(["#ffe2a8", "#bfe6ff", "#ffd0c0", "#d6ffc8"]));
            E.add("box", xc, base + height + ext, zc, bw * 1.02, 0.7, d * 1.02, 0, "#b9b2a4");
            break;
          }
          case HOUSE: {
            const nF = 1 + Math.floor(rnd() * 2);
            height = nF * 3.0;
            const hw = bw * 0.62;
            const hd = d * 0.85;
            const sx = xc + R(-1, 1);
            E.add("bHouse", sx, base, zc, hw, height + ext, hd, 0, pick(PAL.house));
            const rh = R(1.8, 2.8);
            const flip = rnd() < 0.5;
            E.add("gable", sx, base + height + ext, zc, flip ? hd * 1.12 : hw * 1.15, rh, flip ? hw * 1.15 : hd * 1.12, flip ? Math.PI / 2 : 0, pick(PAL.roof));
            height += rh;
            if (rnd() < 0.6) E.add("box", front + inward * 3.2, base + ext, zc, 0.25, 1.4, bw * 0.9, 0, "#c9c3b4");
            break;
          }
          case SHACK: {
            height = 2.3;
            const hw = Math.min(lw * 0.5, 5);
            E.add("box", xc, base, zc, hw, 2.3 + ext, d * 0.8, 0, pick(PAL.shack));
            E.add("gable", xc, base + 2.3 + ext, zc, hw * 1.25, 1.5, d * 0.8 * 1.2, 0, pick(rnd() < 0.5 ? PAL.thatch : PAL.tin));
            height = 3.8;
            break;
          }
          case SHED: {
            height = R(7, 10);
            E.add("box", xc, base, zc, bw, height + ext, d, 0, pick(PAL.shed));
            E.add("gable", xc, base + height + ext, zc, bw, 1.8, d, Math.PI / 2, "#9aa3a8");
            E.add("box", front + inward * 0.05, base + ext, zc, 0.1, 4.2, 6.5, 0, "#6c7a86");
            break;
          }
          case STATION: {
            height = 6;
            const cx = xc + inward * -3;
            E.add("box", cx, base + ext + 5.0, zc, 14, 0.9, 22, 0, "#f1f1ec");
            E.add("box", cx, base + ext + 5.0, zc, 14.2, 0.35, 22.2, 0, "#c4382f");
            E.add("glowBox", cx, base + ext + 4.9, zc, 12.6, 0.04, 20.6, 0, "#fff0cc");
            for (const dx of [-5, 5]) for (const dz of [-8, 8]) E.add("metalCyl", cx + dx, base, zc + dz, 0.45, 5.0, 0.45, 0, "#d5d6d2");
            for (const dz of [-4, 4]) for (const dx of [-2, 2]) E.add("box", cx + dx, base + ext, zc + dz, 0.8, 1.6, 0.7, 0, dz < 0 ? "#c4382f" : "#2f6fb0");
            E.add("bShop", xc + inward * -11, base, zc, 8, 3.6 + ext, 12, 0, "#e8e3d4");
            E.add("glowBox", xc + inward * -11 + inward * 4, base + ext + 3.7, zc, 0.12, 0.6, 7, 0, "#ffd9a0");
            break;
          }
        }
        // soft contact / cast shadow decal
        E.add("shadowSq", xc, gy(xc, zc) + 0.06, zc, bw + 3.5, Math.min(height, 28), d + 3.5, 0);
        // footprint in (x, route-z) so trees and shrubs keep clear of buildings
        rects.push({ x0: xc - d / 2 - 1, x1: xc + d / 2 + 1, z0: zc - lw / 2, z1: zc + lw / 2 });
        jl += step;
      }
    }
  }

  /* ---------------- vegetation ---------------- */

  const wm = W(CH / 2).slice();
  const green = 0.25 * wm[0] + 1.0 * wm[1] + 0.6 * wm[2] + 0.5 * wm[3] + 0.5 * wm[4];
  const forest = 0.1 * wm[0] + 0.6 * wm[1] + 0.5 * wm[2] + 0.6 * wm[3] + 0.28 * wm[4];

  const plant = (side: number, dist: number, jl: number, far: boolean) => {
    const x = side < 0 ? -(7.4 + dist) : 20.2 + dist;
    if (!free(x, jl)) return;
    const g = gy(x, jl);
    if (g < -0.45) return;
    const e = W(jl);
    const pp = e[4] * 0.7 + e[1] * 0.2 + e[3] * 0.18 + e[0] * 0.1 + e[2] * 0.08;
    const ry = rnd() * 6.28;
    if (rnd() < pp) {
      const h = far ? R(9, 13) : R(7, 12);
      E.add("palm", x, g - 0.1, jl, h, h, h, ry, pick(PAL.palm));
      E.add("shadowRound", x, g + 0.06, jl, h * 0.6, h, h * 0.6, 0);
    } else {
      const h = far ? R(8, 15) : R(5.5, 10.5);
      const kind: KindId = rnd() < 0.55 ? "treeA" : "treeB";
      E.add(kind, x, g - 0.1, jl, h * (kind === "treeA" ? 0.95 : 1.15), h, h * (kind === "treeA" ? 0.95 : 1.15), ry, pick(PAL.leaf));
      E.add("shadowRound", x, g + 0.06, jl, h * 0.72, h, h * 0.72, 0);
    }
  };
  for (const side of [-1, 1]) {
    const nNear = Math.round(CH * 0.2 * green * density);
    for (let i = 0; i < nNear; i++) plant(side, 1 + Math.pow(rnd(), 1.7) * 42, R(0, CH), false);
    const nFar = Math.round(CH * 0.3 * forest * density);
    for (let i = 0; i < nFar; i++) plant(side, R(45, 240), R(0, CH), true);
    // shrubs
    const nS = Math.round(CH * 0.32 * (0.1 + 0.9 * green) * density);
    for (let i = 0; i < nS; i++) {
      const dist = 0.4 + Math.pow(rnd(), 1.5) * 26;
      const jl = R(0, CH);
      const x = side < 0 ? -(7.4 + dist) : 20.2 + dist;
      if (!free(x, jl, 1)) continue;
      const g = gy(x, jl);
      if (g < -0.4) continue;
      const sc = R(0.9, 2.1);
      E.add("shrub", x, g - 0.05, jl, sc, sc * R(0.8, 1.1), sc, rnd() * 6.28, pick(PAL.leaf));
    }
    // street trees along sidewalks
    for (let s = Math.ceil((j0 - 5) / 11); s * 11 + 5 < j0 + CH; s++) {
      const jl = s * 11 + 5 - j0;
      if (jl < 0) continue;
      const e = W(jl);
      if (onBridge(jl)) continue;
      const pr = e[0] * 0.8 + e[1] * 0.45;
      if (hash2(s, 61 + side) > pr) continue;
      const x = side < 0 ? -5.6 : 17.6;
      const sw = Math.min(1, e[0] + e[1] * 0.55);
      if (e[4] > 0.5 || hash2(s, 67) < e[4]) E.add("palm", x, 0.12 * sw, jl, 6.5, 6.5, 6.5, hash2(s, 3) * 6.28, pick(PAL.palm));
      else {
        const h = 5 + hash2(s, 17) * 2.5;
        E.add("treeB", x, 0.12 * sw, jl, h * 1.1, h, h * 1.1, hash2(s, 4) * 6.28, pick(PAL.leaf));
      }
    }
  }
  // beach palms framing the sea
  if (wm[4] > 0.05) {
    const nb = Math.round(CH * 0.14 * wm[4] * density);
    for (let i = 0; i < nb; i++) {
      const x = -R(34, 78);
      const jl = R(0, CH);
      const g = gy(x, jl);
      if (g < -0.3 || !free(x, jl)) continue;
      const h = R(7, 11);
      E.add("palm", x, g - 0.1, jl, h, h, h, rnd() * 6.28, pick(PAL.palm));
      E.add("shadowRound", x, g + 0.06, jl, h * 0.6, h, h * 0.6, 0);
    }
  }

  return E.finish(k);
}
