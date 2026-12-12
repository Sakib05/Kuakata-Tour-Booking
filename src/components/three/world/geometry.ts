import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { vnoise } from "./math";

/**
 * Procedural, merged, vertex-coloured geometries. Every repeated object (tree, palm, lamp, gantry, overpass, ...)
 * is ONE BufferGeometry that is later drawn with InstancedMesh, so the whole world costs only a few dozen draw calls.
 */

export interface Part {
  g: THREE.BufferGeometry;
  m?: THREE.Matrix4;
  c?: string;
}

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function merge(parts: Part[]): THREE.BufferGeometry {
  const list = parts.map((p) => {
    const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    if (p.m) g.applyMatrix4(p.m);
    if (g.attributes.uv) g.deleteAttribute("uv");
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.color) {
      _c.set(p.c ?? "#ffffff");
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        arr[i * 3] = _c.r;
        arr[i * 3 + 1] = _c.g;
        arr[i * 3 + 2] = _c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    }
    return g;
  });
  const out = mergeGeometries(list, false);
  list.forEach((g) => g.dispose());
  return out ?? new THREE.BufferGeometry();
}

function T(x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = (seg: number) => new THREE.CylinderGeometry(0.5, 0.5, 1, seg);

/** Box with its base at y (centre x/z), size w,h,d. */
const bx = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, ry = 0): Part => ({
  g: BOX,
  m: T(x, y + h / 2, z, w, h, d, 0, ry, 0),
  c,
});
/** Tapered cylinder with its base at y. */
const cy = (x: number, y: number, z: number, rb: number, rt: number, h: number, c: string, seg = 8): Part => ({
  g: new THREE.CylinderGeometry(rt, rb, h, seg),
  m: T(x, y + h / 2, z),
  c,
});
/** Thin rod between two points. */
function rod(a: THREE.Vector3, b: THREE.Vector3, t: number, c: string): Part {
  const len = a.distanceTo(b);
  const m = new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0));
  m.setPosition(a.clone().add(b).multiplyScalar(0.5));
  m.scale(new THREE.Vector3(t, t, len));
  return { g: BOX, m, c };
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/* ------------------------------------------------------------------ */
/*  Vegetation                                                         */
/* ------------------------------------------------------------------ */

/** Noise-displaced icosphere ("leaf mass") with soft spherical normals and a baked light-to-dark gradient. */
function blob(cx: number, cy_: number, cz: number, r: number, detail: number, seed: number, squash = 1): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  if (g.index) g = g.toNonIndexed();
  const pos = g.attributes.position;
  const n = pos.count;
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const nz = vnoise(v.x * 2.4 + seed, v.y * 2.1 + v.z * 1.9 + seed * 0.7);
    const nz2 = vnoise(v.x * 6.1 + seed * 2, v.z * 5.3 - v.y * 4.7);
    const s = 1 + (nz - 0.5) * 0.5 + (nz2 - 0.5) * 0.14;
    pos.setXYZ(i, cx + v.x * s * r, cy_ + v.y * s * r * squash, cz + v.z * s * r);
    const ny = v.y / squash;
    const l = Math.hypot(v.x, ny, v.z) || 1;
    nor[i * 3] = v.x / l;
    nor[i * 3 + 1] = ny / l;
    nor[i * 3 + 2] = v.z / l;
    const b = 0.5 + 0.52 * (v.y * 0.5 + 0.5) * (0.65 + 0.35 * nz) + 0.06 * (nz2 - 0.5);
    col[i * 3] = b * 0.97;
    col[i * 3 + 1] = b;
    col[i * 3 + 2] = b * 0.9;
  }
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.deleteAttribute("uv");
  return g;
}

export interface TreeGeo {
  wood: THREE.BufferGeometry;
  leaf: THREE.BufferGeometry;
}

export function treeA(lod: boolean): TreeGeo {
  const d = lod ? 1 : 2;
  const blobs: [number, number, number, number][] = [
    [0, 0.68, 0, 0.31],
    [0.2, 0.58, 0.08, 0.22],
    [-0.19, 0.6, -0.1, 0.23],
    [0.05, 0.86, 0, 0.2],
    [-0.08, 0.55, 0.2, 0.2],
    [0.1, 0.62, -0.2, 0.2],
  ];
  const use = lod ? blobs.slice(0, 3) : blobs;
  return {
    wood: merge([cy(0, 0, 0, 0.06, 0.035, 0.6, "#5a4632", lod ? 4 : 6)]),
    leaf: merge(use.map((b, i) => ({ g: blob(b[0], b[1], b[2], b[3], d, i * 3.1 + 1) }))),
  };
}

export function treeB(lod: boolean): TreeGeo {
  const d = lod ? 1 : 2;
  const blobs: [number, number, number, number][] = [
    [0, 0.62, 0, 0.34],
    [0.3, 0.56, 0.1, 0.26],
    [-0.3, 0.57, -0.08, 0.27],
    [0.08, 0.6, 0.3, 0.24],
    [-0.1, 0.58, -0.3, 0.25],
  ];
  const use = lod ? blobs.slice(0, 3) : blobs;
  const wood = [cy(0, 0, 0, 0.07, 0.04, 0.5, "#5a4a3a", lod ? 4 : 6)];
  if (!lod) {
    wood.push({ g: new THREE.CylinderGeometry(0.02, 0.03, 0.3, 4), m: T(0.1, 0.55, 0, 1, 1, 1, 0, 0, -0.7), c: "#5a4a3a" });
    wood.push({ g: new THREE.CylinderGeometry(0.02, 0.03, 0.3, 4), m: T(-0.1, 0.55, 0, 1, 1, 1, 0, 0, 0.7), c: "#5a4a3a" });
  }
  return { wood: merge(wood), leaf: merge(use.map((b, i) => ({ g: blob(b[0], b[1], b[2], b[3], d, i * 2.3 + 5, 0.62) }))) };
}

export function shrub(): THREE.BufferGeometry {
  return merge(
    [
      [0, 0.32, 0, 0.4],
      [0.25, 0.24, 0.1, 0.28],
      [-0.22, 0.26, -0.1, 0.3],
    ].map((b, i) => ({ g: blob(b[0], b[1], b[2], b[3], 1, i * 4.4 + 2, 0.8) })),
  );
}

export function palm(lod: boolean): TreeGeo {
  const bend = 0.1;
  const segs = lod ? 5 : 9;
  const ring = lod ? 5 : 7;
  // trunk: tapered, curved tube with subtle ring bands
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const cx = bend * t * t;
    const r = 0.03 - 0.013 * t + (i % 2 ? 0.0025 : 0);
    const shade = i % 2 ? 0.8 : 1;
    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2;
      pos.push(cx + Math.cos(a) * r, t, Math.sin(a) * r);
      col.push(0.5 * shade, 0.42 * shade, 0.34 * shade);
    }
  }
  for (let i = 0; i < segs; i++)
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      idx.push(a, a + ring, b, b, a + ring, b + ring);
    }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  trunk.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  trunk.setIndex(idx);
  trunk.computeVertexNormals();
  const woodParts: Part[] = [{ g: trunk }];
  if (!lod)
    for (let i = 0; i < 3; i++)
      woodParts.push({ g: blob(bend + Math.cos(i * 2.1) * 0.03, 0.97, Math.sin(i * 2.1) * 0.03, 0.022, 0, i), c: "#6a5a30" });

  // fronds: V-shaped arching strips
  const nF = lod ? 6 : 10;
  const S = lod ? 4 : 7;
  const fp: number[] = [];
  const fc: number[] = [];
  const fi: number[] = [];
  const L = 0.36;
  for (let f = 0; f < nF; f++) {
    const phi = (f / nF) * Math.PI * 2 + (f % 2) * 0.2;
    const pitch = 0.5 - (f % 3) * 0.16;
    const droop = 0.55 + (f % 2) * 0.25;
    const base = fp.length / 3;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    for (let s = 0; s <= S; s++) {
      const t = s / S;
      const r = L * t * Math.cos(pitch);
      const y = 1.0 + L * (Math.sin(pitch) * t - droop * t * t);
      const w = 0.05 * Math.sin(Math.PI * Math.pow(t, 0.75)) + 0.004;
      const px = bend + cp * r;
      const pz = sp * r;
      const nx = -sp;
      const nz = cp;
      const fold = w * 0.45;
      fp.push(px - nx * w, y + fold, pz - nz * w, px, y, pz, px + nx * w, y + fold, pz + nz * w);
      const b = 0.62 + 0.42 * t;
      for (let q = 0; q < 3; q++) fc.push(b * 0.9, b, b * 0.8);
    }
    for (let s = 0; s < S; s++) {
      const a = base + s * 3;
      const b = a + 3;
      fi.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  }
  const fr = new THREE.BufferGeometry();
  fr.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3));
  fr.setAttribute("color", new THREE.Float32BufferAttribute(fc, 3));
  fr.setIndex(fi);
  fr.computeVertexNormals();
  return { wood: merge(woodParts), leaf: merge([{ g: fr }]) };
}

/* ------------------------------------------------------------------ */
/*  Basic primitives (instanced with per-instance colour)              */
/* ------------------------------------------------------------------ */

export const boxPlain = () => merge([{ g: BOX, m: T(0, 0.5, 0) }]);
export const cylPlain = () => merge([{ g: CYL(8), m: T(0, 0.5, 0) }]);
export const boxFacade = () => {
  const g = BOX.clone();
  g.translate(0, 0.5, 0);
  g.deleteAttribute("uv");
  return g;
};

/** Gable (pitched) roof prism: base 1 x 1, ridge along z, height 1. */
export const gable = () => {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0);
  s.lineTo(0.5, 0);
  s.lineTo(0, 1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return merge([{ g }]);
};

export const flatQuad = () => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
};

export const signQuad = () => new THREE.PlaneGeometry(1, 1);

/* ------------------------------------------------------------------ */
/*  Street furniture                                                   */
/* ------------------------------------------------------------------ */

export function lampDouble() {
  const metal: Part[] = [cy(0, 0, 0, 0.11, 0.06, 9, "#7b8187", 8), bx(0, 0, 0, 0.5, 0.35, 0.5, "#6b7177")];
  const glow: Part[] = [];
  for (const s of [-1, 1]) {
    metal.push(bx(s * 1.9, 8.85, 0, 3.8, 0.09, 0.09, "#7b8187"));
    metal.push(bx(s * 3.7, 8.8, 0, 1.25, 0.14, 0.46, "#5d646a"));
    glow.push(bx(s * 3.7, 8.74, 0, 1.0, 0.04, 0.34, "#ffffff"));
  }
  return { metal: merge(metal), glow: merge(glow) };
}

export function lampSingle() {
  const metal: Part[] = [cy(0, 0, 0, 0.1, 0.06, 8.4, "#7b8187", 8), bx(1.3, 8.3, 0, 2.6, 0.09, 0.09, "#7b8187"), bx(2.5, 8.25, 0, 1.2, 0.14, 0.44, "#5d646a")];
  const glow: Part[] = [bx(2.5, 8.19, 0, 0.95, 0.04, 0.32, "#ffffff")];
  return { metal: merge(metal), glow: merge(glow) };
}

export function gantry() {
  const c = "#8a9097";
  const parts: Part[] = [cy(-3.4, 0, 0, 0.26, 0.2, 7.4, c, 8), cy(16, 0, 0, 0.26, 0.2, 7.4, c, 8)];
  parts.push(bx(6.3, 6.95, 0, 19.8, 0.26, 0.3, c));
  parts.push(bx(6.3, 5.85, 0, 19.8, 0.26, 0.3, c));
  for (let x = -3; x <= 15.6; x += 1.55) parts.push(bx(x, 5.9, 0, 0.1, 1.2, 0.1, c));
  return merge(parts);
}

/** Concrete flyover crossing the highway (deck at ~7.4 m, ramps down to the terrain on both sides). */
export function overpass() {
  const conc = "#9a9b96";
  const dark = "#2f3033";
  const parts: Part[] = [];
  const HW = 6.4;
  const level = 7.4;
  parts.push(bx(7, level - 1.0, 0, 30, 1.0, HW * 2, conc));
  parts.push(bx(7, level, 0, 30, 0.06, HW * 2 - 0.8, dark));
  for (const s of [-1, 1]) parts.push(bx(7, level, s * (HW - 0.2), 30, 1.0, 0.4, "#b4b5b0"));
  const ramp = (side: number) => {
    const x0 = side < 0 ? -8 : 22;
    const run = 92;
    const ang = Math.atan2(level, run);
    const len = Math.hypot(run, level);
    const cx = x0 + (side * run) / 2;
    const m = (yo: number, w: number, h: number, zc: number, c: string): Part => ({
      g: BOX,
      m: T(cx, level / 2 + yo, zc, len, h, w, 0, 0, side < 0 ? ang : -ang),
      c,
    });
    parts.push(m(-0.5, HW * 2, 1.0, 0, conc));
    parts.push(m(0.03, HW * 2 - 0.8, 0.06, 0, dark));
    for (const s of [-1, 1]) parts.push(m(0.5, 0.4, 1.0, s * (HW - 0.2), "#b4b5b0"));
    for (let i = 1; i < 6; i++) {
      const xx = x0 + side * i * 15;
      const hh = level * (1 - (i * 15) / run) - 1.2;
      if (hh > 0.5) parts.push(bx(xx, 0, 0, 1.6, hh, HW * 1.4, conc));
    }
  };
  ramp(-1);
  ramp(1);
  // piers beside and inside the carriageways
  for (const x of [-4.4, 6.4, 17.2]) parts.push(bx(x, 0, 0, 1.3, level - 1.0, 2.2, conc));
  parts.push(bx(6.4, level - 1.9, 0, 23, 0.9, 2.4, conc));
  return merge(parts);
}

/** Covered pedestrian footbridge (a common sight on Bangladeshi highways). */
export function footbridge() {
  const a = "#6f7f8f";
  const r = "#b9473c";
  const parts: Part[] = [];
  parts.push(bx(6.4, 5.2, 0, 24, 0.35, 2.6, a));
  parts.push(bx(6.4, 7.4, 0, 24.6, 0.2, 3.0, r));
  for (const s of [-1, 1]) {
    parts.push(bx(6.4, 5.55, s * 1.25, 24, 1.1, 0.1, r));
    parts.push(bx(6.4, 6.65, s * 1.25, 24, 0.16, 0.1, a));
    for (let x = -5; x <= 17.8; x += 3.8) parts.push(bx(x, 6.65, s * 1.25, 0.12, 0.8, 0.12, a));
  }
  for (const x of [-5.4, 6.4, 18.1]) parts.push(bx(x, 0, 0, 0.7, 5.2, 0.9, a));
  const stair = (side: number) => {
    const x0 = side < 0 ? -5.8 : 18.6;
    const run = 7.5;
    const ang = Math.atan2(5.3, run);
    const len = Math.hypot(run, 5.3);
    const cx = x0 + (side * run) / 2;
    parts.push({ g: BOX, m: T(cx, 2.6, 0, len, 0.3, 2.4, 0, 0, side < 0 ? ang : -ang), c: "#7d8792" });
    for (const s of [-1, 1]) parts.push({ g: BOX, m: T(cx, 3.2, s * 1.2, len, 0.9, 0.1, 0, 0, side < 0 ? ang : -ang), c: r });
  };
  stair(-1);
  stair(1);
  return merge(parts);
}

/** Cable-stayed pylon straddling the river bridge. */
export function pylon() {
  const conc = "#c9c8c0";
  const parts: Part[] = [];
  const xs = [-4.4, 17.2];
  for (const x of xs) {
    parts.push(bx(x, -6.8, 0, 2.2, 8.0, 2.6, conc));
    parts.push({ g: BOX, m: T(x, 25, 0, 1.7, 52, 2.0), c: conc });
  }
  for (const y of [18, 36, 49]) parts.push(bx(6.4, y, 0, 19, 1.6, 1.8, conc));
  parts.push(bx(6.4, 51, 0, 24, 0.5, 0.6, "#b8b7ae"));
  for (const x of xs) {
    const inner = x < 6 ? -2.4 : 15.0;
    for (let i = 0; i < 11; i++) {
      const y = 30 + i * 1.9;
      const dz = 16 + i * 9.5;
      for (const s of [-1, 1]) {
        parts.push(rod(V(x + (x < 6 ? 0.9 : -0.9), y, 0), V(inner, 0.9, s * dz), 0.12, "#dad7cc"));
      }
    }
  }
  return merge(parts);
}

export function boat() {
  return merge([
    bx(0, 0, 0, 1.5, 0.55, 6.6, "#6d4a2e"),
    bx(0, 0.5, 0, 1.58, 0.14, 6.7, "#b8402c"),
    bx(0, 0.62, 3.6, 0.5, 0.5, 1.4, "#6d4a2e"),
    bx(0, 1.0, -0.4, 1.4, 1.0, 2.4, "#d2c288"),
    bx(0, 2.0, -0.4, 1.7, 0.14, 2.8, "#8d7a44"),
  ]);
}

export function disposeAll(list: THREE.BufferGeometry[]) {
  list.forEach((g) => g.dispose());
}
