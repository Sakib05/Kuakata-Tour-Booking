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

// First-person look limits (radians), measured from straight ahead. A seated passenger can turn their head a long
// way round (to see the passengers behind) but not a full 360°, and can look up at the ceiling / down at their lap.
const YAW_LIMIT = 2.6; // ≈ ±149°
const PITCH_MIN = -0.95; // ≈ -54° (down)
const PITCH_MAX = 1.05; // ≈ +60° (up)
const LOOK_SMOOTH = 0.07; // s — critically-damped follow time: responsive, never jerky, no drift after release
const KEY_STEP = 0.07; // rad per key press / repeat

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
    // first-person look direction the camera is steered towards (absolute yaw / pitch, set by drag, keys or the menu)
    lookYaw: 0,
    lookPitch: 0,
    zoom: 0,
    lastView: -1,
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
        s.zoom = 0;
        setOrbit(false);
      }
      const portrait = aspectRef.current < 1;
      const baseFov = portrait ? 92 : 72;
      const eye = V(seat.x, FLOOR_Y + EYE_H, seat.z + 0.02);
      let pose: Pose;
      if (view.name === "left") pose = { pos: eye, yaw: Math.PI / 2, pitch: -0.04, fov: baseFov };
      else if (view.name === "right") pose = { pos: eye, yaw: -Math.PI / 2, pitch: -0.04, fov: baseFov };
      else if (view.name === "interior")
        // "Look back": the camera stays in the seat and the head turns towards the passengers behind
        pose = { pos: eye, yaw: 2.5, pitch: 0.02, fov: baseFov + 6 };
      else pose = { pos: eye, yaw: 0, pitch: -0.02, fov: baseFov };
      cam.near = 0.12;
      if (s.lastView !== view.n) {
        // entering the seat, or picking a direction from the Camera View menu: turn the head there.
        // (Changing seat keeps whatever direction the passenger is currently looking in.)
        s.lookYaw = pose.yaw;
        s.lookPitch = pose.pitch;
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
        s.base = { pos: pose.pos.clone(), yaw: pose.yaw, pitch: pose.pitch, fov: pose.fov };
        const dist = Math.hypot(pose.pos.x - s.cx, pose.pos.z - s.cz);
        s.navTotal = Math.max(0.001, dist);
        // rise over the passengers' heads while crossing between seats
        s.lift = dist < 0.15 ? 0 : Math.min(0.3, 0.1 + dist * 0.15);
      }
    } else if (s.inFp) {
      s.inFp = false;
      s.follow = false;
      const sv = s.saved ?? { pos: V(8, 6, 11), target: V(0, 1.8, 0) };
      s.target.copy(sv.target);
      cam.near = 0.3;
      startTween(lookPose(sv.pos, sv.target, 42), 1.3, () => setOrbit(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, view.n, seat?.label]);

  // Seat-mode input: dragging (finger or mouse) turns the passenger's head — continuous first-person look-around.
  //   drag left  -> look left      drag right -> look right      drag up -> look up      drag down -> look down
  // The camera never moves while looking: only its yaw / pitch change. Pinch / wheel = zoom, arrow keys = look.
  useEffect(() => {
    if (mode !== "seat") return;
    const el = gl.domElement;
    const s = st.current;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    let look: { id: number; lx: number; ly: number } | null = null;
    const prevCursor = el.style.cursor;
    const prevTouch = el.style.touchAction;
    el.style.cursor = "grab";
    el.style.touchAction = "none"; // the browser must never scroll / zoom the page while the 3D view is dragged

    const turn = (dYaw: number, dPitch: number) => {
      s.lookYaw = THREE.MathUtils.clamp(s.lookYaw + dYaw, -YAW_LIMIT, YAW_LIMIT);
      s.lookPitch = THREE.MathUtils.clamp(s.lookPitch + dPitch, PITCH_MIN, PITCH_MAX);
    };
    const pinchDist = () => {
      const [a, b] = [...pts.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        look = { id: e.pointerId, lx: e.clientX, ly: e.clientY };
        el.style.cursor = "grabbing";
      } else if (pts.size === 2) {
        look = null;
        pinch = pinchDist();
      }
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size >= 2) {
        const d = pinchDist();
        s.zoom = THREE.MathUtils.clamp(s.zoom - (d - pinch) * 0.12, -40, 40);
        pinch = d;
        return;
      }
      if (!look || look.id !== e.pointerId) return;
      const dx = e.clientX - look.lx;
      const dy = e.clientY - look.ly;
      look.lx = e.clientX;
      look.ly = e.clientY;
      if (s.tween) return; // the camera is still flying into the seat — don't fight it
      // 1 px of finger travel ≈ 1.2 px of scene travel at the screen centre, so the view tracks the finger 1:1.
      const k = (THREE.MathUtils.degToRad(cam.fov) / Math.max(1, el.clientHeight)) * 1.2;
      turn(-dx * k, -dy * k);
    };
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {}
      pinch = 0;
      look = null;
      if (pts.size === 1) {
        // one finger of a pinch lifted: carry on looking with the remaining finger, without a jump
        const [[id, p]] = [...pts];
        look = { id, lx: p.x, ly: p.y };
      }
      if (pts.size === 0) el.style.cursor = "grab";
      // No inertia and no recentering: the camera simply settles at the direction it was last turned to.
    };
    // Older iOS versions still scroll / rubber-band on touchmove unless it is cancelled explicitly.
    const noScroll = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) s.zoom = THREE.MathUtils.clamp(s.zoom + e.deltaY * 0.04, -40, 40);
      else turn(-e.deltaX * 0.003, 0);
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "ArrowLeft") turn(KEY_STEP, 0);
      else if (e.key === "ArrowRight") turn(-KEY_STEP, 0);
      else if (e.key === "ArrowUp") turn(0, KEY_STEP);
      else if (e.key === "ArrowDown") turn(0, -KEY_STEP);
      else return;
      e.preventDefault();
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("touchmove", noScroll, { passive: false });
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      el.style.cursor = prevCursor;
      el.style.touchAction = prevTouch;
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("touchmove", noScroll);
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, [mode, gl, cam]);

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
      // look direction: damped towards what the user dragged to (stops dead where the finger was released)
      s.cyaw = smoothDamp(s.cyaw, s.lookYaw, v, 3, LOOK_SMOOTH, dt);
      s.cpitch = smoothDamp(s.cpitch, s.lookPitch, v, 4, LOOK_SMOOTH, dt);
      s.cfov = smoothDamp(s.cfov, THREE.MathUtils.clamp(b.fov + s.zoom, 42, 110), v, 5, T * 0.6, dt);
      // arc up over the seats while travelling, settle back at the destination
      const rem = Math.hypot(b.pos.x - s.cx, b.pos.z - s.cz);
      const p = THREE.MathUtils.clamp(1 - rem / s.navTotal, 0, 1);
      s.liftCur = smoothDamp(s.liftCur, s.lift * Math.sin(Math.PI * p), v, 7, 0.12, dt);
      cam.position.set(s.cx, s.cy + s.liftCur, s.cz);
      cam.rotation.set(s.cpitch, s.cyaw, 0, "YXZ");
      if (Math.abs(cam.fov - s.cfov) > 0.01) {
        cam.fov = s.cfov;
        cam.updateProjectionMatrix();
      }
    }
    // Read-only probe used by automated tests (enabled only when a test sets window.__KT_CAM_PROBE); no effect otherwise.
    const probe = (window as unknown as { __KT_CAM_PROBE?: Record<string, number> }).__KT_CAM_PROBE;
    if (probe) {
      probe.x = cam.position.x;
      probe.y = cam.position.y;
      probe.z = cam.position.z;
      probe.yaw = cam.rotation.y;
      probe.pitch = cam.rotation.x;
      probe.fov = cam.fov;
      probe.follow = s.follow ? 1 : 0;
      probe.frames = (probe.frames ?? 0) + 1;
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
