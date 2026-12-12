import { STATIONS } from "@/components/three/world/route";
import type { RouteStop } from "./types";

/**
 * The stops of the coach, in travel order (Satkhira -> ... -> Kuakata). Single source of truth: the same station list that
 * drives the 3D journey, so the search form, the trip results and the 3D world can never disagree.
 */
export const ROUTE_STOPS: RouteStop[] = STATIONS.map((s) => ({ id: s.id, name: s.en, sub: s.sub }));
