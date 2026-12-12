"use client";

import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, type MutableRefObject } from "react";
import { generateChunk, type ChunkData } from "./chunk";
import { CH, QUALITY, dominantEnv, envWeights, type Quality, type QualityCfg } from "./config";
import { buildKinds, KindPool } from "./kinds";
import { lerp } from "./math";
import { createMaterials, createWorldUniforms, type WorldMaterials } from "./materials";
import { createSkyMaterial, createWater, type WaterHandle } from "./shaders";
import { applyTodToUniforms, createSkyUniforms, createTod, sampleTod } from "./sky";
import { journey, TOD_HOURS, useJourneyQuality } from "./store";
import { createTerrainGeometry, fillTerrain } from "./terrain";
import { TrafficSystem } from "./traffic";
import type { Motion } from "./types";
import { getSimulation, tickSimulationPersistence, type Simulation } from "./simulation";
import { bendifyTree, createBendUniforms, syncBendUniforms, type BendUniforms } from "./bend";
import { createBend, fillBend, onBridgeU, placeAt, wrapLoop, type BendState } from "./route";
import { RouteSigns } from "./signs";
import { getVehicleAudio, type AudioFrame, type SoundVehicle } from "@/lib/vehicleAudio";

const ROAD_LEN = 700;
const mod = (n: number, m: number) => ((n % m) + m) % m;

interface Opts {
  gl: THREE.WebGLRenderer;
  quality: Quality;
  hero: boolean;
  /** the application-level simulation this world is a view of (see simulation.ts) */
  sim: Simulation;
  fixedHour?: number;
}

/**
 * Everything the journey needs, owned by ONE object so it can be created, driven and disposed cleanly:
 * streamed terrain + instanced scenery chunks, road, water, sky, lights, fog, reflections, traffic.
 */
export class WorldRuntime {
  alive = true;
  readonly root = new THREE.Group();
  readonly fog: THREE.Fog;
  private q: QualityCfg;
  private U = createWorldUniforms();
  private sky = createSkyUniforms();
  private tod = createTod();
  private mats: WorldMaterials;
  private geos: THREE.BufferGeometry[];
  private pools: KindPool[] = [];
  private poolGroup = new THREE.Group();
  private slots: { geo: THREE.BufferGeometry; mesh: THREE.Mesh; k: number }[] = [];
  private chunks = new Map<number, ChunkData>();
  private cur = Number.NaN;
  private base = 0;
  private road: THREE.Mesh;
  private marks: THREE.Mesh;
  private roadGeo: THREE.PlaneGeometry;
  private water: WaterHandle;
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private traffic: TrafficSystem;
  readonly bend: BendState = createBend();
  private bendU: BendUniforms = createBendUniforms();
  private signs: RouteSigns;
  private sim: Simulation;
  private lastCur: number;
  private lastBridge: number;
  private lastU: number;
  private noticeT = 0;
  /** the traffic model (read by the audio driver) */
  get trafficSystem() {
    return this.traffic;
  }
  private sun: THREE.DirectionalLight;
  private amb = new THREE.AmbientLight(0xffffff, 0.4);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 0.8);
  private hour: number;
  private fixedHour?: number;
  private gl: THREE.WebGLRenderer;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envScene = new THREE.Scene();
  private envDomeGeo = new THREE.SphereGeometry(50, 24, 12);
  private envT = 1e9;
  private shadowT = 0;
  private lastShadowDir = new THREE.Vector3();
  private shadowDir = new THREE.Vector3();
  private reportT = 0;
  private time = 0;
  private w = [0, 0, 0, 0, 0];
  private blue = new THREE.Color("#8fa6d8");
  private white = new THREE.Color("#ffffff");

  constructor(o: Opts) {
    this.gl = o.gl;
    this.q = QUALITY[o.quality];
    const q = this.q;
    this.sim = o.sim;
    const startOffset = o.sim.motion.offset;
    // resume the clock, hour of day and place trackers of the running simulation (nothing is re-initialised)
    this.fixedHour = o.fixedHour;
    this.hour = o.fixedHour ?? o.sim.world.hour ?? 15.3;
    this.time = o.sim.world.time;
    this.lastCur = o.sim.world.lastCur;
    this.lastBridge = o.sim.world.lastBridge;
    this.lastU = o.sim.world.lastU;
    const aniso = o.gl.capabilities.getMaxAnisotropy();
    this.mats = createMaterials(this.U, aniso);
    const k = buildKinds(this.mats);
    this.geos = k.geos;
    k.defs.forEach((d) => this.pools.push(new KindPool(d, this.poolGroup)));
    this.root.add(this.poolGroup);

    // terrain slots
    const nSlots = q.ahead + q.behind + 2;
    for (let i = 0; i < nSlots; i++) {
      const geo = createTerrainGeometry(q.rowStep);
      const mesh = new THREE.Mesh(geo, this.mats.terrain);
      mesh.frustumCulled = true;
      this.root.add(mesh);
      this.slots.push({ geo, mesh, k: Number.NaN });
    }

    // road + markings (one long strip, scrolled by whole 24 m periods)
    this.roadGeo = new THREE.PlaneGeometry(16.8, ROAD_LEN, 1, 140);
    this.roadGeo.rotateX(-Math.PI / 2);
    this.road = new THREE.Mesh(this.roadGeo, this.mats.road);
    this.road.receiveShadow = true;
    this.road.position.x = 6.4;
    this.marks = new THREE.Mesh(this.roadGeo, this.mats.marks);
    this.marks.position.x = 6.4;
    this.marks.position.y = 0.012;
    this.marks.renderOrder = 1;
    this.root.add(this.road, this.marks);

    // water + sky
    this.water = createWater(this.sky, q.waterWaves, this.bendU);
    this.root.add(this.water.mesh);
    this.domeMat = createSkyMaterial(this.sky, q.cloudOct);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.root.add(this.dome);
    this.envScene.add(new THREE.Mesh(this.envDomeGeo, this.domeMat));

    // lights
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(q.shadowRes, q.shadowRes);
    const sc = this.sun.shadow.camera;
    sc.left = -16;
    sc.right = 16;
    sc.top = 16;
    sc.bottom = -16;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.root.add(this.sun, this.sun.target, this.amb, this.hemi);

    this.fog = new THREE.Fog(0xcfe0ee, 40, q.fogFar);

    this.traffic = new TrafficSystem(q.traffic, this.mats.shadowSq, startOffset, o.sim.traffic);
    this.root.add(this.traffic.root);
    this.signs = new RouteSigns(this.root, o.gl.capabilities.getMaxAnisotropy());
    fillBend(this.bend, startOffset, this.traffic.lat, this.traffic.yaw);
    syncBendUniforms(this.bendU, this.bend);
    // every world material gets the road-bend vertex transform; culling is disabled because bent geometry moves away from its rest-pose bounds
    bendifyTree(this.root, this.bendU, [this.mats.shadowRound, this.mats.shadowSq, this.mats.poolMat]);

    this.applyTod();
    this.ensure(Math.floor(startOffset / CH));
  }

  /* ---------------- chunk streaming ---------------- */

  private ensure(cur: number) {
    const q = this.q;
    const lo = cur - q.behind;
    const hi = cur + q.ahead;
    const list: ChunkData[] = [];
    for (let k = lo; k <= hi; k++) {
      let c = this.chunks.get(k);
      if (!c) {
        c = generateChunk(k, q.density);
        this.chunks.set(k, c);
      }
      list.push(c);
      const slot = this.slots[mod(k, this.slots.length)];
      if (slot.k !== k) {
        fillTerrain(slot.geo, k);
        slot.k = k;
      }
    }
    for (const key of [...this.chunks.keys()]) if (key < lo - 1 || key > hi + 1) this.chunks.delete(key);
    this.base = cur * CH;
    for (const p of this.pools) p.rebuild(list, cur, this.base, q.lodChunks);
    this.cur = cur;
  }

  /* ---------------- time of day ---------------- */

  private applyTod() {
    const t = this.tod;
    sampleTod(this.hour, t);
    applyTodToUniforms(t, this.sky);
    const night = t.night;
    this.U.night.value = night;
    const ld = t.lightDir;
    this.shadowDir.set(ld.x, Math.max(ld.y, 0.2), ld.z).normalize();
    this.sun.position.copy(this.shadowDir).multiplyScalar(45);
    this.sun.color.copy(t.lightCol);
    this.sun.intensity = t.lightI;
    this.amb.intensity = t.amb * 0.75;
    this.amb.color.copy(this.white).lerp(this.blue, night * 0.8);
    this.hemi.color.copy(t.hemiSky);
    this.hemi.groundColor.copy(t.hemiGnd);
    this.hemi.intensity = t.hemiI * 0.8;
    this.fog.color.copy(t.fog);
    this.fog.near = 40;
    this.fog.far = this.q.fogFar;

    // decals follow the light direction; lamps, signs and light pools follow the night factor
    const lx = -ld.x / Math.max(0.3, ld.y);
    const lz = -ld.z / Math.max(0.3, ld.y);
    const len = Math.hypot(lx, lz);
    const k = len > 1.4 ? 1.4 / len : 1;
    this.U.sunShift.value.set(lx * 0.5 * k, lz * 0.5 * k);
    const shadowOp = lerp(0.1, 0.42, t.day) * lerp(1, 0.7, night);
    this.mats.shadowRound.opacity = shadowOp;
    this.mats.shadowSq.opacity = shadowOp;
    this.mats.glow.color.setScalar(lerp(0.85, 2.0, night));
    this.mats.poolMat.opacity = night * 0.55;
    this.mats.markShade.value = lerp(0.32, 1, t.day);
    for (const id of ["ad1", "ad2", "ad3"] as const) this.mats.signMat[id].emissiveIntensity = lerp(0.04, 0.9, night);
    for (const id of ["dir1", "dir2", "info", "speed80", "speed60"] as const) this.mats.signMat[id].emissiveIntensity = lerp(0.04, 0.32, night);
    this.water.u.uLight.value = lerp(0.16, 1, t.day);
    if (this.scene) {
      this.scene.environmentIntensity = lerp(0.12, 0.38, t.day);
      this.scene.userData.worldNight = night;
    }
  }

  private scene: THREE.Scene | null = null;

  attach(scene: THREE.Scene) {
    this.scene = scene;
    scene.fog = this.fog;
    this.regenEnv();
    scene.environmentIntensity = lerp(0.12, 0.38, this.tod.day);
  }

  detach(scene: THREE.Scene) {
    if (scene.fog === this.fog) scene.fog = null;
    scene.environment = null;
    this.scene = null;
  }

  /** Re-renders the sky into a small PMREM cube: gives the bus, cars and glass facades matching reflections. */
  private regenEnv() {
    if (!this.scene) return;
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(this.gl);
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 200);
    this.envRT?.dispose();
    this.envRT = rt;
    this.scene.environment = rt.texture;
    this.envT = 0;
  }

  /** Makes every (currently empty) instanced mesh renderable for one compile pass so no shader compiles mid-journey. */
  warm() {
    const restore: (() => void)[] = [];
    this.root.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh && im.count === 0) {
        const vis = im.visible;
        im.visible = true;
        im.count = 1;
        restore.push(() => {
          im.count = 0;
          im.visible = vis;
        });
      }
    });
    queueMicrotask(() => restore.forEach((r) => r()));
  }

  /* ---------------- per frame ---------------- */

  update(dtRaw: number, m: Motion) {
    const dt = Math.min(dtRaw, 0.08);
    this.time += dt;
    this.U.time.value = this.time;
    this.sky.uTime.value = this.time;
    this.sky.uDrift.value = m.offset * 0.0006;

    const cur = Math.floor(m.offset / CH);
    if (cur !== this.cur) this.ensure(cur);

    // hour of day
    if (this.fixedHour === undefined) {
      const mode = journey.get().todMode;
      if (mode === "auto") this.hour += dt * 0.03;
      else {
        const diff = mod(TOD_HOURS[mode] - this.hour + 12, 24) - 12;
        this.hour += Math.sign(diff) * Math.min(Math.abs(diff), 5 * dt);
      }
      this.hour = mod(this.hour, 24);
    }
    this.applyTod();

    // traffic + the bus' own (traffic-aware) speed, then the road bend for the new position
    this.traffic.update(dt, m, this.tod.night, this.bend);
    fillBend(this.bend, m.offset, this.traffic.lat, this.traffic.yaw);
    syncBendUniforms(this.bendU, this.bend);
    this.signs.update(m.offset, this.tod.night);
    // scroll the world past the bus
    this.poolGroup.position.z = m.offset - this.base;
    for (const s of this.slots) s.mesh.position.z = m.offset - s.k * CH;
    const shift = m.offset % 24;
    this.road.position.z = -190 + shift;
    this.marks.position.z = -190 + shift;
    this.water.u.uOffset.value = m.offset;
    this.noticeT += dt;
    if (this.noticeT > 0.25) {
      this.noticeT = 0;
      this.updatePlace(m);
    }

    // shadows only change when the sun moves
    this.shadowT += dt;
    if (this.shadowT > 0.35 && this.lastShadowDir.distanceToSquared(this.shadowDir) > 2e-5) {
      this.gl.shadowMap.needsUpdate = true;
      this.lastShadowDir.copy(this.shadowDir);
      this.shadowT = 0;
    }
    this.envT += dt;
    if (this.envT > this.q.envEvery) this.regenEnv();

    // publish the world clock into the shared simulation so the next canvas / page resumes from here
    const ws = this.sim.world;
    if (this.fixedHour === undefined) ws.hour = this.hour;
    ws.time = this.time;
    ws.lastCur = this.lastCur;
    ws.lastBridge = this.lastBridge;
    ws.lastU = this.lastU;
    tickSimulationPersistence(dt);

    this.reportT += dt;
    if (this.reportT > 0.4) {
      this.reportT = 0;
      envWeights(m.offset, this.w);
      const h = Math.floor(this.tod.hour);
      const mm = Math.floor((this.tod.hour - h) * 60);
      journey.report({ env: dominantEnv(this.w), period: this.tod.period, clock: `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}` });
    }
  }

  private near: import("./traffic").Veh[] = [];
  private sv: SoundVehicle[] = [];
  private camP = new THREE.Vector3();
  private camF = new THREE.Vector3();
  private camU = new THREE.Vector3();
  private aw = [0, 0, 0, 0, 0];

  /** Feeds the audio engine with the bus state, the listener (passenger's head) and the vehicles around the bus. */
  feedAudio(dt: number, m: Motion, camera: THREE.Camera) {
    camera.getWorldPosition(this.camP);
    camera.getWorldDirection(this.camF);
    this.camU.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const tr = this.traffic;
    tr.nearby(135, this.near);
    // vehicles are expressed relative to the head, so the listener sits at the origin
    this.sv.length = 0;
    for (const v of this.near)
      this.sv.push({ id: v.id, kind: v.kind, x: v.wx - this.camP.x, y: v.wy - this.camP.y, z: v.wz - this.camP.z, v: v.v, dir: v.dir });
    envWeights(m.offset, this.aw);
    const p = journey.get().place;
    const frame: AudioFrame = {
      dt,
      speed: m.v,
      acc: m.acc,
      playing: m.playing,
      jam: m.jam,
      braking: m.braking,
      onBridge: onBridgeU(wrapLoop(m.offset), 2),
      inTown: p.inTown ? 1 : 0,
      coast: this.aw[4],
      night: this.tod.night,
      overtakeHorn: tr.busHorn,
      cam: { px: 0, py: 0, pz: 0, fx: this.camF.x, fy: this.camF.y, fz: this.camF.z, ux: this.camU.x, uy: this.camU.y, uz: this.camU.z },
      vehicles: this.sv,
      horns: tr.horns.map((h) => ({ vid: h.vid, kind: h.kind, dur: h.dur, toots: h.toots })),
    };
    tr.busHorn = 0;
    tr.horns.length = 0;
    getVehicleAudio().update(frame);
  }

  /** Detects entering a new town / bridge and publishes the place read-out (HUD, notifications). */
  private updatePlace(m: Motion) {
    const u = wrapLoop(m.offset);
    const p = placeAt(m.offset);
    const wrapped = this.lastU >= 0 && u < this.lastU - 2000;
    this.lastU = u;
    let notice: { kind: "enter" | "bridge" | "restart"; i: number } | null = null;
    if (wrapped) notice = { kind: "restart", i: 0 };
    else if (this.lastCur !== -2 && p.cur !== this.lastCur && p.cur >= 0) notice = { kind: "enter", i: p.cur };
    else if (this.lastCur === -2 && p.cur >= 0) notice = { kind: "enter", i: p.cur };
    if (!notice && p.bridge !== this.lastBridge && p.bridge >= 0) notice = { kind: "bridge", i: p.bridge };
    this.lastCur = p.cur;
    this.lastBridge = p.bridge;
    journey.place(p, m.jam, notice, m.v);
    const dbg = (typeof window !== "undefined" ? (window as unknown as { __KT_DEBUG?: Record<string, unknown> }).__KT_DEBUG : undefined);
    if (dbg) {
      const tr = this.traffic;
      dbg.state = { u, v: m.v, lat: m.lat, jam: m.jam, gap: m.gap, cur: p.cur, bridge: p.bridge, n: tr.veh.length, kinds: tr.veh.reduce<Record<string, number>>((a, x) => ((a[x.kind] = (a[x.kind] ?? 0) + 1), a), {}), minGap: tr.minGap() };
    }
  }

  dispose() {
    this.alive = false;
    this.signs.dispose();
    this.pools.forEach((p) => p.dispose());
    this.geos.forEach((g) => g.dispose());
    this.slots.forEach((s) => s.geo.dispose());
    this.roadGeo.dispose();
    this.water.mesh.geometry.dispose();
    this.water.mat.dispose();
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.envDomeGeo.dispose();
    this.envRT?.dispose();
    this.pmrem?.dispose();
    this.pmrem = null;
    this.envRT = null;
    this.traffic.dispose();
    this.sun.shadow.map?.dispose();
    this.mats.dispose();
    this.chunks.clear();
  }
}

/** Mounts the streamed journey world inside the existing R3F canvas. Replaces the old strip scenery. */
export function JourneyWorld({ motion, hero, fixedHour }: { motion: MutableRefObject<Motion>; hero?: boolean; fixedHour?: number }) {
  const q = useJourneyQuality();
  // the landing-page hero is a decorative loop: render it one tier lighter than the booking scene
  const tier: Quality = hero ? (q === "high" ? "medium" : "low") : q;
  return <WorldInner key={`${tier}-${hero ? "h" : "b"}`} quality={tier} motion={motion} hero={!!hero} fixedHour={fixedHour} />;
}

function WorldInner({ quality, motion, hero, fixedHour }: { quality: Quality; motion: MutableRefObject<Motion>; hero: boolean; fixedHour?: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const rt = useMemo(
    () => new WorldRuntime({ gl, quality, hero, sim: getSimulation(), fixedHour }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gl, quality, hero, fixedHour],
  );
  useEffect(() => {
    rt.alive = true;
    rt.attach(scene);
    rt.warm();
    return () => {
      rt.alive = false;
      rt.detach(scene);
      // deferred so React StrictMode's synchronous re-mount can keep using the same runtime
      setTimeout(() => {
        if (!rt.alive) rt.dispose();
      }, 60);
    };
  }, [rt, scene]);
  useFrame((state, dt) => {
    rt.update(dt, motion.current);
    if (!hero) rt.feedAudio(Math.min(dt, 0.08), motion.current, state.camera);
  });
  return <primitive object={rt.root} />;
}
