"use client";

import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FLOOR_Y, STATUS_COLORS, type Layout, type SeatDef, type SeatStatus, type SeatVisual } from "@/lib/layout";

let _seat: { body: THREE.BufferGeometry; frame: THREE.BufferGeometry } | null = null;

function rb(w: number, h: number, d: number, x: number, y: number, z: number, rotX = 0, r = 0.04) {
  const g = new RoundedBoxGeometry(w, h, d, 3, r);
  if (rotX) g.rotateX(rotX);
  g.translate(x, y, z);
  return g;
}

function bx(w: number, h: number, d: number, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function seatGeos() {
  if (_seat) return _seat;
  const body = mergeGeometries([
    rb(0.42, 0.12, 0.46, 0, 0.42, -0.02),
    rb(0.42, 0.6, 0.12, 0, 0.8, 0.2, 0.1),
    rb(0.3, 0.17, 0.1, 0, 1.14, 0.25, 0.1, 0.035),
  ])!;
  const frame = mergeGeometries([
    bx(0.04, 0.34, 0.3, 0.15, 0.2, 0.05),
    bx(0.04, 0.34, 0.3, -0.15, 0.2, 0.05),
    bx(0.38, 0.03, 0.34, 0, 0.02, 0.05),
    bx(0.035, 0.05, 0.32, 0.222, 0.6, 0.0),
    bx(0.035, 0.05, 0.32, -0.222, 0.6, 0.0),
    bx(0.03, 0.2, 0.05, 0.222, 0.5, 0.1),
    bx(0.03, 0.2, 0.05, -0.222, 0.5, 0.1),
  ])!;
  _seat = { body, frame };
  return _seat;
}

let _mats: Record<string, THREE.MeshStandardMaterial> | null = null;
function seatMats() {
  if (_mats) return _mats;
  const m: Record<string, THREE.MeshStandardMaterial> = {};
  (Object.keys(STATUS_COLORS) as SeatVisual[]).forEach((k) => {
    const emissive = k === "selected" ? 0.45 : 0.0;
    m[k] = new THREE.MeshStandardMaterial({
      color: STATUS_COLORS[k],
      roughness: 0.78,
      emissive: STATUS_COLORS[k],
      emissiveIntensity: emissive,
    });
    m[`${k}-hover`] = new THREE.MeshStandardMaterial({
      color: STATUS_COLORS[k],
      roughness: 0.6,
      emissive: STATUS_COLORS[k],
      emissiveIntensity: 0.55,
    });
  });
  m.frame = new THREE.MeshStandardMaterial({ color: "#23262d", roughness: 0.7, metalness: 0.3 });
  _mats = m;
  return m;
}

/* ------------------------------ label atlas ------------------------------ */
// All 45 seat numbers share ONE canvas texture and ONE merged geometry (1 draw call instead of 45 meshes + 45 canvases).
const ATLAS_COLS = 8;
const CELL = 128;

function buildLabels(seats: SeatDef[]) {
  const rows = Math.max(1, Math.ceil(seats.length / ATLAS_COLS));
  const c = document.createElement("canvas");
  c.width = ATLAS_COLS * CELL;
  c.height = rows * CELL;
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const parts: THREE.BufferGeometry[] = [];
  seats.forEach((seat, i) => {
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const size = seat.label.length > 3 ? 54 : seat.label.length > 2 ? 62 : 72;
    g.font = `800 ${size}px system-ui, Arial, sans-serif`;
    g.lineWidth = 9;
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.strokeText(seat.label, col * CELL + 64, row * CELL + 68);
    g.fillStyle = "#ffffff";
    g.fillText(seat.label, col * CELL + 64, row * CELL + 68);
    const q = new THREE.PlaneGeometry(0.27, 0.27);
    const uv = q.attributes.uv;
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, (col + uv.getX(k)) / ATLAS_COLS, 1 - (row + 1) / rows + uv.getY(k) / rows);
    }
    q.rotateX(-Math.PI / 2);
    q.translate(seat.x, FLOOR_Y + 0.486, seat.z - 0.02);
    parts.push(q);
  });
  const geometry = mergeGeometries(parts)!;
  parts.forEach((q) => q.dispose());
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  return { geometry, material, map };
}

function SeatLabels({ seats }: { seats: SeatDef[] }) {
  const labels = useMemo(() => buildLabels(seats), [seats]);
  useEffect(
    () => () => {
      labels.geometry.dispose();
      labels.map.dispose();
      labels.material.dispose();
    },
    [labels],
  );
  return <mesh geometry={labels.geometry} material={labels.material} renderOrder={3} frustumCulled={false} />;
}

const HIT_GEO = new THREE.BoxGeometry(0.46, 1.3, 0.72);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

export interface SeatsProps {
  layout: Layout;
  status: Record<string, SeatStatus>;
  selected: string | null;
  interactive: boolean;
  showLabels: boolean;
  onPick: (label: string) => void;
}

/** One InstancedMesh per look (status / hover). Capacity is fixed; only `count` + matrices change. */
function SeatGroup({ geo, mat, seats, capacity, shadows }: { geo: THREE.BufferGeometry; mat: THREE.Material; seats: SeatDef[]; capacity: number; shadows: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    seats.forEach((seat, i) => {
      o.position.set(seat.x, FLOOR_Y, seat.z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.count = seats.length;
    m.instanceMatrix.needsUpdate = true;
  }, [seats]);
  return <instancedMesh ref={ref} args={[geo, mat, capacity]} castShadow={shadows} receiveShadow frustumCulled={false} visible={seats.length > 0} />;
}

function Marker({ seat }: { seat: SeatDef }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = FLOOR_Y + 1.75 + Math.sin(clock.elapsedTime * 3) * 0.07;
  });
  return (
    <group ref={ref} position={[seat.x, FLOOR_Y + 1.75, seat.z]}>
      <mesh rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.13, 0.3, 4]} />
        <meshBasicMaterial color="#6aa8ff" toneMapped={false} />
      </mesh>
    </group>
  );
}

export const Seats = memo(function Seats({ layout, status, selected, interactive, showLabels, onPick }: SeatsProps) {
  const [hover, setHover] = useState<string | null>(null);
  const g = seatGeos();
  const m = seatMats();
  const selSeat = useMemo(() => layout.seats.find((x) => x.label === selected) ?? null, [layout, selected]);

  const groups = useMemo(() => {
    const map = new Map<string, SeatDef[]>();
    for (const seat of layout.seats) {
      const visual: SeatVisual = seat.label === selected ? "selected" : (status[seat.label] ?? "available");
      const key = interactive && hover === seat.label ? `${visual}-hover` : visual;
      const arr = map.get(key);
      if (arr) arr.push(seat);
      else map.set(key, [seat]);
    }
    return map;
  }, [layout, status, selected, hover, interactive]);

  // every key that can ever occur is rendered (empty ones are hidden) so instanced meshes are never re-created
  const keys = useMemo(() => Object.keys(STATUS_COLORS).flatMap((k) => [k, `${k}-hover`]), []);
  const cap = layout.seats.length;
  return (
    <group>
      {keys.map((k) => (
        <SeatGroup key={k} geo={g.body} mat={m[k]} seats={groups.get(k) ?? EMPTY} capacity={cap} shadows />
      ))}
      <SeatGroup key="frame" geo={g.frame} mat={m.frame} seats={layout.seats} capacity={cap} shadows={false} />
      {showLabels && <SeatLabels seats={layout.seats} />}
      {interactive &&
        layout.seats.map((seat) => (
          <mesh
            key={seat.key}
            geometry={HIT_GEO}
            material={hitMat}
            position={[seat.x, FLOOR_Y + 0.65, seat.z + 0.04]}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.delta > 8) return;
              onPick(seat.label);
            }}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHover(seat.label);
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHover((h) => (h === seat.label ? null : h));
              document.body.style.cursor = "";
            }}
          />
        ))}
      {selSeat && interactive && <Marker seat={selSeat} />}
    </group>
  );
});

const EMPTY: SeatDef[] = [];
