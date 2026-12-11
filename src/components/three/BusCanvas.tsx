"use client";

import { Canvas } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { BusScene, type BusSceneProps } from "./BusScene";

export default function BusCanvas(props: BusSceneProps & { onReady?: () => void; onLost?: () => void }) {
  const { onReady, onLost, ...scene } = props;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <Canvas
      shadows
      flat
      dpr={[1, 1.75]}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      camera={{ fov: 42, near: 0.3, far: 1600, position: [9, 6, 12] }}
      style={{ touchAction: "none" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          // Ignore the context loss caused by our own unmount.
          setTimeout(() => mounted.current && onLost?.(), 60);
        });
        onReady?.();
      }}
    >
      <BusScene {...scene} />
    </Canvas>
  );
}
