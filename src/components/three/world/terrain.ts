import * as THREE from "three";
import { BED_Y, CH, LOOP, ROAD_C, WATER_Y, envWeights, wrapLoop } from "./config";
import { riverFactor } from "./route";
import { fbm, lerp, sstep, vnoise } from "./math";

/**
 * The ground is one analytic field h(x, j) / colour(x, j) evaluated on a grid per chunk. Because neighbouring
 * chunks evaluate the *same* function on shared edges (heights, colours and normals), the terrain is seamless.
 */

/** Cross-section of the road corridor (kerbs, sidewalks, raised median). `sw` = sidewalk amount 0..1. */
function profile(x: number, sw: number) {
  const s = 0.12 * sw;
  if (x <= -6.6 || x >= 19.5) return 0;
  if (x < -6.5) return lerp(0, s, (x + 6.6) / 0.1);
  if (x < -2.1) return s;
  if (x < -2.0) return lerp(s, -0.1, (x + 2.1) / 0.1);
  if (x < 5.6) return -0.1;
  if (x < 5.7) return lerp(-0.1, 0.15, (x - 5.6) / 0.1);
  if (x < 7.1) return 0.15;
  if (x < 7.2) return lerp(0.15, -0.1, (x - 7.1) / 0.1);
  if (x < 14.8) return -0.1;
  if (x < 14.9) return lerp(-0.1, s, (x - 14.8) / 0.1);
  if (x < 19.4) return s;
  return lerp(s, 0, (x - 19.4) / 0.1);
}

export { riverFactor };
/** Lattice period (in noise cells) of a periodic noise with frequency `f` along the looping route. */
const P = (f: number) => Math.round(LOOP * f);

/** Smooth landform (without the road profile). */
export function baseHeight(x: number, j: number, w: number[]) {
  const u = wrapLoop(j);
  const d = Math.abs(x - ROAD_C);
  const away = sstep(16, 130, d);
  const right = x > ROAD_C ? 1 : 0;
  const amp = 3 * w[0] + 8 * w[1] + 15 * w[2] + 18 * w[3] + (right ? 7 : 3) * w[4];
  let h = 0;
  if (away > 0) {
    const n = fbm(x * 0.0125, u * 0.0125, 4, P(0.0125));
    h += Math.max(0, n - 0.32) * 2.2 * amp * away;
    const far = sstep(180, 520, d);
    if (far > 0) {
      const ridge = fbm(x * 0.00625 + 9.1, u * 0.00625, 3, P(0.00625) / 1);
      h += far * Math.max(0, ridge - 0.3) * (8 * w[0] + 14 * w[1] + 22 * w[2] + 34 * w[3] + (right ? 30 : 0) * w[4]);
    }
  }
  h += (fbm(x * 0.03, u * 0.03, 2, P(0.03)) - 0.5) * 0.9 * sstep(12, 40, d);
  // sea on the bus' left (coast only), shaped as a gently sloping beach
  const sea = w[4] * sstep(-52, -105, x);
  if (sea > 0) h = lerp(h, -7.4 + vnoise(x * 0.02, u * 0.02, P(0.02)) * 0.8, sea);
  // river valley crossing the route
  const rv = riverFactor(u);
  if (rv > 0) h = lerp(h, BED_Y + (vnoise(x * 0.03, u * 0.03, P(0.03)) - 0.5) * 0.9, rv);
  return h;
}

export function heightAt(x: number, j: number, w: number[]) {
  const sw = Math.min(1, w[0] + w[1] * 0.55);
  const rv = riverFactor(wrapLoop(j));
  return baseHeight(x, j, w) + profile(x, sw) * (1 - rv);
}

/** Convenience wrapper for placing objects. */
const _w = [0, 0, 0, 0, 0];
export function groundY(x: number, j: number) {
  envWeights(j, _w);
  return heightAt(x, j, _w);
}

/* ------------------------------------------------------------------ */
/*  Colour                                                             */
/* ------------------------------------------------------------------ */

const C = (hex: string) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b] as [number, number, number];
};
const PAL = {
  asphalt: C("#2c2d30"),
  med: [C("#58803c"), C("#58803c"), C("#a7a59c"), C("#a7a59c"), C("#6f8c45")],
  walk: [C("#aaa69d"), C("#9d9a8d"), C("#857f6e"), C("#8a8576"), C("#c5b88f")],
  near: [C("#93948b"), C("#6f9448"), C("#87a152"), C("#719a4a"), C("#d8c698")],
  far: [C("#7c8678"), C("#7d8f4e"), C("#9a9a58"), C("#7d9a52"), C("#8b9d5a")],
  dirt: [C("#8f8c82"), C("#8b7a58"), C("#a39a62"), C("#8a8460"), C("#cdb985")],
  mud: C("#9b8c68"),
  sand: C("#dbc99c"),
  wet: C("#6f664b"),
  bed: C("#4b4a3b"),
  rock: C("#8a8576"),
};

export function colorAt(x: number, j: number, w: number[], h: number, out: Float32Array, o: number) {
  const u = wrapLoop(j);
  let r = 0;
  let g = 0;
  let b = 0;
  const add = (c: [number, number, number], k: number) => {
    r += c[0] * k;
    g += c[1] * k;
    b += c[2] * k;
  };
  const inAsphalt = (x > -2.05 && x < 5.65) || (x > 7.15 && x < 14.85);
  const inMed = x >= 5.65 && x <= 7.15;
  const inWalk = (x > -6.65 && x <= -2.05) || (x >= 14.85 && x < 19.55);
  if (inAsphalt) {
    r = PAL.asphalt[0];
    g = PAL.asphalt[1];
    b = PAL.asphalt[2];
  } else if (inMed) {
    for (let i = 0; i < 5; i++) add(PAL.med[i], w[i]);
  } else if (inWalk) {
    for (let i = 0; i < 5; i++) add(PAL.walk[i], w[i]);
  } else {
    const d = Math.abs(x - ROAD_C);
    const t = sstep(10, 130, d);
    const patch = vnoise(x * 0.045 + 3.3, u * 0.045, P(0.045));
    const dirtK = sstep(0.58, 0.85, patch) * 0.45;
    for (let i = 0; i < 5; i++) {
      const base = [
        lerp(PAL.near[i][0], PAL.far[i][0], t),
        lerp(PAL.near[i][1], PAL.far[i][1], t),
        lerp(PAL.near[i][2], PAL.far[i][2], t),
      ];
      add([lerp(base[0], PAL.dirt[i][0], dirtK), lerp(base[1], PAL.dirt[i][1], dirtK), lerp(base[2], PAL.dirt[i][2], dirtK)], w[i]);
    }
    // coastal sand, concentrated on the sea side
    if (w[4] > 0 && x < 0) {
      const s = w[4] * sstep(-26, -50, x);
      r = lerp(r, PAL.sand[0], s * 0.9);
      g = lerp(g, PAL.sand[1], s * 0.9);
      b = lerp(b, PAL.sand[2], s * 0.9);
    }
    // river banks / shorelines
    const wetBand = sstep(0.4, -0.9, h);
    if (wetBand > 0) {
      const coast = w[4] > 0.5 ? 1 : 0;
      const bank = coast ? PAL.sand : PAL.mud;
      r = lerp(r, bank[0], wetBand);
      g = lerp(g, bank[1], wetBand);
      b = lerp(b, bank[2], wetBand);
      const wet = sstep(WATER_Y + 0.9, WATER_Y + 0.1, h);
      r = lerp(r, PAL.wet[0], wet * 0.7);
      g = lerp(g, PAL.wet[1], wet * 0.7);
      b = lerp(b, PAL.wet[2], wet * 0.7);
      const bed = sstep(WATER_Y - 0.2, WATER_Y - 1.6, h);
      r = lerp(r, PAL.bed[0], bed);
      g = lerp(g, PAL.bed[1], bed);
      b = lerp(b, PAL.bed[2], bed);
    }
    // high ground turns to rock / dry scrub
    const rock = sstep(10, 34, h) * 0.55;
    r = lerp(r, PAL.rock[0], rock);
    g = lerp(g, PAL.rock[1], rock);
    b = lerp(b, PAL.rock[2], rock);
    const k = 0.9 + 0.2 * vnoise(x * 0.11, u * 0.11, P(0.11));
    r *= k;
    g *= k;
    b *= k;
  }
  out[o] = r;
  out[o + 1] = g;
  out[o + 2] = b;
}

/* ------------------------------------------------------------------ */
/*  Chunk mesh                                                         */
/* ------------------------------------------------------------------ */

const XS: number[] = [
  -640, -480, -360, -270, -205, -160, -128, -108, -95, -84, -75, -67, -60, -54, -48, -42, -36, -30, -25, -20, -16, -12, -9.5, -8,
  -6.6, -6.5, -4.3, -2.1, -2.0, 5.6, 5.7, 6.4, 7.1, 7.2, 14.8, 14.9, 17.2, 19.4, 19.5, 22, 26, 31, 37, 44, 52, 62, 74, 88, 105, 125, 150,
  180, 215, 260, 320, 400, 500, 640,
];
const NX = XS.length;

export function createTerrainGeometry(rowStep: number) {
  const nz = Math.round(CH / rowStep);
  const nv = NX * (nz + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
  const idx = new Uint16Array((NX - 1) * nz * 6);
  let p = 0;
  for (let r = 0; r < nz; r++)
    for (let c = 0; c < NX - 1; c++) {
      const a = r * NX + c;
      const b = a + 1;
      const cc = a + NX;
      const d = cc + 1;
      idx[p++] = a;
      idx[p++] = b;
      idx[p++] = cc;
      idx[p++] = b;
      idx[p++] = d;
      idx[p++] = cc;
    }
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.userData.nz = nz;
  geo.userData.rowStep = rowStep;
  return geo;
}

const _tw = [0, 0, 0, 0, 0];
const _tw2 = [0, 0, 0, 0, 0];
const _n = new THREE.Vector3();

/** Fills a terrain slot for chunk k. Local z = -(j - k*CH), so the mesh sits at z = offset - k*CH. */
export function fillTerrain(geo: THREE.BufferGeometry, k: number) {
  const nz = geo.userData.nz as number;
  const step = geo.userData.rowStep as number;
  const pos = geo.attributes.position.array as Float32Array;
  const nor = geo.attributes.normal.array as Float32Array;
  const col = geo.attributes.color.array as Float32Array;
  const uv = geo.attributes.uv.array as Float32Array;
  const D = 1.3;
  for (let r = 0; r <= nz; r++) {
    const j = k * CH + r * step;
    envWeights(j, _tw);
    envWeights(j + D, _tw2);
    const sw = Math.min(1, _tw[0] + _tw[1] * 0.55);
    const rv = riverFactor(wrapLoop(j));
    for (let c = 0; c < NX; c++) {
      const x = XS[c];
      const i = r * NX + c;
      const b0 = baseHeight(x, j, _tw);
      const h = b0 + profile(x, sw) * (1 - rv);
      const bx = baseHeight(x + D, j, _tw);
      const bj = baseHeight(x, j + D, _tw2);
      _n.set(-(bx - b0) / D, 1, (bj - b0) / D).normalize();
      pos[i * 3] = x;
      pos[i * 3 + 1] = h;
      pos[i * 3 + 2] = -r * step;
      nor[i * 3] = _n.x;
      nor[i * 3 + 1] = _n.y;
      nor[i * 3 + 2] = _n.z;
      colorAt(x, j, _tw, h, col, i * 3);
      uv[i * 2] = x / 8;
      uv[i * 2 + 1] = wrapLoop(j) / 8;
    }
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.normal.needsUpdate = true;
  geo.attributes.color.needsUpdate = true;
  geo.attributes.uv.needsUpdate = true;
  geo.computeBoundingSphere();
}
