"use client";

import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import { type Gender, type Layout, type SeatStatus } from "@/lib/layout";
import { Bus } from "./Bus";
import { CameraRig, type PresetName, type ViewName } from "./CameraRig";
import { Driver, Passengers } from "./People";
import { isCoarsePointer } from "./perf";
import { Seats } from "./Seats";
import { Clouds, MODES, Scenery, Sky, Traffic, type Motion, type SceneryMode } from "./scenery";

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
  /** Swipe / arrow navigation between seats while experiencing a seat (1 = next, -1 = previous). */
  onNavigate?: (dir: 1 | -1) => boolean;
  /** Hero mode: no camera rig, no seat interaction. */
  hero?: boolean;
}

function MotionDriver({ motion, playing, speed }: { motion: React.MutableRefObject<Motion>; playing: boolean; speed: number }) {
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.08);
    const m = motion.current;
    m.playing = playing;
    const target = playing ? speed : 0;
    m.v += (target - m.v) * Math.min(1, dt * 1.6);
    if (!playing && m.v < 0.03) m.v = 0;
    m.offset += m.v * dt;
    m.own += (m.v / Math.max(1, speed)) * 14 * dt;
  });
  return null;
}

function Lights({ scenery, layoutKey, ghost }: { scenery: SceneryMode; layoutKey: string; ghost: boolean }) {
  const cfg = MODES[scenery];
  const gl = useThree((s) => s.gl);
  const dir = useMemo(() => new THREE.Vector3(...cfg.sunDir).normalize().multiplyScalar(45), [cfg]);
  // 1024² is plenty for a 28 m shadow frustum on phones and quarters the fill cost of the shadow pass
  const shadowRes = useMemo(() => (isCoarsePointer() ? 1024 : 2048), []);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    // second pass once the passengers' pop-in animation has settled
    const id = setTimeout(() => (gl.shadowMap.needsUpdate = true), 120);
    const id2 = setTimeout(() => (gl.shadowMap.needsUpdate = true), 650);
    return () => {
      clearTimeout(id);
      clearTimeout(id2);
    };
  }, [gl, scenery, layoutKey, ghost]);
  return (
    <>
      <ambientLight intensity={cfg.ambient} />
      <hemisphereLight args={[cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity]} />
      <directionalLight
        position={dir.toArray()}
        intensity={cfg.sunIntensity}
        color={cfg.sunColor}
        castShadow
        shadow-mapSize={[shadowRes, shadowRes]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-camera-near={1}
        shadow-camera-far={110}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
      />
    </>
  );
}

export const BusScene = memo(function BusScene(p: BusSceneProps) {
  const motion = useRef<Motion>({ offset: 0, own: 0, v: 0, playing: false });
  const cfg = MODES[p.scenery];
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
      <fog key={p.scenery} attach="fog" args={[cfg.skyHorizon, cfg.fogNear, cfg.fogFar]} />
      <Lights scenery={p.scenery} layoutKey={layoutKey} ghost={p.ghost && !inSeat} />
      <MotionDriver motion={motion} playing={p.playing} speed={cfg.speed} />
      <Sky mode={p.scenery} />
      <Clouds mode={p.scenery} motion={motion} />
      <Scenery key={p.scenery} mode={p.scenery} motion={motion} />
      <Traffic key={`t-${p.scenery}`} mode={p.scenery} motion={motion} />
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
      {!p.hero && <CameraRig dims={p.layout.dims} seat={seat} mode={p.mode} view={p.view} preset={p.preset} onNavigate={p.onNavigate} />}
    </>
  );
});
