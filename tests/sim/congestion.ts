/**
 * Headless congestion scenarios for the traffic-aware bus model (no WebGL needed).
 *   npx tsx tests/sim/congestion.ts [rootDir]     rootDir defaults to the current project; point it at an older checkout to compare.
 *
 * For every scenario the bus is placed upstream of a traffic condition and driven through it with several random seeds:
 *   empty        no other vehicles at all
 *   moderate     open highway, light traffic (22 vehicles)
 *   heavy        approach to Khulna (the heaviest congestion zone), 52 vehicles
 *   market       every town / market zone of the route, 52 vehicles
 * Reported per scenario (averaged over seeds, worst case where stated):
 *   avg          mean speed over the run (km/h)
 *   stuck        seconds with speed < 2 km/h
 *   longest      longest continuous stretch with speed < 5 km/h (s, worst seed)
 *   idle-w-gap   seconds standing/crawling (< 5 km/h) although the road ahead had more than 20 m free -> must be ~0
 *   recover      seconds to climb back to 90 % of cruise speed after the zone cleared
 *   minGap       smallest bumper-to-bumper distance between two vehicles in one lane (must stay positive)
 */
import * as THREE from "three";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(process.argv[2] ?? ".");
const w = (f: string) => pathToFileURL(path.join(root, "src/components/three/world", f + ".ts")).href;

interface Result {
  avg: number;
  stuck: number;
  longest: number;
  idle: number;
  recover: number;
  minGap: number;
  overlaps: number;
  maxStall: number;
}

async function main() {
  const { TrafficSystem } = await import(w("traffic"));
  const { createMotion } = await import(w("types"));
  const { createBend, fillBend, trafficAt, STATIONS } = await import(w("route"));
  const sim = await import(w("simulation"));
  const cfg = await import(w("config"));
  const cruise = cfg.BUS_SPEED as number;

  function run(cap: number, startAt: number, seconds: number, seed: number, clearAfter?: number): Result {
    const state = sim.createTrafficState();
    state.rng = 1000 + seed * 7919;
    const tr = new TrafficSystem(cap, new THREE.MeshBasicMaterial(), startAt, state);
    const m = createMotion(startAt);
    m.playing = true;
    m.cruise = cruise;
    m.v = cruise * 0.9;
    const bend = createBend();
    const dt = 1 / 30;
    let sum = 0, n = 0, stuck = 0, longest = 0, cur = 0, idle = 0, minGap = 999, overlaps = 0, maxStall = 0;
    let clearedAt = -1, recovered = -1;
    for (let t = 0; t < seconds; t += dt) {
      fillBend(bend, m.offset, tr.lat, tr.yaw);
      tr.update(dt, m, 0, bend);
      tr.horns.length = 0;
      tr.busHorn = 0;
      const mg = tr.minGap();
      minGap = Math.min(minGap, mg);
      if (mg < 0) overlaps++;
      maxStall = Math.max(maxStall, tr.maxStall());
      if (t < 8) continue;
      const kmh = m.v * 3.6;
      sum += kmh;
      n++;
      if (kmh < 2) stuck += dt;
      if (kmh < 5) {
        cur += dt;
        longest = Math.max(longest, cur);
        if (m.gap > 20) idle += dt;
      } else cur = 0;
      if (clearAfter !== undefined && clearedAt < 0 && m.offset > clearAfter && trafficAt(m.offset).jam < 0.05) clearedAt = t;
      if (clearedAt >= 0 && recovered < 0 && m.v >= 0.9 * cruise) recovered = t - clearedAt;
    }
    return { avg: n ? sum / n : 0, stuck, longest, idle, recover: recovered, minGap, overlaps, maxStall };
  }

  const SEEDS = [1, 2, 3, 4, 5, 6];
  const f = (x: number, d = 1) => x.toFixed(d);
  function report(name: string, rs: Result[]) {
    const mean = (g: (r: Result) => number) => rs.reduce((a, r) => a + g(r), 0) / rs.length;
    const max = (g: (r: Result) => number) => Math.max(...rs.map(g));
    const rec = rs.filter((r) => r.recover >= 0);
    console.log(
      `${name.padEnd(24)} avg ${f(mean((r) => r.avg), 0).padStart(3)} km/h | stuck ${f(mean((r) => r.stuck)).padStart(5)}s | longest<5 ${f(max((r) => r.longest)).padStart(5)}s | idle-w-gap ${f(mean((r) => r.idle)).padStart(5)}s | recover ${rec.length ? f(rec.reduce((a, r) => a + r.recover, 0) / rec.length) + "s" : "n/a"} | minGap ${f(Math.min(...rs.map((r) => r.minGap)))} m, overlaps ${rs.reduce((a, r) => a + r.overlaps, 0)} | longest vehicle stall ${f(max((r) => r.maxStall))}s`,
    );
  }

  type St = { id: string; en: string; c: number; jamHw: number };
  const stations = STATIONS as St[];
  const openStart = (stations[0].c + stations[1].c) / 2 - 800;
  report("empty road", SEEDS.map((s) => run(0, openStart, 120, s)));
  report("moderate (22 veh)", SEEDS.map((s) => run(22, openStart, 200, s)));

  const k = stations.find((s) => s.id === "khulna")!;
  report("heavy: Khulna (52)", SEEDS.map((s) => run(52, k.c - k.jamHw * 2.6, 330, s, k.c + k.jamHw * 2)));
  for (const st of stations) {
    if (st.id === "khulna") continue;
    const start = Math.max(0, st.c - st.jamHw * 2.4);
    report(`market: ${st.en}`, SEEDS.map((s) => run(52, start, 30 + (st.jamHw * 4.8) / 8 + 40, s, st.c + st.jamHw * 1.95)));
  }
  report("whole journey (34 veh)", [1, 2, 3].map((s) => run(34, 0, 1300, s)));
}
void main();
