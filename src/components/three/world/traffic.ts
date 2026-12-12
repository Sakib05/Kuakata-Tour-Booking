import * as THREE from "three";
import { LANE_X } from "./config";
import { clamp, lerp, mulberry32, sstep } from "./math";
import { BEND_D0, bendPoint, envWeights, trafficAt, wrapLoop, type BendState } from "./route";
import { build, type Spec, type VKind } from "./vehicles";
import type { Motion } from "./types";

/**
 * Road-aware traffic.
 *
 *  - Four lanes: 0 = bus lane, 1 = overtaking lane (same direction), 2 = inner oncoming, 3 = outer oncoming.
 *  - Car-following with the Intelligent Driver Model (IDM): vehicles keep safe distances, brake for leaders, queue up
 *    and accelerate away again — nothing is "locked" to a speed, so jams form and dissolve naturally.
 *  - Lane changes with gap acceptance: faster vehicles overtake slower ones (and the bus), then return.
 *  - The player's bus is a first-class vehicle: it follows the same model, slows down in queues, and overtakes slow
 *    vehicles on its own (the world slides sideways around it).
 *  - Density and congestion come from the route's traffic zones (route.ts): towns, markets, terminals, bridge approaches.
 *  - Horn requests and passing events are emitted for the audio system.
 */

const LANE_XS = [LANE_X.bus, LANE_X.pass, LANE_X.onc1, LANE_X.onc2];
const LANE_DIR: (1 | -1)[] = [1, 1, -1, -1];
const SLOW_LANE = [0, 0, 3, 3];
const FAST_LANE = [1, 1, 2, 2];
const KINDS: VKind[] = ["sedan", "suv", "truck", "coach", "bike", "cng"];

export interface HornEvent {
  vid: number;
  kind: VKind | "player";
  /** seconds */
  dur: number;
  /** 1 = single, 2 = double toot, 3 = triple */
  toots: number;
}

export interface Veh {
  id: number;
  kind: VKind;
  lane: number;
  x: number;
  s: number;
  v: number;
  v0: number;
  amax: number;
  len: number;
  wid: number;
  dir: 1 | -1;
  spin: number;
  color: THREE.Color;
  idx: number;
  chg: { from: number; to: number; t: number; dur: number } | null;
  chgCd: number;
  fastT: number;
  hornCd: number;
  yaw: number;
  /** road-space → world position (bent) — used by audio */
  wx: number;
  wy: number;
  wz: number;
  bornFast: boolean;
}

interface KindSet {
  body: THREE.InstancedMesh;
  trim: THREE.InstancedMesh;
  lamps: THREE.InstancedMesh;
  wheels: THREE.InstancedMesh;
}

const AMAX: Record<VKind, number> = { sedan: 2.0, suv: 1.7, truck: 0.8, coach: 0.9, bike: 3.0, cng: 1.2 };
const V0: Record<VKind, [number, number]> = { sedan: [23, 29], suv: [21, 27], truck: [12.5, 17], coach: [17, 22.5], bike: [17, 25], cng: [9, 13] };
/** share of each kind per environment (city, suburb, highway, river, coast) */
const MIX: Record<VKind, number[]> = {
  sedan: [0.3, 0.28, 0.26, 0.26, 0.3],
  suv: [0.1, 0.12, 0.16, 0.16, 0.16],
  truck: [0.06, 0.12, 0.26, 0.24, 0.07],
  coach: [0.08, 0.12, 0.2, 0.2, 0.12],
  bike: [0.2, 0.2, 0.07, 0.08, 0.15],
  cng: [0.26, 0.16, 0.05, 0.06, 0.2],
};

export class TrafficSystem {
  readonly root = new THREE.Group();
  /** horn events produced this frame (the audio system drains this) */
  readonly horns: HornEvent[] = [];
  /** the player asked to honk (before overtaking) */
  busHorn = 0;
  readonly veh: Veh[] = [];
  /** bus state (lateral position / yaw while overtaking) */
  lat = 0;
  yaw = 0;
  private latTarget = 0;
  private latFrom = 0;
  private latT = 1;
  private busCd = 4;
  private specs = new Map<VKind, Spec>();
  private sets = new Map<VKind, KindSet>();
  private shadows: THREE.InstancedMesh;
  private shadowGeo: THREE.BufferGeometry;
  private rnd = mulberry32(4242);
  private nextId = 1;
  private bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.55 });
  private trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.5 });
  private lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.2 });
  readonly materials: THREE.Material[];
  private tA = new THREE.Matrix4();
  private tB = new THREE.Matrix4();
  private tC = new THREE.Matrix4();
  private tD = new THREE.Matrix4();
  private cap: number;
  private time = 0;
  private spawnT = [0, 0, 0, 0];
  private spawnR = [0.5, 0.5, 0.5, 0.5];
  private hornGlobalCd = 3;
  private pt: number[] = [0, 0, 0];
  private busV: Veh;
  private lastOffset = Number.NaN;

  constructor(cap: number, shadowMat: THREE.Material, offset: number) {
    this.cap = cap;
    this.materials = [this.bodyMat, this.trimMat, this.lampMat, this.wheelMat, shadowMat];
    for (const kind of KINDS) {
      const spec = build(kind);
      this.specs.set(kind, spec);
      const n = cap + 2;
      const mk = (g: THREE.BufferGeometry, m: THREE.Material, c: number) => {
        const im = new THREE.InstancedMesh(g, m, c);
        im.frustumCulled = false;
        im.count = 0;
        this.root.add(im);
        return im;
      };
      const body = mk(spec.body, this.bodyMat, n);
      body.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      this.sets.set(kind, { body, trim: mk(spec.trim, this.trimMat, n), lamps: mk(spec.lamps, this.lampMat, n), wheels: mk(spec.wheel, this.wheelMat, n * spec.wheels.length) });
    }
    this.shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(this.shadowGeo, shadowMat, cap + 2);
    this.shadows.frustumCulled = false;
    this.shadows.count = 0;
    this.root.add(this.shadows);
    this.busV = this.makeVeh("coach", 0, offset);
    this.busV.len = 11;
    this.busV.wid = 2.6;
    this.populate(offset);
  }

  /* ---------------- creation ---------------- */

  private pickKind(s: number, lane: number): VKind {
    const w = [0, 0, 0, 0, 0];
    envWeights(s, w);
    const fast = lane === FAST_LANE[lane];
    for (let tries = 0; tries < 8; tries++) {
      let r = this.rnd();
      let kind: VKind = "sedan";
      for (const k of KINDS) {
        const p = MIX[k][0] * w[0] + MIX[k][1] * w[1] + MIX[k][2] * w[2] + MIX[k][3] * w[3] + MIX[k][4] * w[4];
        if (r < p) {
          kind = k;
          break;
        }
        r -= p;
      }
      if (fast && (kind === "truck" || kind === "cng")) continue;
      return kind;
    }
    return "sedan";
  }

  private makeVeh(kind: VKind, lane: number, s: number): Veh {
    const spec = this.specs.get(kind)!;
    const [a, b] = V0[kind];
    const v: Veh = {
      id: this.nextId++,
      kind,
      lane,
      x: LANE_XS[lane],
      s,
      v: 0,
      v0: lerp(a, b, this.rnd()),
      amax: AMAX[kind],
      len: spec.len,
      wid: spec.wid,
      dir: LANE_DIR[lane],
      spin: 0,
      color: new THREE.Color(),
      idx: 0,
      chg: null,
      chgCd: 2 + this.rnd() * 6,
      fastT: 0,
      hornCd: 6 + this.rnd() * 14,
      yaw: 0,
      wx: 0,
      wy: 0,
      wz: 0,
      bornFast: false,
    };
    const pal = spec.colors;
    v.color.set(pal[Math.floor(this.rnd() * pal.length)]);
    return v;
  }

  /** Initial population: vehicles spread over the visible stretch so the road is never empty at the start. */
  private populate(offset: number) {
    for (let lane = 0; lane < 4; lane++) {
      let s = offset - 120 + this.rnd() * 30;
      while (s < offset + 440) {
        const z = trafficAt(s);
        const gap = lerp(95, 17, Math.pow(z.density, 0.9)) * (0.7 + this.rnd() * 0.7) * (lane === 0 ? 1.25 : 1);
        s += gap;
        if (s > offset + 440 || Math.abs(s - offset) < 22 + (lane === 0 ? 10 : 0) * (lane === 0 ? 1 : 0)) continue;
        if (this.veh.length >= this.cap) return;
        const kind = this.pickKind(s, lane);
        const v = this.makeVeh(kind, lane, s);
        // vehicles ahead of the bus in its own lane must not be slower than the bus at start (no instant jams)
        v.v = Math.min(v.v0, lane === 0 ? 18 : v.v0 * 0.9);
        if (lane === 0 && s > offset && v.v0 < 20) v.v0 = 20 + this.rnd() * 4;
        this.veh.push(v);
      }
    }
  }

  /* ---------------- helpers ---------------- */

  private occ(v: Veh, L: number) {
    return v.lane === L || (v.chg !== null && (v.chg.from === L || v.chg.to === L));
  }
  private busOcc(L: number) {
    if (L === 0) return this.lat < 3.0;
    if (L === 1) return this.lat > 0.6;
    return false;
  }

  /** Nearest vehicle ahead of `self` (in its travel direction) occupying lane L. */
  private leader(self: Veh, L: number, bus: Veh, isBus: boolean): { w: Veh | null; gap: number } {
    let best: Veh | null = null;
    let bg = 1e9;
    const dir = self.dir;
    for (const w of this.veh) {
      if (w === self || !this.occ(w, L)) continue;
      const d = (w.s - self.s) * dir;
      if (d <= 0) continue;
      const g = d - (w.len + self.len) / 2;
      if (g < bg) {
        bg = g;
        best = w;
      }
    }
    if (!isBus && dir === 1 && this.busOcc(L)) {
      const d = bus.s - self.s;
      if (d > 0) {
        const g = d - (bus.len + self.len) / 2;
        if (g < bg) {
          bg = g;
          best = bus;
        }
      }
    }
    return { w: best, gap: bg };
  }

  /** Is there room for `self` (speed v) in lane L? */
  private laneFree(self: Veh, L: number, bus: Veh, isBus: boolean, fwd = 8, back = 10): boolean {
    const dir = self.dir;
    const test = (w: Veh) => {
      const d = (w.s - self.s) * dir;
      const g = Math.abs(d) - (w.len + self.len) / 2;
      if (d >= 0) return g > fwd + Math.max(0, self.v - w.v) * 2.0;
      return g > back + Math.max(0, w.v - self.v) * 2.6;
    };
    for (const w of this.veh) if (w !== self && this.occ(w, L) && test(w)) continue; else if (w !== self && this.occ(w, L)) return false;
    if (!isBus && dir === 1 && this.busOcc(L) && !test(bus)) return false;
    return true;
  }

  private zoneFactor(s: number, id: number, jamBias: number) {
    const z = trafficAt(s);
    let f = 1 - 0.9 * z.jam * jamBias;
    if (z.jam > 0.55) {
      // stop-and-go waves that travel backwards through the queue
      const wave = Math.sin(2 * Math.PI * (s / 140 - this.time / 22) + (id % 5) * 0.15);
      const m = 0.1 + 0.9 * sstep(-0.35, 0.45, wave);
      f *= lerp(1, m, clamp((z.jam - 0.55) / 0.4, 0, 1));
    }
    return Math.max(0.04, f);
  }

  private idm(v: number, v0: number, amax: number, jam: number, lead: Veh | null, gap: number): number {
    const b = 2.4;
    let a = amax * (1 - Math.pow(v / Math.max(0.5, v0), 4));
    if (lead) {
      const s0 = 2.2 + jam * 0.6;
      const dv = v - lead.v;
      const sStar = s0 + Math.max(0, v * 1.35 + (v * dv) / (2 * Math.sqrt(amax * b)));
      a -= amax * Math.pow(sStar / Math.max(0.3, gap), 2);
    }
    return clamp(a, -9, amax);
  }

  /* ---------------- bus dynamics + traffic step ---------------- */

  update(dt: number, m: Motion, night: number, bend: BendState) {
    this.time += dt;
    if (Number.isFinite(this.lastOffset) && Math.abs(m.offset - this.lastOffset) > 60) {
      // teleport (QA jump / loop restart): rebuild the neighbourhood so the road is never empty
      this.veh.length = 0;
      this.populate(m.offset);
    }
    this.lastOffset = m.offset;
    const bus = this.busV;
    bus.s = m.offset;
    bus.v = m.v;
    const dts = Math.min(dt, 0.06);

    /* ----- the player's bus ----- */
    const bz = trafficAt(m.offset);
    const ahead = this.leader(bus, this.lat > 1.8 ? 1 : 0, bus, true);
    const townSlow = 1 - 0.38 * sstep(0.3, 0.6, bz.density);
    let v0b = m.playing ? m.cruise * townSlow * this.zoneFactor(m.offset, 0, 0.8) : 0;
    if (this.latTarget > 0.5) v0b = Math.max(v0b, m.cruise * 1.12);
    let a: number;
    if (!m.playing) a = clamp((0 - m.v) * 1.6, -3.5, 0);
    else a = this.idm(m.v, v0b, 1.15, bz.jam, ahead.w, ahead.gap);
    const prev = m.v;
    m.v = Math.max(0, m.v + a * dts);
    if (!m.playing && m.v < 0.03) m.v = 0;
    m.offset += m.v * dt;
    m.acc = dt > 0 ? (m.v - prev) / dt : 0;
    m.gap = ahead.w ? ahead.gap : 999;
    m.jam = bz.jam;
    m.braking = a < -1.9 && m.v > 0.5;
    bus.s = m.offset;
    bus.v = m.v;

    // lane change of the bus: overtake slow leaders when the overtaking lane is free
    this.busCd -= dt;
    if (this.latT < 1) {
      this.latT = Math.min(1, this.latT + dt / 3.4);
      const k = sstep(0, 1, this.latT);
      const prevLat = this.lat;
      this.lat = lerp(this.latFrom, this.latTarget, k);
      this.yaw = m.v > 2 ? Math.atan2((this.lat - prevLat) / Math.max(dt, 1e-3), m.v) : 0;
    } else {
      this.yaw *= 0.9;
    }
    if (m.playing && this.latT >= 1 && this.busCd <= 0 && m.v > 6) {
      if (this.latTarget === 0) {
        const ld = this.leader(bus, 0, bus, true);
        if (ld.w && ld.gap < 36 && ld.w.v < v0b * 0.82 && bz.jam < 0.3 && ld.w.v > 1.5 && this.laneFree(bus, 1, bus, true, 14, 14)) {
          this.latFrom = this.lat;
          this.latTarget = LANE_XS[1];
          this.latT = 0;
          this.busCd = 5;
          this.busHorn++;
        } else this.busCd = 0.6;
      } else {
        let clear = true;
        for (const w of this.veh) if (this.occ(w, 0) && w.dir === 1 && w.s - bus.s > -22 && w.s - bus.s < 30) clear = false;
        if (clear) {
          this.latFrom = this.lat;
          this.latTarget = 0;
          this.latT = 0;
          this.busCd = 6;
        } else this.busCd = 0.5;
      }
    }
    m.lat = this.lat;

    /* ----- other vehicles ----- */
    const gl = this.hornGlobalCd > 0 ? (this.hornGlobalCd -= dt) : 0;
    for (const v of this.veh) {
      const z = trafficAt(v.s);
      const jamBias = v.kind === "bike" ? 0.55 : 1;
      const v0e = v.v0 * this.zoneFactor(v.s, v.id, jamBias);
      const L = v.chg ? v.chg.to : v.lane;
      const ld = this.leader(v, L, bus, false);
      let aa = this.idm(v.v, v0e, v.amax, z.jam, ld.w, ld.gap);
      if (v.chg) {
        const ld2 = this.leader(v, v.chg.from, bus, false);
        if (ld2.w && ld2.gap < ld.gap) aa = Math.min(aa, this.idm(v.v, v0e, v.amax, z.jam, ld2.w, ld2.gap));
      }
      v.v = Math.max(0, v.v + aa * dts);
      v.s += v.dir * v.v * dt;
      v.spin -= (v.v * dt) / this.specs.get(v.kind)!.r;
      if (ld.w && ld.gap < 0.2) {
        // hard safety clamp: never overlap
        v.v = Math.min(v.v, ld.w.v);
        v.s = ld.w.s - v.dir * ((ld.w.len + v.len) / 2 + 0.2);
      }

      // lane changes
      if (v.chg) {
        v.chg.t += dt / v.chg.dur;
        const k = sstep(0, 1, Math.min(1, v.chg.t));
        const px = v.x;
        v.x = lerp(LANE_XS[v.chg.from], LANE_XS[v.chg.to], k);
        v.yaw = v.v > 1 ? Math.atan2((v.x - px) / Math.max(dt, 1e-3), v.v) * v.dir : 0;
        if (v.chg.t >= 1) {
          v.lane = v.chg.to;
          v.chg = null;
          v.x = LANE_XS[v.lane];
          v.yaw = 0;
          v.chgCd = 3 + this.rnd() * 3;
          v.fastT = 0;
        }
      } else {
        v.yaw *= 0.9;
        v.chgCd -= dt;
        if (v.lane === FAST_LANE[v.lane]) v.fastT += dt;
        if (v.chgCd <= 0 && z.jam < 0.55 && v.v > 4) {
          v.chgCd = 0.7 + this.rnd() * 0.6;
          const slow = SLOW_LANE[v.lane];
          const fast = FAST_LANE[v.lane];
          if (v.lane === slow && ld.w && ld.gap < 22 + v.v * 0.9 && ld.w.v < v0e - 1.6 && this.laneFree(v, fast, bus, false, 10, 12)) {
            v.chg = { from: v.lane, to: fast, t: 0, dur: 2.4 };
            if (v.dir === 1 && ld.w === bus && ld.gap < 40) this.requestHorn(v, 0.9, 1, 1);
          } else if (v.lane === fast && v.fastT > 7 && v.v0 < 25 && this.laneFree(v, slow, bus, false, 22, 20)) {
            v.chg = { from: v.lane, to: slow, t: 0, dur: 2.6 };
          } else if (v.lane === slow && v.v0 > 24 && !ld.w && this.rnd() < 0.015 && this.laneFree(v, fast, bus, false, 20, 16)) {
            v.chg = { from: v.lane, to: fast, t: 0, dur: 2.6 };
          }
        }
      }

      // horns: overtaking vehicles near the bus, honks in congestion, occasional greeting by oncoming trucks / coaches
      v.hornCd -= dt;
      if (v.hornCd <= 0 && gl <= 0) {
        const rel = (v.s - m.offset) * v.dir;
        const d = Math.abs(v.s - m.offset);
        let p = 0;
        if (z.jam > 0.3 && v.v < 4 && ld.w && ld.gap < 8) p = 0.06 * z.jam;
        else if (v.dir === -1 && d < 90 && (v.kind === "truck" || v.kind === "coach")) p = 0.006;
        else if (v.dir === 1 && rel < 0 && d < 40 && v.chg) p = 0.35;
        else if (z.density > 0.45 && v.kind !== "truck") p = 0.004 * z.density;
        if (p > 0 && this.rnd() < p * dt * 8 && d < 170) this.requestHorn(v, 0.35 + this.rnd() * 0.55, v.kind === "cng" || v.kind === "bike" ? 2 : 1 + (this.rnd() < 0.3 ? 1 : 0), 1);
        v.hornCd = 1.2;
      }
    }

    // recycle / spawn
    const cull = (v: Veh) => {
      const d = (v.s - m.offset) * 1;
      if (v.dir === 1) return d > 600 || d < -230;
      return d > 600 || d < -230;
    };
    for (let i = this.veh.length - 1; i >= 0; i--) if (cull(this.veh[i])) this.veh.splice(i, 1);
    this.spawn(dt, m);

    // sync to GPU + world positions for audio
    this.writeInstances(m, night, bend);
  }

  private requestHorn(v: Veh, dur: number, toots: number, _p: number) {
    if (this.horns.length > 1) return;
    v.hornCd = 12 + this.rnd() * 14;
    this.hornGlobalCd = 2.2 + this.rnd() * 3.5;
    this.horns.push({ vid: v.id, kind: v.kind, dur, toots });
  }

  private spawn(dt: number, m: Motion) {
    const AHEAD = 470;
    const BEHIND = 170;
    for (let lane = 0; lane < 4; lane++) {
      this.spawnT[lane] -= dt;
      if (this.spawnT[lane] > 0 || this.veh.length >= this.cap) continue;
      this.spawnT[lane] = 0.35;
      const dir = LANE_DIR[lane];
      const fromBehind = lane === 1 && this.rnd() < 0.55;
      const sp = m.offset + (fromBehind ? -BEHIND : AHEAD) + (lane === 0 ? 0 : this.rnd() * 20);
      const z = trafficAt(sp);
      const rho = (lane === 0 ? 0.8 : lane === 3 ? 0.75 : 1) * (4 + 74 * Math.pow(z.density, 1.25));
      const need = (1000 / rho) * (0.65 + 0.7 * this.spawnR[lane]);
      let nearest = 1e9;
      let lead: Veh | null = null;
      for (const w of this.veh) {
        if (!this.occ(w, lane)) continue;
        const d = Math.abs(w.s - sp);
        if (d < nearest) {
          nearest = d;
          if ((w.s - sp) * dir > 0) lead = w;
        }
      }
      if (nearest < need || nearest < 14) continue;
      const kind = this.pickKind(sp, lane);
      const v = this.makeVeh(kind, lane, sp);
      if (fromBehind) {
        if (v.v0 < m.v + 4) v.v0 = m.v + 4 + this.rnd() * 5;
        v.v = Math.min(v.v0, m.v + 3);
        v.bornFast = true;
      } else {
        let vs = v.v0 * Math.max(0.12, this.zoneFactor(sp, v.id, 1));
        if (lead) vs = Math.min(vs, Math.max(0, lead.v + (nearest - 4) / 1.6));
        v.v = Math.max(0, vs);
      }
      this.spawnR[lane] = this.rnd();
      this.veh.push(v);
    }
  }

  /* ---------------- GPU ---------------- */

  private writeInstances(m: Motion, night: number, bend: BendState) {
    const per = new Map<VKind, number>();
    for (const k of KINDS) per.set(k, 0);
    let si = 0;
    const pt = this.pt;
    for (const v of this.veh) {
      const kind = v.kind;
      const set = this.sets.get(kind)!;
      const spec = this.specs.get(kind)!;
      const i = per.get(kind)!;
      if (i >= this.cap + 2) continue;
      per.set(kind, i + 1);
      const z = m.offset - v.s;
      this.tA.makeRotationY((v.dir === 1 ? 0 : Math.PI) - v.yaw).setPosition(v.x, 0, z);
      set.body.setMatrixAt(i, this.tA);
      set.trim.setMatrixAt(i, this.tA);
      set.lamps.setMatrixAt(i, this.tA);
      set.body.setColorAt(i, v.color);
      this.tC.makeRotationX(v.spin);
      const nw = spec.wheels.length;
      for (let wi = 0; wi < nw; wi++) {
        const w = spec.wheels[wi];
        this.tB.makeTranslation(w[0], w[1], w[2]).multiply(this.tC);
        this.tD.multiplyMatrices(this.tA, this.tB);
        set.wheels.setMatrixAt(i * nw + wi, this.tD);
      }
      this.tB.makeScale(spec.wid + 1.0, 1, spec.len + 1.2).setPosition(v.x, 0.07, z);
      this.shadows.setMatrixAt(si++, this.tB);
      // world position (for positional audio)
      const d = v.s - m.offset;
      if (d > BEND_D0 && d < 160) {
        bendPoint(bend, v.x, 1.2, d, pt);
        v.wx = pt[0];
        v.wy = pt[1];
        v.wz = pt[2];
      } else {
        v.wx = v.x;
        v.wy = 1.2;
        v.wz = -d;
      }
    }
    for (const kind of KINDS) {
      const set = this.sets.get(kind)!;
      const spec = this.specs.get(kind)!;
      const n = per.get(kind)!;
      set.body.count = set.trim.count = set.lamps.count = n;
      set.wheels.count = n * spec.wheels.length;
      for (const mm of [set.body, set.trim, set.lamps, set.wheels]) {
        mm.instanceMatrix.needsUpdate = true;
        mm.visible = n > 0;
      }
      if (set.body.instanceColor) set.body.instanceColor.needsUpdate = true;
    }
    this.shadows.count = si;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.lampMat.color.setScalar(lerp(0.65, 2.1, night));
    void wrapLoop;
  }

  /** QA: smallest bumper-to-bumper gap between any two vehicles of the same lane (negative = overlap). */
  minGap() {
    let best = 999;
    for (const a of this.veh)
      for (const b of this.veh) {
        if (a === b || a.lane !== b.lane || a.chg || b.chg) continue;
        const d = (b.s - a.s) * a.dir;
        if (d <= 0) continue;
        best = Math.min(best, d - (a.len + b.len) / 2);
      }
    return Math.round(best * 10) / 10;
  }

  /** Vehicles close to the bus (for positional audio). */
  nearby(maxD: number, out: Veh[]) {
    out.length = 0;
    for (const v of this.veh) {
      const dx = v.wx;
      const dz = v.wz;
      if (dx * dx + dz * dz < maxD * maxD) out.push(v);
    }
    return out;
  }

  dispose() {
    this.specs.forEach((s) => {
      s.body.dispose();
      s.trim.dispose();
      s.lamps.dispose();
      s.wheel.dispose();
    });
    this.shadowGeo.dispose();
    [this.bodyMat, this.trimMat, this.lampMat, this.wheelMat].forEach((mm) => mm.dispose());
  }
}
