"use client";

import * as THREE from "three";
import { useEffect, useMemo } from "react";
import { LIVERY, type TextOutline } from "./liveryGlyphs";

/**
 * Bus lettering as real vector geometry.
 *
 * The old livery was painted into a canvas texture, so it was resampled (and blurred) by the GPU at every distance and angle.
 * The outlines of the exact same wording are now converted to triangle meshes (see scripts/build-livery-glyphs.mjs), so
 * the edges are resolved by MSAA at any zoom level: no texture filtering, no mip blur, no flicker. Shapes are built once
 * and shared by both sides of the coach.
 */

function shapesOf(o: TextOutline): THREE.Shape[] {
  const sp = new THREE.ShapePath();
  for (const c of o.cmds) {
    const t = c[0] as string;
    const n = c as number[] & string[];
    if (t === "M") sp.moveTo(n[1] as number, n[2] as number);
    else if (t === "L") sp.lineTo(n[1] as number, n[2] as number);
    else if (t === "Q") sp.quadraticCurveTo(n[1] as number, n[2] as number, n[3] as number, n[4] as number);
    else if (t === "C") sp.bezierCurveTo(n[1] as number, n[2] as number, n[3] as number, n[4] as number, n[5] as number, n[6] as number);
  }
  return sp.toShapes(false);
}

function textGeometry(o: TextOutline, seg = 12) {
  return new THREE.ShapeGeometry(shapesOf(o), seg);
}

function starGeometry() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.5 : 0.2;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = -Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

const POLY = (f: number) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });

/** One side of the coach: SATKHIRA GOVT COLLAGE ★ ACCOUNTING DEPARTMENT (exact wording, both sides). */
export function SideLivery({ bandLen, bandH }: { bandLen: number; bandH: number }) {
  const g = useMemo(() => {
    const left = textGeometry(LIVERY.left);
    const right = textGeometry(LIVERY.right);
    const star = starGeometry();
    const lw = LIVERY.left.x1 - LIVERY.left.x0;
    const rw = LIVERY.right.x1 - LIVERY.right.x0;
    const gap = 0.85;
    const starW = 0.95;
    const total = lw + rw + starW + gap * 2;
    const fs = Math.min(bandH * 0.45, (bandLen * 0.92) / total);
    return { left, right, star, lw, rw, gap, starW, total, fs };
  }, [bandLen, bandH]);
  const mats = useMemo(
    () => ({
      cream: new THREE.MeshStandardMaterial({ color: "#fff6dc", roughness: 0.42, metalness: 0, emissive: new THREE.Color("#fff1c8"), emissiveIntensity: 0.28, ...POLY(-6) }),
      shadow: new THREE.MeshBasicMaterial({ color: "#02140f", transparent: true, opacity: 0.5, depthWrite: false, ...POLY(-3) }),
      gold: new THREE.MeshStandardMaterial({ color: "#ffd25a", roughness: 0.35, metalness: 0.2, emissive: new THREE.Color("#ffb400"), emissiveIntensity: 0.2, ...POLY(-7) }),
      goldEdge: new THREE.MeshStandardMaterial({ color: "#b8862a", roughness: 0.5, ...POLY(-5) }),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
    },
    [mats],
  );
  useEffect(
    () => () => {
      g.left.dispose();
      g.right.dispose();
      g.star.dispose();
    },
    [g],
  );
  const { fs, lw, rw, gap, starW, total } = g;
  const x0 = -total * fs * 0.5;
  const yBase = -LIVERY.left.capH * fs * 0.5; // cap-height centred on the band
  const xl = x0 - LIVERY.left.x0 * fs;
  const xs = x0 + (lw + gap + starW / 2) * fs;
  const xr = x0 + (lw + gap * 2 + starW) * fs - LIVERY.right.x0 * fs;
  void rw;
  const sh = fs * 0.045;
  return (
    <group>
      {/* soft drop shadow, then crisp cream lettering */}
      <mesh geometry={g.left} material={mats.shadow} position={[xl + sh, yBase - sh, 0.004]} scale={fs} renderOrder={1} />
      <mesh geometry={g.right} material={mats.shadow} position={[xr + sh, yBase - sh, 0.004]} scale={fs} renderOrder={1} />
      <mesh geometry={g.left} material={mats.cream} position={[xl, yBase, 0.008]} scale={fs} renderOrder={2} />
      <mesh geometry={g.right} material={mats.cream} position={[xr, yBase, 0.008]} scale={fs} renderOrder={2} />
      <mesh geometry={g.star} material={mats.shadow} position={[xs + sh, sh * -1, 0.004]} scale={fs * 1.02} renderOrder={1} />
      <mesh geometry={g.star} material={mats.goldEdge} position={[xs, 0, 0.007]} scale={fs * 1.04} renderOrder={2} />
      <mesh geometry={g.star} material={mats.gold} position={[xs, 0, 0.01]} scale={fs * 0.92} renderOrder={3} />
    </group>
  );
}

/** The amber destination display on the front of the coach: KUAKATA TOUR 2026. */
export function FrontSign({ width, height }: { width: number; height: number }) {
  const geo = useMemo(() => textGeometry(LIVERY.front, 6), []);
  const mats = useMemo(
    () => ({
      panel: new THREE.MeshBasicMaterial({ color: "#07080a", ...POLY(-2) }),
      amber: new THREE.MeshBasicMaterial({ color: "#ffb43a", toneMapped: false, ...POLY(-5) }),
    }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mats.panel.dispose();
      mats.amber.dispose();
    },
    [geo, mats],
  );
  const tw = LIVERY.front.x1 - LIVERY.front.x0;
  const fs = Math.min((width * 0.92) / tw, (height * 0.62) / LIVERY.front.capH);
  return (
    <group>
      <mesh material={mats.panel}>
        <planeGeometry args={[width, height]} />
      </mesh>
      <mesh geometry={geo} material={mats.amber} position={[-(tw * fs) / 2 - LIVERY.front.x0 * fs, -LIVERY.front.capH * fs * 0.5, 0.004]} scale={fs} />
    </group>
  );
}
