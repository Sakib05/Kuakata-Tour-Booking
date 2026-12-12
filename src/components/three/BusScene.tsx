"use client";

import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import { FLOOR_Y, type BusDims, type Gender, type Layout, type SeatStatus } from "@/lib/layout";
import { Bus } from "./Bus";
import { CameraRig, type PresetName, type ViewName } from "./CameraRig";
import { Driver, Passengers } from "./People";
import { Seats } from "./Seats";
import { MODES, type Motion, type SceneryMode } from "./scenery";
import { getSimulation } from "./world/simulation";
import { JourneyWorld } from "./world/World";

export interface BusSceneProps {
  layout: Layout;
  status: Record<string, SeatStatus>;
  /** seat label -> passenger gender for every booked seat (drives the 3D passengers). */
  genders: Record<string, Gender>;
  selected: string | null;
  mode: "overview" | "seat";
  view: { name: ViewName; n: number };
  preset: { name: PresetName; n: number };
  playing: boolean;
  scenery: SceneryMode;
  ghost: boolean;
  onPick: (label: string) => void;
  /** Hero mode: no camera rig, no seat interaction. */
  hero?: boolean;
}

function MotionDriver({ motion, playing, speed }: { motion: React.MutableRefObject<Motion>; playing: boolean; speed: number }) {
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.08);
    const m = motion.current;
    // QA hook: `window.__KT_JUMP = <metres>` teleports along the route (used by the automated visual tests).
    const jump = typeof window !== "undefined" ? (window as unknown as { __KT_JUMP?: number }).__KT_JUMP : undefined;
    if (typeof jump === "number") {
      m.offset = jump;
      (window as unknown as { __KT_JUMP?: number }).__KT_JUMP = undefined;
    }
    // The speed itself is produced by the traffic-aware bus model inside the world (world/traffic.ts): the driver
    // cruises at `cruise`, slows for queues / towns, overtakes slow vehicles and stops in jams.
    m.playing = playing;
    m.cruise = speed;
    m.own += (m.v / Math.max(1, speed)) * 14 * dt;
  });
  return null;
}

/**
 * The shadow map only holds the bus + passengers, so it is refreshed on demand (layout changes, the passengers'
 * pop-in animation) and by the world while the sun/moon direction changes — never every frame.
 */
function ShadowRefresh({ layoutKey, ghost }: { layoutKey: string; ghost: boolean }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    const id = setTimeout(() => (gl.shadowMap.needsUpdate = true), 120);
    const id2 = setTimeout(() => (gl.shadowMap.needsUpdate = true), 650);
    return () => {
      clearTimeout(id);
      clearTimeout(id2);
    };
  }, [gl, layoutKey, ghost]);
  return null;
}

/** Two head-lamp spot lights that fade in with the world's night factor (constant light count => no recompiles). */
function Headlights({ dims }: { dims: BusDims }) {
  const scene = useThree((s) => s.scene);
  const L = dims.length;
  const W = dims.width;
  const lights = useRef<(THREE.SpotLight | null)[]>([]);
  const targets = useMemo(() => [new THREE.Object3D(), new THREE.Object3D()], []);
  useEffect(() => {
    targets.forEach((t, i) => {
      t.position.set((i ? 1 : -1) * (W / 2 - 0.55), 0, -L / 2 - 32);
      scene.add(t);
    });
    lights.current.forEach((l, i) => {
      if (l) l.target = targets[i];
    });
    return () => targets.forEach((t) => scene.remove(t));
  }, [scene, targets, L, W]);
  useFrame(() => {
    const n = (scene.userData.worldNight as number | undefined) ?? 0;
    for (const l of lights.current) if (l) l.intensity = n * 420;
  });
  return (
    <>
      {[-1, 1].map((s, i) => (
        <spotLight
          key={s}
          ref={(el) => {
            lights.current[i] = el;
          }}
          position={[s * (W / 2 - 0.55), FLOOR_Y - 0.35, -L / 2 - 0.2]}
          color="#fff1d0"
          intensity={0}
          distance={75}
          angle={0.5}
          penumbra={0.75}
          decay={1.6}
        />
      ))}
    </>
  );
}

export const BusScene = memo(function BusScene(p: BusSceneProps) {
  // The bus is NOT owned by this component: it is the application-level simulation (world/simulation.ts), so unmounting /
  // remounting this scene (page navigation, quality change, hero <-> booking canvas) never restarts the journey.
  const motion = useRef<Motion>(getSimulation().motion);
  const seat = useMemo(() => p.layout.seats.find((s) => s.label === p.selected) ?? null, [p.layout, p.selected]);
  const inSeat = p.mode === "seat";
  const peopleKey = useMemo(
    () =>
      Object.entries(p.genders)
        .map(([l, g]) => `${l}${g[0]}`)
        .sort()
        .join(","),
    [p.genders],
  );
  const layoutKey = `${p.layout.seats.length}-${p.layout.dims.length.toFixed(2)}-${p.layout.dims.width.toFixed(2)}-${peopleKey}`;
  const showLabels = !p.hero && !inSeat;

  return (
    <>
      <ShadowRefresh layoutKey={layoutKey} ghost={p.ghost && !inSeat} />
      <MotionDriver motion={motion} playing={p.playing} speed={MODES[p.scenery].speed} />
      <JourneyWorld motion={motion} hero={p.hero} />
      <Headlights dims={p.layout.dims} />
      <Bus layout={p.layout} motion={motion} ghost={p.ghost && !inSeat} cabinLights={!p.hero} />
      <Passengers layout={p.layout} genders={p.genders} hideAheadOf={inSeat ? p.selected : null} />
      <Driver layout={p.layout} motion={motion} />
      <Seats
        layout={p.layout}
        status={p.status}
        selected={p.selected}
        interactive={!p.hero && !inSeat}
        showLabels={showLabels}
        onPick={p.onPick}
      />
      {!p.hero && <CameraRig dims={p.layout.dims} seat={seat} mode={p.mode} view={p.view} preset={p.preset} />}
    </>
  );
});
