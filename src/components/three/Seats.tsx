"use client";

import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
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

const labelMats = new Map<string, THREE.MeshBasicMaterial>();
function labelMat(label: string) {
  let m = labelMats.get(label);
  if (m) return m;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.font = "800 70px system-ui, Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const size = label.length > 3 ? 54 : label.length > 2 ? 62 : 72;
  g.font = `800 ${size}px system-ui, Arial, sans-serif`;
  g.lineWidth = 9;
  g.strokeStyle = "rgba(0,0,0,0.55)";
  g.strokeText(label, 64, 68);
  g.fillStyle = "#ffffff";
  g.fillText(label, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
  labelMats.set(label, m);
  return m;
}

let _labelGeo: THREE.PlaneGeometry | null = null;
let _hitGeo: THREE.BoxGeometry | null = null;
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

export interface SeatsProps {
  layout: Layout;
  status: Record<string, SeatStatus>;
  selected: string | null;
  interactive: boolean;
  showLabels: boolean;
  onPick: (label: string) => void;
}

function SeatItem({
  seat,
  visual,
  hovered,
  interactive,
  showLabel,
  setHover,
  onPick,
}: {
  seat: SeatDef;
  visual: SeatVisual;
  hovered: boolean;
  interactive: boolean;
  showLabel: boolean;
  setHover: (l: string | null) => void;
  onPick: (l: string) => void;
}) {
  const g = seatGeos();
  const m = seatMats();
  if (!_labelGeo) _labelGeo = new THREE.PlaneGeometry(0.27, 0.27);
  if (!_hitGeo) _hitGeo = new THREE.BoxGeometry(0.46, 1.3, 0.72);
  const mat = hovered && interactive ? m[`${visual}-hover`] : m[visual];
  return (
    <group
      position={[seat.x, FLOOR_Y, seat.z]}
      onClick={
        interactive
          ? (e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.delta > 8) return;
              onPick(seat.label);
            }
          : undefined
      }
      onPointerOver={
        interactive
          ? (e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHover(seat.label);
              document.body.style.cursor = "pointer";
            }
          : undefined
      }
      onPointerOut={
        interactive
          ? () => {
              setHover(null);
              document.body.style.cursor = "";
            }
          : undefined
      }
    >
      <mesh geometry={g.body} material={mat} castShadow receiveShadow />
      <mesh geometry={g.frame} material={m.frame} receiveShadow />
      {showLabel && (
        <mesh geometry={_labelGeo} material={labelMat(seat.label)} position={[0, 0.486, -0.02]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} />
      )}
      {interactive && <mesh geometry={_hitGeo} material={hitMat} position={[0, 0.65, 0.04]} />}
    </group>
  );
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

export function Seats({ layout, status, selected, interactive, showLabels, onPick }: SeatsProps) {
  const [hover, setHover] = useState<string | null>(null);
  const selSeat = useMemo(() => layout.seats.find((s) => s.label === selected) ?? null, [layout, selected]);
  return (
    <group>
      {layout.seats.map((s) => (
        <SeatItem
          key={s.key}
          seat={s}
          visual={s.label === selected ? "selected" : (status[s.label] ?? "available")}
          hovered={hover === s.label}
          interactive={interactive}
          showLabel={showLabels}
          setHover={setHover}
          onPick={onPick}
        />
      ))}
      {selSeat && interactive && <Marker seat={selSeat} />}
    </group>
  );
}
