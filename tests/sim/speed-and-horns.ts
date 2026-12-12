/**
 * Headless simulation of the traffic-aware bus model (no WebGL needed).
 *   npx tsx tests/sim/speed-and-horns.ts [rootDir]        rootDir defaults to the current project; point it at an older checkout to compare.
 * Reports the bus speed on open road / in congestion / after the congestion clears, and how many horns the simulation produced.
 */
import * as THREE from "three";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(process.argv[2] ?? ".");
const w = (f: string) => pathToFileURL(path.join(root, "src/components/three/world", f + ".ts")).href;

async function main() {
  const { TrafficSystem } = await import(w("traffic"));
  const { createMotion } = await import(w("types"));
  const { createBend, fillBend, trafficAt } = await import(w("route"));
  const cfg = await import(w("config"));
  const tiers: [string, number][] = [["low", cfg.QUALITY.low.traffic], ["medium", cfg.QUALITY.medium.traffic], ["high", cfg.QUALITY.high.traffic]];
  const cruise = cfg.BUS_SPEED as number;
  for (const [tier, cap] of tiers) {
    const tr = new TrafficSystem(cap, new THREE.MeshBasicMaterial(), 0);
    const m = createMotion(0);
    m.playing = true;
    m.cruise = cruise;
    const bend = createBend();
    const dt = 1 / 30;
    const T = 1300;
    const open: number[] = [], jam: number[] = [], recov: number[] = [], all: number[] = [];
    const horns: Record<string, number> = {};
    let busHorns = 0, minGap = 999, lastJam = 0, sinceClear = 1e9;
    let overtakes = 0, prevLat = 0;
    for (let t = 0; t < T; t += dt) {
      fillBend(bend, m.offset, tr.lat, tr.yaw);
      tr.update(dt, m, 0, bend);
      for (const h of tr.horns) horns[h.kind] = (horns[h.kind] ?? 0) + 1;
      tr.horns.length = 0;
      if (tr.busHorn > 0) { busHorns++; tr.busHorn = 0; }
      if (prevLat < 1 && tr.lat >= 1) overtakes++;
      prevLat = tr.lat;
      minGap = Math.min(minGap, tr.minGap());
      if (t < 20) continue; // acceleration from rest
      const z = trafficAt(m.offset);
      const kmh = m.v * 3.6;
      all.push(kmh);
      if (z.jam > 0.55) { jam.push(kmh); sinceClear = 0; }
      else {
        sinceClear += dt;
        if (z.jam < 0.05 && m.gap > 150) open.push(kmh);
        if (sinceClear > 0 && sinceClear < 40 && lastJam > 0.55 === false) recov.push(kmh);
      }
      lastJam = z.jam;
    }
    const avg = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "n/a");
    const mx = (a: number[]) => (a.length ? Math.max(...a).toFixed(1) : "n/a");
    console.log(`[${tier}, ${cap} vehicles, cruise ${cruise} m/s = ${(cruise * 3.6).toFixed(0)} km/h]`);
    console.log(`  open road (no vehicle within 150 m): avg ${avg(open)} km/h, max ${mx(open)}  (${open.length} samples)`);
    console.log(`  congestion (jam > 0.55):             avg ${avg(jam)} km/h  (${jam.length} samples)`);
    console.log(`  40 s after congestion clears:        avg ${avg(recov)} km/h`);
    console.log(`  whole journey average:               ${avg(all)} km/h, bus overtakes: ${overtakes}, min bumper gap ${minGap} m`);
    console.log(`  horns in ${T} s: bus ${busHorns}, others ${JSON.stringify(horns)}`);
  }
}
void main();
