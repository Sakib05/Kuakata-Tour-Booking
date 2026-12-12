import * as THREE from "three";
import { LOOP, RIVERS, STATIONS, bridgeA, envWeights, roadTag, wrapLoop } from "./route";

/**
 * Real roadside location signs: a "WELCOME TO / NOW ENTERING" board at every place on the route, advance direction
 * signs (overhead gantries on the open highway) naming the next towns with the RHD road number, and a board before each
 * of the three big bridges. Names are Bengali + English. Only a handful of sign meshes exist at any time; they are
 * recycled for the nearest signs and their (high-resolution, anisotropic) textures are created on demand.
 */

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

interface SignDef {
  key: string;
  u: number;
  /** board centre x (road space) and size */
  x: number;
  w: number;
  h: number;
  y: number;
  posts: [number, number];
  beam: boolean;
  draw: Draw;
}

const BN = `"Noto Sans Bengali", "Kalpurush", "Nirmala UI", "Vrinda", "Mukti", sans-serif`;
const EN = `"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
const GREEN = "#0a6a40";
const BLUE = "#12508f";

function frame(g: CanvasRenderingContext2D, w: number, h: number, bg: string) {
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(0, 0, w, h, 34);
  g.fill();
  g.strokeStyle = "#f4f4ee";
  g.lineWidth = 12;
  g.beginPath();
  g.roundRect(20, 20, w - 40, h - 40, 24);
  g.stroke();
  g.fillStyle = "#f7f7f1";
  g.textAlign = "center";
  g.textBaseline = "middle";
}

function fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, maxW: number) {
  g.font = font(px);
  const m = g.measureText(text).width;
  if (m > maxW) px *= maxW / m;
  g.font = font(px);
  return px;
}

const entryDraw = (kind: "WELCOME TO" | "NOW ENTERING", en: string, bn: string, sub: string): Draw => (g, w, h) => {
  frame(g, w, h, GREEN);
  g.font = `700 ${h * 0.085}px ${EN}`;
  (g as unknown as { letterSpacing: string }).letterSpacing = `${h * 0.012}px`;
  g.fillText(kind, w / 2, h * 0.14);
  (g as unknown as { letterSpacing: string }).letterSpacing = "0px";
  fit(g, bn, (p) => `700 ${p}px ${BN}`, h * 0.3, w * 0.86);
  g.fillText(bn, w / 2, h * 0.38);
  fit(g, en.toUpperCase(), (p) => `800 ${p}px ${EN}`, h * 0.27, w * 0.86);
  g.fillText(en.toUpperCase(), w / 2, h * 0.64);
  g.fillStyle = "#ffe08a";
  g.font = `600 ${h * 0.075}px ${EN}`;
  g.fillText(sub, w / 2, h * 0.87);
};

function arrow(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x - s, y - s * 0.28);
  g.lineTo(x + s * 0.2, y - s * 0.28);
  g.lineTo(x + s * 0.2, y - s * 0.65);
  g.lineTo(x + s, y);
  g.lineTo(x + s * 0.2, y + s * 0.65);
  g.lineTo(x + s * 0.2, y + s * 0.28);
  g.lineTo(x - s, y + s * 0.28);
  g.closePath();
  g.fill();
}

const dirDraw = (rows: { en: string; bn: string }[], road: string): Draw => (g, w, h) => {
  frame(g, w, h, GREEN);
  const rh = (h - 60) / rows.length;
  rows.forEach((r, i) => {
    const cy = 30 + rh * (i + 0.5);
    g.textAlign = "left";
    const px = fit(g, r.bn, (p) => `700 ${p}px ${BN}`, rh * 0.42, w * 0.55);
    g.fillText(r.bn, 70, cy - rh * 0.2);
    void px;
    fit(g, r.en.toUpperCase(), (p) => `800 ${p}px ${EN}`, rh * 0.36, w * 0.55);
    g.fillText(r.en.toUpperCase(), 70, cy + rh * 0.24);
    arrow(g, w - 110, cy, rh * 0.32);
  });
  if (road) {
    g.fillStyle = BLUE;
    g.strokeStyle = "#fff";
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(w - 330, 52, 150, 70, 12);
    g.fill();
    g.stroke();
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.font = `800 ${46}px ${EN}`;
    g.fillText(road, w - 255, 88);
  }
};

const bridgeDraw = (en: string, bn: string, river: string, riverBn: string): Draw => (g, w, h) => {
  frame(g, w, h, BLUE);
  g.font = `700 ${h * 0.08}px ${EN}`;
  g.fillText("BRIDGE AHEAD  ·  সেতু", w / 2, h * 0.14);
  fit(g, bn, (p) => `700 ${p}px ${BN}`, h * 0.26, w * 0.86);
  g.fillText(bn, w / 2, h * 0.38);
  fit(g, en.toUpperCase(), (p) => `800 ${p}px ${EN}`, h * 0.2, w * 0.88);
  g.fillText(en.toUpperCase(), w / 2, h * 0.62);
  g.fillStyle = "#cfe6ff";
  fit(g, `${river}  ·  ${riverBn}`, (p) => `600 ${p}px ${BN}`, h * 0.085, w * 0.86);
  g.fillText(`${river}  ·  ${riverBn}`, w / 2, h * 0.86);
};

function buildDefs(): SignDef[] {
  const defs: SignDef[] = [];
  const w4 = [0, 0, 0, 0, 0];
  STATIONS.forEach((s, i) => {
    const draw = entryDraw(s.district ? "WELCOME TO" : "NOW ENTERING", s.en, s.bn, s.sub);
    const u = s.enter + 14;
    defs.push({ key: `entry:${s.id}`, u, x: -5.6, w: 6.4, h: 2.9, y: 3.2, posts: [-7.9, -3.3], beam: false, draw });
    defs.push({ key: `entry:${s.id}`, u: u + 3, x: 18.2, w: 6.4, h: 2.9, y: 3.2, posts: [15.9, 20.5], beam: false, draw });
    // advance direction sign: next two places on the route
    const next = STATIONS.slice(i + 1, i + 3);
    if (next.length) {
      const du = s.c + 210; // after leaving the town centre
      envWeights(du, w4);
      const gantry = w4[2] > 0.5;
      const road = roadTag(du);
      defs.push({
        key: `dir:${s.id}`,
        u: du,
        x: gantry ? 6.4 : -5.2,
        w: gantry ? 8.4 : 6.0,
        h: gantry ? 3.0 : 2.8,
        y: gantry ? 6.2 : 3.1,
        posts: gantry ? [-3.7, 16.5] : [-7.3, -3.1],
        beam: gantry,
        draw: dirDraw(
          next.map((n) => ({ en: n.en, bn: n.bn })),
          road,
        ),
      });
    }
  });
  RIVERS.forEach((r, i) => {
    defs.push({ key: `bridge:${i}`, u: bridgeA(r) - 70, x: -5.4, w: 6.6, h: 3.0, y: 3.3, posts: [-8.0, -3.0], beam: false, draw: bridgeDraw(r.bridgeEn, r.bridgeBn, r.en, r.bn) });
  });
  return defs;
}

const SLOTS = 7;
const TEX_W = 1536;

interface Slot {
  group: THREE.Group;
  board: THREE.Mesh;
  back: THREE.Mesh;
  postA: THREE.Mesh;
  postB: THREE.Mesh;
  beam: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  def: SignDef | null;
  texKey: string;
}

export class RouteSigns {
  private defs = buildDefs();
  private slots: Slot[] = [];
  private cache = new Map<string, { tex: THREE.CanvasTexture; uses: number }>();
  private group = new THREE.Group();
  private geo = {
    plane: new THREE.PlaneGeometry(1, 1),
    box: new THREE.BoxGeometry(1, 1, 1),
    post: new THREE.CylinderGeometry(0.07, 0.08, 1, 8),
  };
  private fontsReady = false;
  private grey = new THREE.MeshStandardMaterial({ color: "#6c7378", roughness: 0.6, metalness: 0.5 });
  private backMat = new THREE.MeshStandardMaterial({ color: "#586066", roughness: 0.7 });
  private aniso: number;
  private dead = false;

  constructor(parent: THREE.Object3D, aniso: number) {
    this.aniso = aniso;
    parent.add(this.group);
    for (let i = 0; i < SLOTS; i++) this.slots.push(this.makeSlot());
    if (typeof document !== "undefined" && document.fonts) {
      void Promise.all([document.fonts.load(`700 80px "Noto Sans Bengali"`, "সাতক্ষীরা খুলনা"), document.fonts.load(`800 80px "Segoe UI"`)]).finally(() => {
        if (this.dead) return;
        this.fontsReady = true;
        // redraw everything once the Bengali face is available
        for (const s of this.slots) s.def = null;
        this.cache.forEach((c) => c.tex.dispose());
        this.cache.clear();
      });
    } else this.fontsReady = true;
  }

  private makeSlot(): Slot {
    const group = new THREE.Group();
    group.visible = false;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.08 });
    const board = new THREE.Mesh(this.geo.plane, mat);
    const back = new THREE.Mesh(this.geo.box, this.backMat);
    const postA = new THREE.Mesh(this.geo.post, this.grey);
    const postB = new THREE.Mesh(this.geo.post, this.grey);
    const beam = new THREE.Mesh(this.geo.box, this.grey);
    group.add(back, board, postA, postB, beam);
    this.group.add(group);
    return { group, board, back, postA, postB, beam, mat, def: null, texKey: "" };
  }

  private texture(def: SignDef) {
    let c = this.cache.get(def.key);
    if (!c) {
      const h = Math.round((TEX_W * def.h) / def.w);
      const cv = document.createElement("canvas");
      cv.width = TEX_W;
      cv.height = h;
      const g = cv.getContext("2d")!;
      def.draw(g, TEX_W, h);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(16, this.aniso);
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      c = { tex, uses: 0 };
      this.cache.set(def.key, c);
    }
    c.uses++;
    return c.tex;
  }

  private release(key: string) {
    const c = this.cache.get(key);
    if (!c) return;
    if (--c.uses <= 0) {
      c.tex.dispose();
      this.cache.delete(key);
    }
  }

  private assign(slot: Slot, def: SignDef) {
    if (slot.texKey) this.release(slot.texKey);
    slot.def = def;
    slot.texKey = def.key;
    slot.mat.map = this.texture(def);
    slot.mat.emissiveMap = slot.mat.map;
    slot.mat.needsUpdate = true;
    slot.board.scale.set(def.w, def.h, 1);
    slot.board.position.set(def.x, def.y, 0.07);
    slot.back.scale.set(def.w + 0.2, def.h + 0.2, 0.1);
    slot.back.position.set(def.x, def.y, 0.0);
    const top = def.y + def.h / 2;
    const pAx = def.posts[0];
    const pBx = def.posts[1];
    for (const [p, px] of [[slot.postA, pAx], [slot.postB, pBx]] as [THREE.Mesh, number][]) {
      p.scale.set(def.beam ? 1.6 : 1, def.beam ? 6.6 : top + 0.1, def.beam ? 1.6 : 1);
      p.position.set(px, p.scale.y / 2 - 0.1, -0.05);
    }
    slot.beam.visible = def.beam;
    if (def.beam) {
      slot.beam.scale.set(pBx - pAx, 0.28, 0.28);
      slot.beam.position.set((pAx + pBx) / 2, def.y + def.h / 2 + 0.1, -0.05);
    }
  }

  update(offset: number, night: number) {
    if (!this.fontsReady && typeof document !== "undefined" && document.fonts && document.fonts.status !== "loaded") {
      /* still draw (fallback font) — it is redrawn when the Bengali face arrives */
    }
    const base = Math.floor(offset / LOOP) * LOOP;
    const cand: { def: SignDef; d: number; j: number }[] = [];
    for (const def of this.defs) {
      for (const k of [-1, 0, 1]) {
        const j = base + k * LOOP + def.u;
        const d = j - offset;
        if (d > -70 && d < 560) cand.push({ def, d, j });
      }
    }
    cand.sort((a, b) => a.d - b.d);
    const want = cand.slice(0, SLOTS);
    const used = new Set<Slot>();
    const pending: typeof want = [];
    for (const w of want) {
      const s = this.slots.find((sl) => sl.def === w.def && !used.has(sl) && Math.abs(sl.group.userData.j - w.j) < 1);
      if (s) {
        used.add(s);
        s.group.position.set(0, 0, offset - w.j);
      } else pending.push(w);
    }
    for (const w of pending) {
      const s = this.slots.find((sl) => !used.has(sl) && (!sl.def || !want.some((x) => x.def === sl.def && Math.abs(sl.group.userData.j - x.j) < 1)));
      if (!s) continue;
      used.add(s);
      this.assign(s, w.def);
      s.group.userData.j = w.j;
      s.group.position.set(0, 0, offset - w.j);
    }
    for (const s of this.slots) {
      s.group.visible = used.has(s);
      if (s.group.visible) s.mat.emissiveIntensity = 0.06 + 0.55 * night;
    }
    void wrapLoop;
  }

  dispose() {
    this.dead = true;
    this.cache.forEach((c) => c.tex.dispose());
    this.cache.clear();
    Object.values(this.geo).forEach((g) => g.dispose());
    this.slots.forEach((s) => s.mat.dispose());
    this.grey.dispose();
    this.backMat.dispose();
    this.group.removeFromParent();
  }
}
