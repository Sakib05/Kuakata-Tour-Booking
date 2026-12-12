import * as THREE from "three";
import { BUS_SPEED, LANE_X } from "./config";
import { lerp, mulberry32 } from "./math";
import { merge, type Part } from "./geometry";

/**
 * Surrounding traffic: extruded (bevelled, so rounded) car / SUV / truck / coach models, instanced per kind, with
 * spinning wheels and lane-locked movement. Each lane has ONE speed, so vehicles in the same lane never catch up with
 * each other, and no lane the bus drives in is ever used -> traffic cannot collide with the player's bus.
 */

type VKind = "sedan" | "suv" | "truck" | "coach";

interface Spec {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
  wheel: THREE.BufferGeometry;
  wheels: [number, number, number][];
  r: number;
  len: number;
  wid: number;
  colors: string[];
}

function extrude(pts: [number, number][], width: number, bevel = 0.07): THREE.BufferGeometry {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const depth = Math.max(0.01, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  g.rotateY(Math.PI / 2); // shape +x (front) -> world -z, depth -> x
  return g;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
/** Box in vehicle space: centre x, base y, centre z (front is -z). */
const vb = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): Part => ({
  g: BOX,
  m: new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d)),
  c,
});

function wheelGeo(r: number, w: number) {
  const tire = new THREE.CylinderGeometry(r, r, w, 14);
  tire.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.03, 10);
  hub.rotateZ(Math.PI / 2);
  const bolt = new THREE.BoxGeometry(w + 0.05, r * 0.2, r * 0.9);
  return merge([{ g: tire, c: "#141416" }, { g: hub, c: "#9aa0a6" }, { g: bolt, c: "#3c3f44" }]);
}

function build(kind: VKind): Spec {
  switch (kind) {
    case "sedan": {
      const body = merge([
        { g: extrude([[-2.25, 0.32], [-2.25, 0.82], [-1.95, 0.92], [-0.9, 0.96], [0.9, 0.96], [1.9, 0.86], [2.25, 0.72], [2.25, 0.34], [1.9, 0.3], [-1.9, 0.3]], 1.8) },
        { g: extrude([[-0.82, 1.34], [-0.7, 1.44], [0.5, 1.44], [0.72, 1.34]], 1.52, 0.04) },
      ]);
      const trim = merge([
        { g: extrude([[-1.0, 0.94], [-0.78, 1.36], [0.55, 1.36], [1.1, 0.94]], 1.62, 0.03), c: "#1b2633" },
        vb(0, 0.22, 0, 1.7, 0.2, 4.4, "#1a1a1d"),
      ]);
      const lamps = merge([
        vb(-0.62, 0.68, -2.27, 0.42, 0.14, 0.06, "#fff6d8"),
        vb(0.62, 0.68, -2.27, 0.42, 0.14, 0.06, "#fff6d8"),
        vb(-0.66, 0.74, 2.27, 0.4, 0.13, 0.06, "#ff2a1c"),
        vb(0.66, 0.74, 2.27, 0.4, 0.13, 0.06, "#ff2a1c"),
      ]);
      const x = 0.82;
      return { body, trim, lamps, wheel: wheelGeo(0.32, 0.22), wheels: [[-x, 0.32, -1.4], [x, 0.32, -1.4], [-x, 0.32, 1.4], [x, 0.32, 1.4]], r: 0.32, len: 4.5, wid: 1.8, colors: ["#d4452f", "#2c6fb0", "#f2f2f0", "#2b2f36", "#9aa3ab", "#7a1f2b", "#e2e4e6", "#3f6f8f"] };
    }
    case "suv": {
      const body = merge([
        { g: extrude([[-2.4, 0.4], [-2.4, 1.15], [-2.2, 1.26], [1.2, 1.3], [2.1, 1.12], [2.4, 0.96], [2.4, 0.42], [2.0, 0.36], [-2.0, 0.36]], 1.95) },
        { g: extrude([[-2.12, 1.86], [-2.05, 1.95], [0.7, 1.95], [0.98, 1.86]], 1.7, 0.04) },
      ]);
      const trim = merge([
        { g: extrude([[-2.3, 1.24], [-2.1, 1.88], [0.72, 1.88], [1.35, 1.24]], 1.78, 0.03), c: "#1b2633" },
        vb(0, 0.28, 0, 1.85, 0.25, 4.8, "#1a1a1d"),
      ]);
      const lamps = merge([
        vb(-0.7, 0.95, -2.42, 0.45, 0.16, 0.06, "#fff6d8"),
        vb(0.7, 0.95, -2.42, 0.45, 0.16, 0.06, "#fff6d8"),
        vb(-0.72, 1.0, 2.42, 0.4, 0.2, 0.06, "#ff2a1c"),
        vb(0.72, 1.0, 2.42, 0.4, 0.2, 0.06, "#ff2a1c"),
      ]);
      const x = 0.92;
      return { body, trim, lamps, wheel: wheelGeo(0.4, 0.26), wheels: [[-x, 0.4, -1.55], [x, 0.4, -1.55], [-x, 0.4, 1.6], [x, 0.4, 1.6]], r: 0.4, len: 4.8, wid: 1.95, colors: ["#f2f2f0", "#2b2f36", "#9aa3ab", "#3a4a3c", "#7a1f2b", "#d9d9d4"] };
    }
    case "truck": {
      const body = merge([
        { g: extrude([[2.3, 0.75], [2.3, 2.95], [3.55, 2.95], [4.2, 1.95], [4.25, 0.75]], 2.3) },
        { g: extrude([[-4.25, 1.0], [-4.25, 3.75], [2.1, 3.75], [2.1, 1.0]], 2.5, 0.05) },
      ]);
      const trim = merge([
        { g: extrude([[2.62, 1.8], [2.62, 2.75], [3.45, 2.75], [4.02, 1.95], [4.02, 1.8]], 2.36, 0.03), c: "#1b2633" },
        vb(0, 0.5, 0, 2.1, 0.45, 8.5, "#18181b"),
        vb(0, 0.7, -4.3, 2.3, 0.25, 0.25, "#26262a"),
      ]);
      const lamps = merge([
        vb(-0.8, 1.0, -4.27, 0.4, 0.2, 0.06, "#fff6d8"),
        vb(0.8, 1.0, -4.27, 0.4, 0.2, 0.06, "#fff6d8"),
        vb(-0.9, 1.1, 4.27, 0.3, 0.25, 0.06, "#ff2a1c"),
        vb(0.9, 1.1, 4.27, 0.3, 0.25, 0.06, "#ff2a1c"),
      ]);
      const x = 1.0;
      return { body, trim, lamps, wheel: wheelGeo(0.52, 0.3), wheels: [[-x, 0.52, -3.2], [x, 0.52, -3.2], [-x, 0.52, 2.0], [x, 0.52, 2.0], [-x, 0.52, 3.3], [x, 0.52, 3.3]], r: 0.52, len: 8.6, wid: 2.5, colors: ["#d4452f", "#2c6fb0", "#e9c46a", "#3f9d6a", "#d9d9d4", "#e08a2c"] };
    }
    default: {
      const body = merge([
        { g: extrude([[-5.5, 0.55], [-5.5, 3.3], [-5.2, 3.5], [4.8, 3.5], [5.5, 3.1], [5.5, 0.6], [5.0, 0.5]], 2.5, 0.09) },
      ]);
      const trim = merge([
        { g: extrude([[-5.3, 1.5], [-5.3, 3.0], [4.55, 3.0], [5.35, 2.55], [5.35, 1.5]], 2.56, 0.03), c: "#1b2633" },
        vb(0, 0.3, 0, 2.3, 0.3, 10.9, "#18181b"),
      ]);
      const lamps = merge([
        vb(-0.95, 0.85, -5.52, 0.5, 0.2, 0.06, "#fff6d8"),
        vb(0.95, 0.85, -5.52, 0.5, 0.2, 0.06, "#fff6d8"),
        vb(-0.95, 1.0, 5.52, 0.45, 0.25, 0.06, "#ff2a1c"),
        vb(0.95, 1.0, 5.52, 0.45, 0.25, 0.06, "#ff2a1c"),
      ]);
      const x = 1.08;
      return { body, trim, lamps, wheel: wheelGeo(0.52, 0.32), wheels: [[-x, 0.52, -3.6], [x, 0.52, -3.6], [-x, 0.52, 3.0], [x, 0.52, 3.0]], r: 0.52, len: 11, wid: 2.5, colors: ["#e9c46a", "#d94b3a", "#2c6fb0", "#f2f2f0", "#3f9d6a"] };
    }
  }
}

interface Lane {
  x: number;
  dir: 1 | -1;
  speed: number;
  gap: [number, number];
  share: number;
}

const LANES: Lane[] = [
  { x: LANE_X.pass, dir: 1, speed: BUS_SPEED + 7, gap: [55, 120], share: 0.34 },
  { x: LANE_X.onc1, dir: -1, speed: 17, gap: [45, 110], share: 0.3 },
  { x: LANE_X.onc2, dir: -1, speed: 25, gap: [60, 140], share: 0.36 },
];

interface Veh {
  kind: VKind;
  idx: number;
  lane: number;
  j: number;
  spin: number;
  color: THREE.Color;
}

const KINDS: VKind[] = ["sedan", "suv", "truck", "coach"];

export class TrafficSystem {
  readonly root = new THREE.Group();
  private specs = new Map<VKind, Spec>();
  private meshes = new Map<VKind, { body: THREE.InstancedMesh; trim: THREE.InstancedMesh; lamps: THREE.InstancedMesh; wheels: THREE.InstancedMesh; veh: Veh[] }>();
  private lanes: Veh[][] = [[], [], []];
  private shadows: THREE.InstancedMesh;
  private all: Veh[] = [];
  private rnd = mulberry32(4242);
  private bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.55 });
  private trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.5 });
  private lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.2 });
  private shadowGeo: THREE.BufferGeometry;
  private tmpA = new THREE.Matrix4();
  private tmpB = new THREE.Matrix4();
  private tmpC = new THREE.Matrix4();
  private tmpD = new THREE.Matrix4();
  private col = new THREE.Color();

  constructor(count: number, shadowMat: THREE.Material, offset: number) {
    const R = this.rnd;
    // vehicle -> kind assignment
    const per = LANES.map((l) => Math.max(1, Math.round(count * l.share)));
    const kindOf = () => {
      const r = R();
      return r < 0.4 ? "sedan" : r < 0.62 ? "suv" : r < 0.84 ? "truck" : "coach";
    };
    const veh: Veh[] = [];
    LANES.forEach((lane, li) => {
      const span = 620;
      const n = per[li];
      for (let i = 0; i < n; i++) {
        const kind = kindOf() as VKind;
        const v: Veh = { kind, idx: 0, lane: li, j: offset - 140 + (i + 0.2 + R() * 0.6) * (span / n), spin: 0, color: new THREE.Color() };
        veh.push(v);
        this.lanes[li].push(v);
      }
    });
    // one instanced mesh set per kind
    for (const kind of KINDS) {
      const spec = build(kind);
      this.specs.set(kind, spec);
      const list = veh.filter((v) => v.kind === kind);
      list.forEach((v, i) => {
        v.idx = i;
        const pal = spec.colors;
        v.color.set(pal[Math.floor(R() * pal.length)]);
      });
      const n = Math.max(1, list.length);
      const mk = (g: THREE.BufferGeometry, m: THREE.Material, c: number) => {
        const im = new THREE.InstancedMesh(g, m, c);
        im.frustumCulled = false;
        im.count = 0;
        this.root.add(im);
        return im;
      };
      const body = mk(spec.body, this.bodyMat, n);
      body.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      this.meshes.set(kind, {
        body,
        trim: mk(spec.trim, this.trimMat, n),
        lamps: mk(spec.lamps, this.lampMat, n),
        wheels: mk(spec.wheel, this.wheelMat, n * spec.wheels.length),
        veh: list,
      });
    }
    this.all = veh;
    this.shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(this.shadowGeo, shadowMat, Math.max(1, veh.length));
    this.shadows.frustumCulled = false;
    this.root.add(this.shadows);
  }

  update(dt: number, offset: number, f: number, night: number) {
    const R = this.rnd;
    // advance
    for (const v of this.all) {
      const lane = LANES[v.lane];
      v.j += lane.dir * lane.speed * f * dt;
      v.spin -= (lane.speed * f * dt) / this.specs.get(v.kind)!.r;
    }
    // recycle (per lane, keeping spacing)
    LANES.forEach((lane, li) => {
      const vs = this.lanes[li];
      for (const v of vs) {
        if (lane.dir === 1 && v.j > offset + 480) {
          let minJ = Infinity;
          for (const o of vs) if (o !== v) minJ = Math.min(minJ, o.j);
          v.j = Math.min(minJ - lerp(lane.gap[0], lane.gap[1], R()), offset - 150);
          this.recolor(v);
        } else if (lane.dir === -1 && v.j < offset - 150) {
          let maxJ = -Infinity;
          for (const o of vs) if (o !== v) maxJ = Math.max(maxJ, o.j);
          v.j = Math.max(maxJ + lerp(lane.gap[0], lane.gap[1], R()), offset + 440);
          this.recolor(v);
        }
      }
    });
    // write instances
    let si = 0;
    for (const kind of KINDS) {
      const set = this.meshes.get(kind)!;
      const spec = this.specs.get(kind)!;
      set.veh.forEach((v, i) => {
        const lane = LANES[v.lane];
        const z = offset - v.j;
        this.tmpA.makeRotationY(lane.dir === 1 ? 0 : Math.PI).setPosition(lane.x, 0, z);
        set.body.setMatrixAt(i, this.tmpA);
        set.trim.setMatrixAt(i, this.tmpA);
        set.lamps.setMatrixAt(i, this.tmpA);
        set.body.setColorAt(i, v.color);
        this.tmpC.makeRotationX(v.spin);
        spec.wheels.forEach((w, wi) => {
          this.tmpB.makeTranslation(w[0], w[1], w[2]).multiply(this.tmpC);
          this.tmpD.multiplyMatrices(this.tmpA, this.tmpB);
          set.wheels.setMatrixAt(i * spec.wheels.length + wi, this.tmpD);
        });
        this.tmpB.makeScale(spec.wid + 1.0, 1, spec.len + 1.2).setPosition(lane.x, 0.07, z);
        this.shadows.setMatrixAt(si++, this.tmpB);
      });
      const n = set.veh.length;
      set.body.count = set.trim.count = set.lamps.count = n;
      set.wheels.count = n * spec.wheels.length;
      for (const m of [set.body, set.trim, set.lamps, set.wheels]) {
        m.instanceMatrix.needsUpdate = true;
        m.visible = n > 0;
      }
      if (set.body.instanceColor) set.body.instanceColor.needsUpdate = true;
    }
    this.shadows.count = si;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.lampMat.color.setScalar(lerp(0.65, 2.1, night));
  }

  private recolor(v: Veh) {
    const pal = this.specs.get(v.kind)!.colors;
    this.col.set(pal[Math.floor(this.rnd() * pal.length)]);
    v.color.copy(this.col);
  }

  dispose() {
    this.specs.forEach((s) => {
      s.body.dispose();
      s.trim.dispose();
      s.lamps.dispose();
      s.wheel.dispose();
    });
    this.shadowGeo.dispose();
    [this.bodyMat, this.trimMat, this.lampMat, this.wheelMat].forEach((m) => m.dispose());
  }
}
