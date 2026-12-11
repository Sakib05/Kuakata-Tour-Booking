"use client";

import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";

/** True on phones / tablets (coarse primary pointer) — used to pick cheaper shadow and pixel-ratio budgets. */
export function isCoarsePointer() {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
}

/**
 * Fires `onReady` only once the scene's shaders are compiled (in parallel via KHR_parallel_shader_compile where
 * available) and two real frames have been presented — so the loading screen never lifts onto a half-built scene.
 */
export function SceneReady({ onReady }: { onReady?: () => void }) {
  const { gl, scene, camera } = useThree();
  const cb = useRef(onReady);
  useEffect(() => {
    cb.current = onReady;
  });
  useEffect(() => {
    let cancelled = false;
    let fired = false;
    let raf = 0;
    const fire = () => {
      if (cancelled || fired) return;
      fired = true;
      cb.current?.();
    };
    const guard = setTimeout(fire, 7000); // never trap the user behind the loader
    const r = gl as THREE.WebGLRenderer;
    const compiled = r.compileAsync ? r.compileAsync(scene, camera).catch(() => undefined) : Promise.resolve();
    void compiled.then(() => {
      let n = 0;
      const tick = () => {
        if (cancelled) return;
        if (++n >= 2) fire();
        else raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelled = true;
      clearTimeout(guard);
      cancelAnimationFrame(raf);
    };
  }, [gl, scene, camera]);
  return null;
}

/**
 * Keeps the frame rate smooth on weak GPUs: drops the render resolution a notch when the average FPS falls
 * under ~38 and climbs back when there is headroom. Ignores the start-up warm-up and background-tab gaps.
 */
export function AdaptiveQuality({ min = 0.75, max }: { min?: number; max: number }) {
  const setDpr = useThree((s) => s.setDpr);
  const s = useRef({ acc: 0, n: 0, cur: max, good: 0, warm: 0 });
  useFrame((_, dt) => {
    const q = s.current;
    if (dt > 0.5) return;
    q.warm += dt;
    if (q.warm < 3) return;
    q.acc += dt;
    q.n++;
    if (q.acc < 1.5) return;
    const fps = q.n / q.acc;
    q.acc = 0;
    q.n = 0;
    if (fps < 38 && q.cur > min) {
      q.cur = Math.max(min, q.cur - 0.25);
      q.good = 0;
      setDpr(q.cur);
    } else if (fps > 57 && q.cur < max) {
      if (++q.good >= 3) {
        q.cur = Math.min(max, q.cur + 0.25);
        q.good = 0;
        setDpr(q.cur);
      }
    } else q.good = 0;
  });
  return null;
}
