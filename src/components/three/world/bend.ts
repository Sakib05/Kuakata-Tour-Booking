import * as THREE from "three";
import { BEND_D0, BEND_DS, BEND_N, type BendState } from "./route";

/**
 * Road-space -> world bend.
 *
 * The whole world (terrain, buildings, trees, road, rails, traffic, signs, water) is generated in a straight
 * "road space" (x = lateral from the bus lane centre, z = -distance along the route). Every world material runs this
 * transform in its vertex shader, so the highway can curve left / right and climb / descend while the bus stays at the
 * origin, perfectly aligned with the road, and the passenger camera, seats and 360 look-around are never touched.
 */
export interface BendUniforms {
  uBend: { value: Float32Array };
  uLat: { value: number };
}

export const createBendUniforms = (): BendUniforms => ({ uBend: { value: new Float32Array(BEND_N * 4) }, uLat: { value: 0 } });

export const syncBendUniforms = (U: BendUniforms, b: BendState) => {
  U.uBend.value.set(b.table);
  U.uLat.value = b.lat;
};

export const BEND_GLSL = /* glsl */ `
uniform vec4 uBend[${BEND_N}];
uniform float uLat;
vec3 bendWorld(vec3 w){
  float f = (-w.z - (${BEND_D0.toFixed(1)})) / ${BEND_DS.toFixed(1)};
  float fc = clamp(f, 0.0, ${(BEND_N - 1.001).toFixed(3)});
  int i = int(floor(fc));
  float t = fc - float(i);
  vec4 c = mix(uBend[i], uBend[i + 1], t);
  float ex = (f - fc) * ${BEND_DS.toFixed(1)};
  c.x += sin(c.w) * ex;
  c.z -= cos(c.w) * ex;
  float lx = w.x - uLat;
  return vec3(c.x + lx * cos(c.w), w.y + c.y, c.z + lx * sin(c.w));
}
`;

const PROJECT = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bendW = modelMatrix * mvPosition;
bendW.xyz = bendWorld(bendW.xyz);
mvPosition = viewMatrix * bendW;
gl_Position = projectionMatrix * mvPosition;
`;

/** Adds the bend to a built-in three.js material (chains with any existing onBeforeCompile). */
export function bendify(mat: THREE.Material, U: BendUniforms) {
  if (mat.userData.bent) return;
  mat.userData.bent = true;
  const prev = mat.onBeforeCompile;
  const baseKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uBend = U.uBend;
    sh.uniforms.uLat = U.uLat;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${BEND_GLSL}`).replace("#include <project_vertex>", PROJECT);
  };
  mat.customProgramCacheKey = () => `${baseKey}|bend1`;
  mat.needsUpdate = true;
}

/** Applies the bend to every material found in `root` (object tree) and to the extra materials passed in. */
export function bendifyTree(root: THREE.Object3D, U: BendUniforms, extra: unknown[] = []) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m) return;
    for (const mm of Array.isArray(m) ? m : [m]) if ((mm as THREE.Material).isMaterial && !(mm as THREE.ShaderMaterial).isShaderMaterial) bendify(mm, U);
    (o as THREE.Mesh).frustumCulled = false;
  });
  for (const e of extra) if (e && (e as THREE.Material).isMaterial) bendify(e as THREE.Material, U);
}
