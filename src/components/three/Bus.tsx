"use client";

import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { CEIL_Y, DRIVER_SEAT_DZ, FLOOR_Y, PITCH, ROOF_TOP, WHEEL_DZ, WHEEL_R_RING, WHEEL_TILT, WHEEL_Y, driverX, type Layout } from "@/lib/layout";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Motion } from "./scenery";

const WALL_T = 0.04;
const WALL_BOTTOM = 0.35;
const ARCH_R = 0.62;
const WHEEL_R = 0.5;
const WIN_V0 = FLOOR_Y + 0.85;
const WIN_V1 = FLOOR_Y + 1.75;

function rrect(p: THREE.Path, x0: number, y0: number, x1: number, y1: number, r: number) {
  p.moveTo(x0 + r, y0);
  p.lineTo(x1 - r, y0);
  p.quadraticCurveTo(x1, y0, x1, y0 + r);
  p.lineTo(x1, y1 - r);
  p.quadraticCurveTo(x1, y1, x1 - r, y1);
  p.lineTo(x0 + r, y1);
  p.quadraticCurveTo(x0, y1, x0, y1 - r);
  p.lineTo(x0, y0 + r);
  p.quadraticCurveTo(x0, y0, x0 + r, y0);
}

function extrude(shape: THREE.Shape, depth: number) {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
}

/** Exact livery wording painted on BOTH sides of the coach (the ★ is drawn as a vector star so it never depends on a font glyph). */
export const BUS_SIDE_BRANDING = "SATKHIRA GOVT COLLAGE ★ ACCOUNTING DEPARTMENT";

function starPath(g: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
  const r = R * 0.4;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

function sideTexture(length: number) {
  const bandLen = length - 1.2;
  const w = 3072;
  const h = Math.max(72, Math.round((w * 0.62) / bandLen));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, "#0a4a3c");
  grad.addColorStop(0.5, "#0f6a55");
  grad.addColorStop(1, "#0a4a3c");
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // gold rails
  g.fillStyle = "#e3b95a";
  const rail = Math.max(2, h * 0.055);
  g.fillRect(0, 0, w, rail);
  g.fillRect(0, h - rail, w, rail);
  g.fillStyle = "rgba(227,185,90,0.55)";
  g.fillRect(0, rail * 2, w, Math.max(1, rail * 0.3));
  g.fillRect(0, h - rail * 2 - Math.max(1, rail * 0.3), w, Math.max(1, rail * 0.3));

  const [left, right] = BUS_SIDE_BRANDING.split("★").map((t) => t.trim());
  let fs = h * 0.44;
  const font = (px: number) => `800 ${px}px "Trebuchet MS", "Segoe UI", Roboto, Arial, Helvetica, sans-serif`;
  const layout = (px: number) => {
    g.font = font(px);
    const track = px * 0.09;
    const width = (t: string) => [...t].reduce((a, ch) => a + g.measureText(ch).width + track, -track);
    const lw = width(left);
    const rw = width(right);
    const starW = px * 0.95;
    const gap = px * 0.8;
    return { track, lw, rw, starW, gap, total: lw + rw + starW + gap * 2 };
  };
  let L = layout(fs);
  if (L.total > w * 0.94) {
    fs *= (w * 0.94) / L.total;
    L = layout(fs);
  }
  const drawText = (t: string, x0: number, y: number) => {
    g.font = font(fs);
    let x = x0;
    for (const ch of t) {
      g.fillText(ch, x, y);
      x += g.measureText(ch).width + L.track;
    }
  };
  g.textAlign = "left";
  g.textBaseline = "middle";
  const y = h / 2 + fs * 0.03;
  const x = (w - L.total) / 2;
  // soft drop shadow for depth, then the crisp cream lettering
  for (const pass of [0, 1]) {
    let px = x;
    g.save();
    if (pass === 0) {
      g.translate(fs * 0.04, fs * 0.05);
      g.fillStyle = "rgba(0,0,0,0.45)";
    } else {
      g.fillStyle = "#fff6dc";
    }
    drawText(left, px, y);
    px += L.lw + L.gap;
    starPath(g, px + L.starW / 2, h / 2 + fs * 0.01, L.starW / 2);
    if (pass === 1) g.fillStyle = "#ffd25a";
    g.fill();
    if (pass === 1) {
      g.lineWidth = Math.max(1, fs * 0.035);
      g.strokeStyle = "#b8862a";
      g.stroke();
      g.fillStyle = "#fff6dc";
    }
    px += L.starW + L.gap;
    drawText(right, px, y);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function signTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#07080a";
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = "#ffb43a";
  g.font = "700 76px 'Courier New', monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("KUAKATA TOUR 2026", 512, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Wheel parts are built once and shared by all six wheels (one geometry + material set, no per-wheel allocations).
let _wheel: { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry; hub: THREE.BufferGeometry; tyreM: THREE.Material; rimM: THREE.Material; hubM: THREE.Material } | null = null;
function wheelParts() {
  if (_wheel) return _wheel;
  const tyre = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 24);
  tyre.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.3, 0.3, 0.3, 16);
  rim.rotateZ(Math.PI / 2);
  rim.translate(0.02, 0, 0);
  // hub cap + 5 lug nuts merged into one geometry (outer face is +X; mirrored with scale on the left side)
  const parts: THREE.BufferGeometry[] = [];
  const cap = new THREE.CylinderGeometry(0.1, 0.1, 0.04, 10);
  cap.rotateZ(Math.PI / 2);
  cap.translate(0.16, 0, 0);
  parts.push(cap);
  for (let i = 0; i < 5; i++) {
    const lug = new THREE.BoxGeometry(0.03, 0.05, 0.05);
    lug.translate(0.165, Math.cos((i / 5) * Math.PI * 2) * 0.2, Math.sin((i / 5) * Math.PI * 2) * 0.2);
    parts.push(lug);
  }
  const hub = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  _wheel = {
    tyre,
    rim,
    hub,
    tyreM: new THREE.MeshStandardMaterial({ color: "#141416", roughness: 0.95 }),
    rimM: new THREE.MeshStandardMaterial({ color: "#b9bec6", metalness: 0.8, roughness: 0.35 }),
    hubM: new THREE.MeshStandardMaterial({ color: "#3a3d44", metalness: 0.6, roughness: 0.45 }),
  };
  return _wheel;
}

function Wheel({ x, z, motion }: { x: number; z: number; motion: MutableRefObject<Motion> }) {
  const spin = useRef<THREE.Group>(null);
  const w = wheelParts();
  useFrame((_, dt) => {
    if (spin.current && motion.current.v > 0.01) spin.current.rotation.x -= (motion.current.v / WHEEL_R) * Math.min(dt, 0.08);
  });
  const out = x > 0 ? 1 : -1;
  return (
    <group position={[x, WHEEL_R, z]}>
      <group ref={spin} scale={[out, 1, 1]}>
        <mesh geometry={w.tyre} material={w.tyreM} />
        <mesh geometry={w.rim} material={w.rimM} />
        <mesh geometry={w.hub} material={w.hubM} />
      </group>
    </group>
  );
}

export const Bus = memo(function Bus({
  layout,
  motion,
  ghost,
  cabinLights = true,
}: {
  layout: Layout;
  motion: MutableRefObject<Motion>;
  ghost: boolean;
  /** Warm interior point lights. Skipped on the exterior-only hero shot (3 fewer lights in every fragment shader). */
  cabinLights?: boolean;
}) {
  const { dims } = layout;
  const L = dims.length;
  const W = dims.width;
  const Wi = dims.interiorWidth;

  const wheelZ = useMemo(
    () => (L >= 9 ? [-L / 2 + 1.6, L / 2 - 4.3, L / 2 - 2.85] : [-L / 2 + 1.4, L / 2 - 1.2]).sort((a, b) => a - b),
    [L],
  );

  const geos = useMemo(() => {
    // Side wall with window openings + wheel arches
    const side = new THREE.Shape();
    side.moveTo(-L / 2, WALL_BOTTOM);
    for (const zw of wheelZ) {
      side.lineTo(zw - ARCH_R, WALL_BOTTOM);
      side.absarc(zw, WALL_BOTTOM, ARCH_R, Math.PI, 0, true);
    }
    side.lineTo(L / 2, WALL_BOTTOM);
    side.lineTo(L / 2, CEIL_Y);
    side.lineTo(-L / 2, CEIL_Y);
    side.lineTo(-L / 2, WALL_BOTTOM);
    const wins: [number, number][] = [[-L / 2 + 0.5, -L / 2 + 2.5]];
    for (const z of dims.rowZ) wins.push([z - PITCH / 2 + 0.06, z + PITCH / 2 - 0.06]);
    for (const [u0, u1] of wins) {
      const h = new THREE.Path();
      rrect(h, u0, WIN_V0, u1, WIN_V1, 0.09);
      side.holes.push(h);
    }
    const sideGeo = extrude(side, WALL_T);

    // Front wall with windshield
    const front = new THREE.Shape();
    front.moveTo(-W / 2, WALL_BOTTOM);
    front.lineTo(W / 2, WALL_BOTTOM);
    front.lineTo(W / 2, CEIL_Y);
    front.lineTo(-W / 2, CEIL_Y);
    front.lineTo(-W / 2, WALL_BOTTOM);
    const ws = new THREE.Path();
    rrect(ws, -W / 2 + 0.2, FLOOR_Y + 0.62, W / 2 - 0.2, CEIL_Y - 0.12, 0.16);
    front.holes.push(ws);
    const frontGeo = extrude(front, WALL_T);

    // Rear wall with small window
    const rear = new THREE.Shape();
    rear.moveTo(-W / 2, WALL_BOTTOM);
    rear.lineTo(W / 2, WALL_BOTTOM);
    rear.lineTo(W / 2, CEIL_Y);
    rear.lineTo(-W / 2, CEIL_Y);
    rear.lineTo(-W / 2, WALL_BOTTOM);
    const rw = new THREE.Path();
    rrect(rw, -Math.min(0.8, W / 2 - 0.3), FLOOR_Y + 0.95, Math.min(0.8, W / 2 - 0.3), CEIL_Y - 0.2, 0.1);
    rear.holes.push(rw);
    const rearGeo = extrude(rear, WALL_T);

    // Roof: rounded cross-section extruded along the length
    const roof = new THREE.Shape();
    const r = 0.42;
    roof.moveTo(-W / 2, CEIL_Y);
    roof.lineTo(W / 2, CEIL_Y);
    roof.lineTo(W / 2, ROOF_TOP - r);
    roof.quadraticCurveTo(W / 2, ROOF_TOP, W / 2 - r, ROOF_TOP);
    roof.lineTo(-W / 2 + r, ROOF_TOP);
    roof.quadraticCurveTo(-W / 2, ROOF_TOP, -W / 2, ROOF_TOP - r);
    roof.lineTo(-W / 2, CEIL_Y);
    const roofGeo = extrude(roof, L);
    roofGeo.translate(0, 0, -L / 2);

    return { sideGeo, frontGeo, rearGeo, roofGeo };
  }, [L, W, wheelZ, dims.rowZ]);

  const textures = useMemo(() => ({ side: sideTexture(L), sign: signTexture() }), [L]);
  useEffect(
    () => () => {
      geos.sideGeo.dispose();
      geos.frontGeo.dispose();
      geos.rearGeo.dispose();
      geos.roofGeo.dispose();
      textures.side.dispose();
      textures.sign.dispose();
    },
    [geos, textures],
  );

  // Lit (not unlit) so the lettering shades with the scene; a little emissive keeps it legible on the shadowed side.
  const brandMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: textures.side,
        emissiveMap: textures.side,
        emissive: new THREE.Color("#ffffff"),
        emissiveIntensity: 0.3,
        roughness: 0.55,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    [textures],
  );
  useEffect(() => () => brandMat.dispose(), [brandMat]);

  const roofMat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const target = ghost ? 0.13 : 1;
    for (const m of [roofMat.current]) {
      if (!m) continue;
      m.opacity += (target - m.opacity) * 0.18;
      m.depthWrite = m.opacity > 0.95;
    }
  });

  const bandLen = L - 1.2;
  const lightZ = [-L * 0.28, L * 0.02, L * 0.3];

  return (
    <group>
      {/* ---------- Shell ---------- */}
      <mesh castShadow receiveShadow geometry={geos.sideGeo} rotation={[0, -Math.PI / 2, 0]} position={[W / 2, 0, 0]}>
        <meshStandardMaterial color="#f3f5f7" roughness={0.35} metalness={0.15} />
      </mesh>
      <mesh castShadow receiveShadow geometry={geos.sideGeo} rotation={[0, -Math.PI / 2, 0]} position={[-W / 2 + WALL_T, 0, 0]}>
        <meshStandardMaterial color="#f3f5f7" roughness={0.35} metalness={0.15} />
      </mesh>
      {/* interior liners */}
      <mesh castShadow receiveShadow geometry={geos.sideGeo} rotation={[0, -Math.PI / 2, 0]} position={[W / 2 - WALL_T, 0, 0]}>
        <meshStandardMaterial color="#d9d4c7" roughness={0.9} />
      </mesh>
      <mesh castShadow receiveShadow geometry={geos.sideGeo} rotation={[0, -Math.PI / 2, 0]} position={[-W / 2 + 2 * WALL_T, 0, 0]}>
        <meshStandardMaterial color="#d9d4c7" roughness={0.9} />
      </mesh>
      <mesh castShadow receiveShadow geometry={geos.frontGeo} position={[0, 0, -L / 2]}>
        <meshStandardMaterial color="#f3f5f7" roughness={0.35} metalness={0.15} />
      </mesh>
      <mesh castShadow receiveShadow geometry={geos.frontGeo} position={[0, 0, -L / 2 + WALL_T]}>
        <meshStandardMaterial color="#cfc9bb" roughness={0.9} />
      </mesh>
      <mesh castShadow receiveShadow geometry={geos.rearGeo} position={[0, 0, L / 2 - WALL_T]}>
        <meshStandardMaterial color="#f3f5f7" roughness={0.35} metalness={0.15} />
      </mesh>
      <mesh castShadow receiveShadow geometry={geos.rearGeo} position={[0, 0, L / 2 - 2 * WALL_T]}>
        <meshStandardMaterial color="#d9d4c7" roughness={0.9} />
      </mesh>
      <mesh castShadow={!ghost} receiveShadow geometry={geos.roofGeo}>
        <meshStandardMaterial ref={roofMat} color="#f7f8fa" roughness={0.3} metalness={0.12} transparent />
      </mesh>

      {/* Roof AC pod */}
      <mesh position={[0, ROOF_TOP + 0.09, L * 0.05]}>
        <boxGeometry args={[W * 0.5, 0.18, 2.6]} />
        <meshStandardMaterial color="#dde1e6" roughness={0.5} />
      </mesh>

      {/* ---------- Livery decals ---------- */}
      {[1, -1].map((s) => (
        <mesh key={s} name={s > 0 ? "branding-right" : "branding-left"} position={[s * (W / 2 + 0.004), FLOOR_Y + 0.33, 0]} rotation={[0, s * (Math.PI / 2), 0]} material={brandMat}>
          <planeGeometry args={[bandLen, 0.62]} />
        </mesh>
      ))}
      <mesh position={[0, 3.2, -L / 2 - 0.004]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[Math.min(W - 0.8, 2.0), 0.26]} />
        <meshBasicMaterial map={textures.sign} toneMapped={false} />
      </mesh>
      {/* gold pin-stripe */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * (W / 2 + 0.003), FLOOR_Y + 0.7, 0]}>
          <boxGeometry args={[0.004, 0.025, bandLen]} />
          <meshStandardMaterial color="#e3b95a" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}

      {/* ---------- Glass ---------- */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * (W / 2 - WALL_T), (WIN_V0 + WIN_V1) / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[L - 0.1, WIN_V1 - WIN_V0]} />
          <meshStandardMaterial color="#a9cfe0" transparent opacity={0.14} roughness={0.05} metalness={0.3} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
      <mesh position={[0, (FLOOR_Y + 0.62 + CEIL_Y - 0.12) / 2, -L / 2 + WALL_T / 2]}>
        <planeGeometry args={[W - 0.4, CEIL_Y - 0.12 - FLOOR_Y - 0.62]} />
        <meshStandardMaterial color="#a9cfe0" transparent opacity={0.12} roughness={0.05} metalness={0.3} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh position={[0, FLOOR_Y + 1.5, L / 2 - WALL_T]}>
        <planeGeometry args={[Math.min(1.6, W - 0.6), CEIL_Y - 0.2 - FLOOR_Y - 0.95]} />
        <meshStandardMaterial color="#a9cfe0" transparent opacity={0.14} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* ---------- Underframe + floor ---------- */}
      <mesh position={[0, 0.72, 0]}>
        <boxGeometry args={[W - 0.8, 0.7, L - 0.2]} />
        <meshStandardMaterial color="#17181b" roughness={0.9} />
      </mesh>
      <mesh receiveShadow position={[0, FLOOR_Y - 0.05, 0]}>
        <boxGeometry args={[Wi, 0.1, L - 0.1]} />
        <meshStandardMaterial color="#2b303a" roughness={0.95} />
      </mesh>
      <mesh position={[dims.aisleX, FLOOR_Y + 0.003, 0.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[Math.max(0.2, dims.aisleW - 0.14), L - 1.4]} />
        <meshStandardMaterial color="#6b2433" roughness={1} />
      </mesh>

      {/* ---------- Driver cabin ---------- */}
      <mesh position={[0, FLOOR_Y + 0.3, -L / 2 + 0.45]}>
        <boxGeometry args={[Wi - 0.1, 0.6, 0.65]} />
        <meshStandardMaterial color="#20242b" roughness={0.7} />
      </mesh>
      <mesh position={[0.1, FLOOR_Y + 0.64, -L / 2 + 0.42]}>
        <boxGeometry args={[0.5, 0.09, 0.2]} />
        <meshBasicMaterial color="#59b7ff" toneMapped={false} />
      </mesh>
      {/* steering wheel + column */}
      <group position={[driverX(dims), FLOOR_Y + WHEEL_Y, -L / 2 + WHEEL_DZ]} rotation={[WHEEL_TILT, 0, 0]}>
        <mesh>
          <torusGeometry args={[WHEEL_R_RING, 0.022, 8, 24]} />
          <meshStandardMaterial color="#15161a" roughness={0.6} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.05, 10]} />
          <meshStandardMaterial color="#15161a" />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation={[0, 0, (i * Math.PI * 2) / 3 + Math.PI / 2]} position={[0, 0, 0]}>
            <boxGeometry args={[WHEEL_R_RING * 2 - 0.02, 0.022, 0.018]} />
            <meshStandardMaterial color="#1c1d22" roughness={0.6} />
          </mesh>
        ))}
      </group>
      <mesh
        position={[driverX(dims), FLOOR_Y + 0.79, -L / 2 + WHEEL_DZ - 0.17]}
        rotation={[0.63, 0, 0]}
      >
        <cylinderGeometry args={[0.035, 0.045, 0.58, 10]} />
        <meshStandardMaterial color="#1a1b1f" roughness={0.7} />
      </mesh>
      {/* pedals */}
      {[0, 1].map((i) => (
        <mesh key={i} position={[driverX(dims) + (i ? 0.09 : -0.09), FLOOR_Y + 0.08, -L / 2 + DRIVER_SEAT_DZ - 0.62]} rotation={[-0.5, 0, 0]}>
          <boxGeometry args={[i ? 0.07 : 0.1, 0.16, 0.025]} />
          <meshStandardMaterial color="#2a2c31" roughness={0.6} metalness={0.4} />
        </mesh>
      ))}
      {/* driver's seat */}
      <group position={[driverX(dims), FLOOR_Y, -L / 2 + DRIVER_SEAT_DZ]}>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[0.5, 0.12, 0.5]} />
          <meshStandardMaterial color="#2b2d33" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.85, 0.24]} rotation={[0.08, 0, 0]}>
          <boxGeometry args={[0.5, 0.75, 0.12]} />
          <meshStandardMaterial color="#2b2d33" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[0.2, 0.4, 0.2]} />
          <meshStandardMaterial color="#17181b" />
        </mesh>
      </group>

      {/* ---------- Ceiling lights / vents ---------- */}
      {[-0.45, 0.45].map((dx) => (
        <mesh key={dx} position={[dims.aisleX + dx * Math.min(1, dims.aisleW + 0.3), CEIL_Y - 0.015, 0.4]}>
          <boxGeometry args={[0.1, 0.03, L - 3.2]} />
          <meshBasicMaterial color="#fff3d4" toneMapped={false} />
        </mesh>
      ))}
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * (Wi / 2 - 0.2), CEIL_Y - 0.03, 0.4]}>
          <boxGeometry args={[0.16, 0.05, L - 3.4]} />
          <meshStandardMaterial color="#8f949b" roughness={0.6} />
        </mesh>
      ))}
      {cabinLights && lightZ.map((z) => (
        <pointLight key={z} position={[dims.aisleX, CEIL_Y - 0.3, z]} intensity={4.5} distance={7.5} decay={2} color="#fff0d2" />
      ))}

      {/* ---------- Exterior details ---------- */}
      <mesh position={[0, 0.58, -L / 2 - 0.08]}>
        <boxGeometry args={[W + 0.08, 0.34, 0.2]} />
        <meshStandardMaterial color="#25282e" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.58, L / 2 + 0.08]}>
        <boxGeometry args={[W + 0.08, 0.34, 0.2]} />
        <meshStandardMaterial color="#25282e" roughness={0.6} />
      </mesh>
      <mesh position={[0, FLOOR_Y + 0.05, -L / 2 - 0.01]}>
        <boxGeometry args={[Math.min(1.4, W - 1.4), 0.4, 0.04]} />
        <meshStandardMaterial color="#17181b" metalness={0.6} roughness={0.4} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s}>
          <mesh position={[s * (W / 2 - 0.42), FLOOR_Y + 0.05, -L / 2 - 0.02]}>
            <boxGeometry args={[0.55, 0.2, 0.06]} />
            <meshBasicMaterial color="#fff6d6" toneMapped={false} />
          </mesh>
          <mesh position={[s * (W / 2 - 0.42), 0.42 + 0.0, -L / 2 - 0.02]}>
            <boxGeometry args={[0.3, 0.1, 0.05]} />
            <meshBasicMaterial color="#ffd27a" toneMapped={false} />
          </mesh>
          <mesh position={[s * (W / 2 - 0.4), FLOOR_Y + 0.2, L / 2 + 0.005]}>
            <boxGeometry args={[0.6, 0.18, 0.05]} />
            <meshBasicMaterial color="#d62a2a" toneMapped={false} />
          </mesh>
          {/* mirrors */}
          <mesh position={[s * (W / 2 + 0.18), FLOOR_Y + 1.35, -L / 2 + 0.35]}>
            <boxGeometry args={[0.04, 0.42, 0.24]} />
            <meshStandardMaterial color="#1a1c20" roughness={0.4} />
          </mesh>
          <mesh position={[s * (W / 2 + 0.08), FLOOR_Y + 1.2, -L / 2 + 0.38]}>
            <boxGeometry args={[0.2, 0.03, 0.03]} />
            <meshStandardMaterial color="#1a1c20" />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.6, L / 2 + 0.19]}>
        <boxGeometry args={[0.5, 0.12, 0.02]} />
        <meshStandardMaterial color="#f3f0e2" />
      </mesh>

      {/* ---------- Wheels ---------- */}
      {wheelZ.map((z) =>
        [1, -1].map((s) => <Wheel key={`${z}${s}`} x={s * (W / 2 - 0.2)} z={z} motion={motion} />),
      )}

      {/* ground contact shadow */}
      <mesh position={[0, 0.075, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[W + 0.9, L + 0.9]} />
        <meshBasicMaterial color="#000" transparent opacity={0.32} depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
      </mesh>
    </group>
  );
});
