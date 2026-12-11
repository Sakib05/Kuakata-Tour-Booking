import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  DRIVER_SEAT_DZ,
  WHEEL_DZ,
  WHEEL_R_RING,
  WHEEL_TILT,
  WHEEL_Y,
  type Gender,
} from "@/lib/layout";

/**
 * Procedural, realistically proportioned seated humans.
 *
 * Everything is authored in SEAT-LOCAL space: origin on the cabin floor under the
 * seat centre, +Y up, the person faces -Z (towards the front of the bus).
 * Limbs are tapered capsules solved with two-bone IK, so hands really rest on the
 * thighs / grip the steering wheel and knees bend naturally. Each person is baked
 * into one vertex-coloured geometry (1 draw call) and geometries are cached per
 * look, so 45 passengers + the driver stay cheap on mobile GPUs.
 */

type V = THREE.Vector3;
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);

/* ----------------------------- geometry helpers ---------------------------- */

function paint(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Ellipsoid centred at c with radii r. */
function ball(c: V, r: [number, number, number], color: string, w = 12, h = 9, rotX = 0) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(r[0], r[1], r[2]);
  if (rotX) g.rotateX(rotX);
  g.translate(c.x, c.y, c.z);
  return paint(g, color);
}

/** Tapered round limb from a to b. */
function limb(a: V, b: V, r1: number, r2: number, color: string, seg = 9) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r2, r1, Math.max(len, 0.001), seg, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V3(1, 1, 1));
  g.applyMatrix4(m);
  return paint(g, color);
}

/** Elliptical tapered tube (torso). rz/rx ratio gives body depth. */
function ellTube(a: V, b: V, rxA: number, rzA: number, rxB: number, rzB: number, color: string, seg = 14) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(rxB, rxA, len, seg, 1, false);
  g.scale(1, 1, (rzA / rxA + rzB / rxB) / 2);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V3(1, 1, 1)));
  return paint(g, color);
}

/** Two-bone IK. Returns the middle joint (elbow / knee). */
function ik(root: V, target: V, l1: number, l2: number, pole: V): V {
  const d = target.clone().sub(root);
  let dist = d.length();
  const max = l1 + l2 - 0.003;
  if (dist > max) {
    d.setLength(max);
    dist = max;
  }
  const dir = d.clone().normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  return root.clone().add(dir.clone().multiplyScalar(a)).add(pp.multiplyScalar(h));
}

/* --------------------------------- looks ---------------------------------- */

export interface Look {
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  shoe: string;
  hairStyle: number;
  handPose: number;
  sleeves: "short" | "long";
  kurti: boolean;
}

const SKIN = ["#c98f66", "#b97c53", "#d6a07a", "#a86d48", "#c08560", "#e0b08a"];
const HAIR = ["#15110e", "#1d1612", "#2a1d14", "#0f0d0c", "#231a14", "#3a2a1c"];

const MALE_TOP = ["#2f5d8c", "#6f8a52", "#b9b9b3", "#8f3d3d", "#3d4452", "#d8c9a6", "#3f7d79", "#5b4b8a"];
const MALE_BOTTOM = ["#23262d", "#3a3f4b", "#4b4137", "#1f2a3d", "#2d3a34"];
const FEMALE_TOP = ["#b04a6b", "#d9a441", "#5a8f7b", "#7a5aa6", "#c96a4a", "#e6d5c3", "#3f6fa0", "#a0446a"];
const FEMALE_BOTTOM = ["#2a2a35", "#3c3350", "#2d4a47", "#5a4636", "#ede6d8"];

export const LOOK_VARIANTS = 8;

export function lookFor(gender: Gender, variant: number): Look {
  const i = ((variant % LOOK_VARIANTS) + LOOK_VARIANTS) % LOOK_VARIANTS;
  if (gender === "male") {
    return {
      skin: SKIN[i % SKIN.length],
      hair: HAIR[(i * 3) % HAIR.length],
      top: MALE_TOP[i % MALE_TOP.length],
      bottom: MALE_BOTTOM[(i * 2) % MALE_BOTTOM.length],
      shoe: i % 3 === 0 ? "#3a2a20" : "#16161a",
      hairStyle: i % 3,
      handPose: i % 2,
      sleeves: i % 4 === 1 ? "long" : "short",
      kurti: false,
    };
  }
  return {
    skin: SKIN[(i + 2) % SKIN.length],
    hair: HAIR[(i * 5 + 1) % HAIR.length],
    top: FEMALE_TOP[i % FEMALE_TOP.length],
    bottom: FEMALE_BOTTOM[(i * 3) % FEMALE_BOTTOM.length],
    shoe: i % 2 ? "#4a3326" : "#1b1a1f",
    hairStyle: i % 3,
    handPose: (i + 1) % 2,
    sleeves: "long",
    kurti: i % 2 === 0,
  };
}

export function variantOf(label: string): number {
  let h = 2166136261;
  for (let i = 0; i < label.length; i++) {
    h ^= label.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % LOOK_VARIANTS;
}

/* ------------------------------- the builder ------------------------------- */

type Pose = { kind: "passenger" } | { kind: "driver" };

interface Built {
  body: THREE.BufferGeometry;
  /** Head is separate so the driver can glance around. Pivot is at the neck. */
  head: THREE.BufferGeometry;
  pivot: V;
}

function build(gender: Gender, look: Look, pose: Pose): Built {
  const F = gender === "female";
  const driver = pose.kind === "driver";

  // anatomy ------------------------------------------------------------
  const seatTop = driver ? 0.51 : 0.48;
  const shX = F ? 0.158 : 0.182; // shoulder joint half-width
  const chestRx = F ? 0.138 : 0.163;
  const chestRz = F ? 0.088 : 0.098;
  const waistRx = F ? 0.112 : 0.143;
  const waistRz = F ? 0.074 : 0.088;
  const pelvisRx = F ? 0.168 : 0.158;
  const hipX = 0.087;
  const thighR = F ? 0.068 : 0.072;
  const upperR = F ? 0.033 : 0.04;
  const foreR = F ? 0.027 : 0.033;
  const hr = F ? 0.086 : 0.092; // head radius
  const L_THIGH = 0.43;
  const L_SHIN = 0.44;
  const L_UP = F ? 0.265 : 0.285;
  const L_FORE = F ? 0.24 : 0.26;

  const pelvisZ = driver ? 0.0 : 0.02;
  const neckZ = driver ? 0.0 : 0.07;
  const pelvis = V3(0, seatTop + 0.075, pelvisZ);
  const neckBase = V3(0, pelvis.y + (F ? 0.5 : 0.52), neckZ);

  const body: THREE.BufferGeometry[] = [];
  const head: THREE.BufferGeometry[] = [];

  const topC = look.top;
  const botC = look.bottom;
  const skin = look.skin;

  // torso ----------------------------------------------------------------
  body.push(ball(pelvis, [pelvisRx, 0.098, 0.125], look.kurti ? topC : botC, 14, 10));
  body.push(
    ellTube(
      pelvis.clone().add(V3(0, 0.03, 0)),
      neckBase.clone().add(V3(0, -0.075, 0)),
      waistRx + 0.01,
      waistRz + 0.01,
      chestRx,
      chestRz,
      topC,
      16,
    ),
  );
  // waist narrowing + chest/shoulder mass
  body.push(ball(neckBase.clone().add(V3(0, -0.075, 0.0)), [chestRx + 0.012, 0.075, chestRz + 0.004], topC, 14, 10));
  body.push(ball(neckBase.clone().add(V3(0, -0.04, 0.0)), [shX + 0.03, 0.05, chestRz - 0.012], topC, 14, 8));
  if (F) body.push(ball(neckBase.clone().add(V3(0, -0.15, -0.045)), [0.115, 0.05, 0.05], topC, 12, 8));
  // lap drape of a kurti / long top
  if (look.kurti) body.push(ball(V3(0, pelvis.y + 0.045, pelvisZ - 0.115), [0.162, 0.052, 0.2], topC, 12, 8, 0.06));

  // neck + collar ----------------------------------------------------------
  body.push(limb(neckBase.clone().add(V3(0, -0.04, 0)), neckBase.clone().add(V3(0, 0.075, -0.004)), 0.042, 0.036, skin, 10));
  if (!F) {
    const collar = new THREE.TorusGeometry(0.056, 0.013, 6, 14);
    collar.rotateX(Math.PI / 2);
    collar.translate(neckBase.x, neckBase.y - 0.012, neckBase.z - 0.002);
    body.push(paint(collar, topC));
  }

  // legs --------------------------------------------------------------------
  for (const s of [1, -1]) {
    const hip = V3(s * hipX, pelvis.y - 0.015, pelvisZ);
    let ankle: V;
    if (!driver) ankle = V3(s * 0.098, 0.09, pelvisZ - 0.43);
    else ankle = s > 0 ? V3(s * 0.095, 0.125, -0.5) : V3(s * 0.095, 0.09, -0.5);
    const knee = ik(hip, ankle, L_THIGH, L_SHIN, V3(s * 0.12, 1, -0.9));
    body.push(limb(hip, knee, thighR, thighR * 0.79, botC, 10));
    body.push(ball(knee, [thighR * 0.79, thighR * 0.79, thighR * 0.79], botC, 9, 7));
    body.push(limb(knee, ankle, thighR * 0.78, 0.04, botC, 9));
    // shoe
    const toe = ankle.clone().add(V3(0, -0.04, -0.045));
    body.push(ball(V3(ankle.x, toe.y + 0.0, toe.z), [0.047, 0.04, 0.108], look.shoe, 10, 7));
    body.push(ball(V3(ankle.x, ankle.y - 0.005, ankle.z + 0.01), [0.042, 0.04, 0.05], look.shoe, 8, 6));
  }

  // arms --------------------------------------------------------------------
  for (const s of [1, -1]) {
    const shoulder = V3(s * shX, neckBase.y - 0.048, neckBase.z + 0.002);
    let hand: V;
    if (driver) {
      // grip the steering wheel at roughly "ten and two"
      const phi = s > 0 ? (25 * Math.PI) / 180 : (155 * Math.PI) / 180;
      const r = WHEEL_R_RING;
      const wc = V3(0, WHEEL_Y, -(DRIVER_SEAT_DZ - WHEEL_DZ));
      hand = wc.add(V3(r * Math.cos(phi), r * Math.sin(phi) * Math.cos(WHEEL_TILT), r * Math.sin(phi) * Math.sin(WHEEL_TILT)));
    } else if (look.handPose === 0) {
      hand = V3(s * 0.105, pelvis.y + 0.1, pelvisZ - 0.2); // resting on thighs
    } else {
      hand = V3(s * 0.05, pelvis.y + 0.105, pelvisZ - 0.15); // folded in lap
    }
    const elbow = ik(shoulder, hand, L_UP, L_FORE, V3(s * 0.55, -1, 0.35));

    const longSleeve = look.sleeves === "long";
    // upper arm
    const upperEnd = longSleeve ? elbow : shoulder.clone().lerp(elbow, 0.78);
    body.push(limb(shoulder, upperEnd, upperR * 1.08, upperR, topC, 9));
    if (!longSleeve) body.push(limb(upperEnd, elbow, upperR, foreR * 1.05, skin, 8));
    body.push(ball(shoulder, [upperR * 1.25, upperR * 1.25, upperR * 1.25], topC, 9, 7));
    body.push(ball(elbow, [foreR * 1.1, foreR * 1.1, foreR * 1.1], longSleeve ? topC : skin, 8, 6));
    // forearm
    if (longSleeve && F) {
      const mid = elbow.clone().lerp(hand, 0.62);
      body.push(limb(elbow, mid, foreR * 1.08, foreR * 1.02, topC, 8));
      body.push(limb(mid, hand, foreR * 0.98, foreR * 0.82, skin, 8));
    } else if (longSleeve) {
      const mid = elbow.clone().lerp(hand, 0.85);
      body.push(limb(elbow, mid, foreR * 1.08, foreR * 1.0, topC, 8));
      body.push(limb(mid, hand, foreR * 0.95, foreR * 0.8, skin, 8));
    } else {
      body.push(limb(elbow, hand, foreR * 1.05, foreR * 0.8, skin, 8));
    }
    // hand
    const dir = hand.clone().sub(elbow).normalize();
    body.push(ball(hand.clone().add(dir.multiplyScalar(0.022)), [0.03, 0.02, 0.043], skin, 8, 6, driver ? 0 : 0.2));
  }

  // head ----------------------------------------------------------------------
  const H = neckBase.clone().add(V3(0, hr + 0.082, -0.008));
  head.push(ball(H, [hr * 0.95, hr * 1.12, hr * 1.04], skin, 18, 14));
  head.push(ball(H.clone().add(V3(0, -hr * 0.58, -hr * 0.1)), [hr * 0.76, hr * 0.56, hr * 0.8], skin, 14, 10));
  for (const s of [1, -1]) {
    head.push(ball(H.clone().add(V3(s * hr * 0.96, -0.006, 0.004)), [0.011, 0.026, 0.018], skin, 7, 6));
  }
  const frontZ = (x: number, y: number) => {
    const t = 1 - (x / (hr * 0.95)) ** 2 - (y / (hr * 1.12)) ** 2;
    return H.z - hr * 1.04 * Math.sqrt(Math.max(0.05, t));
  };
  head.push(ball(V3(H.x, H.y - 0.014, frontZ(0, -0.014) - 0.006), [0.0135, 0.021, 0.02], skin, 8, 6)); // nose
  for (const s of [1, -1]) {
    const ex = s * hr * 0.4;
    const ey = hr * 0.14;
    head.push(ball(V3(ex, H.y + ey, frontZ(ex, ey) + 0.003), [0.0105, 0.0075, 0.005], "#16100d", 7, 5)); // eyes
    head.push(ball(V3(ex, H.y + ey + 0.026, frontZ(ex, ey + 0.026) + 0.002), [0.017, 0.0035, 0.005], look.hair, 6, 4)); // brows
  }
  head.push(ball(V3(0, H.y - hr * 0.62, H.z - hr * 0.84), [0.019, 0.0045, 0.006], F ? "#9c4a52" : "#7e4545", 8, 5)); // mouth

  // hair
  const capTilt = F ? 0.38 : 0.5;
  const cap = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * (F ? 0.6 : 0.56));
  const hs = look.hairStyle;
  cap.scale(hr * (F ? 1.1 : 1.07), hr * (F ? 1.17 : 1.13 + (hs === 1 ? 0.06 : 0)), hr * (F ? 1.14 : 1.1));
  cap.rotateX(capTilt);
  cap.translate(H.x, H.y + 0.004, H.z + 0.012);
  head.push(paint(cap, look.hair));
  if (!F && hs === 2) head.push(ball(H.clone().add(V3(0, hr * 1.0, -hr * 0.3)), [hr * 0.78, hr * 0.26, hr * 0.62], look.hair, 10, 7, -0.25));
  if (F) {
    head.push(ball(H.clone().add(V3(0, -hr * 0.42, 0.028)), [hr * 1.1, hr * 1.45, hr * 0.86], look.hair, 12, 9));
    if (hs === 1) {
      head.push(ball(H.clone().add(V3(0, hr * 1.02, 0.045)), [0.05, 0.045, 0.05], look.hair, 10, 8)); // bun
    } else {
      for (const s of [1, -1]) {
        const top = V3(s * (hr * 0.92), H.y - 0.01, H.z - 0.004);
        const mid = V3(s * (shX - 0.028), neckBase.y - 0.05, neckBase.z - 0.018);
        const end = V3(s * (shX - 0.052), neckBase.y - (hs === 2 ? 0.2 : 0.27), neckBase.z - 0.075);
        head.push(limb(top, mid, 0.027, 0.03, look.hair, 8));
        head.push(limb(mid, end, 0.03, 0.02, look.hair, 8));
      }
    }
  }

  const pivot = neckBase.clone().add(V3(0, 0.06, 0.0));
  const bodyGeo = mergeGeometries(body, false)!;
  const headGeo = mergeGeometries(head, false)!;
  return { body: bodyGeo, head: headGeo, pivot };
}

/* ---------------------------------- cache ---------------------------------- */

const passengerCache = new Map<string, THREE.BufferGeometry>();

/** Whole seated passenger as a single geometry (seat-local coordinates). */
export function passengerGeometry(gender: Gender, variant: number): THREE.BufferGeometry {
  const key = `${gender}:${variant}`;
  let g = passengerCache.get(key);
  if (g) return g;
  const b = build(gender, lookFor(gender, variant), { kind: "passenger" });
  g = mergeGeometries([b.body, b.head], false)!;
  b.body.dispose();
  b.head.dispose();
  g.computeBoundingSphere();
  passengerCache.set(key, g);
  return g;
}

let driverCache: { body: THREE.BufferGeometry; head: THREE.BufferGeometry; pivot: V } | null = null;

/** The bus driver: young adult male, head geometry re-centred on the neck pivot. */
export function driverGeometry() {
  if (driverCache) return driverCache;
  const look: Look = {
    skin: "#bf8760",
    hair: "#120e0c",
    top: "#3b6fa5",
    bottom: "#25282f",
    shoe: "#141417",
    hairStyle: 1,
    handPose: 0,
    sleeves: "short",
    kurti: false,
  };
  const b = build("male", look, { kind: "driver" });
  b.head.translate(-b.pivot.x, -b.pivot.y, -b.pivot.z);
  driverCache = { body: b.body, head: b.head, pivot: b.pivot };
  return driverCache;
}

let _mat: THREE.MeshStandardMaterial | null = null;
export function peopleMaterial() {
  if (!_mat) _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });
  return _mat;
}
