/**
 * Headless traffic-flow audit (no WebGL).   npx tsx tests/sim/traffic-flow.ts [rootDir] [seconds]
 * Reports how long the bus is really delayed in congestion, the longest uninterrupted crawl / stop, per-zone transit
 * times, the share of stationary vehicles and whether any vehicle stays frozen for a long time (deadlock detection).
 */
import * as THREE from "three";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(process.argv[2] ?? ".");
const T = Number(process.argv[3] ?? 1500);
const w = (f: string) => pathToFileURL(path.join(root, "src/components/three/world", f + ".ts")).href;

async function main() {
  const { TrafficSystem } = await import(w("traffic"));
  const { createMotion } = await import(w("types"));
  const { createBend, fillBend, trafficAt, STATIONS } = await import(w("route"));
  const cfg = await import(w("config"));
  const tiers: [string, number][] = [["low", cfg.QUALITY.low.traffic], ["medium", cfg.QUALITY.medium.traffic], ["high", cfg.QUALITY.high.traffic]];
  for (const [tier, cap] of tiers) {
    const tr = new TrafficSystem(cap, new THREE.MeshBasicMaterial(), 0);
    const m = createMotion(0);
    m.playing = true;
    m.cruise = cfg.BUS_SPEED;
    const bend = createBend();
    const dt = 1 / 30;
    let crawl = 0, longestCrawl = 0, stopped = 0, longestStop = 0, slowTotal = 0;
    let vehSamples = 0, vehStill = 0, maxFrozen = 0, minGap = 999;
    const still = new Map<number, number>();
    const zoneIn = new Map<string, number>();
    const zoneOut = new Map<string, { t: number; d: number }[]>();
    let curZone = "";
    let enterT = 0, enterS = 0;
    const jamKmh: number[] = [];
    for (let t = 0; t < T; t += dt) {
      fillBend(bend, m.offset, tr.lat, tr.yaw);
      tr.update(dt, m, 0, bend);
      tr.horns.length = 0;
      tr.busHorn = 0;
      if (t < 15) continue;
      const kmh = m.v * 3.6;
      if (kmh < 20) { crawl += dt; slowTotal += dt; longestCrawl = Math.max(longestCrawl, crawl); } else crawl = 0;
      if (kmh < 5) { stopped += dt; longestStop = Math.max(longestStop, stopped); } else stopped = 0;
      // zone transit
      let zn = "";
      for (const s of STATIONS) if (Math.abs(m.offset - s.c) < s.jamHw * 1.9) zn = s.id;
      if (zn !== curZone) {
        if (curZone) { const a = zoneOut.get(curZone) ?? []; a.push({ t: t - enterT, d: m.offset - enterS }); zoneOut.set(curZone, a); }
        curZone = zn; enterT = t; enterS = m.offset;
      }
      if (trafficAt(m.offset).jam > 0.55) jamKmh.push(kmh);
      // other vehicles
      let frozen = 0;
      for (const v of tr.veh) {
        if (Math.abs(v.s - m.offset) > 300) continue;
        vehSamples++;
        if (v.v < 0.3) {
          vehStill++;
          const k = (still.get(v.id) ?? 0) + dt;
          still.set(v.id, k);
          if (k > 12) frozen++;
        } else still.delete(v.id);
      }
      maxFrozen = Math.max(maxFrozen, frozen);
      minGap = Math.min(minGap, tr.minGap());
    }
    const avg = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "n/a");
    console.log(`[${tier}, ${cap} vehicles, ${T}s]  distance ${(m.offset / 1000).toFixed(1)} km  avg ${(m.offset / T * 3.6).toFixed(1)} km/h`);
    console.log(`  bus < 20 km/h total ${slowTotal.toFixed(0)} s, longest crawl ${longestCrawl.toFixed(0)} s; < 5 km/h longest ${longestStop.toFixed(0)} s`);
    console.log(`  jam-zone avg speed ${avg(jamKmh)} km/h; vehicles standing still ${(100 * vehStill / Math.max(1, vehSamples)).toFixed(1)} %; max simultaneous frozen > 12 s: ${maxFrozen}; min gap ${minGap} m`);
    const rows: string[] = [];
    for (const [id, a] of zoneOut) { const mt = a.reduce((x, y) => x + y.t, 0) / a.length; const md = a.reduce((x, y) => x + y.d, 0) / a.length; rows.push(`${id} ${mt.toFixed(0)}s/${(md / 1000).toFixed(1)}km(${(md / mt * 3.6).toFixed(0)}km/h)`); }
    console.log(`  zone transits: ${rows.join(", ")}`);
    void zoneIn;
  }
}
void main();
