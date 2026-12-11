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

interface Base {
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

/** Critically damped spring (Unity-style SmoothDamp). Keeps velocity when the target moves, so re-targeting never jerks. */
function smoothDamp(cur: number, target: number, vel: number[], i: number, smoothTime: number, dt: number) {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel[i] + omega * change) * dt;
  vel[i] = (vel[i] - omega * temp) * e;
  return target + (change + temp) * e;
}

const SWIPE_DIST = 56; // px — a deliberate swipe
const SWIPE_FLICK_DIST = 26; // px — a quick flick
const SWIPE_FLICK_SPEED = 0.5; // px / ms
const NAV_COOLDOWN = 380; // ms between two seat changes

export function CameraRig({
  dims,
  seat,
  mode,
  view,
  preset,
  onNavigate,
}: {
  dims: BusDims;
  seat: SeatDef | null;
  mode: "overview" | "seat";
  view: { name: ViewName; n: number };
  preset: { name: PresetName; n: number };
  /** Swipe / drag / arrow request to move to the next (1) or previous (-1) seat. Returns false at either end. */
  onNavigate?: (dir: 1 | -1) => boolean;
}) {
  const { camera, gl, size } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const [orbit, setOrbit] = useState(true);
  const ctrl = useRef<ComponentRef<typeof OrbitControls>>(null);
  const navRef = useRef(onNavigate);
  navRef.current = onNavigate;
  const st = useRef({
    tween: null as Tween | null,
    saved: null as { pos: THREE.Vector3; target: THREE.Vector3 } | null,
    target: V(0, 1.8, 0),
    inFp: false,
    first: true,
    // seat follow camera (smoothed towards `base`)
    follow: false,
    base: { pos: V(0, 0, 0), yaw: 0, pitch: 0, fov: 72 } as Base,
    cx: 0,
    cy: 0,
    cz: 0,
    cyaw: 0,
    cpitch: 0,
    cfov: 72,
    lift: 0,
    liftCur: 0,
    navTotal: 1,
    vel: [0, 0, 0, 0, 0, 0, 0, 0],
    // user adjustments
    userPitch: 0,
    zoom: 0,
    drag: 0,
    dragGoal: 0,
    lastView: -1,
    lastNav: 0,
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

  // Seat first-person / seat-to-seat glide / return to overview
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
        s.follow = false;
        s.userPitch = 0;
        s.zoom = 0;
        s.drag = 0;
        s.dragGoal = 0;
        setOrbit(false);
      }
      const portrait = aspectRef.current < 1;
      const baseFov = portrait ? 92 : 72;
      const eye = V(seat.x, FLOOR_Y + EYE_H, seat.z + 0.02);
      let pose: Pose;
      if (view.name === "left") pose = { pos: eye, yaw: Math.PI / 2, pitch: -0.04, fov: baseFov };
      else if (view.name === "right") pose = { pos: eye, yaw: -Math.PI / 2, pitch: -0.04, fov: baseFov };
      else if (view.name === "interior")
        pose = {
          pos: V(dims.aisleX, FLOOR_Y + 1.5, Math.max(-dims.length / 2 + 1.5, seat.z - 1.4)),
          yaw: Math.PI,
          pitch: -0.14,
          fov: baseFov + 8,
        };
      else pose = { pos: eye, yaw: 0, pitch: -0.02, fov: baseFov };
      cam.near = 0.12;
      if (s.lastView !== view.n) {
        s.userPitch = 0; // a new view from the menu starts level
        s.lastView = view.n;
      }

      if (first) {
        startTween(pose, 1.5, () => {
          s.cx = pose.pos.x;
          s.cy = pose.pos.y;
          s.cz = pose.pos.z;
          s.cyaw = pose.yaw;
          s.cpitch = pose.pitch;
          s.cfov = pose.fov;
          s.liftCur = 0;
          s.vel.fill(0);
          s.base = { pos: pose.pos.clone(), yaw: pose.yaw, pitch: pose.pitch, fov: pose.fov };
          s.follow = true;
        });
        s.base = { pos: pose.pos.clone(), yaw: pose.yaw, pitch: pose.pitch, fov: pose.fov };
      } else {
        if (!s.follow) {
          // interrupted the entry tween: continue from wherever the camera currently is
          const e = new THREE.Euler().setFromQuaternion(cam.quaternion, "YXZ");
          s.cx = cam.position.x;
          s.cy = cam.position.y;
          s.cz = cam.position.z;
          s.cyaw = e.y;
          s.cpitch = e.x;
          s.cfov = cam.fov;
          s.liftCur = 0;
          s.vel.fill(0);
          s.tween = null;
          s.follow = true;
        }
        const yaw = s.cyaw + wrap(pose.yaw - s.cyaw); // shortest way round
        s.base = { pos: pose.pos.clone(), yaw, pitch: pose.pitch, fov: pose.fov };
        const dist = Math.hypot(pose.pos.x - s.cx, pose.pos.z - s.cz);
        s.navTotal = Math.max(0.001, dist);
        // rise over the passengers' heads while crossing between seats
        s.lift = dist < 0.15 ? 0 : Math.min(0.5, 0.2 + dist * 0.3);
      }
    } else if (s.inFp) {
      s.inFp = false;
      s.follow = false;
      s.dragGoal = 0;
      const sv = s.saved ?? { pos: V(8, 6, 11), target: V(0, 1.8, 0) };
      s.target.copy(sv.target);
      cam.near = 0.3;
      startTween(lookPose(sv.pos, sv.target, 42), 1.3, () => setOrbit(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, view.n, seat?.label]);

  // Seat-mode input: horizontal swipe / mouse drag = previous / next seat, vertical drag = tilt, pinch / wheel = zoom
  useEffect(() => {
    if (mode !== "seat") return;
    const el = gl.domElement;
    const s = st.current;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let g: { id: number; sx: number; sy: number; ly: number; t0: number; axis: "h" | "v" | "pinch" | null } | null = null;

    const tryNavigate = (dir: 1 | -1) => {
      const now = performance.now();
      if (s.tween || now - s.lastNav < NAV_COOLDOWN) return false;
      const moved = navRef.current?.(dir) ?? false;
      if (moved) s.lastNav = now;
      return moved;
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) g = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ly: e.clientY, t0: performance.now(), axis: null };
      else if (g) {
        g.axis = "pinch";
        s.dragGoal = 0;
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p || !g || s.tween) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (g.axis === "pinch") {
        if (pts.size >= 2) {
          const [a, b] = [...pts.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          s.zoom = THREE.MathUtils.clamp(s.zoom - (d - pinch) * 0.12, -40, 40);
          pinch = d;
        }
        return;
      }
      if (e.pointerId !== g.id) return;
      const dx = e.clientX - g.sx;
      const dy = e.clientY - g.sy;
      if (!g.axis && Math.hypot(dx, dy) > 8) g.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "h" : "v";
      if (g.axis === "h") {
        s.dragGoal = THREE.MathUtils.clamp(dx * 0.0022, -0.3, 0.3);
      } else if (g.axis === "v") {
        s.userPitch = THREE.MathUtils.clamp(s.userPitch + (e.clientY - g.ly) * 0.0035, -0.6, 0.6);
      }
      g.ly = e.clientY;
    };
    const up = (e: PointerEvent) => {
      const had = pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
      if (!had || !g || e.pointerId !== g.id) {
        if (pts.size === 0) g = null;
        return;
      }
      const gest = g;
      g = null;
      s.dragGoal = 0;
      if (gest.axis !== "h" || e.type === "pointercancel") return;
      const dx = e.clientX - gest.sx;
      const dt = Math.max(1, performance.now() - gest.t0);
      const speed = Math.abs(dx) / dt;
      if (Math.abs(dx) >= SWIPE_DIST || (Math.abs(dx) >= SWIPE_FLICK_DIST && speed >= SWIPE_FLICK_SPEED)) {
        tryNavigate(dx < 0 ? 1 : -1); // swipe left -> next seat, swipe right -> previous seat
      }
    };

    // Trackpad two-finger swipes / horizontal wheels: exactly one seat per physical gesture
    let wheelAcc = 0;
    let wheelLocked = false;
    let wheelTimer: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => {
          wheelAcc = 0;
          wheelLocked = false;
        }, 160);
        if (wheelLocked) return;
        wheelAcc += e.deltaX;
        if (Math.abs(wheelAcc) > 70) {
          tryNavigate(wheelAcc > 0 ? 1 : -1);
          wheelLocked = true;
        }
      } else {
        s.zoom = THREE.MathUtils.clamp(s.zoom + e.deltaY * 0.04, -40, 40);
      }
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      clearTimeout(wheelTimer);
      s.dragGoal = 0;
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
    } else if (s.inFp && s.follow) {
      const b = s.base;
      const v = s.vel;
      const T = 0.34;
      s.cx = smoothDamp(s.cx, b.pos.x, v, 0, T, dt);
      s.cz = smoothDamp(s.cz, b.pos.z, v, 1, T, dt);
      s.cy = smoothDamp(s.cy, b.pos.y, v, 2, T, dt);
      s.cyaw = smoothDamp(s.cyaw, b.yaw, v, 3, T, dt);
      s.cpitch = smoothDamp(s.cpitch, THREE.MathUtils.clamp(b.pitch + s.userPitch, -1.25, 1.25), v, 4, T * 0.6, dt);
      s.cfov = smoothDamp(s.cfov, THREE.MathUtils.clamp(b.fov + s.zoom, 42, 110), v, 5, T * 0.6, dt);
      s.drag = smoothDamp(s.drag, s.dragGoal, v, 6, 0.1, dt);
      // arc up over the seats while travelling, settle back at the destination
      const rem = Math.hypot(b.pos.x - s.cx, b.pos.z - s.cz);
      const p = THREE.MathUtils.clamp(1 - rem / s.navTotal, 0, 1);
      s.liftCur = smoothDamp(s.liftCur, s.lift * Math.sin(Math.PI * p), v, 7, 0.12, dt);
      cam.position.set(s.cx, s.cy + s.liftCur, s.cz);
      cam.rotation.set(s.cpitch, s.cyaw + s.drag, 0, "YXZ");
      if (Math.abs(cam.fov - s.cfov) > 0.01) {
        cam.fov = s.cfov;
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
