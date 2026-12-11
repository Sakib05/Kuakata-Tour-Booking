"use client";

import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";

export type SceneryMode = "countryside" | "village" | "highway" | "sunset";

export interface Motion {
  /** Distance the world has scrolled past the bus (metres). */
  offset: number;
  /** Own-motion distance of oncoming vehicles. */
  own: number;
  /** Current smoothed speed (m/s). */
  v: number;
  playing: boolean;
}

export interface ModeCfg {
  label: string;
  blurb: string;
  seed: number;
  speed: number;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  sunDir: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambient: number;
  trees: number;
  palms: number;
  houses: number;
  shops: number;
  poles: boolean;
  highway: boolean;
  road: string;
  fields: string[];
  water: number;
  treeColors: string[];
  cloudColor: string;
  cloudCount: number;
  traffic: number;
  shadow: number;
  wallColors: string[];
  roofColors: string[];
}

export const MODES: Record<SceneryMode, ModeCfg> = {
  countryside: {
    label: "Green Countryside",
    blurb: "Paddy fields, palms and open sky",
    seed: 11,
    speed: 17,
    skyTop: "#3f86d6",
    skyMid: "#86bdea",
    skyHorizon: "#d6ecf6",
    fogNear: 50,
    fogFar: 230,
    sunColor: "#fff3d6",
    sunIntensity: 2.3,
    sunDir: [-0.5, 0.75, -0.35],
    hemiSky: "#cfe6ff",
    hemiGround: "#6c8a4f",
    hemiIntensity: 0.9,
    ambient: 0.55,
    trees: 9,
    palms: 3.5,
    houses: 2.2,
    shops: 0.35,
    poles: true,
    highway: false,
    road: "#3a3c41",
    fields: ["#5fa043", "#6fb04a", "#82bb4e", "#4f9140", "#a9b84f", "#7cab45", "#c9b851"],
    water: 0.08,
    treeColors: ["#2f7d32", "#3c8d3a", "#276b2c", "#4a9a3d", "#5aa645"],
    cloudColor: "#ffffff",
    cloudCount: 34,
    traffic: 2,
    shadow: 0.22,
    wallColors: ["#eadfc4", "#d9e6d0", "#f0e8d8", "#cfdde6", "#e7c9a6"],
    roofColors: ["#8f98a3", "#a1573f", "#7d8a94", "#4f7a58"],
  },
  village: {
    label: "Rural Village",
    blurb: "Tin-roof homes, ponds and bazaars",
    seed: 29,
    speed: 11,
    skyTop: "#5d9ad8",
    skyMid: "#a4cbe6",
    skyHorizon: "#e6efe4",
    fogNear: 40,
    fogFar: 190,
    sunColor: "#fff0cf",
    sunIntensity: 2.0,
    sunDir: [0.55, 0.7, -0.3],
    hemiSky: "#d7e7f6",
    hemiGround: "#7a8a52",
    hemiIntensity: 0.95,
    ambient: 0.58,
    trees: 13,
    palms: 5,
    houses: 6.5,
    shops: 1.1,
    poles: true,
    highway: false,
    road: "#44464b",
    fields: ["#5c9c43", "#6aa748", "#7db04b", "#4c8a3d", "#8fae48"],
    water: 0.22,
    treeColors: ["#2d742f", "#3a8537", "#25652b", "#448f3a"],
    cloudColor: "#fbfdff",
    cloudCount: 26,
    traffic: 2,
    shadow: 0.25,
    wallColors: ["#e8dcc0", "#d6c3a0", "#c9d8c2", "#e3b9a0", "#d9e3ea", "#c7b08f"],
    roofColors: ["#8a939c", "#9c5a3f", "#6f7a84", "#a89b8a", "#5b7f5e"],
  },
  highway: {
    label: "Highway Journey",
    blurb: "Four-lane expressway with a median",
    seed: 47,
    speed: 25,
    skyTop: "#2f7fd8",
    skyMid: "#7cb5ea",
    skyHorizon: "#d9ecf8",
    fogNear: 70,
    fogFar: 260,
    sunColor: "#fff6e0",
    sunIntensity: 2.5,
    sunDir: [-0.35, 0.85, -0.2],
    hemiSky: "#d2e8ff",
    hemiGround: "#8a9a62",
    hemiIntensity: 0.9,
    ambient: 0.55,
    trees: 4.5,
    palms: 1.5,
    houses: 0.6,
    shops: 0,
    poles: false,
    highway: true,
    road: "#303236",
    fields: ["#7fae4b", "#8db851", "#6fa145", "#a3b655", "#92ad4e"],
    water: 0.04,
    treeColors: ["#37803a", "#448c3d", "#2c6e30", "#5ba046"],
    cloudColor: "#ffffff",
    cloudCount: 30,
    traffic: 3,
    shadow: 0.2,
    wallColors: ["#eee6d2", "#d6dfe6", "#e8d2bd"],
    roofColors: ["#8f98a3", "#9a6a52"],
  },
  sunset: {
    label: "Sunset Journey",
    blurb: "Golden hour over the delta",
    seed: 83,
    speed: 16,
    skyTop: "#2c3f7e",
    skyMid: "#d9764e",
    skyHorizon: "#ffc97c",
    fogNear: 35,
    fogFar: 210,
    sunColor: "#ffb36b",
    sunIntensity: 2.6,
    sunDir: [-0.35, 0.16, -0.95],
    hemiSky: "#ffcf9e",
    hemiGround: "#5a5a3e",
    hemiIntensity: 0.75,
    ambient: 0.45,
    trees: 9,
    palms: 4,
    houses: 2.6,
    shops: 0.5,
    poles: true,
    highway: false,
    road: "#37343a",
    fields: ["#6f8a3c", "#7e8f3d", "#8c8f40", "#5f7e38", "#9a9440"],
    water: 0.15,
    treeColors: ["#3b5e2b", "#46692f", "#2f4f26", "#55702f"],
    cloudColor: "#ffc8a0",
    cloudCount: 30,
    traffic: 2,
    shadow: 0.34,
    wallColors: ["#e6c8a0", "#dfc0a8", "#e9d4b0", "#d0b394"],
    roofColors: ["#8a7f7a", "#a05a3c", "#6e6a6e"],
  },
};

/* ------------------------------------------------------------------ */
/*  Procedural strip generation                                        */
/* ------------------------------------------------------------------ */

export const STRIP = 360;

interface Item {
  p: [number, number, number];
  s: [number, number, number];
  c?: string;
  ry?: number;
}

interface StripData {
  boxes: Item[];
  cyls: Item[];
  canopies: Item[];
  umbrellas: Item[];
  roofs: Item[];
  blobs: Item[];
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateStrip(mode: SceneryMode): StripData {
  const cfg = MODES[mode];
  const S = STRIP;
  const rnd = mulberry32(cfg.seed);
  const R = (a: number, b: number) => a + (b - a) * rnd();
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const boxes: Item[] = [];
  const cyls: Item[] = [];
  const canopies: Item[] = [];
  const umbrellas: Item[] = [];
  const roofs: Item[] = [];
  const blobs: Item[] = [];

  const hw = cfg.highway;
  const roadL = -1.8;
  const roadR = hw ? 13.4 : 5.4;
  const roadC = (roadL + roadR) / 2;
  const half = S / 2;

  // Road surface, shoulders, edge lines
  boxes.push({ p: [roadC, 0, 0], s: [roadR - roadL, 0.06, S], c: cfg.road });
  boxes.push({ p: [roadL - 0.7, 0, 0], s: [1.4, 0.045, S], c: "#9a8a68" });
  boxes.push({ p: [roadR + 0.7, 0, 0], s: [1.4, 0.045, S], c: "#9a8a68" });
  boxes.push({ p: [roadL + 0.15, 0.06, 0], s: [0.14, 0.025, S], c: "#e9e9e4" });
  boxes.push({ p: [roadR - 0.15, 0.06, 0], s: [0.14, 0.025, S], c: "#e9e9e4" });
  const dashX = hw ? [1.8, 9.8] : [1.8];
  for (const dx of dashX)
    for (let z = -half + 4; z < half; z += 8)
      boxes.push({ p: [dx, 0.06, z], s: [0.16, 0.025, 3.2], c: "#f0efe6" });
  if (hw) {
    // Median barrier + shrubs
    boxes.push({ p: [5.8, 0, 0], s: [0.9, 0.85, S], c: "#bdbcb4" });
    for (let z = -half + 3; z < half; z += 6)
      canopies.push({ p: [5.8, 1.05, z], s: [0.55, 0.45, 0.55], c: pick(cfg.treeColors) });
    // Lamp posts on the median
    for (let z = -half + 10; z < half; z += 36) {
      cyls.push({ p: [5.8, 0.8, z], s: [0.2, 8.5, 0.2], c: "#8c9196" });
      boxes.push({ p: [5.1, 9.2, z], s: [1.6, 0.16, 0.3], c: "#8c9196" });
      boxes.push({ p: [4.5, 9.0, z], s: [0.5, 0.18, 0.9], c: "#f4f0d8" });
      boxes.push({ p: [7.1, 9.2, z], s: [1.6, 0.16, 0.3], c: "#8c9196" });
      boxes.push({ p: [7.6, 9.0, z], s: [0.5, 0.18, 0.9], c: "#f4f0d8" });
    }
    // Guardrails
    boxes.push({ p: [roadL - 0.3, 0.45, 0], s: [0.1, 0.35, S], c: "#c3c8cc" });
    boxes.push({ p: [roadR + 0.3, 0.45, 0], s: [0.1, 0.35, S], c: "#c3c8cc" });
    for (let z = -half + 2; z < half; z += 4) {
      cyls.push({ p: [roadL - 0.3, 0, z], s: [0.1, 0.8, 0.1], c: "#7c8288" });
      cyls.push({ p: [roadR + 0.3, 0, z], s: [0.1, 0.8, 0.1], c: "#7c8288" });
    }
    // Overhead gantry sign
    const gz = -60;
    cyls.push({ p: [-2.6, 0, gz], s: [0.45, 7.2, 0.45], c: "#7e858c" });
    cyls.push({ p: [14.2, 0, gz], s: [0.45, 7.2, 0.45], c: "#7e858c" });
    boxes.push({ p: [5.8, 6.4, gz], s: [17.2, 0.5, 0.5], c: "#7e858c" });
    boxes.push({ p: [4.0, 4.6, gz], s: [8.5, 2.4, 0.15], c: "#1d7a4a" });
    boxes.push({ p: [4.0, 5.9, gz + 0.1], s: [6.5, 0.28, 0.05], c: "#f2f2ee" });
    boxes.push({ p: [4.0, 5.2, gz + 0.1], s: [4.5, 0.28, 0.05], c: "#f2f2ee" });
    boxes.push({ p: [4.0, 4.6, gz + 0.1], s: [5.5, 0.22, 0.05], c: "#f2f2ee" });
    // Billboards
    const bc = ["#e9c46a", "#e76f51", "#2a9d8f", "#f4a261"];
    for (let i = 0; i < 3; i++) {
      const z = -half + 40 + i * 120 + R(-20, 20);
      const side = i % 2 === 0 ? -1 : 1;
      const x = side < 0 ? roadL - 14 : roadR + 14;
      cyls.push({ p: [x, 0, z - 2.5], s: [0.35, 7, 0.35], c: "#6b7075" });
      cyls.push({ p: [x, 0, z + 2.5], s: [0.35, 7, 0.35], c: "#6b7075" });
      boxes.push({ p: [x, 5.8, z], s: [0.25, 3.4, 8.5], c: pick(bc) });
    }
  }

  // Field patchwork with ponds
  const bands = [10, 16, 28, 60, 120];
  const cell = 18;
  for (const side of [-1, 1]) {
    let edge = side < 0 ? roadL - 1.4 : roadR + 1.4;
    bands.forEach((w, bi) => {
      for (let z = -half; z < half; z += cell) {
        const water = bi < 3 && rnd() < cfg.water;
        const c = water ? pick(["#4f93a8", "#5aa0b3", "#468aa0"]) : pick(cfg.fields);
        boxes.push({ p: [edge + (side * w) / 2, 0, z + cell / 2], s: [w, water ? 0.02 : 0.035, cell], c });
      }
      edge += side * w;
    });
  }

  // Houses
  const spots: { x: number; z: number; r: number }[] = [];
  const houseN = Math.round((cfg.houses * S) / 100);
  for (let i = 0; i < houseN; i++) {
    const side = rnd() < 0.55 ? -1 : 1;
    const w = R(4, 7);
    const d = R(4, 6);
    const wallH = R(2.4, 3);
    const roofH = R(1.2, 1.9);
    const dist = R(8, 34);
    const x = side < 0 ? roadL - dist : roadR + dist;
    const z = R(-half, half);
    spots.push({ x, z, r: Math.max(w, d) * 0.9 + 1.5 });
    boxes.push({ p: [x, 0, z], s: [w, wallH, d], c: pick(cfg.wallColors) });
    roofs.push({ p: [x, wallH, z], s: [w * 1.25, roofH, d * 1.25], c: pick(cfg.roofColors) });
    const fx = x + (side < 0 ? w / 2 + 0.02 : -w / 2 - 0.02);
    boxes.push({ p: [fx, 0, z + d * 0.18], s: [0.05, 1.9, 0.95], c: "#5a3d2a" });
    boxes.push({ p: [fx, 1.1, z - d * 0.22], s: [0.05, 0.75, 0.85], c: "#7aa3b8" });
    blobs.push({ p: [x + 0.8, 0, z + 0.8], s: [Math.max(w, d) * 0.85, 1, Math.max(w, d) * 0.85] });
  }

  // Shops (roadside clusters)
  const shopColors = ["#e76f51", "#2a9d8f", "#e9c46a", "#4a7fb5", "#c94f7c", "#f4a261"];
  const clusters = Math.round((cfg.shops * S) / 100);
  for (let i = 0; i < clusters; i++) {
    const side = rnd() < 0.7 ? -1 : 1;
    const z0 = R(-half + 20, half - 20);
    const n = 2 + Math.floor(rnd() * 4);
    const x = side < 0 ? roadL - 4.8 : roadR + 4.8;
    for (let k = 0; k < n; k++) {
      const z = z0 + k * 3.4;
      const frontX = x + (side < 0 ? 1.8 : -1.8);
      boxes.push({ p: [x, 0, z], s: [3.6, 2.8, 3.3], c: pick(cfg.wallColors) });
      boxes.push({ p: [frontX + (side < 0 ? 0.02 : -0.02), 0.2, z], s: [0.06, 1.7, 2.5], c: "#3a2e28" });
      boxes.push({ p: [frontX + (side < 0 ? 0.55 : -0.55), 2.35, z], s: [1.3, 0.08, 3.3], c: pick(shopColors) });
      boxes.push({ p: [frontX, 2.55, z], s: [0.1, 0.55, 2.7], c: pick(shopColors) });
      roofs.push({ p: [x, 2.8, z], s: [4.4, 0.9, 4.1], c: pick(cfg.roofColors) });
      boxes.push({ p: [frontX + (side < 0 ? 0.3 : -0.3), 0.4, z + 0.5], s: [0.4, 0.5, 0.6], c: pick(shopColors) });
      spots.push({ x, z, r: 3.4 });
    }
  }

  // Trees
  const free = (x: number, z: number) => spots.every((s) => Math.hypot(s.x - x, s.z - z) > s.r);
  const treeN = Math.round((cfg.trees * S) / 100);
  for (let i = 0; i < treeN * 2; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const dist = 2.2 + Math.pow(rnd(), 1.7) * 70;
    const x = side < 0 ? roadL - dist : roadR + dist;
    const z = R(-half, half);
    if (!free(x, z)) continue;
    const h = R(4.5, 8.5);
    const col = pick(cfg.treeColors);
    cyls.push({ p: [x, 0, z], s: [0.4, h * 0.5, 0.4], c: "#5b4632" });
    canopies.push({ p: [x, h * 0.5 + h * 0.12, z], s: [h * 0.36, h * 0.3, h * 0.36], c: col });
    if (rnd() < 0.6) canopies.push({ p: [x + R(-0.8, 0.8), h * 0.5 + h * 0.34, z + R(-0.8, 0.8)], s: [h * 0.26, h * 0.22, h * 0.26], c: pick(cfg.treeColors) });
    blobs.push({ p: [x + 0.5, 0, z + 0.5], s: [h * 0.34, 1, h * 0.34] });
  }
  const palmN = Math.round((cfg.palms * S) / 100);
  for (let i = 0; i < palmN * 2; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const dist = 3 + Math.pow(rnd(), 1.5) * 55;
    const x = side < 0 ? roadL - dist : roadR + dist;
    const z = R(-half, half);
    if (!free(x, z)) continue;
    const h = R(7, 11);
    cyls.push({ p: [x, 0, z], s: [0.34, h, 0.34], c: "#7b6a55" });
    umbrellas.push({ p: [x, h - 0.4, z], s: [3.4, 1.7, 3.4], c: pick(["#3f8a3c", "#4a9a3f", "#357a35"]) });
    blobs.push({ p: [x + 0.4, 0, z + 0.4], s: [1.5, 1, 1.5] });
  }
  // Far tree-line
  for (let i = 0; i < 60; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const dist = R(78, 118);
    const x = side < 0 ? roadL - dist : roadR + dist;
    const h = R(11, 17);
    const z = R(-half, half);
    cyls.push({ p: [x, 0, z], s: [0.9, h * 0.4, 0.9], c: "#5b4632" });
    canopies.push({ p: [x, h * 0.5, z], s: [h * 0.4, h * 0.34, h * 0.4], c: pick(cfg.treeColors) });
  }

  // Utility poles
  if (cfg.poles) {
    for (let z = -half + 6; z < half; z += 30) {
      cyls.push({ p: [roadL - 2.2, 0, z], s: [0.22, 7.2, 0.22], c: "#7f776a" });
      boxes.push({ p: [roadL - 2.2, 6.7, z], s: [0.14, 0.14, 2.2], c: "#5c5649" });
      boxes.push({ p: [roadL - 2.2, 6.0, z], s: [0.14, 0.12, 1.6], c: "#5c5649" });
      blobs.push({ p: [roadL - 2.0, 0, z + 0.3], s: [0.45, 1, 0.45] });
    }
  }

  return { boxes, cyls, canopies, umbrellas, roofs, blobs };
}

/* ------------------------------------------------------------------ */
/*  Shared geometry / materials                                        */
/* ------------------------------------------------------------------ */

let _geo: Record<string, THREE.BufferGeometry> | null = null;
function geos() {
  if (_geo) return _geo;
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  cyl.translate(0, 0.5, 0);
  const canopy = new THREE.IcosahedronGeometry(1, 1);
  const umb = new THREE.ConeGeometry(1, 0.5, 8);
  umb.translate(0, 0.25, 0);
  const roof = new THREE.ConeGeometry(0.7071, 1, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 0.5, 0);
  const blob = new THREE.CircleGeometry(1, 14);
  blob.rotateX(-Math.PI / 2);
  _geo = { box, cyl, canopy, umb, roof, blob };
  return _geo;
}

function Inst({
  geo,
  mat,
  items,
  y = 0,
}: {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  items: Item[];
  y?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    items.forEach((it, i) => {
      o.position.set(it.p[0], it.p[1] + y, it.p[2]);
      o.rotation.set(0, it.ry ?? 0, 0);
      o.scale.set(it.s[0], it.s[1], it.s[2]);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, col.set(it.c ?? "#ffffff"));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [items, y]);
  if (items.length === 0) return null;
  return <instancedMesh ref={ref} args={[geo, mat, items.length]} frustumCulled={false} />;
}

function Strip({ data, mode }: { data: StripData; mode: SceneryMode }) {
  const g = geos();
  const mats = useMemo(
    () => ({
      solid: new THREE.MeshLambertMaterial({ color: "#ffffff" }),
      flat: new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }),
      shadow: new THREE.MeshBasicMaterial({
        color: "#000000",
        transparent: true,
        opacity: MODES[mode].shadow,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    }),
    [mode],
  );
  return (
    <group>
      <Inst geo={g.box} mat={mats.solid} items={data.boxes} />
      <Inst geo={g.cyl} mat={mats.solid} items={data.cyls} />
      <Inst geo={g.roof} mat={mats.flat} items={data.roofs} />
      <Inst geo={g.canopy} mat={mats.flat} items={data.canopies} />
      <Inst geo={g.umb} mat={mats.flat} items={data.umbrellas} />
      <Inst geo={g.blob} mat={mats.shadow} items={data.blobs} y={0.07} />
    </group>
  );
}

export function Scenery({ mode, motion }: { mode: SceneryMode; motion: MutableRefObject<Motion> }) {
  const data = useMemo(() => generateStrip(mode), [mode]);
  const a = useRef<THREE.Group>(null);
  const b = useRef<THREE.Group>(null);
  useFrame(() => {
    const o = motion.current.offset;
    const S = STRIP;
    if (a.current) a.current.position.z = (o % (2 * S)) - S;
    if (b.current) b.current.position.z = ((o + S) % (2 * S)) - S;
  });
  return (
    <>
      <group ref={a}>
        <Strip data={data} mode={mode} />
      </group>
      <group ref={b}>
        <Strip data={data} mode={mode} />
      </group>
      {/* Base ground so gaps never show void */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[1400, 1400]} />
        <meshBasicMaterial color="#4c7f3a" />
      </mesh>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Sky, sun, clouds                                                   */
/* ------------------------------------------------------------------ */

export function Sky({ mode }: { mode: SceneryMode }) {
  const cfg = MODES[mode];
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          top: { value: new THREE.Color(cfg.skyTop) },
          mid: { value: new THREE.Color(cfg.skyMid) },
          hor: { value: new THREE.Color(cfg.skyHorizon) },
        },
        vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP;
          void main(){ float h = clamp(vP.y, 0.0, 1.0);
            vec3 c = mix(hor, mid, smoothstep(0.0, 0.28, h));
            c = mix(c, top, smoothstep(0.22, 0.85, h));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [cfg],
  );
  const dir = useMemo(() => new THREE.Vector3(...cfg.sunDir).normalize().multiplyScalar(420), [cfg]);
  const sunSize = mode === "sunset" ? 30 : 16;
  return (
    <group>
      <mesh material={mat} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[480, 24, 16]} />
      </mesh>
      <mesh position={dir}>
        <sphereGeometry args={[sunSize, 16, 12]} />
        <meshBasicMaterial color={mode === "sunset" ? "#ffd9a0" : "#fffbe8"} fog={false} toneMapped={false} />
      </mesh>
      <mesh position={dir}>
        <sphereGeometry args={[sunSize * 2.4, 16, 12]} />
        <meshBasicMaterial color={cfg.sunColor} transparent opacity={0.22} fog={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function Clouds({ mode, motion }: { mode: SceneryMode; motion: MutableRefObject<Motion> }) {
  const cfg = MODES[mode];
  const ref = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const rnd = mulberry32(cfg.seed + 5);
    const arr: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
    const groups = Math.ceil(cfg.cloudCount / 4);
    for (let g = 0; g < groups; g++) {
      const cx = (rnd() - 0.5) * 800;
      const cz = (rnd() - 0.5) * 800;
      const cy = 75 + rnd() * 70;
      for (let k = 0; k < 4; k++)
        arr.push({
          x: cx + (rnd() - 0.5) * 50,
          y: cy + (rnd() - 0.5) * 6,
          z: cz + (rnd() - 0.5) * 28,
          sx: 20 + rnd() * 22,
          sy: 6 + rnd() * 5,
          sz: 12 + rnd() * 10,
        });
    }
    return arr;
  }, [cfg]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const update = () => {
    const m = ref.current;
    if (!m) return;
    const drift = motion.current.offset * 0.04;
    items.forEach((it, i) => {
      const z = ((it.z + drift + 400) % 800) - 400;
      dummy.position.set(it.x, it.y, z);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(update);
  useFrame(() => {
    if (motion.current.v > 0.01) update();
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 1]} />
      <meshBasicMaterial color={cfg.cloudColor} transparent opacity={0.82} fog={false} depthWrite={false} />
    </instancedMesh>
  );
}

/* ------------------------------------------------------------------ */
/*  Oncoming traffic                                                   */
/* ------------------------------------------------------------------ */

type VKind = "truck" | "car" | "bus";

function Vehicle({ kind, color }: { kind: VKind; color: string }) {
  if (kind === "car")
    return (
      <group>
        <mesh position={[0, 0.7, 0]}>
          <boxGeometry args={[1.8, 0.8, 4.2]} />
          <meshLambertMaterial color={color} />
        </mesh>
        <mesh position={[0, 1.35, 0.1]}>
          <boxGeometry args={[1.55, 0.6, 2.3]} />
          <meshLambertMaterial color="#9fc3d8" />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <boxGeometry args={[1.6, 0.35, 3.8]} />
          <meshLambertMaterial color="#1d1d20" />
        </mesh>
        <mesh position={[0, 0.8, 2.12]}>
          <boxGeometry args={[1.5, 0.18, 0.05]} />
          <meshBasicMaterial color="#fff6c8" toneMapped={false} />
        </mesh>
      </group>
    );
  const long = kind === "bus";
  const len = long ? 10 : 6.2;
  return (
    <group>
      <mesh position={[0, 0.5, 0]}>
        <boxGeometry args={[2.2, 0.7, len + 1]} />
        <meshLambertMaterial color="#1d1d20" />
      </mesh>
      <mesh position={[0, long ? 2.2 : 2.1, long ? 0 : -1.1]}>
        <boxGeometry args={[2.5, long ? 2.8 : 2.8, long ? len : len - 2.6]} />
        <meshLambertMaterial color={color} />
      </mesh>
      {!long && (
        <mesh position={[0, 1.7, len / 2 - 0.9]}>
          <boxGeometry args={[2.4, 2.0, 2.0]} />
          <meshLambertMaterial color={color === "#d4452f" ? "#2c6fb0" : "#d4452f"} />
        </mesh>
      )}
      {long && (
        <mesh position={[0, 2.6, len / 2 + 0.01]}>
          <boxGeometry args={[2.3, 1.0, 0.05]} />
          <meshLambertMaterial color="#9fc3d8" />
        </mesh>
      )}
      <mesh position={[0, 1.0, len / 2 + 0.55]}>
        <boxGeometry args={[2.0, 0.2, 0.06]} />
        <meshBasicMaterial color="#fff6c8" toneMapped={false} />
      </mesh>
    </group>
  );
}

export function Traffic({ mode, motion }: { mode: SceneryMode; motion: MutableRefObject<Motion> }) {
  const cfg = MODES[mode];
  const specs = useMemo(() => {
    const rnd = mulberry32(cfg.seed + 99);
    const kinds: VKind[] = ["truck", "car", "bus", "car"];
    const colors = ["#d4452f", "#2c6fb0", "#e9c46a", "#f2f2f0", "#3f9d6a"];
    return Array.from({ length: cfg.traffic }, (_, i) => ({
      kind: kinds[Math.floor(rnd() * kinds.length)],
      color: colors[Math.floor(rnd() * colors.length)],
      phase: (i / cfg.traffic) * 330 + rnd() * 40,
      x: cfg.highway ? (rnd() < 0.5 ? 8 : 11.6) : 3.6,
    }));
  }, [cfg]);
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const d = motion.current.offset + motion.current.own;
    specs.forEach((s, i) => {
      const g = refs.current[i];
      if (g) g.position.set(s.x, 0.06, ((s.phase + d) % 340) - 220);
    });
  });
  return (
    <>
      {specs.map((s, i) => (
        <group
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <Vehicle kind={s.kind} color={s.color} />
        </group>
      ))}
    </>
  );
}
