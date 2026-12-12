import * as THREE from "three";
import { clamp, lerp, sstep } from "./math";

/* ------------------------------------------------------------------ */
/*  Time-of-day model                                                  */
/* ------------------------------------------------------------------ */

interface Key {
  h: number;
  top: string;
  mid: string;
  hor: string;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGnd: string;
  hemiI: number;
  amb: number;
  night: number;
  name: string;
}

// Keyframes over 24 h. Colours are deliberately restrained (no neon, no oversaturation).
const KEYS: Key[] = [
  { h: 0, top: "#04070f", mid: "#0a1226", hor: "#17213a", sun: "#9fb2e0", sunI: 0, hemiSky: "#2a3a63", hemiGnd: "#10141c", hemiI: 0.42, amb: 0.2, night: 1, name: "Night" },
  { h: 5.0, top: "#050813", mid: "#0c1530", hor: "#1b2641", sun: "#9fb2e0", sunI: 0, hemiSky: "#2a3a63", hemiGnd: "#10141c", hemiI: 0.42, amb: 0.2, night: 1, name: "Night" },
  { h: 6.2, top: "#3d5f98", mid: "#d79a84", hor: "#f2c99a", sun: "#ffcf9f", sunI: 1.1, hemiSky: "#c9d3ec", hemiGnd: "#4f5640", hemiI: 0.6, amb: 0.35, night: 0.35, name: "Dawn" },
  { h: 8.0, top: "#3f86d6", mid: "#86bdea", hor: "#cfe4f1", sun: "#fff1d6", sunI: 2.3, hemiSky: "#cfe6ff", hemiGnd: "#6c8a4f", hemiI: 0.85, amb: 0.5, night: 0, name: "Morning" },
  { h: 12.0, top: "#2f78d0", mid: "#7db4e8", hor: "#d3e8f6", sun: "#fff8ea", sunI: 2.7, hemiSky: "#d2e8ff", hemiGnd: "#7a9459", hemiI: 0.95, amb: 0.5, night: 0, name: "Midday" },
  { h: 16.0, top: "#3d80cf", mid: "#86b6e0", hor: "#e1e7e2", sun: "#ffefcf", sunI: 2.5, hemiSky: "#d7e6f6", hemiGnd: "#7b8e55", hemiI: 0.9, amb: 0.48, night: 0, name: "Afternoon" },
  { h: 17.8, top: "#4a72b8", mid: "#e0b48f", hor: "#fbd7a2", sun: "#ffc088", sunI: 2.2, hemiSky: "#f2d6b4", hemiGnd: "#625d3f", hemiI: 0.78, amb: 0.4, night: 0, name: "Golden hour" },
  { h: 18.5, top: "#34437f", mid: "#d4784f", hor: "#ffa96b", sun: "#ff9a58", sunI: 1.5, hemiSky: "#ffcf9e", hemiGnd: "#5a5a3e", hemiI: 0.62, amb: 0.34, night: 0.15, name: "Sunset" },
  { h: 19.3, top: "#171f48", mid: "#4b5080", hor: "#a3708a", sun: "#c88a8a", sunI: 0.35, hemiSky: "#6b6e9c", hemiGnd: "#2a2c33", hemiI: 0.5, amb: 0.26, night: 0.75, name: "Evening" },
  { h: 20.4, top: "#060a18", mid: "#0e1630", hor: "#1c2744", sun: "#9fb2e0", sunI: 0, hemiSky: "#2a3a63", hemiGnd: "#10141c", hemiI: 0.42, amb: 0.2, night: 1, name: "Night" },
  { h: 24, top: "#04070f", mid: "#0a1226", hor: "#17213a", sun: "#9fb2e0", sunI: 0, hemiSky: "#2a3a63", hemiGnd: "#10141c", hemiI: 0.42, amb: 0.2, night: 1, name: "Night" },
];

const PARSED = KEYS.map((k) => ({
  ...k,
  top: new THREE.Color(k.top),
  mid: new THREE.Color(k.mid),
  hor: new THREE.Color(k.hor),
  sun: new THREE.Color(k.sun),
  hemiSky: new THREE.Color(k.hemiSky),
  hemiGnd: new THREE.Color(k.hemiGnd),
}));

export interface TodState {
  hour: number;
  period: string;
  top: THREE.Color;
  mid: THREE.Color;
  hor: THREE.Color;
  fog: THREE.Color;
  sunCol: THREE.Color;
  sunI: number;
  hemiSky: THREE.Color;
  hemiGnd: THREE.Color;
  hemiI: number;
  amb: number;
  night: number;
  day: number;
  sinE: number;
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  /** Direction / colour / intensity of the single shadow-casting key light (sun by day, moon by night). */
  lightDir: THREE.Vector3;
  lightCol: THREE.Color;
  lightI: number;
  cloudLit: THREE.Color;
  cloudDark: THREE.Color;
}

export function createTod(): TodState {
  return {
    hour: 15,
    period: "Afternoon",
    top: new THREE.Color(),
    mid: new THREE.Color(),
    hor: new THREE.Color(),
    fog: new THREE.Color(),
    sunCol: new THREE.Color(),
    sunI: 0,
    hemiSky: new THREE.Color(),
    hemiGnd: new THREE.Color(),
    hemiI: 0,
    amb: 0,
    night: 0,
    day: 1,
    sinE: 1,
    sunDir: new THREE.Vector3(),
    moonDir: new THREE.Vector3(),
    lightDir: new THREE.Vector3(),
    lightCol: new THREE.Color(),
    lightI: 0,
    cloudLit: new THREE.Color(),
    cloudDark: new THREE.Color(),
  };
}

const MOON = new THREE.Color("#9db4ff");
const WHITE = new THREE.Color("#ffffff");

export function sampleTod(hourIn: number, s: TodState) {
  const hour = ((hourIn % 24) + 24) % 24;
  s.hour = hour;
  let i = 0;
  while (i < PARSED.length - 2 && hour >= PARSED[i + 1].h) i++;
  const a = PARSED[i];
  const b = PARSED[i + 1];
  const t0 = clamp((hour - a.h) / (b.h - a.h), 0, 1);
  const t = t0 * t0 * (3 - 2 * t0);
  s.top.copy(a.top).lerp(b.top, t);
  s.mid.copy(a.mid).lerp(b.mid, t);
  s.hor.copy(a.hor).lerp(b.hor, t);
  s.sunCol.copy(a.sun).lerp(b.sun, t);
  s.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  s.hemiGnd.copy(a.hemiGnd).lerp(b.hemiGnd, t);
  s.sunI = lerp(a.sunI, b.sunI, t);
  s.hemiI = lerp(a.hemiI, b.hemiI, t);
  s.amb = lerp(a.amb, b.amb, t);
  s.night = lerp(a.night, b.night, t);
  s.period = t < 0.5 ? a.name : b.name;
  s.fog.copy(s.hor).multiplyScalar(0.96);

  // Sun path: rises on the bus' right (+x), is ahead at noon (-z), sets on the left (-x).
  const hh = hour < 5.9 ? hour + 24 : hour;
  const tt = (hh - 5.9) / 12.6;
  const elev = THREE.MathUtils.degToRad(58) * Math.sin(Math.PI * tt);
  const az = Math.PI * tt;
  const ce = Math.cos(elev);
  s.sunDir.set(Math.cos(az) * ce, Math.sin(elev), -Math.sin(az) * ce).normalize();
  s.moonDir.copy(s.sunDir).negate();
  s.sinE = s.sunDir.y;
  s.day = sstep(-0.06, 0.22, s.sinE);

  const sunPart = s.sunI * sstep(-0.02, 0.09, s.sinE);
  const moonPart = 0.5 * sstep(-0.02, 0.18, -s.sinE);
  if (sunPart >= moonPart) {
    s.lightDir.copy(s.sunDir);
    s.lightCol.copy(s.sunCol);
    s.lightI = sunPart;
  } else {
    s.lightDir.copy(s.moonDir);
    s.lightCol.copy(MOON);
    s.lightI = moonPart;
  }
  s.cloudLit.copy(s.sunCol).lerp(WHITE, 0.5).multiplyScalar(lerp(0.1, 1.0, s.day));
  s.cloudDark.copy(s.mid).lerp(s.hor, 0.35).multiplyScalar(lerp(0.5, 0.78, s.day));
}

/* ------------------------------------------------------------------ */
/*  Shared GLSL                                                        */
/* ------------------------------------------------------------------ */

export function createSkyUniforms() {
  return {
    uTop: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uHor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color() },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uNight: { value: 0 },
    uDay: { value: 1 },
    uTime: { value: 0 },
    uDrift: { value: 0 },
    uCloudLit: { value: new THREE.Color() },
    uCloudDark: { value: new THREE.Color() },
  };
}
export type SkyUniforms = ReturnType<typeof createSkyUniforms>;

export function applyTodToUniforms(s: TodState, u: SkyUniforms) {
  u.uTop.value.copy(s.top);
  u.uMid.value.copy(s.mid);
  u.uHor.value.copy(s.hor);
  u.uSunDir.value.copy(s.sunDir);
  u.uSunCol.value.copy(s.sunCol);
  u.uMoonDir.value.copy(s.moonDir);
  u.uNight.value = s.night;
  u.uDay.value = s.day;
  u.uCloudLit.value.copy(s.cloudLit);
  u.uCloudDark.value.copy(s.cloudDark);
}

export const SKY_GLSL = /* glsl */ `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uMoonDir;
uniform float uNight; uniform float uDay; uniform float uTime; uniform float uDrift;
uniform vec3 uCloudLit; uniform vec3 uCloudDark;

float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Gradient sky + sun / horizon glow (no discs, no stars, no clouds) — also used for water reflections.
vec3 skyBase(vec3 d){
  float h = d.y;
  vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.3, h));
  c = mix(c, uTop, smoothstep(0.2, 0.9, h));
  c = mix(uHor * 0.78, c, smoothstep(-0.25, 0.0, h));
  float sd = max(dot(d, uSunDir), 0.0);
  float vis = smoothstep(-0.12, 0.08, uSunDir.y);
  float lowSun = 1.0 - smoothstep(0.0, 0.45, uSunDir.y);
  c += uSunCol * vis * (pow(sd, 5.0) * (0.10 + 0.22 * lowSun) + pow(sd, 40.0) * 0.30);
  float md = max(dot(d, uMoonDir), 0.0);
  c += vec3(0.45, 0.55, 0.85) * pow(md, 40.0) * 0.10 * uNight * smoothstep(-0.1, 0.1, uMoonDir.y);
  return c;
}
`;

export const SKY_VERT = /* glsl */ `
varying vec3 vP;
void main(){
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export function skyFragment(cloudOct: number) {
  return /* glsl */ `
  ${SKY_GLSL}
  varying vec3 vP;
  #define CLOUD_OCT ${Math.max(0, cloudOct)}
  float cfbm(vec2 p){
    float a = 0.5; float s = 0.0;
    for (int i = 0; i < CLOUD_OCT; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
    return s;
  }
  void main(){
    vec3 d = normalize(vP);
    vec3 c = skyBase(d);

    // stars
    if (uNight > 0.02 && d.y > 0.0) {
      vec3 q = d * 80.0; vec3 id = floor(q); vec3 f = fract(q) - 0.5;
      float hh = hash13(id);
      vec3 off = (vec3(hash13(id + 1.7), hash13(id + 3.1), hash13(id + 5.3)) - 0.5) * 0.6;
      float st = step(0.965, hh) * smoothstep(0.13, 0.0, length(f - off)) * (0.65 + 0.35 * sin(uTime * 2.0 + hh * 60.0));
      c += vec3(0.85, 0.9, 1.0) * st * uNight * smoothstep(0.02, 0.25, d.y);
    }
    // sun disc + moon disc
    float sd = dot(d, uSunDir);
    c = mix(c, mix(uSunCol, vec3(1.0, 0.97, 0.9), 0.55) * 1.5, smoothstep(0.99935, 0.99965, sd) * smoothstep(-0.05, 0.03, uSunDir.y));
    float md = dot(d, uMoonDir);
    c = mix(c, vec3(0.86, 0.9, 1.0), smoothstep(0.99955, 0.9997, md) * smoothstep(-0.02, 0.06, uMoonDir.y) * uNight);

    #if CLOUD_OCT > 0
    if (d.y > 0.0) {
      vec2 p = d.xz / (d.y * 0.85 + 0.14) * 0.5 + vec2(uTime * 0.006, uDrift);
      float n = cfbm(p);
      float cov = smoothstep(0.48, 0.74, n) * smoothstep(0.0, 0.16, d.y);
      float thick = smoothstep(0.55, 0.95, n);
      vec3 cc = mix(uCloudDark, uCloudLit, thick);
      float rim = pow(max(dot(d, uSunDir), 0.0), 3.0) * (1.0 - thick) * 0.8;
      cc += uSunCol * rim * smoothstep(-0.1, 0.1, uSunDir.y) * 0.5;
      c = mix(c, cc, cov * 0.93);
    }
    #endif
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;
}
