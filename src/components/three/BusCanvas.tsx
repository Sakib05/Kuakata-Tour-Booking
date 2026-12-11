"use client";

import { Canvas } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { BusScene, type BusSceneProps } from "./BusScene";
import { AdaptiveQuality, SceneReady, isCoarsePointer } from "./perf";

export default function BusCanvas(props: BusSceneProps & { onReady?: () => void; onLost?: () => void }) {
  const { onReady, onLost, ...scene } = props;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // The bus now keeps moving continuously, so keep the render cost sane on phones / tablets.
  const coarse = isCoarsePointer();
  const maxDpr = coarse ? 1.5 : 1.75;
  const dpr: [number, number] = [1, maxDpr];
  return (
    <Canvas
      shadows
      flat
      dpr={dpr}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      camera={{ fov: 42, near: 0.3, far: 1600, position: [9, 6, 12] }}
      style={{ touchAction: "none", overscrollBehavior: "none" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          // Ignore the context loss caused by our own unmount.
          setTimeout(() => mounted.current && onLost?.(), 60);
        });
      }}
    >
      <BusScene {...scene} />
      <AdaptiveQuality max={maxDpr} />
      <SceneReady onReady={onReady} />
    </Canvas>
  );
}
