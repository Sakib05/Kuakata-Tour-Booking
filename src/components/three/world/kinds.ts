import * as THREE from "three";
import type { ChunkData, KindId } from "./chunk";
import { CH } from "./config";
import * as G from "./geometry";
import type { WorldMaterials } from "./materials";

export interface PartDef {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  /** Uses the per-instance colour (leaves, walls, ...) — wood / metal parts keep their baked colours. */
  tint: boolean;
}
export interface KindDef {
  id: KindId;
  hi: PartDef[];
  lo?: PartDef[];
  cap: number;
}

export function buildKinds(m: WorldMaterials) {
  const geos: THREE.BufferGeometry[] = [];
  const reg = <T extends THREE.BufferGeometry>(g: T) => {
    geos.push(g);
    return g;
  };
  const defs: KindDef[] = [];
  const P = (geo: THREE.BufferGeometry, mat: THREE.Material, tint: boolean): PartDef => ({ geo: reg(geo), mat, tint });

  const tA = [G.treeA(false), G.treeA(true)];
  defs.push({ id: "treeA", cap: 2600, hi: [P(tA[0].wood, m.wood, false), P(tA[0].leaf, m.leaf, true)], lo: [P(tA[1].wood, m.wood, false), P(tA[1].leaf, m.leaf, true)] });
  const tB = [G.treeB(false), G.treeB(true)];
  defs.push({ id: "treeB", cap: 2600, hi: [P(tB[0].wood, m.wood, false), P(tB[0].leaf, m.leaf, true)], lo: [P(tB[1].wood, m.wood, false), P(tB[1].leaf, m.leaf, true)] });
  const pm = [G.palm(false), G.palm(true)];
  defs.push({ id: "palm", cap: 1800, hi: [P(pm[0].wood, m.palmWood, false), P(pm[0].leaf, m.leafDS, true)], lo: [P(pm[1].wood, m.palmWood, false), P(pm[1].leaf, m.leafDS, true)] });
  const sh = P(G.shrub(), m.leaf, true);
  defs.push({ id: "shrub", cap: 3600, hi: [sh] });

  const fb = G.boxFacade();
  defs.push({ id: "bTower", cap: 500, hi: [P(fb, m.fac.tower, true)] });
  defs.push({ id: "bMid", cap: 500, hi: [P(fb, m.fac.mid, true)] });
  defs.push({ id: "bShop", cap: 500, hi: [P(fb, m.fac.shop, true)] });
  defs.push({ id: "bHouse", cap: 600, hi: [P(fb, m.fac.house, true)] });
  defs.push({ id: "gable", cap: 800, hi: [P(G.gable(), m.plain, true)] });

  const bp = G.boxPlain();
  const cp = G.cylPlain();
  defs.push({ id: "box", cap: 6500, hi: [P(bp, m.plain, true)] });
  defs.push({ id: "cyl", cap: 1500, hi: [P(cp, m.plain, true)] });
  defs.push({ id: "metalBox", cap: 1500, hi: [P(bp, m.metal, true)] });
  defs.push({ id: "metalCyl", cap: 3000, hi: [P(cp, m.metal, true)] });
  defs.push({ id: "glowBox", cap: 800, hi: [P(bp, m.glow, true)] });

  const ld = G.lampDouble();
  defs.push({ id: "lampDouble", cap: 260, hi: [P(ld.metal, m.metal, false), P(ld.glow, m.glow, false)] });
  const ls = G.lampSingle();
  defs.push({ id: "lampSingle", cap: 260, hi: [P(ls.metal, m.metal, false), P(ls.glow, m.glow, false)] });
  defs.push({ id: "gantry", cap: 12, hi: [P(G.gantry(), m.metal, false)] });
  defs.push({ id: "overpass", cap: 6, hi: [P(G.overpass(), m.plain, false)] });
  defs.push({ id: "footbridge", cap: 6, hi: [P(G.footbridge(), m.plain, false)] });
  defs.push({ id: "pylon", cap: 3, hi: [P(G.pylon(), m.plain, false)] });
  defs.push({ id: "boat", cap: 40, hi: [P(G.boat(), m.plain, false)] });

  const fq = G.flatQuad();
  defs.push({ id: "pool", cap: 500, hi: [P(fq, m.poolMat, true)] });
  defs.push({ id: "shadowRound", cap: 4200, hi: [P(fq, m.shadowRound, false)] });
  defs.push({ id: "shadowSq", cap: 900, hi: [P(fq, m.shadowSq, false)] });
  const sq = G.signQuad();
  (["dir1", "dir2", "speed80", "speed60", "info", "ad1", "ad2", "ad3"] as const).forEach((id) =>
    defs.push({ id: `sign_${id}` as KindId, cap: 80, hi: [P(sq, m.signMat[id], false)] }),
  );
  return { defs, geos };
}

/* ------------------------------------------------------------------ */
/*  Instance pools                                                     */
/* ------------------------------------------------------------------ */

class Variant {
  meshes: { mesh: THREE.InstancedMesh; tint: boolean }[] = [];
  n = 0;
  constructor(parts: PartDef[], cap: number, parent: THREE.Object3D) {
    for (const p of parts) {
      const mesh = new THREE.InstancedMesh(p.geo, p.mat, cap);
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = true;
      if (p.tint) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      parent.add(mesh);
      this.meshes.push({ mesh, tint: p.tint });
    }
  }
}

export class KindPool {
  private hi: Variant;
  private lo: Variant | null;
  constructor(readonly def: KindDef, parent: THREE.Object3D) {
    this.hi = new Variant(def.hi, def.cap, parent);
    this.lo = def.lo ? new Variant(def.lo, def.cap, parent) : null;
  }

  /** Copies every visible chunk's instances into the GPU buffers, shifting z so that `base` is the group origin. */
  rebuild(chunks: ChunkData[], cur: number, base: number, lodChunks: number) {
    const cap = this.def.cap;
    this.hi.n = 0;
    if (this.lo) this.lo.n = 0;
    for (const ch of chunks) {
      const kd = ch.kinds[this.def.id];
      if (!kd) continue;
      const v = this.lo && ch.k - cur > lodChunks ? this.lo : this.hi;
      const n = Math.min(kd.n, cap - v.n);
      if (n <= 0) continue;
      const dz = base - ch.k * CH;
      for (const { mesh, tint } of v.meshes) {
        const ma = mesh.instanceMatrix.array as Float32Array;
        let o = v.n * 16;
        for (let i = 0; i < n; i++, o += 16) {
          const s = i * 16;
          for (let q = 0; q < 14; q++) ma[o + q] = kd.m[s + q];
          ma[o + 14] = kd.m[s + 14] + dz;
          ma[o + 15] = 1;
        }
        if (tint && mesh.instanceColor) (mesh.instanceColor.array as Float32Array).set(kd.c.subarray(0, n * 3), v.n * 3);
      }
      v.n += n;
    }
    this.commit(this.hi);
    if (this.lo) this.commit(this.lo);
  }

  private commit(v: Variant) {
    for (const { mesh, tint } of v.meshes) {
      mesh.count = v.n;
      mesh.visible = v.n > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, Math.max(1, v.n * 16));
      mesh.instanceMatrix.needsUpdate = true;
      if (tint && mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, Math.max(1, v.n * 3));
        mesh.instanceColor.needsUpdate = true;
      }
      if (v.n > 0) mesh.computeBoundingSphere();
    }
  }

  dispose() {
    for (const v of [this.hi, this.lo]) {
      if (!v) continue;
      for (const { mesh } of v.meshes) mesh.dispose();
    }
  }
}
