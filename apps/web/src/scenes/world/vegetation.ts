// Life on the island: a wind-blown meadow that follows the wizard (its tips glow gold against the Great Tree's light),
// forests that sway, and bushes, rocks, stumps and flowers scattered along the way.
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fbm, noise2, rng, smooth } from "./ground";
import type { Ground } from "./terrain";
import { TREE_DIR } from "./sky";

/** Shared wind clock, ticked by the scene. */
export const wind = { value: 0 };

// ---------- the meadow ----------

/** About 140,000 grass blades in a 90 m square that wraps around the wizard as he walks. */
export function makeGrass(ground: Ground, groundTex: THREE.DataTexture, fog: THREE.FogExp2): { mesh: THREE.Mesh; center: THREE.Vector2 } {
  const SEG = 4, PATCH = 90, COUNT = 140000;
  const blade = new THREE.BufferGeometry();
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, w = 0.5 * Math.pow(1 - t, 0.85);
    pos.push(-w, t, 0, w, t, 0);
    if (i < SEG) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  blade.setIndex(idx);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = blade.index;
  geo.attributes.position = blade.attributes.position!;
  const off = new Float32Array(COUNT * 2), rnd = new Float32Array(COUNT * 4), r = rng(91);
  for (let i = 0; i < COUNT; i++) {
    off[i * 2] = (r() - 0.5) * PATCH;
    off[i * 2 + 1] = (r() - 0.5) * PATCH;
    rnd[i * 4] = r();
    rnd[i * 4 + 1] = 0.55 + r() * 0.75;
    rnd[i * 4 + 2] = 0.6 + r() * 0.8;
    rnd[i * 4 + 3] = r();
  }
  geo.setAttribute("aOffset", new THREE.InstancedBufferAttribute(off, 2));
  geo.setAttribute("aRand", new THREE.InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = COUNT;
  const center = new THREE.Vector2();
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: wind,
      uCenter: { value: center },
      uPatch: { value: PATCH },
      uGround: { value: groundTex },
      uGroundRect: { value: new THREE.Vector4(ground.x0, ground.z0, ground.step, 0) },
      uGroundSize: { value: new THREE.Vector2(ground.nx, ground.nz) },
      uSunDir: { value: TREE_DIR.clone() },
      uFogColor: { value: fog.color },
      uFogDensity: { value: fog.density },
    },
    vertexShader: `
      attribute vec2 aOffset; attribute vec4 aRand;
      uniform vec2 uCenter, uGroundSize; uniform float uPatch, uTime; uniform sampler2D uGround; uniform vec4 uGroundRect;
      varying float vT; varying float vVar; varying vec3 vWorld;
      vec4 ground(vec2 xz){
        vec2 g = (xz - uGroundRect.xy) / uGroundRect.z;
        vec2 i = clamp(floor(g), vec2(0.0), uGroundSize - 2.0); vec2 f = clamp(g - i, 0.0, 1.0);
        vec2 px = 1.0 / uGroundSize;
        vec4 a = texture2D(uGround, (i + 0.5) * px), b = texture2D(uGround, (i + vec2(1.5, 0.5)) * px);
        vec4 c = texture2D(uGround, (i + vec2(0.5, 1.5)) * px), d = texture2D(uGround, (i + 1.5) * px);
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      void main(){
        vec2 o = mod(aOffset - uCenter + uPatch * 0.5, uPatch) - uPatch * 0.5;
        vec2 xz = uCenter + o;
        vec4 g = ground(xz);
        float keep = smoothstep(1.3, 2.8, g.g) * (1.0 - smoothstep(0.88, 0.96, g.b));
        float rim = 1.0 - smoothstep(uPatch * 0.36, uPatch * 0.5, length(o));
        float s = aRand.y * keep * rim;
        float t = position.y;
        float gust = sin(uTime * 1.2 + xz.x * 0.07 + xz.y * 0.05) * 0.5 + 0.5;
        float bend = (0.2 + 0.6 * gust) * aRand.z + sin(uTime * 4.2 + aRand.w * 40.0) * 0.07;
        vec3 l = vec3(position.x * 0.085, t * 0.9 * s, bend * t * t * 0.55 * s);
        float ang = aRand.x * 6.2831853, c = cos(ang), sn = sin(ang);
        vec3 wp = vec3(xz.x + l.x * c + l.z * sn, g.r + l.y, xz.y - l.x * sn + l.z * c);
        vT = t; vVar = aRand.w; vWorld = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uSunDir, uFogColor; uniform float uFogDensity;
      varying float vT; varying float vVar; varying vec3 vWorld;
      void main(){
        vec3 base = mix(vec3(0.07, 0.16, 0.05), vec3(0.15, 0.27, 0.07), vVar);
        vec3 tip = mix(vec3(0.3, 0.44, 0.13), vec3(0.52, 0.54, 0.2), vVar);
        vec3 col = mix(base, tip, smoothstep(0.0, 1.0, vT));
        vec3 V = normalize(cameraPosition - vWorld);
        float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
        col += vec3(1.0, 0.72, 0.3) * back * vT * vT * 0.55;
        col *= 0.7 + 0.45 * vT;
        float dist = length(cameraPosition - vWorld);
        float f = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
        gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, center };
}

// ---------- trees and everything else that grows ----------

export interface Kind {
  file: string;
  /** Height range in metres. */
  h: [number, number];
  /** Trunk radius for collisions, as a share of height (0 for things he can walk through). */
  trunk: number;
}

export const TREES: Record<string, Kind> = {
  PineTree_1: { file: "PineTree_1", h: [11, 17], trunk: 0.03 },
  PineTree_2: { file: "PineTree_2", h: [10, 16], trunk: 0.03 },
  PineTree_3: { file: "PineTree_3", h: [9, 14], trunk: 0.03 },
  PineTree_4: { file: "PineTree_4", h: [12, 18], trunk: 0.03 },
  BirchTree_1: { file: "BirchTree_1", h: [9, 13], trunk: 0.025 },
  BirchTree_2: { file: "BirchTree_2", h: [9, 13], trunk: 0.025 },
  CommonTree_1: { file: "CommonTree_1", h: [8, 12], trunk: 0.035 },
  CommonTree_2: { file: "CommonTree_2", h: [8, 12], trunk: 0.035 },
  CommonTree_3: { file: "CommonTree_3", h: [7, 11], trunk: 0.035 },
};
export const SCATTER: Record<string, Kind> = {
  Bush_1: { file: "Bush_1", h: [1.2, 2.2], trunk: 0 },
  Bush_2: { file: "Bush_2", h: [1.0, 1.8], trunk: 0 },
  BushBerries_1: { file: "BushBerries_1", h: [1.0, 1.7], trunk: 0 },
  Rock_Moss_1: { file: "Rock_Moss_1", h: [0.8, 2.6], trunk: 0.35 },
  Rock_Moss_2: { file: "Rock_Moss_2", h: [0.7, 2.0], trunk: 0.35 },
  Rock_1: { file: "Rock_1", h: [0.6, 1.8], trunk: 0.35 },
  TreeStump_Moss: { file: "TreeStump_Moss", h: [0.5, 0.9], trunk: 0.3 },
  WoodLog_Moss: { file: "WoodLog_Moss", h: [0.5, 0.8], trunk: 0 },
  Plant_1: { file: "Plant_1", h: [0.4, 0.8], trunk: 0 },
  Plant_2: { file: "Plant_2", h: [0.4, 0.8], trunk: 0 },
  Flowers: { file: "Flowers", h: [0.3, 0.5], trunk: 0 },
};

interface Part { geo: THREE.BufferGeometry; mat: THREE.Material }
export interface Model { parts: Part[]; height: number }

/** A model as parts with their node transforms baked in, normals smoothed, colours nudged toward the painting. */
export function toModel(gltf: GLTF): Model {
  const parts: Part[] = [];
  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    geo.translate(0, -box.min.y, 0);
    geo.deleteAttribute("normal");
    geo = mergeVertices(geo, 0.01);
    geo.computeVertexNormals();
    const src = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({ color: src.color.clone(), roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    const hsl = { h: 0, s: 0, l: 0 };
    mat.color.getHSL(hsl);
    if (hsl.h > 0.17 && hsl.h < 0.45) mat.color.lerp(new THREE.Color("#8fb04a"), 0.25);
    swayInWind(mat);
    parts.push({ geo, mat });
  });
  return { parts, height: Math.max(0.01, box.max.y - box.min.y) };
}

/** Bend a material's vertices with the wind, more toward the top, phase-shifted per instance. */
function swayInWind(mat: THREE.Material): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uWind;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ip = vec3(0.0);
        #endif
        float sway = sin(uWind * 1.1 + ip.x * 0.13 + ip.z * 0.09) * 0.012 + sin(uWind * 2.3 + ip.z * 0.3) * 0.005;
        transformed.x += sway * transformed.y * transformed.y;
        transformed.z += sway * 0.6 * transformed.y * transformed.y;`,
      );
  };
}

export interface Placed { x: number; z: number; r: number }

/** Instance a model at many places. Returns the meshes and each instance's collision circle. */
export function plant(model: Model, kind: Kind, spots: { x: number; z: number; y: number; s: number; rot: number }[], castShadow: boolean): { meshes: THREE.InstancedMesh[]; circles: Placed[] } {
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const meshes = model.parts.map((part) => {
    const im = new THREE.InstancedMesh(part.geo, part.mat, spots.length);
    spots.forEach((sp, i) => {
      const scale = sp.s / model.height;
      im.setMatrixAt(i, M.compose(P.set(sp.x, sp.y - 0.08, sp.z), q.setFromAxisAngle(up, sp.rot), S.set(scale, scale * (0.92 + ((i * 7) % 10) * 0.016), scale)));
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = castShadow;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    return im;
  });
  const circles = kind.trunk > 0 ? spots.map((sp) => ({ x: sp.x, z: sp.z, r: Math.max(0.35, sp.s * kind.trunk) })) : [];
  return { meshes, circles };
}

/** Where trees grow: thick forest away from the path, open meadow near it and in the glade, nothing past the cliffs. */
export function forestSpots(ground: Ground, avoid: { x: number; z: number; r: number }[], seed: number, count: number, kinds: string[]) {
  const r = rng(seed), out: Record<string, { x: number; z: number; y: number; s: number; rot: number }[]> = {};
  kinds.forEach((k) => (out[k] = []));
  let tries = 0, placed = 0;
  while (placed < count && tries < count * 30) {
    tries++;
    const x = -280 + r() * 540, z = -300 + r() * 560;
    const i = Math.round((x - ground.x0) / ground.step), j = Math.round((z - ground.z0) / ground.step), k = j * ground.nx + i;
    const e = ground.edge[k], pd = ground.pd[k];
    if (e === undefined || pd === undefined || e > 0.9 || pd < 7.5) continue;
    if (avoid.some((a) => Math.hypot(x - a.x, z - a.z) < a.r)) continue;
    const clump = smooth((fbm(x * 0.011, z * 0.011, 3) + 0.08) / 0.35);
    const density = Math.min(1, clump * 0.85 + smooth((pd - 18) / 22) * 0.75);
    if (r() > density) continue;
    // pines on the high ground, birches and broadleaves lower down
    const y = ground.y(x, z), tilt = noise2(x * 0.02, z * 0.02);
    const pool = y > 7 || tilt > 0.15 ? kinds.filter((n) => n.startsWith("Pine")) : kinds.filter((n) => !n.startsWith("Pine") || r() < 0.4);
    const name = pool[Math.floor(r() * pool.length)] ?? kinds[0]!;
    const kind = TREES[name]!;
    out[name]!.push({ x, z, y, s: kind.h[0] + r() * (kind.h[1] - kind.h[0]), rot: r() * Math.PI * 2 });
    placed++;
  }
  return out;
}
