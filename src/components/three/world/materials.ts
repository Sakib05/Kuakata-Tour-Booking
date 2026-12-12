import * as THREE from "three";
import { applyPbr, makePoolTexture, makeRoadMarkings, makeShadowTextures, makeSignTextures, type SignId } from "./textures";

/** Uniforms shared by every world material (one object per mounted world — nothing is global). */
export interface WorldUniforms {
  time: { value: number };
  night: { value: number };
  sunShift: { value: THREE.Vector2 };
}

export function createWorldUniforms(): WorldUniforms {
  return { time: { value: 0 }, night: { value: 0 }, sunShift: { value: new THREE.Vector2() } };
}

interface FacadeOpts {
  cellW: number;
  cellH: number;
  winX: number;
  winY: number;
  glass: number;
  lit: number;
  ground?: number;
  rough?: number;
}

/**
 * Procedural facade: windows, floor bands and per-window night lighting are computed in the fragment shader from the
 * instance's own scale, so ONE unit box (and one draw call) serves every building of that class at any size.
 */
function facade(U: WorldUniforms, o: FacadeOpts) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: o.rough ?? 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.night;
    sh.uniforms.uF = { value: new THREE.Vector4(o.cellW, o.cellH, o.winX, o.winY) };
    sh.uniforms.uG = { value: new THREE.Vector4(o.glass, o.lit, o.ground ?? 0, 0) };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFP; varying vec3 vFN; varying float vSeed; varying float vH;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec3 isc = vec3(1.0); float sd = 0.0;
        #ifdef USE_INSTANCING
          isc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          sd = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        #endif
        vFP = position * isc; vFN = normal; vSeed = sd; vH = isc.y;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vFP; varying vec3 vFN; varying float vSeed; varying float vH;
        uniform float uNight; uniform vec4 uF; uniform vec4 uG;
        float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float winM = 0.0; float litM = 0.0; float gl = uG.x; vec3 litCol = vec3(1.0, 0.75, 0.45);
        {
          float side = 1.0 - step(0.5, abs(vFN.y));
          vec2 fuv = abs(vFN.x) > 0.5 ? vec2(vFP.z * sign(vFN.x), vFP.y) : vec2(vFP.x * sign(vFN.z), vFP.y);
          vec2 cell = fuv / uF.xy; vec2 id = floor(cell); vec2 f = fract(cell);
          float gf = (id.y < 0.5 ? 1.0 : 0.0) * uG.z;
          float mx = mix(uF.z, 0.06, gf);
          float myb = mix(uF.w, 0.05, gf);
          float myt = mix(uF.w, 0.22, gf);
          float wx = smoothstep(mx, mx + 0.03, f.x) * (1.0 - smoothstep(1.0 - mx - 0.03, 1.0 - mx, f.x));
          float wy = smoothstep(myb, myb + 0.03, f.y) * (1.0 - smoothstep(1.0 - myt - 0.03, 1.0 - myt, f.y));
          float roofCut = 1.0 - step(vH - 0.9, fuv.y);
          winM = wx * wy * side * roofCut;
          float hv = fh(id + vSeed * 91.0 + vFN.xz * 3.0);
          litM = step(hv, uG.y) * winM;
          litCol = mix(vec3(1.0, 0.72, 0.4), vec3(0.85, 0.92, 1.0), step(0.78, fh(id * 3.1 + vSeed)));
          float band = 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.07, f.y)) * side;
          diffuseColor.rgb *= band * (0.94 + 0.1 * fh(id + vSeed));
          vec3 glassC = mix(vec3(0.06, 0.10, 0.14), vec3(0.14, 0.20, 0.26), fh(id * 1.7 + vSeed));
          diffuseColor.rgb = mix(diffuseColor.rgb, glassC, winM * gl);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5, winM * (1.0 - gl));
          if (vFN.y > 0.5) diffuseColor.rgb *= 0.8;
        }`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.1, winM * gl);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.55, winM * gl);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += litCol * litM * uNight * 0.95;");
  };
  m.customProgramCacheKey = () => `facade-${o.cellW}-${o.cellH}-${o.winX}-${o.winY}-${o.glass}-${o.lit}-${o.ground ?? 0}`;
  return m;
}

function windSway(m: THREE.Material, U: WorldUniforms, amp: number) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float ph = 0.0;
        #ifdef USE_INSTANCING
          ph = instanceMatrix[3].x * 0.23 + instanceMatrix[3].z * 0.19;
        #endif
        float sw = smoothstep(0.2, 1.0, position.y);
        transformed.x += (sin(uTime * 1.7 + ph) * ${amp.toFixed(4)} + sin(uTime * 3.1 + ph * 2.0) * ${(amp * 0.3).toFixed(4)}) * sw;
        transformed.z += cos(uTime * 1.3 + ph * 1.3) * ${(amp * 0.7).toFixed(4)} * sw;`,
      );
  };
  m.customProgramCacheKey = () => `wind-${amp}`;
}

export type WorldMaterials = ReturnType<typeof createMaterials>;

export function createMaterials(U: WorldUniforms, maxAniso: number) {
  const disposers: (() => void)[] = [];
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

  const plain = std({ vertexColors: true, roughness: 0.86, metalness: 0 });
  const metal = std({ vertexColors: true, roughness: 0.42, metalness: 0.7 });
  const wood = std({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const leaf = std({ vertexColors: true, roughness: 0.8, metalness: 0 });
  windSway(leaf, U, 0.012);
  const leafDS = std({ vertexColors: true, roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
  windSway(leafDS, U, 0.03);
  const palmWood = std({ vertexColors: true, roughness: 0.95, metalness: 0 });
  windSway(palmWood, U, 0.012);

  const fac = {
    tower: facade(U, { cellW: 2.6, cellH: 3.6, winX: 0.06, winY: 0.12, glass: 0.95, lit: 0.5, rough: 0.5 }),
    mid: facade(U, { cellW: 3.4, cellH: 3.4, winX: 0.2, winY: 0.22, glass: 0.8, lit: 0.42 }),
    shop: facade(U, { cellW: 4.2, cellH: 3.6, winX: 0.2, winY: 0.24, glass: 0.8, lit: 0.4, ground: 1 }),
    house: facade(U, { cellW: 3.2, cellH: 3.0, winX: 0.28, winY: 0.24, glass: 0.75, lit: 0.38 }),
  };

  // glowing parts (lamp lenses, shop signs, canopy lights) — brightness follows the night factor
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

  const terrain = std({ vertexColors: true, roughness: 0.97, metalness: 0 });
  terrain.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <map_fragment>",
      `#ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        float lum = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= clamp(lum * 2.3, 0.4, 1.5);
      #endif`,
    );
  };
  terrain.customProgramCacheKey = () => "terrain-luma";
  disposers.push(applyPbr(terrain, "ground", { repeat: [1, 1], normalScale: 0.8 }, maxAniso));

  const road = std({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  disposers.push(applyPbr(road, "asphalt", { repeat: [16.8 / 3, 700 / 3], normalScale: 1.1, anisotropy: 12 }, maxAniso));

  const markTex = makeRoadMarkings();
  markTex.repeat.set(1, 700 / 24);
  markTex.anisotropy = Math.min(12, maxAniso);
  const marks = new THREE.MeshBasicMaterial({
    map: markTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // markings darken with the scene: a light multiply keeps them from glowing at night
  const markShade = { value: 1 };
  marks.onBeforeCompile = (sh) => {
    sh.uniforms.uShade = markShade;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uShade;")
      .replace("#include <opaque_fragment>", "gl_FragColor = vec4(outgoingLight * uShade, diffuseColor.a);");
  };
  marks.customProgramCacheKey = () => "marks";

  const pool = makePoolTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: pool,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const st = makeShadowTextures();
  const decal = (map: THREE.Texture) => {
    const m = new THREE.MeshBasicMaterial({
      map,
      color: 0x000000,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSun = U.sunShift;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nuniform vec2 uSun;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            transformed.xz += uSun * instanceMatrix[1][1] / vec2(instanceMatrix[0][0], instanceMatrix[2][2]);
          #endif`,
        );
    };
    m.customProgramCacheKey = () => "decal-sun";
    return m;
  };
  const shadowRound = decal(st.round);
  const shadowSq = decal(st.square);

  const signTex = makeSignTextures();
  const signMat = {} as Record<SignId, THREE.MeshStandardMaterial>;
  (Object.keys(signTex) as SignId[]).forEach((id) => {
    signMat[id] = std({
      map: signTex[id],
      emissiveMap: signTex[id],
      emissive: 0xffffff,
      emissiveIntensity: 0.05,
      roughness: 0.5,
      metalness: 0,
      alphaTest: id.startsWith("speed") ? 0.5 : 0,
      side: THREE.DoubleSide,
    });
  });

  return {
    plain,
    metal,
    wood,
    leaf,
    leafDS,
    palmWood,
    fac,
    glow,
    terrain,
    road,
    marks,
    markShade,
    markTex,
    poolMat,
    shadowRound,
    shadowSq,
    signMat,
    dispose() {
      disposers.forEach((d) => d());
      [plain, metal, wood, leaf, leafDS, palmWood, glow, terrain, road, marks, poolMat, shadowRound, shadowSq].forEach((m) => m.dispose());
      Object.values(fac).forEach((m) => m.dispose());
      markTex.dispose();
      pool.dispose();
      st.round.dispose();
      st.square.dispose();
      (Object.keys(signTex) as SignId[]).forEach((id) => {
        signTex[id].dispose();
        signMat[id].dispose();
      });
    },
  };
}
