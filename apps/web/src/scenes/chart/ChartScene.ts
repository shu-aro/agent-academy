// The Chart: a verbatim port of the Three.js world in design/concepts/map.html. Same seeds, numbers, shaders,
// layer order and motion. What's new is only the types, the lifecycle (start / stop / dispose), and callbacks that
// let the page own the card, the banner and the tally.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STATE_TXT, isLit as lit, type ChartData, type PlaceState } from "../../data/chart";

export interface ChartSceneOpts {
  still: boolean;
  reducedMotion: boolean;
}

/** "lit" is the banner moment; "settled" is when the place has become practised. */
export type KindlePhase = "lit" | "settled";

// ---------- noise and easing ----------
type Rng = () => number;
type Noise = (x: number, y: number) => number;
interface XZ { x: number; z: number }

const rng32 = (a: number): Rng => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const easeInOut = (t: number) => { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
function perlin(seed: number): Noise {
  const r = rng32(seed), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j]!, p[i]!]; }
  const P = new Uint8Array(512); for (let i = 0; i < 512; i++) P[i] = p[i & 255]!;
  const G = Array.from({ length: 256 }, (): [number, number] => { const a = r() * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; });
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), X = xi & 255, Y = yi & 255, xf = x - xi, yf = y - yi;
    const g = (ix: number, iy: number, dx: number, dy: number) => { const v = G[P[P[ix & 255]! + (iy & 255)]!]!; return v[0] * dx + v[1] * dy; };
    const u = f(xf), v = f(yf), a = g(X, Y, xf, yf), b = g(X + 1, Y, xf - 1, yf), c = g(X, Y + 1, xf, yf - 1), d = g(X + 1, Y + 1, xf - 1, yf - 1);
    const ab = a + (b - a) * u, cd = c + (d - c) * u; return ab + (cd - ab) * v;
  };
}
const N1 = perlin(11), N2 = perlin(29), N3 = perlin(47);
const fbm = (n: Noise, x: number, y: number, o = 5) => { let a = 0, f = 1, w = 1, s = 0; for (let i = 0; i < o; i++) { a += n(x * f, y * f) * w; s += w; f *= 2; w *= 0.5; } return a / s; };

// ---------- the world's fixed geography, in the same coordinates as the parchment chart ----------
const to3 = (x: number, y: number): XZ => ({ x: (x - 530) / 15, z: (y - 430) / 15 });
const RIVER = ([[1062,150],[990,188],[940,236],[912,296],[884,360],[858,404],[826,446],[790,488],[762,522],[748,580],[722,640],[694,690],[664,742],[632,792],[604,846],[596,900]] as [number, number][]).map(([x, y]) => to3(x, y));
const TREE = to3(530, 126), LAKE = to3(905, 742);
function distToPolyline(x: number, z: number, pts: XZ[]) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!, dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L));
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
  }
  return best;
}
const edgeOf = (x: number, z: number) => Math.max(Math.abs(x) / 42, Math.abs(z) / 34) * 0.75 + Math.hypot(x / 42, z / 34) * 0.25 + fbm(N3, x * 0.08 + 40, z * 0.08, 3) * 0.16;
function height(x: number, z: number) {
  let h = fbm(N1, x * 0.045, z * 0.045) * 4.6 + fbm(N2, x * 0.16 + 9, z * 0.16, 3) * 0.7 + 0.9;
  const rx = (x - 11) / 11, rz = (z + 9.5) / 5.2, rd = rx * rx + rz * rz;
  if (rd < 1) h += Math.pow(1 - rd, 1.25) * (4.6 + 6 * Math.abs(fbm(N2, x * 0.33, z * 0.33, 3)));
  const gx = (x + 22) / 10, gz = (z + 7) / 9, gd = gx * gx + gz * gz; if (gd < 1) h += smooth(1 - gd) * 2.4;
  h = lerp(h, 3.8 + fbm(N2, x * 0.3, z * 0.3, 2) * 0.5, smooth(1 - Math.hypot(x - TREE.x, z - TREE.z) / 9));
  h = lerp(h, h * 0.28 + 0.6, smooth(1.12 - Math.hypot((x + 13) / 19, (z - 12) / 13)));
  h = lerp(h, Math.min(h, -1.2), smooth(1 - distToPolyline(x, z, RIVER) / 2.5));
  h = lerp(h, Math.min(h, -1.5), smooth(1.15 - Math.hypot((x - LAKE.x) / 6.4, (z - LAKE.z) / 3.9)));
  h -= 20 * Math.pow(smooth((edgeOf(x, z) - 0.84) / 0.2), 1.4);
  return h;
}

interface Marker {
  n: WorldNode;
  g: THREE.Group;
  base: number;
  orb?: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  halo?: THREE.Sprite;
  light?: THREE.PointLight;
  baseIntensity: number;
  beam?: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  ring?: THREE.Mesh;
  pulse?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  hit: THREE.Mesh;
}
interface WorldNode { id: string; label: string; state: PlaceState; mis: string; x: number; z: number; m: Marker }
interface Label { el: HTMLElement; world: THREE.Vector3; node?: WorldNode; region?: boolean; w?: number; h?: number }
interface Flight { t: number; d: number; p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3 }
interface Engine {
  start(): void;
  stop(): void;
  resize(): void;
  select(id: string, fly: boolean): void;
  deselect(): void;
  lightLantern(id: string, at: number): boolean;
  dispose(): void;
}

export class ChartScene {
  /** Called with a place's id when it's selected, and with null when the selection is cleared. */
  onSelect: ((id: string | null) => void) | null = null;
  /** Called at the banner moment of a lit lantern, and again when the place has settled into practised. */
  onKindle: ((phase: KindlePhase, id: string) => void) | null = null;
  private readonly engine: Engine;

  constructor(canvas: HTMLCanvasElement, labelsRoot: HTMLElement, data: ChartData, opts: ChartSceneOpts) {
    this.engine = createWorld(canvas, labelsRoot, data, opts, {
      select: (id) => this.onSelect?.(id),
      kindle: (phase, id) => this.onKindle?.(phase, id),
    });
  }

  /** Start drawing: the intro flight, then the living world (four frames only, in still mode). */
  start(): void { this.engine.start(); }
  /** Stop the animation loop. */
  stop(): void { this.engine.stop(); }
  /** Match the renderer, the post passes and the camera to the window. */
  resize(): void { this.engine.resize(); }
  /** Select a place and, unless fly is false, fly the camera to it. */
  select(id: string, fly = true): void { this.engine.select(id, fly); }
  /** Clear the selection and fly back to the home view. */
  deselect(): void { this.engine.deselect(); }
  /** Play the lantern-lit sequence on the place in progress. Returns false if it can't run. */
  lightLantern(id: string, at = -1.4): boolean { return this.engine.lightLantern(id, at); }
  /** Stop, free every GPU resource and listener, remove the labels, and release the WebGL context. */
  dispose(): void { this.engine.dispose(); }
}

function createWorld(
  canvas: HTMLCanvasElement,
  labelsEl: HTMLElement,
  data: ChartData,
  opts: ChartSceneOpts,
  emit: { select: (id: string | null) => void; kindle: (phase: KindlePhase, id: string) => void },
): Engine {
  const STILL = opts.still, REDUCE = opts.reducedMotion;
  const NODES: WorldNode[] = data.places.map((p) => ({ id: p.id, label: p.label, state: p.state, mis: data.cards[p.id]?.mis ?? "", ...to3(p.x, p.y), m: undefined as unknown as Marker }));
  const byId: Record<string, WorldNode> = Object.fromEntries(NODES.map(n => [n.id, n]));
  const LINKS = data.links.filter(([a, b]) => byId[a] && byId[b]);
  const REGIONS = data.regions.map(R => ({ ...R, at: R.world ?? to3(...(R.chart ?? [530, 430])) }));

  // ---------- renderer, scene, camera ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: STILL });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020606);
  scene.fog = new THREE.FogExp2(0x081311, 0.0125);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 700);
  const HOME_TARGET = new THREE.Vector3(-3, 5, -1), HOME_CAM = new THREE.Vector3(6, 50, 74);
  camera.position.set(0, 110, 80); camera.lookAt(HOME_TARGET);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(HOME_TARGET); controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.minDistance = 16; controls.maxDistance = 140; controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.2; controls.enablePan = false; controls.rotateSpeed = 0.55; controls.zoomSpeed = 0.7;

  // sky dome with stars and a warm glow toward the Great Tree
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTree: { value: new THREE.Vector3(0, 0.15, -1).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 uTree;
      void main(){ float h = vDir.y; vec3 top = vec3(0.004,0.012,0.013), hor = vec3(0.035,0.085,0.08);
        vec3 c = mix(hor, top, smoothstep(-0.05, 0.55, h));
        float g = pow(max(dot(vDir, uTree), 0.0), 6.0); c += vec3(0.32,0.22,0.08) * g * 0.35;
        gl_FragColor = vec4(c, 1.0); }`
  }));
  scene.add(sky);
  { const r = rng32(3), pos: number[] = []; for (let i = 0; i < 1600; i++) { const th = r() * Math.PI * 2, ph = Math.acos(lerp(0.12, 1, r())); pos.push(Math.cos(th) * Math.sin(ph) * 280, Math.cos(ph) * 280, Math.sin(th) * Math.sin(ph) * 280); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xE4D8B8, size: 0.9, sizeAttenuation: true, transparent: true, opacity: 0.55, fog: false, depthWrite: false }))); }

  scene.add(new THREE.HemisphereLight(0x3a6662, 0x050807, 0.55));
  const moon = new THREE.DirectionalLight(0x9fbccc, 0.55); moon.position.set(-30, 50, -10); scene.add(moon);
  const hearth = new THREE.PointLight(0xffc47e, 160, 46, 1.4); hearth.position.set(-15, 9, 13); scene.add(hearth); // the warmth of explored ground

  // soft round sprite used for glows and particles
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const hdr = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);

  // ---------- terrain ----------
  const terrainGeo = new THREE.PlaneGeometry(100, 84, 260, 220); terrainGeo.rotateX(-Math.PI / 2);
  { const p = terrainGeo.attributes.position!; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); terrainGeo.computeVertexNormals();
    const n = terrainGeo.attributes.normal!, cols = new Float32Array(p.count * 3), c = new THREE.Color();
    const low = new THREE.Color('#1d2e23'), mid = new THREE.Color('#142219'), rock = new THREE.Color('#3b403b'), glade = new THREE.Color('#3d4a2c'), bank = new THREE.Color('#0f1915'), cliff = new THREE.Color('#0a0e0d'), plateau = new THREE.Color('#3a3626');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), slope = 1 - n.getY(i);
      c.copy(low).lerp(mid, 0.5 + 0.5 * N2(x * 0.2, z * 0.2));
      c.lerp(glade, smooth(1.05 - Math.hypot((x + 13) / 19, (z - 12) / 13)) * 0.8);
      c.lerp(plateau, smooth(1 - Math.hypot(x - TREE.x, z - TREE.z) / 7) * 0.7);
      c.lerp(rock, Math.min(1, smooth((slope - 0.18) / 0.25) * 0.85 + smooth((y - 6) / 3) * 0.5));
      c.lerp(bank, smooth(1 - distToPolyline(x, z, RIVER) / 3.2) * 0.8);
      if (y < -2) c.lerp(cliff, smooth((-2 - y) / 4));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); }
  scene.add(new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })));

  // water: the river ribbon (it pours off the island's edge) and the Still Well
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0b2426, roughness: 0.12, metalness: 0.75, emissive: 0x041213, emissiveIntensity: 1 });
  { const pts: number[] = [], idx: number[] = []; for (let i = 0; i < RIVER.length; i++) { const a = RIVER[Math.max(0, i - 1)]!, b = RIVER[Math.min(RIVER.length - 1, i + 1)]!, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L, w = 1.25, R = RIVER[i]!; pts.push(R.x + nx * w, -0.55, R.z + nz * w, R.x - nx * w, -0.55, R.z - nz * w); if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, waterMat)); }
  { const g = new THREE.CircleGeometry(1, 48); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, waterMat); m.scale.set(6.6, 1, 4.1); m.position.set(LAKE.x, -0.75, LAKE.z); scene.add(m); }

  // ---------- forest, rocks ----------
  const trailPts: XZ[] = [];
  LINKS.forEach(([a, b]) => { const A = byId[a]!, B = byId[b]!; for (let t = 0; t <= 1; t += 0.05) trailPts.push({ x: lerp(A.x, B.x, t), z: lerp(A.z, B.z, t) }); });
  function treeOK(x: number, z: number, h: number) {
    if (edgeOf(x, z) > 0.82 || h < -0.6 || h > 7.2) return false;
    if (distToPolyline(x, z, RIVER) < 1.9) return false;
    if (Math.hypot((x - LAKE.x) / 7.2, (z - LAKE.z) / 4.6) < 1) return false;
    if (Math.hypot(x - TREE.x, z - TREE.z) < 7.5) return false;
    for (const n of NODES) if (Math.hypot(x - n.x, z - n.z) < (lit(n.state) || n.state === 'cur' ? 2.1 : 1.5)) return false;
    for (const p of trailPts) if (Math.abs(x - p.x) < 0.7 && Math.abs(z - p.z) < 0.7) return false;
    return true;
  }
  {
    const conGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.06, 0.09, 0.6, 5).translate(0, 0.3, 0),
      new THREE.ConeGeometry(0.46, 0.95, 7).translate(0, 0.85, 0),
      new THREE.ConeGeometry(0.36, 0.8, 7).translate(0, 1.3, 0),
      new THREE.ConeGeometry(0.25, 0.65, 7).translate(0, 1.72, 0)
    ]);
    const leafGeo = mergeGeometries([new THREE.CylinderGeometry(0.07, 0.1, 0.8, 5).translate(0, 0.4, 0).toNonIndexed(), new THREE.IcosahedronGeometry(0.62, 0).translate(0, 1.15, 0)]);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const r = rng32(17), M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const make = (geo: THREE.BufferGeometry, count: number, palette: string[], test: (x: number, z: number, h: number) => boolean) => {
      const mesh = new THREE.InstancedMesh(geo, mat, count); let k = 0, tries = 0;
      while (k < count && tries < count * 12) {
        tries++; const x = (r() - 0.5) * 92, z = (r() - 0.5) * 76, h = height(x, z);
        if (!treeOK(x, z, h) || !test(x, z, h)) continue;
        const s = 0.7 + r() * 0.75; S.set(s, s * (0.85 + r() * 0.45), s); q.setFromAxisAngle(up, r() * Math.PI * 2); P.set(x, h - 0.05, z);
        M.compose(P, q, S); mesh.setMatrixAt(k, M); col.set(palette[Math.floor(r() * palette.length)]!).multiplyScalar(0.8 + r() * 0.4); mesh.setColorAt(k, col); k++;
      }
      mesh.count = k; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; scene.add(mesh);
    };
    const clearing = (x: number, z: number) => fbm(N3, x * 0.11, z * 0.11, 3) > -0.12;
    make(conGeo, 7600, ['#14271d', '#102219', '#18301f', '#0e1d16'], (x, z) => clearing(x, z));
    make(leafGeo, 1500, ['#1c2d1c', '#223320', '#18281a'], (x, z, h) => clearing(x, z) && h < 4);
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.45, 0), new THREE.MeshLambertMaterial({ color: 0x55594f }), 520); let k = 0;
    for (let i = 0; i < 6000 && k < 520; i++) { const x = (r() - 0.5) * 92, z = (r() - 0.5) * 76, h = height(x, z); if (h < 4.6 || edgeOf(x, z) > 0.83) continue; const s = 0.6 + r() * 1.6; M.compose(P.set(x, h - 0.1, z), q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), S.set(s, s * 0.8, s)); rocks.setMatrixAt(k++, M); }
    rocks.count = k; scene.add(rocks);
  }

  // ---------- the Great Tree ----------
  const treeGroup = new THREE.Group(); const tBase = new THREE.Vector3(TREE.x, height(TREE.x, TREE.z) - 0.2, TREE.z); treeGroup.position.copy(tBase); scene.add(treeGroup);
  const goldMat = new THREE.MeshBasicMaterial({ color: hdr(0xffc766, 1.45), toneMapped: false, fog: false });
  const treeTips: THREE.Vector3[] = [];
  {
    const r = rng32(7), geos: THREE.BufferGeometry[] = [], segs: number[] = [], UP = new THREE.Vector3(0, 1, 0);
    const tube = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) => { const d = new THREE.Vector3().subVectors(b, a), L = d.length(), g = new THREE.CylinderGeometry(rb, ra, L, 6, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); geos.push(g); };
    for (let k = 0; k < 7; k++) { const a0 = (k / 7) * Math.PI * 2, pts: THREE.Vector3[] = []; for (let i = 0; i <= 10; i++) { const t = i / 10, rad = lerp(1.9, 0.45, Math.pow(t, 0.7)), a = a0 + t * 2.4; pts.push(new THREE.Vector3(Math.cos(a) * rad, t * 10.5 - 0.6, Math.sin(a) * rad)); }
      geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, lerp(0.34, 0.26, k / 7), 6).toNonIndexed()); }
    const br = (p: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
      const q = p.clone().addScaledVector(dir, len);
      if (rad > 0.05) tube(p, q, rad, rad * 0.66); else segs.push(p.x, p.y, p.z, q.x, q.y, q.z);
      if (depth === 0) { treeTips.push(q); return; }
      const kids = r() < 0.3 ? 3 : 2;
      for (let i = 0; i < kids; i++) {
        const az = r() * Math.PI * 2, axis = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)), nd = dir.clone().applyAxisAngle(axis, 0.32 + r() * 0.5);
        const outward = new THREE.Vector3(nd.x, 0, nd.z).normalize(); nd.addScaledVector(outward, 0.25);
        nd.y = depth <= 2 ? Math.max(nd.y - 0.35, -0.55) : Math.max(nd.y, 0.08); nd.normalize();
        br(q, nd, len * (0.7 + r() * 0.14), rad * 0.62, depth - 1);
      }
    };
    for (let k = 0; k < 8; k++) { const az = (k / 8) * Math.PI * 2 + r() * 0.4, d = new THREE.Vector3(Math.cos(az) * 0.8, 0.62, Math.sin(az) * 0.8).normalize(); br(new THREE.Vector3(0, 9.6, 0), d, 3.7 + r() * 0.8, 0.24, 6); }
    treeGroup.add(new THREE.Mesh(mergeGeometries(geos.map(g => g.index ? g.toNonIndexed() : g)), goldMat));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    treeGroup.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: hdr(0xffc561, 1.15), toneMapped: false, transparent: true, opacity: 0.75, fog: false })));
    const pos: number[] = [], cols: number[] = []; const c = new THREE.Color();
    for (const t of treeTips) for (let j = 0; j < 6; j++) { pos.push(t.x + (r() - 0.5) * 1.6, t.y + (r() - 0.5) * 1.1, t.z + (r() - 0.5) * 1.6); c.setHSL(0.105 + r() * 0.03, 0.9, 0.5 + r() * 0.16).multiplyScalar(1.05); cols.push(c.r, c.g, c.b); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    treeGroup.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.36, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })));
  }
  const treeLight = new THREE.PointLight(0xffc56e, 900, 85, 1.6); treeLight.position.set(tBase.x, tBase.y + 14, tBase.z); scene.add(treeLight);
  const treeHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: hdr(0xffc46a, 0.55), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
  treeHalo.scale.set(46, 34, 1); treeHalo.position.set(tBase.x, tBase.y + 15, tBase.z); scene.add(treeHalo);

  // ---------- places ----------
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0x6e6b60 }), ironMat = new THREE.MeshLambertMaterial({ color: 0x14130f });
  const beamMat = (k: number) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    uniforms: { uTime: { value: 0 }, uK: { value: k }, uColor: { value: hdr(0xffd98a, 1) } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime; uniform float uK; uniform vec3 uColor;
      void main(){ float up = 1.0 - vUv.y; float fade = pow(1.0 - up, 2.6) * smoothstep(0.0, 0.08, up);
        float facing = pow(abs(dot(normalize(vN), normalize(vV))), 2.5);
        float ripple = 0.8 + 0.2 * sin(up * 22.0 - uTime * 2.4);
        gl_FragColor = vec4(uColor * 1.4, fade * facing * ripple * 0.32 * uK); }` });
  const markers: Marker[] = [];
  NODES.forEach(n => {
    const g = new THREE.Group(), h = height(n.x, n.z); g.position.set(n.x, h, n.z); scene.add(g);
    const m = { n, g, base: h, baseIntensity: 0 } as Marker;
    if (n.state === 'edge') {
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), stoneMat); st.position.y = 0.2; g.add(st);
    } else if (n.state === 'seen') {
      ([[0.34, 0.16], [0.26, 0.42], [0.18, 0.62]] as [number, number][]).forEach(([s, y]) => { const st = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), stoneMat); st.position.y = y; st.rotation.set(y * 3, y * 5, 0); g.add(st); });
    } else {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.46, 0.3, 8), stoneMat); ped.position.y = 0.15; g.add(ped);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.5, 6), ironMat); post.position.y = 1.05; g.add(post);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.42, 6, 1, true), new THREE.MeshLambertMaterial({ color: 0x14130f, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })); cage.position.y = 1.95; g.add(cage);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.26, 6), ironMat); cap.position.y = 2.29; g.add(cap);
      const flameCol = n.state === 'demo' ? 0xffe39e : 0xf6b04e;
      m.orb = new THREE.Mesh(new THREE.SphereGeometry(n.state === 'demo' ? 0.17 : 0.14, 16, 12), new THREE.MeshBasicMaterial({ color: hdr(flameCol, n.state === 'cur' ? 1.1 : 2.4), toneMapped: false })); m.orb.position.y = 1.95; g.add(m.orb);
      m.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: hdr(flameCol, n.state === 'cur' ? 0.35 : 0.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); m.halo.scale.set(2.6, 2.6, 1); m.halo.position.y = 1.95; g.add(m.halo);
      m.light = new THREE.PointLight(flameCol, n.state === 'cur' ? 10 : n.state === 'demo' ? 42 : 30, 16, 1.7); m.light.position.y = 2; g.add(m.light);
      m.baseIntensity = m.light.intensity;
    }
    if (n.state === 'demo' || n.state === 'cur') { m.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.2, 9, 24, 1, true), beamMat(n.state === 'cur' ? 0.5 : 0.9)); m.beam.geometry.translate(0, 4.5, 0); m.beam.position.y = 1.95; g.add(m.beam); }
    if (n.state !== 'edge') {
      const ringCol = n.state === 'demo' ? hdr(0xffd98a, 1.6) : n.state === 'seen' ? new THREE.Color(0x4a473e) : hdr(0xf2b45a, 1.2);
      m.ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.8, 64), new THREE.MeshBasicMaterial({ color: ringCol, toneMapped: false, transparent: true, opacity: n.state === 'seen' ? 0.7 : 0.9, side: THREE.DoubleSide })); m.ring.rotation.x = -Math.PI / 2; m.ring.position.y = 0.06; g.add(m.ring);
    }
    if (n.state === 'cur') { m.pulse = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), new THREE.MeshBasicMaterial({ color: hdr(0xffd98a, 2), toneMapped: false, transparent: true, side: THREE.DoubleSide })); m.pulse.rotation.x = -Math.PI / 2; m.pulse.position.y = 0.07; g.add(m.pulse); }
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.2; hit.userData.id = n.id; g.add(hit); m.hit = hit;
    markers.push(m); n.m = m;
  });

  // trails that follow the ground; the trail into the place in progress flows with gold
  const trailMat = (k: number) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uK: { value: k } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime; uniform float uK;
      void main(){ float dash = step(0.45, fract(vUv.x * 26.0 - uTime * 0.9)); vec3 c = vec3(1.0, 0.8, 0.42) * 2.2;
        gl_FragColor = vec4(c, mix(0.22, 1.0, dash) * uK); }` });
  const trails: { mesh: THREE.Mesh<THREE.TubeGeometry, THREE.Material>; guide: boolean; a: string; b: string }[] = [];
  LINKS.forEach(([a, b]) => {
    const A = byId[a]!, B = byId[b]!, pts: THREE.Vector3[] = [], dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, bend = (trails.length % 2 ? 1 : -1) * L * 0.1;
    for (let i = 0; i <= 48; i++) { const t = i / 48, o = Math.sin(t * Math.PI) * bend, x = A.x + dx * t + nx * o, z = A.z + dz * t + nz * o; let hh = -99; for (const [ox, oz] of [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]] as [number, number][]) hh = Math.max(hh, height(x + ox, z + oz)); pts.push(new THREE.Vector3(x, hh + 0.16, z)); }
    const curve = new THREE.CatmullRomCurve3(pts), guide = B.state === 'cur';
    const both = lit(A.state) && lit(B.state), edge = A.state === 'edge' || B.state === 'edge';
    const mat = guide ? trailMat(1) : new THREE.MeshBasicMaterial({ color: both ? hdr(0xe0a64e, 1.05) : edge ? new THREE.Color(0x2c2a24) : new THREE.Color(0x6d6450), toneMapped: !both, transparent: true, opacity: both ? 0.9 : edge ? 0.35 : 0.7 });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, guide ? 0.085 : 0.06, 6), mat); scene.add(mesh); trails.push({ mesh, guide, a, b });
  });

  // ---------- fog of war: drifting layers, cut away only where there is evidence ----------
  const MASK = document.createElement('canvas'); MASK.width = MASK.height = 512; const mg = MASK.getContext('2d')!;
  const maskTex = new THREE.CanvasTexture(MASK); maskTex.flipY = false;
  const MIN = new THREE.Vector2(-60, -50), SIZE = new THREE.Vector2(120, 100);
  let extraReveal: { x: number; z: number; R: number } | null = null;
  const REVEAL: Record<PlaceState, number> = { demo: 7.5, prac: 6.8, cur: 6, seen: 5.2, edge: 2.4 };
  function paintMask(k: number) {
    mg.globalCompositeOperation = 'source-over'; mg.fillStyle = '#000'; mg.fillRect(0, 0, 512, 512); mg.globalCompositeOperation = 'lighter';
    const blob = (x: number, z: number, R: number, a: number) => { const px = ((x - MIN.x) / SIZE.x) * 512, py = ((z - MIN.y) / SIZE.y) * 512, r = (R / SIZE.x) * 512 * k; if (r <= 0.5) return; const g = mg.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.5, `rgba(255,255,255,${a * 0.85})`); g.addColorStop(1, 'rgba(255,255,255,0)'); mg.fillStyle = g; mg.fillRect(px - r, py - r, r * 2, r * 2); };
    blob(-15, 14, 12, 0.6); blob(-22, 17, 9, 0.5); blob(-6, 9, 8, 0.45);
    NODES.forEach(n => blob(n.x, n.z, REVEAL[n.state], n.state === 'edge' ? 0.45 : 1));
    LINKS.forEach(([a, b]) => { const A = byId[a]!, B = byId[b]!; if (A.state === 'edge' || B.state === 'edge') return; for (let t = 0; t <= 1; t += 0.1) blob(lerp(A.x, B.x, t), lerp(A.z, B.z, t), 3.4, 0.9); });
    if (extraReveal) blob(extraReveal.x, extraReveal.z, extraReveal.R, 1);
    maskTex.needsUpdate = true;
  }
  const fogLayers: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  ([[1.3, 0.55, 0], [2.6, 0.6, 1], [4.4, 0.78, 2]] as [number, number, number][]).forEach(([y, op, li]) => {
    const geo = new THREE.PlaneGeometry(SIZE.x, SIZE.y); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uMask: { value: maskTex }, uMin: { value: MIN }, uSize: { value: SIZE }, uLayer: { value: li }, uOpacity: { value: op }, uReveal: { value: 0 } },
      vertexShader: 'varying vec2 vXZ; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vXZ = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec2 vXZ; uniform float uTime, uLayer, uOpacity, uReveal; uniform sampler2D uMask; uniform vec2 uMin, uSize;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y); }
        float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++){ a += w * noise(p); p = p * 2.03 + 1.7; w *= 0.5; } return a; }
        void main(){
          vec2 uv = (vXZ - uMin) / uSize; float reveal = texture2D(uMask, uv).r * uReveal;
          vec2 q = vXZ * (0.05 + uLayer * 0.012) + vec2(uTime * (0.012 + uLayer * 0.007), uTime * 0.005 * (1.0 + uLayer));
          vec2 w = vec2(fbm(q * 1.4 + uLayer * 3.1), fbm(q * 1.2 - 2.0));
          float n = fbm(q + 1.6 * w);
          float dens = smoothstep(0.32 + uLayer * 0.04, 0.78, n);
          float crown = smoothstep(0.55, 0.9, n) * (uLayer / 2.0);
          vec3 deep = vec3(0.022, 0.036, 0.04), lit = vec3(0.11, 0.15, 0.165);
          vec3 col = mix(deep, lit, dens * 0.55 + crown * 0.6);
          float tg = smoothstep(26.0, 4.0, distance(vXZ, vec2(0.0, -20.2)));
          col += vec3(0.30, 0.20, 0.07) * tg * (0.35 + 0.65 * dens);
          float clearAway = 1.0 - smoothstep(0.12, 0.9, reveal);
          float a = uOpacity * mix(0.25, 1.0, dens) * clearAway;
          float far = smoothstep(0.5, 0.3, abs(uv.x - 0.5)) * smoothstep(0.5, 0.3, abs(uv.y - 0.5));
          gl_FragColor = vec4(col, a * far);
        }` });
    const m = new THREE.Mesh(geo, mat); m.position.y = y; m.renderOrder = 2 + li; scene.add(m); fogLayers.push(m);
  });

  // ---------- particles: embers from lanterns, leaves from the tree, fireflies ----------
  const P_N = 520, pPos = new Float32Array(P_N * 3), pCol = new Float32Array(P_N * 3), pData: { kind: 'ember' | 'leaf' | 'fly'; ox: number; oz: number; oy: number; ph: number; sp: number; sw: number }[] = [];
  { const r = rng32(5), litMarks = markers.filter(m => m.orb);
    for (let i = 0; i < P_N; i++) {
      const kind = i < 160 ? 'ember' : i < 420 ? 'leaf' : 'fly';
      if (kind === 'ember') { const m = litMarks[i % litMarks.length]; if (m) pData.push({ kind, ox: m.n.x, oz: m.n.z, oy: m.base + 2, ph: r(), sp: 0.12 + r() * 0.2, sw: r() * 9 }); else pData.push({ kind: 'fly', ox: -26 + r() * 30, oz: -2 + r() * 26, oy: 0, ph: r(), sp: 0.3 + r() * 0.6, sw: r() * 9 }); }
      else if (kind === 'leaf') pData.push({ kind, ox: tBase.x + (r() - 0.5) * 30, oz: tBase.z + (r() - 0.5) * 26, oy: tBase.y + 8 + r() * 14, ph: r(), sp: 0.03 + r() * 0.05, sw: r() * 9 });
      else { const ox = -26 + r() * 30, oz = -2 + r() * 26; pData.push({ kind, ox, oz, oy: height(ox, oz), ph: r(), sp: 0.3 + r() * 0.6, sw: r() * 9 }); }
    } }
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  scene.add(new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.3, map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
  function updateParticles(t: number) {
    for (let i = 0; i < P_N; i++) {
      const d = pData[i]!; let x: number, y: number, z: number, c: number;
      if (d.kind === 'ember') { const life = (t * d.sp + d.ph) % 1; x = d.ox + Math.sin(t * 1.3 + d.sw) * 0.35 * life; z = d.oz + Math.cos(t * 1.1 + d.sw) * 0.35 * life; y = d.oy + life * 4.5; c = 1.8 * Math.sin(life * Math.PI); pCol[i * 3] = c; pCol[i * 3 + 1] = c * 0.72; pCol[i * 3 + 2] = c * 0.32; }
      else if (d.kind === 'leaf') { const life = (t * d.sp + d.ph) % 1; x = d.ox + Math.sin(t * 0.6 + d.sw) * 1.4 + life * 3; z = d.oz + Math.cos(t * 0.5 + d.sw) * 1.2; y = d.oy - life * 22; c = 1.4 * Math.min(1, Math.sin(life * Math.PI) * 2); pCol[i * 3] = c; pCol[i * 3 + 1] = c * 0.78; pCol[i * 3 + 2] = c * 0.38; }
      else { x = d.ox + Math.sin(t * d.sp + d.sw) * 1.6; z = d.oz + Math.cos(t * d.sp * 0.8 + d.sw) * 1.4; y = d.oy + 0.8 + Math.sin(t * d.sp * 1.7 + d.sw) * 0.5; c = 0.9 * (0.4 + 0.6 * Math.max(0, Math.sin(t * 2.3 + d.sw * 3))); pCol[i * 3] = c; pCol[i * 3 + 1] = c * 0.85; pCol[i * 3 + 2] = c * 0.45; }
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    }
    pGeo.attributes.position!.needsUpdate = true; pGeo.attributes.color!.needsUpdate = true;
  }

  // ---------- post: bloom, grade, grain ----------
  const composer = new EffectComposer(renderer); composer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6)); composer.setSize(innerWidth, innerHeight);
  const renderPass = new RenderPass(scene, camera); composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.78, 0.7, 0.9); composer.addPass(bloom);
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        c.rgb *= mix(vec3(0.84, 1.02, 1.05), vec3(1.07, 1.0, 0.88), smoothstep(0.03, 0.5, l));
        vec2 d = vUv - 0.5; d.x *= uRes.x / uRes.y; c.rgb *= mix(0.38, 1.0, smoothstep(0.98, 0.28, length(d)));
        c.rgb += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.03; gl_FragColor = c; }` });
  const outputPass = new OutputPass();
  composer.addPass(grade); composer.addPass(outputPass);
  const gradeU = grade.uniforms as { uTime: { value: number }; uRes: { value: THREE.Vector2 } };

  // ---------- labels ----------
  const labels: Label[] = [];
  const here = (n: WorldNode) => `${(n.mis.split(' · ')[0] ?? 'This lesson').replace(/ of \d+$/, '')} · you are here`;
  NODES.forEach(n => {
    const b = document.createElement('button'); b.className = `pl ${n.state}`; b.type = 'button'; b.dataset.id = n.id;
    b.textContent = n.label; if (n.state === 'cur') { const s = document.createElement('small'); s.textContent = here(n); b.appendChild(s); }
    b.setAttribute('aria-label', `${n.label}, ${STATE_TXT[n.state]}`);
    b.addEventListener('click', () => select(n.id)); labelsEl.appendChild(b);
    labels.push({ el: b, world: new THREE.Vector3(n.x, n.m.base + (n.m.orb ? 2.9 : n.state === 'seen' ? 1.25 : 0.8), n.z), node: n });
  });
  REGIONS.forEach(R => { const d = document.createElement('div'); d.className = `rg ${R.cls || ''}`; d.textContent = R.name; const s = document.createElement('small'); s.textContent = R.sub; d.appendChild(s); labelsEl.appendChild(d); labels.push({ el: d, world: new THREE.Vector3(R.at.x, R.y, R.at.z), region: true }); });
  const V = new THREE.Vector3(), PRI: Record<PlaceState, number> = { cur: 0, demo: 1, prac: 2, seen: 3, edge: 4 };
  function placeLabels(alpha: number) {
    const w = innerWidth, h = innerHeight, placed: [number, number, number, number][] = [];
    const rank = (L: Label) => L.region || !L.node ? -20 : PRI[L.node.state] - (L.node.id === selected ? 9 : 0);
    const order = labels.slice().sort((a, b) => rank(a) - rank(b));
    for (const L of order) {
      V.copy(L.world).project(camera); const x = (V.x * 0.5 + 0.5) * w; let y = (-V.y * 0.5 + 0.5) * h; const dist = camera.position.distanceTo(L.world);
      const s = Math.max(0.86, Math.min(1.2, 62 / dist)), vis = V.z < 1 && x > -200 && x < w + 200 && y > -100 && y < h + 100;
      L.w = L.w || L.el.offsetWidth; L.h = L.h || L.el.offsetHeight;
      let dim = 1;
      let xx = x;
      if (L.region && vis) placed.push([x - L.w * s / 2 - 6, y - L.h * s - 4, x + L.w * s / 2 + 6, y + 4]);
      if (!L.region && vis) {
        const bw = L.w * s, bh = L.h * s, hit = (cx: number, yy: number) => placed.some(r => cx - bw / 2 < r[2] && cx + bw / 2 > r[0] && yy - bh < r[3] && yy > r[1]);
        const tries: [number, number][] = [[0, 0], [0, bh * 0.95], [0, -bh * 0.95], [bw * 0.55, 0], [-bw * 0.55, 0], [0, bh * 1.9], [bw * 0.55, bh * 0.95], [-bw * 0.55, bh * 0.95]]; let ok = false;
        for (const [dx, dy] of tries) if (!hit(x + dx, y + dy)) { xx = x + dx; y += dy; ok = true; break; }
        if (!ok) dim = 0.3;
        placed.push([xx - bw / 2 - 4, y - bh - 2, xx + bw / 2 + 4, y + 2]);
      }
      L.el.style.transform = `translate(${xx.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%) scale(${s.toFixed(3)})`;
      L.el.style.opacity = vis ? (alpha * dim * (L.region ? 1 : Math.min(1, 1.4 - dist / 140))).toFixed(3) : '0';
    }
  }

  // ---------- selection and camera flights ----------
  let selected: string | null = null, flight: Flight | null = null, userActive = 0;
  function select(id: string, fly = true) {
    const n = byId[id]; if (!n) return;
    selected = id; emit.select(id);
    labels.forEach(L => L.node && L.el.classList.toggle('sel', L.node.id === id));
    if (fly) { const tgt = new THREE.Vector3(n.x, n.m.base + 0.8, n.z), off = camera.position.clone().sub(controls.target).setLength(24); off.y = Math.max(off.y, 13); flight = { t: 0, d: 1.5, p0: camera.position.clone(), p1: tgt.clone().add(off), t0: controls.target.clone(), t1: tgt }; }
  }
  function deselect() { if (!selected) return; selected = null; emit.select(null); labels.forEach(L => L.node && L.el.classList.remove('sel')); flight = { t: 0, d: 1.6, p0: camera.position.clone(), p1: HOME_CAM.clone(), t0: controls.target.clone(), t1: HOME_TARGET.clone() }; }
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down: [number, number] | null = null;
  const onPointerDown = (e: PointerEvent) => { down = [e.clientX, e.clientY]; userActive = performance.now(); };
  const onPointerUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; ptr.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(markers.map(m => m.hit))[0]; if (hit) select(hit.object.userData.id as string);
  };
  const onControlsStart = () => { flight = null; userActive = performance.now(); };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  controls.addEventListener('start', onControlsStart);

  // ---------- the moment a lantern is lit ----------
  let kindle: { id: string; t: number; banner?: boolean } | null = null;
  function lightLantern(id: string, at: number) {
    const n = byId[id]; if (kindle || !n || n.state !== 'cur') return false;
    select(id); kindle = { id, t: at }; return true;
  }
  function stepKindle(dt: number) {
    if (!kindle) return; kindle.t += dt; const k = kindle.t, n = byId[kindle.id]!, m = n.m; if (k < 0) return;
    const a = easeOut(k / 1.6);
    if (m.orb && m.halo && m.light && m.beam) {
      m.orb.material.color.copy(hdr(0xf6b04e, lerp(1.1, 2.6, a))); (m.halo.material as THREE.SpriteMaterial).color.copy(hdr(0xf6b04e, lerp(0.35, 1.1, a))); m.light.intensity = lerp(6, 22, a) * (1 + 1.5 * Math.max(0, 1 - k / 0.5));
      m.beam.scale.y = 1 + Math.sin(Math.min(1, k / 1.2) * Math.PI) * 0.6; m.beam.material.uniforms.uK!.value = lerp(0.55, 1.4, Math.sin(Math.min(1, k / 2) * Math.PI));
    }
    extraReveal = { x: n.x, z: n.z, R: lerp(6, 9.5, easeOut(k / 2.2)) }; paintMask(1);
    if (k > 0.05 && !kindle.banner) { kindle.banner = true; emit.kindle('lit', n.id); }
    if (k > 2.4) { n.state = 'prac'; const L = labels.find(L => L.node && L.node.id === n.id); if (L) { L.el.className = selected === n.id ? 'pl prac sel' : 'pl prac'; L.el.textContent = n.label; const s = document.createElement('small'); s.textContent = 'Lantern lit'; L.el.appendChild(s); L.w = 0; L.h = 0; } kindle = null; emit.kindle('settled', n.id); }
  }

  // ---------- loop ----------
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); composer.setSize(w, h); bloom.setSize(w, h); gradeU.uRes.value.set(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  paintMask(1);
  const clock = new THREE.Clock(); let T = 0, raf = 0, stillFrames = 0;
  const introDur = STILL || REDUCE ? 0 : 4.2;
  const START = new THREE.Vector3(0, 150, 120);
  if (!introDur) { camera.position.copy(HOME_CAM); controls.update(); }
  if (STILL) T = 3;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta()); T += dt;
    const ip = introDur ? easeInOut(T / introDur) : 1;
    if (introDur && T <= introDur + 0.05) { camera.position.lerpVectors(START, HOME_CAM, ip); controls.target.copy(HOME_TARGET); }
    else if (flight) { flight.t += dt; const f = easeInOut(flight.t / flight.d); camera.position.lerpVectors(flight.p0, flight.p1, f); controls.target.lerpVectors(flight.t0, flight.t1, f); if (flight.t >= flight.d) flight = null; }
    else if (!STILL && !REDUCE && performance.now() - userActive > 9000 && !selected) { controls.autoRotate = true; controls.autoRotateSpeed = 0.18 * Math.sin(T / 14); } else controls.autoRotate = false;
    controls.update();
    const reveal = introDur ? easeOut((T - 1.0) / 2.4) : 1, ignite = introDur ? (T - 1.4) : 99;
    fogLayers.forEach(f => { f.material.uniforms.uTime!.value = T + 40; f.material.uniforms.uReveal!.value = reveal; });
    markers.forEach((m, i) => {
      const on = introDur ? easeOut((ignite - i * 0.12) / 0.8) : 1;
      if (m.light && !(kindle && m.n.id === kindle.id)) m.light.intensity = m.baseIntensity * on * (0.9 + 0.1 * Math.sin(T * 7 + i) * Math.sin(T * 2.3 + i));
      if (m.orb) m.orb.scale.setScalar(Math.max(0.001, on));
      if (m.halo) m.halo.scale.setScalar(Math.max(0.001, 2.6 * on * (0.95 + 0.05 * Math.sin(T * 5 + i))));
      if (m.beam) { m.beam.material.uniforms.uTime!.value = T; if (!kindle) m.beam.scale.y = Math.max(0.001, on); }
      if (m.pulse) { const p = (T * 0.55) % 1; m.pulse.scale.setScalar(1 + p * 2.2); m.pulse.material.opacity = (1 - p) * 0.9 * on; }
    });
    trails.forEach(tr => { if (tr.guide) (tr.mesh.material as THREE.ShaderMaterial).uniforms.uTime!.value = T; });
    treeHalo.material.opacity = 0.6 + 0.12 * Math.sin(T / 2.6); treeLight.intensity = 700 * (0.9 + 0.1 * Math.sin(T / 2.6));
    updateParticles(T); stepKindle(dt);
    gradeU.uTime.value = T;
    composer.render();
    placeLabels(introDur ? easeOut((T - 2.6) / 1.2) : 1);
    if (!STILL || ++stillFrames < 4) raf = requestAnimationFrame(frame);
  }

  /** Free every geometry, material and texture in the scene graph. */
  function disposeScene() {
    const textures = new Set<THREE.Texture>([glowTex, maskTex]);
    scene.traverse(obj => {
      const o = obj as THREE.Mesh;
      if (o.geometry) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const mat of mats) {
        for (const v of Object.values(mat as unknown as Record<string, unknown>)) if (v instanceof THREE.Texture) textures.add(v);
        mat.dispose();
      }
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    textures.forEach(t => t.dispose());
  }

  let alive = true;
  return {
    start() { if (!alive) return; cancelAnimationFrame(raf); clock.getDelta(); raf = requestAnimationFrame(frame); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    resize() { if (alive) resize(); },
    select(id, fly) { if (alive) select(id, fly); },
    deselect() { if (alive) deselect(); },
    lightLantern(id, at) { return alive && lightLantern(id, at); },
    dispose() {
      if (!alive) return; alive = false;
      cancelAnimationFrame(raf); raf = 0;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      labels.forEach(L => L.el.remove()); labels.length = 0;
      disposeScene();
      bloom.dispose(); grade.dispose(); outputPass.dispose(); renderPass.dispose(); composer.dispose();
      renderer.renderLists.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
