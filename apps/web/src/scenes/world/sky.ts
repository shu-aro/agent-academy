// Everything beyond the island: the sky (cream at the horizon, soft blue overhead, a band of cloud lit gold toward
// the Great Tree), the sea of cloud the island floats on, and the Great Tree itself, far to the north, glowing.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { TREE, rng } from "./ground";

const NOISE = `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
  float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++){ a += w * noise(p); p = p * 2.03 + 1.7; w *= 0.5; } return a; }`;

/** The direction from the island toward the Great Tree's crown. */
export const TREE_DIR = new THREE.Vector3(TREE.x, TREE.base + TREE.height * 0.62, TREE.z).normalize();

export function makeSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uTree: { value: TREE_DIR.clone() }, uTime: { value: 0 } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }",
    fragmentShader: `varying vec3 vDir; uniform vec3 uTree; uniform float uTime; ${NOISE}
      void main(){
        float h = vDir.y;
        vec3 top = vec3(0.2, 0.34, 0.54), hor = vec3(0.74, 0.68, 0.54), below = vec3(0.8, 0.76, 0.66);
        vec3 c = h > 0.0 ? mix(hor, top, smoothstep(0.0, 0.32, h)) : mix(hor, below, smoothstep(0.0, -0.2, h));
        float g = max(dot(vDir, uTree), 0.0);
        c += vec3(1.0, 0.74, 0.34) * (pow(g, 8.0) * 0.22 + pow(g, 60.0) * 0.18);
        // a band of cumulus above the horizon, lit gold toward the tree
        vec2 q = vDir.xz / max(h + 0.18, 0.04) * 0.9 + vec2(uTime * 0.002, 0.0);
        float n = fbm(q + vec2(3.1, 1.7));
        float cloud = smoothstep(0.46, 0.74, n) * smoothstep(0.0, 0.05, h) * smoothstep(0.6, 0.1, h);
        float shade = smoothstep(0.46, 0.9, fbm(q * 2.3 + 7.0));
        vec3 cc = mix(vec3(0.62, 0.66, 0.72), vec3(1.0, 0.95, 0.86), shade);
        cc = mix(cc, vec3(1.25, 1.02, 0.7), pow(g, 3.0) * 0.8);
        c = mix(c, cc, cloud * 0.9);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3500, 48, 24), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

/** The sea of cloud the island floats on: layered, drifting, warm where the tree's light reaches. */
export function makeCloudSea(): THREE.Group {
  const group = new THREE.Group();
  ([[-38, 0.95, 0], [-26, 0.7, 1], [-14, 0.45, 2]] as [number, number, number][]).forEach(([y, op, layer]) => {
    const geo = new THREE.PlaneGeometry(7000, 7000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 }, uLayer: { value: layer }, uOpacity: { value: op }, uTree: { value: new THREE.Vector2(TREE.x, TREE.z) } },
      vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec3 vW; uniform float uTime, uLayer, uOpacity; uniform vec2 uTree; ${NOISE}
        void main(){
          vec2 q = vW.xz * (0.004 + uLayer * 0.0015) + vec2(uTime * (0.004 + uLayer * 0.002), uTime * 0.001);
          vec2 w = vec2(fbm(q * 1.3 + uLayer * 2.0), fbm(q * 1.1 - 3.0));
          float n = fbm(q + 1.4 * w);
          float dens = smoothstep(0.3 + uLayer * 0.06, 0.75, n);
          float toTree = smoothstep(2600.0, 300.0, distance(vW.xz, uTree));
          vec3 col = mix(vec3(0.74, 0.72, 0.66), vec3(1.0, 0.95, 0.85), dens);
          col += vec3(0.45, 0.3, 0.08) * toTree * dens;
          float far = smoothstep(3400.0, 1800.0, length(vW.xz));
          gl_FragColor = vec4(col, mix(0.35, 1.0, dens) * uOpacity * far);
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.renderOrder = 1 + layer;
    group.add(m);
  });
  return group;
}

/** The Great Tree: a braided trunk, branching limbs and a cloud of glowing tips, about 420 m tall. */
export function makeGreatTree(glowTex: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  const r = rng(7), geos: THREE.BufferGeometry[] = [], segs: number[] = [], tips: THREE.Vector3[] = [], UP = new THREE.Vector3(0, 1, 0);
  const tube = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) => {
    const d = new THREE.Vector3().subVectors(b, a), L = d.length(), g = new THREE.CylinderGeometry(rb, ra, L, 6, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    geos.push(g.toNonIndexed());
  };
  for (let k = 0; k < 9; k++) {
    const a0 = (k / 9) * Math.PI * 2, pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, rad = 2.3 - 1.75 * Math.pow(t, 0.7), a = a0 + t * 2.6;
      pts.push(new THREE.Vector3(Math.cos(a) * rad, t * 10.5 - 0.6, Math.sin(a) * rad));
    }
    geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.34 - (k / 9) * 0.08, 6).toNonIndexed());
  }
  const branch = (p: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const q = p.clone().addScaledVector(dir, len);
    if (rad > 0.05) tube(p, q, rad, rad * 0.66);
    else segs.push(p.x, p.y, p.z, q.x, q.y, q.z);
    if (depth === 0) {
      tips.push(q);
      return;
    }
    const kids = r() < 0.3 ? 3 : 2;
    for (let i = 0; i < kids; i++) {
      const az = r() * Math.PI * 2, axis = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const nd = dir.clone().applyAxisAngle(axis, 0.32 + r() * 0.5);
      const out = new THREE.Vector3(nd.x, 0, nd.z).normalize();
      nd.addScaledVector(out, 0.25);
      nd.y = depth <= 2 ? Math.max(nd.y - 0.35, -0.55) : Math.max(nd.y, 0.08);
      nd.normalize();
      branch(q, nd, len * (0.7 + r() * 0.14), rad * 0.62, depth - 1);
    }
  };
  for (let k = 0; k < 9; k++) {
    const az = (k / 9) * Math.PI * 2 + r() * 0.4, d = new THREE.Vector3(Math.cos(az) * 0.8, 0.62, Math.sin(az) * 0.8).normalize();
    branch(new THREE.Vector3(0, 9.6, 0), d, 3.9 + r() * 0.8, 0.26, 7);
  }
  const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffcf6e).multiplyScalar(3.2), fog: false, toneMapped: true });
  group.add(new THREE.Mesh(mergeGeometries(geos), gold));
  const lg = new THREE.BufferGeometry();
  lg.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
  group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: new THREE.Color(0xffd890).multiplyScalar(1.4), transparent: true, opacity: 0.8, fog: false })));
  // the canopy: thousands of glowing leaves around the branch tips
  const pos: number[] = [], cols: number[] = [], c = new THREE.Color();
  for (const t of tips)
    for (let j = 0; j < 8; j++) {
      pos.push(t.x + (r() - 0.5) * 1.8, t.y + (r() - 0.5) * 1.2, t.z + (r() - 0.5) * 1.8);
      c.setHSL(0.11 + r() * 0.03, 0.9, 0.55 + r() * 0.15).multiplyScalar(3.0);
      cols.push(c.r, c.g, c.b);
    }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  pg.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  group.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.45, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  // a vast soft halo behind it
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(0xffc870).multiplyScalar(0.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  halo.scale.set(60, 44, 1);
  halo.position.set(0, 13, -2);
  group.add(halo);
  const s = TREE.height / 17;
  group.scale.setScalar(s);
  group.position.set(TREE.x, TREE.base, TREE.z);
  return group;
}

/** A soft round sprite for glows and particles. */
export function makeGlowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.25, "rgba(255,255,255,.55)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
