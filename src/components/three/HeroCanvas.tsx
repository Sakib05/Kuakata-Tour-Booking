"use client";

import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildLayout, type BusConfig, type Gender, type SeatStatus } from "@/lib/layout";
import { BusScene } from "./BusScene";
import { AdaptiveQuality, SceneReady, isCoarsePointer } from "./perf";
import { hydrateJourneyStore } from "./world/store";

export default function HeroCanvas({
  config,
  booked,
  genders,
  onReady,
}: {
  config: BusConfig;
  booked: string[];
  genders: Record<string, Gender>;
  onReady?: () => void;
}) {
  hydrateJourneyStore();
  const layout = useMemo(() => buildLayout(config), [config]);
  const status = useMemo(() => {
    const m: Record<string, SeatStatus> = {};
    for (const l of config.blockedSeats) m[l] = "blocked";
    for (const l of booked) m[l] = "booked";
    return m;
  }, [config, booked]);
  const wrap = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.02 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const heroDpr = isCoarsePointer() ? 1.35 : 1.5;
  const portrait = typeof window !== "undefined" && window.innerWidth < 768;
  const d = Math.max(layout.dims.length * 1.15, 13) * (portrait ? 1.9 : 1);
  return (
    <div ref={wrap} className="h-full w-full">
      <Canvas
        shadows
        flat
        frameloop={visible ? "always" : "never"}
        dpr={[1, heroDpr]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        camera={{ fov: 38, near: 0.3, far: 1600, position: [d * 0.62, d * 0.3, -d * 0.82] }}
      >
        <BusScene
          hero
          layout={layout}
          status={status}
          genders={genders}
          selected={null}
          mode="overview"
          view={{ name: "front", n: 0 }}
          preset={{ name: "default", n: 0 }}
          playing
          scenery="journey"
          ghost={false}
          onPick={() => {}}
        />
        <AdaptiveQuality max={heroDpr} />
        <SceneReady onReady={onReady} />
        <OrbitControls
          target={[0, 1.7, 0]}
          autoRotate
          autoRotateSpeed={0.55}
          enableZoom={false}
          enablePan={false}
          minPolarAngle={Math.PI / 2 - 0.5}
          maxPolarAngle={Math.PI / 2 - 0.05}
          rotateSpeed={0.5}
        />
      </Canvas>
    </div>
  );
}
