/**
 * Compatibility layer. The old four hand-placed "strip" sceneries were replaced by the streamed, multi-environment
 * journey world in ./world (see world/World.tsx). This file keeps the public names the rest of the app imports.
 */
import { BUS_SPEED } from "./world/config";

export type { Motion } from "./world/types";

/** The journey is one continuous route now; the type is kept so existing props stay valid. */
export type SceneryMode = "journey";

export const MODES: Record<SceneryMode, { label: string; blurb: string; speed: number }> = {
  journey: {
    label: "Kuakata Journey",
    blurb: "City, suburbs, highway, river bridge and the coast",
    speed: BUS_SPEED,
  },
};
