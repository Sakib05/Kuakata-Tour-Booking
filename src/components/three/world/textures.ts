import * as THREE from "three";
import { ROAD_X0, ROAD_X1 } from "./config";
import { mulberry32 } from "./math";

/* ------------------------------------------------------------------ */
/*  CC0 PBR texture sets (ambientCG) — loaded lazily, applied on load  */
/* ------------------------------------------------------------------ */

export type PbrName = "asphalt" | "ground" | "paving" | "gravel";

export interface PbrOpts {
  repeat: [number, number];
  normalScale?: number;
  anisotropy?: number;
}

/**
 * Loads <name>_color/normal/rough from /textures and assigns them to `mat` once decoded, so the material is never
 * rendered with an empty (black) texture. Returns a disposer for the textures it created.
 */
export function applyPbr(mat: THREE.MeshStandardMaterial, name: PbrName, o: PbrOpts, maxAniso: number) {
  const loader = new THREE.TextureLoader();
  const made: THREE.Texture[] = [];
  let dead = false;
  const prep = (t: THREE.Texture, srgb: boolean) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(o.repeat[0], o.repeat[1]);
    t.anisotropy = Math.min(o.anisotropy ?? 8, maxAniso);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    made.push(t);
    return t;
  };
  const go = async () => {
    try {
      const [c, n, r] = await Promise.all([
        loader.loadAsync(`/textures/${name}_color.jpg`),
        loader.loadAsync(`/textures/${name}_normal.jpg`),
        loader.loadAsync(`/textures/${name}_rough.jpg`),
      ]);
      if (dead) {
        c.dispose();
        n.dispose();
        r.dispose();
        return;
      }
      mat.map = prep(c, true);
      mat.normalMap = prep(n, false);
      mat.roughnessMap = prep(r, false);
      mat.normalScale.setScalar(o.normalScale ?? 1);
      mat.needsUpdate = true;
    } catch {
      /* keep the plain colour — never a broken dependency */
    }
  };
  void go();
  return () => {
    dead = true;
    made.forEach((t) => t.dispose());
  };
}

/* ------------------------------------------------------------------ */
/*  Procedural canvas textures                                         */
/* ------------------------------------------------------------------ */

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Lane markings + tyre wear for ONE 24 m tile of the 4-lane road (repeats along the route). */
export function makeRoadMarkings() {
  const W = 1024;
  const H = 1024;
  const { c, g } = canvas(W, H);
  const span = ROAD_X1 - ROAD_X0;
  const X = (x: number) => ((x - ROAD_X0) / span) * W;
  const rnd = mulberry32(7);
  g.clearRect(0, 0, W, H);
  // tyre wear tracks
  for (const lc of [0, 3.6, 9.2, 12.8])
    for (const o of [-0.85, 0.85]) {
      const grd = g.createLinearGradient(X(lc + o - 0.45), 0, X(lc + o + 0.45), 0);
      grd.addColorStop(0, "rgba(0,0,0,0)");
      grd.addColorStop(0.5, "rgba(0,0,0,0.20)");
      grd.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grd;
      g.fillRect(X(lc + o - 0.45), 0, X(lc + o + 0.45) - X(lc + o - 0.45), H);
    }
  // repair patches, oil stains
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.07})`;
    g.fillRect(rnd() * W, rnd() * H, 30 + rnd() * 110, 20 + rnd() * 120);
  }
  // paint
  const paint = "rgba(240,240,232,0.94)";
  const line = (x: number, wm: number, dashed: boolean, col = paint) => {
    g.fillStyle = col;
    const x0 = X(x - wm / 2);
    const w = X(x + wm / 2) - x0;
    if (!dashed) g.fillRect(x0, 0, w, H);
    else for (const y0 of [0, 512]) g.fillRect(x0, y0, w, 128);
  };
  line(-1.62, 0.15, false);
  line(5.3, 0.15, false);
  line(7.5, 0.15, false);
  line(14.42, 0.15, false);
  line(1.8, 0.15, true);
  line(11.0, 0.15, true);
  // paint wear
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.5})`;
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 4, 1 + rnd() * 4);
  }
  g.globalCompositeOperation = "source-over";
  const t = tex(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Soft radial light pool (additive, under street lamps). */
export function makePoolTexture() {
  const { c, g } = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.45, "rgba(255,255,255,0.35)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return tex(c, false);
}

export function makeShadowTextures() {
  const r = canvas(128, 128);
  const grd = r.g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, "rgba(0,0,0,1)");
  grd.addColorStop(0.55, "rgba(0,0,0,0.55)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  r.g.fillStyle = grd;
  r.g.fillRect(0, 0, 128, 128);
  const s = canvas(128, 128);
  s.g.filter = "blur(9px)";
  s.g.fillStyle = "#000";
  s.g.fillRect(22, 22, 84, 84);
  return { round: tex(r.c, false), square: tex(s.c, false) };
}

/* ---- signs ---- */

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function directionSign(lines: [string, string][], bg = "#0e6a46") {
  const { c, g } = canvas(1024, 384);
  g.fillStyle = bg;
  roundRect(g, 0, 0, 1024, 384, 26);
  g.fill();
  g.strokeStyle = "#f3f3ee";
  g.lineWidth = 10;
  roundRect(g, 14, 14, 996, 356, 18);
  g.stroke();
  g.fillStyle = "#f3f3ee";
  g.textBaseline = "middle";
  lines.forEach(([name, km], i) => {
    const y = 110 + i * 150;
    g.font = "bold 84px Arial, Helvetica, sans-serif";
    g.textAlign = "left";
    g.fillText(name, 70, y);
    g.textAlign = "right";
    g.font = 'bold 70px "Noto Sans Bengali", "Nirmala UI", sans-serif';
    g.fillText(km, 880, y);
  });
  // arrow
  g.beginPath();
  g.moveTo(950, 80);
  g.lineTo(985, 150);
  g.lineTo(962, 150);
  g.lineTo(962, 300);
  g.lineTo(938, 300);
  g.lineTo(938, 150);
  g.lineTo(915, 150);
  g.closePath();
  g.fill();
  return tex(c);
}

function speedSign(n: string) {
  const { c, g } = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = "#f6f6f2";
  g.beginPath();
  g.arc(128, 128, 120, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#c4222a";
  g.lineWidth = 24;
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "#1a1a1a";
  g.font = "bold 110px Arial, Helvetica, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(n, 128, 138);
  return tex(c);
}

function billboard(a: string, b: string, headline: string, sub: string) {
  const { c, g } = canvas(1024, 400);
  const grd = g.createLinearGradient(0, 0, 1024, 400);
  grd.addColorStop(0, a);
  grd.addColorStop(1, b);
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 400);
  g.fillStyle = "rgba(255,255,255,0.12)";
  g.beginPath();
  g.arc(860, 330, 190, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.font = "bold 86px Arial, Helvetica, sans-serif";
  g.fillText(headline, 60, 150);
  g.font = "44px Arial, Helvetica, sans-serif";
  g.fillText(sub, 64, 270);
  return tex(c);
}

export type SignId = "dir1" | "dir2" | "speed80" | "speed60" | "info" | "ad1" | "ad2" | "ad3";

export function makeSignTextures(): Record<SignId, THREE.CanvasTexture> {
  return {
    dir1: directionSign([
      ["Kuakata", "কুয়াকাটা"],
      ["Patuakhali", "পটুয়াখালী"],
    ]),
    dir2: directionSign([
      ["Barishal", "বরিশাল"],
      ["Kuakata Sea Beach", "কুয়াকাটা"],
    ]),
    speed80: speedSign("80"),
    speed60: speedSign("60"),
    info: directionSign(
      [
        ["Rest Area", "বিশ্রাম"],
        ["Fuel · Food", "জ্বালানি"],
      ],
      "#14508f",
    ),
    ad1: billboard("#f08a24", "#c2410c", "Visit Kuakata", "Sunrise & sunset from one beach"),
    ad2: billboard("#0e7490", "#164e63", "Book your seat", "Kuakata Tour Booking · pick a window"),
    ad3: billboard("#16a34a", "#14532d", "Fresh from the delta", "Hilsa · Coconut · Crab"),
  };
}
