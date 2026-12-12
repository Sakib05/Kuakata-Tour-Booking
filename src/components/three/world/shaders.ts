import * as THREE from "three";
import { BLEND, LOOP, WATER_Y } from "./config";
import { COAST_START } from "./route";
import { BEND_GLSL, type BendUniforms } from "./bend";
import { SKY_GLSL, SKY_VERT, skyFragment, type SkyUniforms } from "./sky";

export function createSkyMaterial(sky: SkyUniforms, cloudOct: number) {
  return new THREE.ShaderMaterial({
    uniforms: sky as unknown as Record<string, THREE.IUniform>,
    vertexShader: SKY_VERT,
    fragmentShader: skyFragment(cloudOct),
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}

export interface WaterHandle {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  u: {
    uOffset: { value: number };
    uLight: { value: number };
    uRiver: { value: THREE.Color };
    uSea: { value: THREE.Color };
  };
}

export function createWater(sky: SkyUniforms, waves: number, bend: BendUniforms): WaterHandle {
  const u = {
    uOffset: { value: 0 },
    uLight: { value: 1 },
    uRiver: { value: new THREE.Color("#3f5f50") },
    uSea: { value: new THREE.Color("#0e6f86") },
  };
  const uniforms: Record<string, THREE.IUniform> = {
    ...(sky as unknown as Record<string, THREE.IUniform>),
    ...u,
    uBend: bend.uBend,
    uLat: bend.uLat,
    fogColor: { value: new THREE.Color() },
    fogNear: { value: 1 },
    fogFar: { value: 2000 },
    fogDensity: { value: 0.00025 },
  };
  const H = BLEND / 2;
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    fog: true,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      varying vec2 vP;
      ${BEND_GLSL}
      #include <fog_pars_vertex>
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vP = wp.xz;
        wp.xyz = bendWorld(wp.xyz);
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      #define WAVES ${waves}
      uniform float uOffset; uniform float uLight; uniform vec3 uRiver; uniform vec3 uSea;
      varying vec3 vW;
      varying vec2 vP;
      #include <fog_pars_fragment>
      vec2 wv(vec2 p, vec2 d, float f, float sp, float a){ return d * cos(dot(p, d) * f + uTime * sp) * a * f; }
      float seaW(float j){
        float u = mod(j, ${LOOP.toFixed(1)});
        if (u > ${(LOOP - H).toFixed(1)}) u -= ${LOOP.toFixed(1)};
        float t0 = smoothstep(${(-H).toFixed(1)}, ${H.toFixed(1)}, u);
        float t4 = smoothstep(${(COAST_START - H).toFixed(1)}, ${(COAST_START + H).toFixed(1)}, u);
        return t4 + 1.0 - t0;
      }
      void main(){
        vec2 p = vec2(vP.x, vP.y - uOffset);
        vec3 V = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        vec2 g = vec2(0.0);
        g += wv(p, normalize(vec2(1.0, 0.35)), 0.33, 1.1, 0.07);
        g += wv(p, normalize(vec2(-0.55, 1.0)), 0.57, 1.5, 0.045);
        g += wv(p, normalize(vec2(0.25, -1.0)), 0.93, 1.9, 0.03);
        #if WAVES > 3
        g += wv(p, normalize(vec2(-1.0, -0.4)), 1.7, 2.4, 0.02);
        g += wv(p, normalize(vec2(0.7, 0.8)), 2.6, 3.0, 0.012);
        #endif
        #if WAVES > 5
        g += wv(p, normalize(vec2(-0.2, 1.0)), 4.1, 3.6, 0.008);
        #endif
        g *= 1.0 / (1.0 + dist * 0.014);
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        float nv = max(dot(N, V), 0.0);
        float fres = 0.03 + 0.97 * pow(1.0 - nv, 4.5);
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        vec3 refl = skyBase(R);
        float j = uOffset - vP.y;
        float sea = clamp(seaW(j), 0.0, 1.0) * smoothstep(-38.0, -70.0, vP.x);
        vec3 deep = mix(uRiver, uSea, sea) * uLight;
        vec3 col = mix(deep, refl, fres);
        vec3 Hs = normalize(V + uSunDir);
        float sp = pow(max(dot(N, Hs), 0.0), 260.0);
        col += uSunCol * sp * 2.2 * smoothstep(-0.05, 0.1, uSunDir.y);
        vec3 Hm = normalize(V + uMoonDir);
        col += vec3(0.6, 0.72, 1.0) * pow(max(dot(N, Hm), 0.0), 300.0) * 0.9 * uNight * smoothstep(-0.05, 0.1, uMoonDir.y);
        gl_FragColor = vec4(col, mix(0.97, 0.9, nv));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(1500, 1500, 1, 150);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_Y;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, mat, u };
}
