import * as THREE from "three";
import { merge, type Part } from "./geometry";

/** Vehicle models: extruded (bevelled, so rounded) car / SUV / truck / coach / motorcycle / CNG auto-rickshaw. The behaviour lives in traffic.ts. */

export type VKind = "sedan" | "suv" | "truck" | "coach" | "bike" | "cng";

export interface Spec {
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

export function build(kind: VKind): Spec {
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
    case "bike": {
      const body = merge([{ g: extrude([[-0.95, 0.5], [-0.95, 0.78], [-0.45, 0.95], [0.35, 1.02], [0.95, 0.72], [0.95, 0.5]], 0.3, 0.05) }]);
      const trim = merge([
        vb(0, 0.98, 0.25, 0.42, 0.62, 0.32, "#2b3340"),
        vb(-0.16, 0.55, 0.0, 0.14, 0.5, 0.4, "#1e2229"),
        vb(0.16, 0.55, 0.0, 0.14, 0.5, 0.4, "#1e2229"),
        vb(0, 1.6, 0.1, 0.24, 0.26, 0.26, "#d9a47e"),
        vb(0, 1.7, 0.1, 0.3, 0.14, 0.32, "#c93a2a"),
        vb(0, 0.95, -0.9, 0.08, 0.5, 0.1, "#2a2d32"),
      ]);
      const lamps = merge([vb(0, 0.95, -1.0, 0.18, 0.16, 0.06, "#fff6d8"), vb(0, 0.82, 0.98, 0.16, 0.1, 0.05, "#ff2a1c")]);
      return { body, trim, lamps, wheel: wheelGeo(0.31, 0.12), wheels: [[0, 0.31, -0.98], [0, 0.31, 0.98]], r: 0.31, len: 2.1, wid: 0.7, colors: ["#b32424", "#1f4d8f", "#222428", "#d8d8d4", "#2a7a4a"] };
    }
    case "cng": {
      const body = merge([{ g: extrude([[-1.45, 0.45], [-1.45, 1.0], [-1.0, 1.45], [-0.5, 1.62], [1.25, 1.62], [1.45, 1.0], [1.45, 0.4]], 1.3, 0.06) }]);
      const trim = merge([
        { g: extrude([[-1.15, 1.02], [-0.75, 1.42], [1.15, 1.42], [1.3, 1.0]], 1.34, 0.03), c: "#1b2633" },
        vb(0, 0.28, 0.2, 1.1, 0.2, 2.6, "#18181b"),
      ]);
      const lamps = merge([vb(0, 0.8, -1.47, 0.3, 0.16, 0.06, "#fff6d8"), vb(-0.5, 0.75, 1.47, 0.2, 0.14, 0.05, "#ff2a1c"), vb(0.5, 0.75, 1.47, 0.2, 0.14, 0.05, "#ff2a1c")]);
      return { body, trim, lamps, wheel: wheelGeo(0.28, 0.14), wheels: [[0, 0.28, -1.0], [-0.62, 0.28, 0.95], [0.62, 0.28, 0.95]], r: 0.28, len: 3.0, wid: 1.4, colors: ["#2f8f4e", "#2d6fb0", "#2f8f4e", "#d8a21e"] };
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

