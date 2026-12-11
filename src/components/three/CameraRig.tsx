"use client";

import * as THREE from "three";
import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import { EYE_H, FLOOR_Y, type BusDims, type SeatDef } from "@/lib/layout";

export type ViewName = "front" | "left" | "right" | "interior";
export type PresetName = "default" | "top" | "left" | "right" | "front" | "rear";

interface Pose {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  fov: number;
}

interface Tween {
  t: number;
  dur: number;
  from: Pose;
  to: Pose;
  onDone?: () => void;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function lookPose(pos: THREE.Vector3, target: THREE.Vector3, fov: number): Pose {
  const o = new THREE.Object3D();
  o.position.copy(pos);
  o.lookAt(target);
  const e = new THREE.Euler().setFromQuaternion(o.quaternion, "YXZ");
  return { pos: pos.clone(), yaw: e.y, pitch: e.x, fov };
}

export function presetFor(name: PresetName, dims: BusDims, aspect: number) {
  const L = dims.length;
  const k = aspect < 1 ? 1.45 : 1;
  const d = Math.max(L * 1.15, 12) * k;
  const target = V(0, 1.8, 0);
  let pos: THREE.Vector3;
  switch (name) {
    case "top":
      pos = V(0, L * 1.45 * (aspect < 1 ? 1.05 : 0.95), 0.9);
      target.set(0, 1.1, 0);
      break;
    case "left":
      pos = V(-d, 3.2, 0);
      break;
    case "right":
      pos = V(d, 3.2, 0);
      break;
    case "front":
      pos = V(d * 0.25, 2.8, -d * 0.95);
      break;
    case "rear":
      pos = V(-d * 0.25, 2.8, d * 0.95);
      break;
    default:
      pos = V(d * 0.62, d * 0.4, d * 0.72);
  }
  return { pos, target };
}

export function CameraRig({
  dims,
  seat,
  mode,
  view,
  preset,
}: {
  dims: BusDims;
  seat: SeatDef | null;
  mode: "overview" | "seat";
  view: { name: ViewName; n: number };
  preset: { name: PresetName; n: number };
}) {
  const { camera, gl, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const [orbit, setOrbit] = useState(true);
  const ctrl = useRef<ComponentRef<typeof OrbitControls>>(null);
  const st = useRef({
    yaw: 0,
    pitch: 0,
    fov: 72,
    baseFov: 72,
    tween: null as Tween | null,
    saved: null as { pos: THREE.Vector3; target: THREE.Vector3 } | null,
    target: V(0, 1.8, 0),
    inFp: false,
    first: true,
  });
  const aspect = size.width / Math.max(1, size.height);
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;

  const startTween = (to: Pose, dur: number, onDone?: () => void) => {
    const e = new THREE.Euler().setFromQuaternion(cam.quaternion, "YXZ");
    st.current.tween = {
      t: 0,
      dur,
      from: { pos: cam.position.clone(), yaw: e.y, pitch: e.x, fov: cam.fov },
      to,
      onDone,
    };
  };

  // Overview presets
  useLayoutEffect(() => {
    if (st.current.inFp || mode === "seat") return;
    const p = presetFor(preset.name, dims, aspectRef.current);
    st.current.target.copy(p.target);
    cam.fov = 42;
    cam.near = 0.3;
    cam.far = 1600;
    cam.updateProjectionMatrix();
    if (st.current.first) {
      st.current.first = false;
      cam.position.copy(p.pos);
      cam.lookAt(p.target);
    } else {
      setOrbit(false);
      startTween(lookPose(p.pos, p.target, 42), 1.0, () => setOrbit(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.n]);

  // Seat first-person / return to overview
  useEffect(() => {
    const s = st.current;
    if (mode === "seat" && seat) {
      const first = !s.inFp;
      if (first) {
        s.saved = {
          pos: cam.position.clone(),
          target: ctrl.current ? ctrl.current.target.clone() : s.target.clone(),
        };
        s.inFp = true;
        setOrbit(false);
      }
      const portrait = aspectRef.current < 1;
      s.baseFov = portrait ? 92 : 72;
      const eye = V(seat.x, FLOOR_Y + EYE_H, seat.z + 0.02);
      let pose: Pose;
      if (view.name === "left") pose = { pos: eye, yaw: Math.PI / 2, pitch: -0.04, fov: s.baseFov };
      else if (view.name === "right") pose = { pos: eye, yaw: -Math.PI / 2, pitch: -0.04, fov: s.baseFov };
      else if (view.name === "interior")
        pose = {
          pos: V(dims.aisleX, FLOOR_Y + 1.5, Math.max(-dims.length / 2 + 1.5, seat.z - 1.4)),
          yaw: Math.PI,
          pitch: -0.14,
          fov: s.baseFov + 8,
        };
      else pose = { pos: eye, yaw: 0, pitch: -0.02, fov: s.baseFov };
      cam.near = 0.12;
      startTween(pose, first ? 1.5 : 0.85, () => {
        s.yaw = pose.yaw;
        s.pitch = pose.pitch;
        s.fov = pose.fov;
      });
    } else if (s.inFp) {
      s.inFp = false;
      const sv = s.saved ?? { pos: V(8, 6, 11), target: V(0, 1.8, 0) };
      s.target.copy(sv.target);
      cam.near = 0.3;
      startTween(lookPose(sv.pos, sv.target, 42), 1.3, () => setOrbit(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, view.n, seat?.label]);

  // Look-around input (drag / pinch / wheel) while in a seat
  useEffect(() => {
    if (mode !== "seat") return;
    const el = gl.domElement;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const s = st.current;
    const down = (e: PointerEvent) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p || s.tween) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size === 1) {
        const k = 0.0042 * (s.fov / 72);
        s.yaw += dx * k;
        s.pitch = THREE.MathUtils.clamp(s.pitch + dy * k, -1.25, 1.25);
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        s.fov = THREE.MathUtils.clamp(s.fov - (d - pinch) * 0.12, 42, 110);
        pinch = d;
      }
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      s.fov = THREE.MathUtils.clamp(s.fov + e.deltaY * 0.04, 42, 110);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [mode, gl]);

  useFrame((_, dtRaw) => {
    const s = st.current;
    const dt = Math.min(dtRaw, 0.05);
    const tw = s.tween;
    if (tw) {
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = ease(tw.t);
      cam.position.lerpVectors(tw.from.pos, tw.to.pos, k);
      const yaw = tw.from.yaw + wrap(tw.to.yaw - tw.from.yaw) * k;
      const pitch = tw.from.pitch + (tw.to.pitch - tw.from.pitch) * k;
      cam.rotation.set(pitch, yaw, 0, "YXZ");
      cam.fov = tw.from.fov + (tw.to.fov - tw.from.fov) * k;
      cam.updateProjectionMatrix();
      if (tw.t >= 1) {
        s.tween = null;
        tw.onDone?.();
      }
    } else if (s.inFp) {
      cam.rotation.set(s.pitch, s.yaw, 0, "YXZ");
      if (Math.abs(cam.fov - s.fov) > 0.01) {
        cam.fov = s.fov;
        cam.updateProjectionMatrix();
      }
    }
  });

  return orbit ? (
    <OrbitControls
      ref={ctrl}
      makeDefault
      target={st.current.target.toArray()}
      enableDamping
      dampingFactor={0.08}
      minDistance={2.5}
      maxDistance={Math.max(34, dims.length * 2.4)}
      maxPolarAngle={Math.PI / 2 - 0.02}
      rotateSpeed={0.7}
      zoomSpeed={0.9}
      enablePan={false}
    />
  ) : null;
}
