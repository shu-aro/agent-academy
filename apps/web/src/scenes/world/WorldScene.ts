// Veilwood in 3D: his wizard walks Rootfall Glade in third person, lantern to lantern along the footpath. Lanterns he
// has lit glow; the one he's on waits for him; golden mist closes the path beyond it until that lesson is done. Resting
// at a lantern opens its lesson. The Great Tree glows on the horizon, and every frame is finished like a painting.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { PATH_LEN, SPAWN, TREE, pathAt, pathInfo, rng } from "./ground";
import { Ground } from "./terrain";
import { TREE_DIR, makeCloudSea, makeGlowTexture, makeGreatTree, makeSky } from "./sky";
import { SCATTER, TREES, type Kind, type Model, type Placed, forestSpots, makeGrass, plant, toModel, wind } from "./vegetation";
import { GodRaysShader, GradeShader, kuwaharaShader } from "./painterly";

export type LanternState = "done" | "cur" | "locked";
export interface WorldLantern {
  id: string;
  num: number | null;
  label: string;
  state: LanternState;
}
export interface WorldSpec {
  /** The trail's lanterns in order; a side quest (num null) sits beside the lantern before it. */
  lanterns: WorldLantern[];
  /** The lantern he last rested at, to start beside; otherwise the current one. */
  start: string | null;
}
export interface WorldOpts {
  still: boolean;
  reducedMotion: boolean;
  /** For previews: start with the camera turned toward the Great Tree. */
  faceTree?: boolean;
  /** For tuning: draw without the rays, bloom and painterly passes. */
  raw?: boolean;
}

interface Lamp {
  spec: WorldLantern;
  x: number;
  z: number;
  y: number;
  s: number;
  glass: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  halo: THREE.Sprite;
}

const WALK = 3.4, RUN = 7.5, TURN = 10;
const MAGE_HEIGHT = 1.95;

export class WorldScene {
  /** A lantern he's close enough to rest at, or null when he walks away. */
  onNear: ((id: string | null) => void) | null = null;
  /** He sat down at a lantern. */
  onRest: ((id: string) => void) | null = null;
  /** He tried to walk into the mist. */
  onBlocked: ((message: string) => void) | null = null;
  /** Everything has loaded and the first frame is drawn. */
  onReady: (() => void) | null = null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.3, 6000);
  private readonly composer: EffectComposer;
  private readonly rays: ShaderPass;
  private readonly kuwahara: ShaderPass;
  private readonly grade: ShaderPass;
  private readonly bloom: UnrealBloomPass;
  private readonly clock = new THREE.Clock();
  private readonly ground = new Ground();
  private readonly glowTex = makeGlowTexture();
  private readonly sun: THREE.DirectionalLight;
  private readonly lampLights: THREE.PointLight[] = [];
  private readonly lamps: Lamp[] = [];
  private readonly grassCenter: THREE.Vector2;
  private readonly cloudSea: THREE.Group;
  private readonly sky: THREE.Mesh;
  private mist: THREE.Group | null = null;
  private readonly motes: THREE.Points;
  private blockS = Infinity;
  private blockMessage = "";
  private circles = new Map<string, Placed[]>();
  private raf = 0;
  private time = 0;
  private alive = true;
  private ready = false;
  private intro = 0;

  // the wizard
  private mage: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<string, THREE.AnimationAction> = {};
  private current = "";
  private readonly pos = new THREE.Vector3();
  private heading = Math.PI;
  private sitting: string | null = null;
  private near: string | null = null;
  private staffTip: THREE.Object3D | null = null;
  private readonly staffLight: THREE.PointLight;

  // the camera
  private yaw = 0;
  private pitch = 0.2;
  private dist = 5.8;
  private readonly keys = new Set<string>();
  private drag: { x: number; y: number } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly spec: WorldSpec, private readonly opts: WorldOpts) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: opts.still });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // golden hour, lit from the Great Tree: warm haze with distance
    this.scene.fog = new THREE.FogExp2(0xc4b58a, 0.0012);
    this.sky = makeSky();
    this.scene.add(this.sky);
    this.cloudSea = makeCloudSea();
    this.scene.add(this.cloudSea);
    this.scene.add(makeGreatTree(this.glowTex));
    this.scene.add(new THREE.HemisphereLight(0xfff0d0, 0x45652e, 1.05));
    this.sun = new THREE.DirectionalLight(0xffdca8, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    const fill = new THREE.DirectionalLight(0xc8d8ff, 0.35);
    fill.position.set(-60, 80, 160);
    this.scene.add(fill);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffc06a, 0, 18, 1.6);
      this.lampLights.push(l);
      this.scene.add(l);
    }
    this.staffLight = new THREE.PointLight(0xffe2a0, 4, 9, 1.8);
    this.scene.add(this.staffLight);

    this.scene.add(this.ground.mesh());
    this.motes = this.makeMotes();
    this.scene.add(this.motes);
    const grass = makeGrass(this.ground, this.ground.texture(), this.scene.fog as THREE.FogExp2);
    this.grassCenter = grass.center;
    this.scene.add(grass.mesh);
    this.placeLanterns();

    // post: the tree's rays, bloom, the painterly filter, the grade, then tone mapping
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(1);
    this.composer.setSize(innerWidth, innerHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.rays = new ShaderPass(GodRaysShader);
    this.composer.addPass(this.rays);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.7, 1.35);
    this.composer.addPass(this.bloom);
    this.kuwahara = new ShaderPass(kuwaharaShader(3));
    (this.kuwahara.uniforms.uRes!.value as THREE.Vector2).set(innerWidth, innerHeight);
    this.composer.addPass(this.kuwahara);
    this.grade = new ShaderPass(GradeShader);
    (this.grade.uniforms.uRes!.value as THREE.Vector2).set(innerWidth, innerHeight);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());

    canvas.addEventListener("pointerdown", this.onDown);
    addEventListener("pointermove", this.onMove);
    addEventListener("pointerup", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    addEventListener("keydown", this.onKeyDown);
    addEventListener("keyup", this.onKeyUp);
    addEventListener("blur", this.onBlur);

    void this.load();
  }

  start(): void {
    if (!this.alive) return;
    cancelAnimationFrame(this.raf);
    this.clock.getDelta();
    this.raf = requestAnimationFrame(this.frame);
  }

  resize(): void {
    if (!this.alive) return;
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setSize(innerWidth, innerHeight);
    this.bloom.setSize(innerWidth, innerHeight);
    (this.kuwahara.uniforms.uRes!.value as THREE.Vector2).set(innerWidth, innerHeight);
    (this.grade.uniforms.uRes!.value as THREE.Vector2).set(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Rest at the lantern he's next to: he sits, and the page opens the lesson card. */
  rest(): void {
    if (!this.near || this.sitting) return;
    const lamp = this.lamps.find((l) => l.spec.id === this.near);
    if (!lamp || lamp.spec.state === "locked") return;
    this.sitting = lamp.spec.id;
    this.heading = Math.atan2(lamp.x - this.pos.x, lamp.z - this.pos.z);
    this.play("Sit_Floor_Down", false);
    try {
      localStorage.setItem("academy-world-rest", lamp.spec.id);
    } catch {
      // He simply starts at the current lantern next time.
    }
    this.onRest?.(lamp.spec.id);
  }

  /** Stand up from a lantern and walk on. */
  standUp(): void {
    if (!this.sitting) return;
    this.sitting = null;
    this.play("Sit_Floor_StandUp", false);
  }

  dispose(): void {
    if (!this.alive) return;
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    removeEventListener("pointermove", this.onMove);
    removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
    removeEventListener("keydown", this.onKeyDown);
    removeEventListener("keyup", this.onKeyUp);
    removeEventListener("blur", this.onBlur);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      mats.forEach((mat) => mat.dispose());
    });
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ---------- building the world ----------

  private async load(): Promise<void> {
    const loader = new GLTFLoader();
    const kinds: [string, Kind][] = [...Object.entries(TREES), ...Object.entries(SCATTER)];
    const [mage, ...models] = await Promise.all([
      loader.loadAsync("world/mage.glb"),
      ...kinds.map(([, k]) => loader.loadAsync(`world/nature/${k.file}.glb`)),
    ]);
    if (!this.alive || !mage) return;
    const byName = new Map<string, Model>();
    kinds.forEach(([name], i) => byName.set(name, toModel(models[i]!)));
    this.growForest(byName);
    this.addMage(mage.scene, mage.animations);
    this.ready = true;
  }

  private growForest(models: Map<string, Model>): void {
    const keepClear = [
      { x: -108, z: 182, r: 30 },
      ...this.lamps.map((l) => ({ x: l.x, z: l.z, r: 9 })),
    ];
    const spots = forestSpots(this.ground, keepClear, 5, 2600, Object.keys(TREES));
    const add = (name: string, list: { x: number; z: number; y: number; s: number; rot: number }[], kind: Kind, shadow: boolean) => {
      const model = models.get(name);
      if (!model || !list.length) return;
      const { meshes, circles } = plant(model, kind, list, shadow);
      meshes.forEach((m) => this.scene.add(m));
      for (const c of circles) {
        const key = `${Math.floor(c.x / 8)},${Math.floor(c.z / 8)}`;
        const cell = this.circles.get(key) ?? [];
        cell.push(c);
        this.circles.set(key, cell);
      }
    };
    for (const [name, list] of Object.entries(spots)) add(name, list, TREES[name]!, true);
    // bushes, rocks, stumps, logs, plants and flowers: along the path's edges, in the glade, under the trees
    const r = rng(23);
    const lists: Record<string, { x: number; z: number; y: number; s: number; rot: number }[]> = {};
    Object.keys(SCATTER).forEach((k) => (lists[k] = []));
    for (let i = 0; i < 9000; i++) {
      const x = -260 + r() * 520, z = -280 + r() * 520;
      const gi = Math.round((x - this.ground.x0) / this.ground.step), gj = Math.round((z - this.ground.z0) / this.ground.step);
      const k = gj * this.ground.nx + gi, e = this.ground.edge[k], pd = this.ground.pd[k];
      if (e === undefined || pd === undefined || e > 0.9 || pd < 2.6) continue;
      const nearPath = pd < 9, roll = r();
      let name: string;
      if (nearPath) name = roll < 0.45 ? "Flowers" : roll < 0.65 ? "Plant_1" : roll < 0.8 ? "Plant_2" : roll < 0.9 ? "Bush_1" : "Rock_Moss_2";
      else if (r() < 0.55) continue;
      else name = roll < 0.22 ? "Bush_1" : roll < 0.36 ? "Bush_2" : roll < 0.45 ? "BushBerries_1" : roll < 0.58 ? "Rock_Moss_1" : roll < 0.66 ? "Rock_1" : roll < 0.74 ? "TreeStump_Moss" : roll < 0.8 ? "WoodLog_Moss" : roll < 0.9 ? "Flowers" : "Plant_1";
      const kind = SCATTER[name]!;
      lists[name]!.push({ x, z, y: this.ground.y(x, z), s: kind.h[0] + r() * (kind.h[1] - kind.h[0]), rot: r() * Math.PI * 2 });
    }
    for (const [name, list] of Object.entries(lists)) add(name, list, SCATTER[name]!, name.startsWith("Rock") || name.startsWith("Bush"));
  }

  private placeLanterns(): void {
    const total = PATH_LEN[PATH_LEN.length - 1]!;
    const main = this.spec.lanterns.filter((l) => l.num !== null);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb4ad9c, roughness: 0.95 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a251d, roughness: 0.6, metalness: 0.4 });
    this.spec.lanterns.forEach((spec) => {
      const i = main.indexOf(spec);
      let s: number, side = i % 2 ? -1 : 1, x: number, z: number;
      if (i >= 0) {
        s = 22 + (i * (total - 50)) / Math.max(1, main.length - 1);
        const p = pathAt(s);
        x = p.x - p.dz * 2.8 * side;
        z = p.z + p.dx * 2.8 * side;
      } else {
        // a side quest sits in a clearing off the path, beside the lantern before it
        const prev = this.lamps[this.lamps.length - 1];
        s = prev ? prev.s + 6 : 30;
        const p = pathAt(s);
        x = p.x + p.dz * 16;
        z = p.z - p.dx * 16;
      }
      const y = this.ground.y(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.45, 8), stoneMat);
      plinth.position.y = 0.22;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.3, 8), ironMat);
      post.position.y = 1.5;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.05), ironMat);
      arm.position.set(0.28, 2.55, 0);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.42, 6, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a251d, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }));
      cage.position.set(0.55, 2.25, 0);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.24, 6), ironMat);
      cap.position.set(0.55, 2.58, 0);
      const lit = spec.state === "done", cur = spec.state === "cur";
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(lit ? 0xffe0a0 : cur ? 0xffc070 : 0x403a30).multiplyScalar(lit ? 6 : cur ? 2.4 : 1) }));
      glass.position.set(0.55, 2.25, 0);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: new THREE.Color(0xffc878).multiplyScalar(lit ? 1.6 : cur ? 0.8 : 0), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      halo.position.copy(glass.position);
      halo.scale.setScalar(lit ? 3.2 : 2.2);
      [plinth, post, arm, cap].forEach((m) => {
        m.castShadow = true;
        m.receiveShadow = true;
      });
      g.add(plinth, post, arm, cage, cap, glass, halo);
      g.rotation.y = Math.atan2(-pathAt(s).dz, pathAt(s).dx) + (side > 0 ? Math.PI : 0);
      this.scene.add(g);
      this.lamps.push({ spec, x, z, y, s, glass, halo });
    });
    // golden mist closes the path just past the lantern he's on
    const cur = this.lamps.find((l) => l.spec.state === "cur");
    const next = cur ? this.lamps.find((l) => l.spec.num !== null && l.s > cur.s) : undefined;
    if (cur && next) {
      this.blockS = cur.s + Math.min(14, (next.s - cur.s) * 0.45);
      this.blockMessage = `The mist is too thick past here. Finish lesson ${cur.spec.num} to clear the way.`;
      this.mist = this.makeMist(this.blockS);
      this.scene.add(this.mist);
    }
  }

  /** Golden motes drifting in the air around him, wrapping as he walks so the air is never empty. */
  private makeMotes(): THREE.Points {
    const N = 420, R = 26, pos = new Float32Array(N * 3), seed = new Float32Array(N), r = rng(77);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (r() - 0.5) * R * 2;
      pos[i * 3 + 1] = r() * 9;
      pos[i * 3 + 2] = (r() - 0.5) * R * 2;
      seed[i] = r();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uCenter: { value: new THREE.Vector3() }, uTime: { value: 0 }, uR: { value: R }, uTex: { value: this.glowTex } },
      vertexShader: `attribute float aSeed; uniform vec3 uCenter; uniform float uTime, uR; varying float vA;
        void main(){
          vec3 p = position;
          p.x += sin(uTime * 0.3 + aSeed * 40.0) * 1.5 + uTime * 0.25;
          p.z += cos(uTime * 0.23 + aSeed * 23.0) * 1.5;
          p.y += sin(uTime * 0.5 + aSeed * 13.0) * 0.6 + fract(uTime * 0.02 + aSeed) * 2.0;
          vec2 o = mod(p.xz - uCenter.xz + uR, 2.0 * uR) - uR;
          vec3 w = vec3(uCenter.x + o.x, uCenter.y + p.y, uCenter.z + o.y);
          vA = (0.4 + 0.6 * sin(uTime * (1.0 + aSeed) + aSeed * 30.0)) * (1.0 - smoothstep(uR * 0.6, uR, length(o)));
          vec4 mv = modelViewMatrix * vec4(w, 1.0);
          gl_PointSize = (0.16 + aSeed * 0.14) * 900.0 / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D uTex; varying float vA;
        void main(){ float a = texture2D(uTex, gl_PointCoord).a * max(vA, 0.0); gl_FragColor = vec4(vec3(1.6, 1.25, 0.65) * a, a); }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  private makeMist(s: number): THREE.Group {
    const p = pathAt(s), group = new THREE.Group();
    group.position.set(p.x, this.ground.y(p.x, p.z) - 1, p.z);
    group.rotation.y = Math.atan2(p.dx, p.dz);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uTime: wind, uSeed: { value: i * 3.7 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `varying vec2 vUv; uniform float uTime, uSeed;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
          float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++){ a += w * noise(p); p = p * 2.03 + 1.7; w *= 0.5; } return a; }
          void main(){
            vec2 q = vUv * vec2(6.0, 2.0) + vec2(uTime * 0.05 + uSeed, -uTime * 0.03);
            float n = fbm(q + fbm(q * 1.7 + uSeed));
            float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
            float a = smoothstep(0.45, 0.85, n) * edge * 0.32;
            gl_FragColor = vec4(mix(vec3(1.0, 0.86, 0.6), vec3(1.3, 1.0, 0.6), n), a);
          }`,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(46, 9), mat);
      plane.position.set(0, 4.6, i * 1.8 - 4.5);
      plane.renderOrder = 5;
      group.add(plane);
    }
    return group;
  }

  private addMage(root: THREE.Object3D, clips: THREE.AnimationClip[]): void {
    const box = new THREE.Box3().setFromObject(root);
    root.scale.setScalar(MAGE_HEIGHT / Math.max(0.01, box.max.y - box.min.y));
    root.traverse((o) => {
      if (/Spellbook|1H_Wand/.test(o.name)) o.visible = false;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      if (o.name === "2H_Staff") {
        const sb = new THREE.Box3().setFromObject(o);
        const tip = new THREE.Object3D();
        o.add(tip);
        o.updateWorldMatrix(true, false);
        const top = new THREE.Vector3((sb.min.x + sb.max.x) / 2, sb.max.y, (sb.min.z + sb.max.z) / 2);
        tip.position.copy(o.worldToLocal(top));
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0c0).multiplyScalar(5) }));
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: new THREE.Color(0xffd890).multiplyScalar(1.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
        glow.scale.setScalar(0.9);
        tip.add(orb, glow);
        this.staffTip = tip;
      }
    });
    this.mage = root;
    this.scene.add(root);
    this.mixer = new THREE.AnimationMixer(root);
    for (const name of ["Idle", "Walking_A", "Running_A", "Sit_Floor_Down", "Sit_Floor_Idle", "Sit_Floor_StandUp", "Spellcast_Raise", "Cheer"]) {
      const clip = clips.find((c) => c.name === name);
      if (clip) this.actions[name] = this.mixer.clipAction(clip);
    }
    this.mixer.addEventListener("finished", (e) => {
      const name = (e.action as THREE.AnimationAction).getClip().name;
      if (name === "Sit_Floor_Down") this.play("Sit_Floor_Idle");
      if (name === "Sit_Floor_StandUp" || name === "Cheer" || name === "Spellcast_Raise") this.play("Idle");
    });
    // start beside the lantern he last rested at, or the current one, or the edge of the glade
    let start: Lamp | undefined;
    try {
      const last = localStorage.getItem("academy-world-rest");
      start = this.lamps.find((l) => l.spec.id === (this.spec.start ?? last) && l.spec.state !== "locked");
    } catch {
      start = undefined;
    }
    start ??= this.lamps.find((l) => l.spec.state === "cur");
    if (start) {
      const p = pathAt(start.s - 5);
      this.pos.set(p.x, 0, p.z);
      this.heading = Math.atan2(p.dx, p.dz);
    } else {
      this.pos.set(SPAWN.x, 0, SPAWN.z);
      const p = pathAt(10);
      this.heading = Math.atan2(p.x - SPAWN.x, p.z - SPAWN.z);
    }
    this.pos.y = this.ground.y(this.pos.x, this.pos.z);
    if (this.opts.faceTree) this.heading = Math.atan2(TREE.x - this.pos.x, TREE.z - this.pos.z);
    this.yaw = this.heading + Math.PI;
    this.play("Idle");
  }

  private play(name: string, loop = true): void {
    const next = this.actions[name];
    if (!next || this.current === name) return;
    const prev = this.actions[this.current];
    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.play();
    if (prev) next.crossFadeFrom(prev, 0.25, false);
    this.current = name;
  }

  // ---------- each frame ----------

  private readonly frame = (): void => {
    if (!this.alive) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    wind.value = this.time;
    if (this.ready) this.intro = Math.min(1, this.intro + dt / 2.4);
    this.move(dt);
    this.mixer?.update(dt);
    this.follow(dt);
    this.lightTheWay();
    (this.sky.material as THREE.ShaderMaterial).uniforms.uTime!.value = this.time;
    this.cloudSea.children.forEach((c) => ((c as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms.uTime!.value = this.time));
    this.grassCenter.set(this.pos.x, this.pos.z);
    const mm = this.motes.material as THREE.ShaderMaterial;
    mm.uniforms.uCenter!.value.set(this.pos.x, this.pos.y, this.pos.z);
    mm.uniforms.uTime!.value = this.time;
    // the tree's rays: strongest when he faces it
    const crown = new THREE.Vector3(TREE.x, TREE.base + TREE.height * 0.62, TREE.z).project(this.camera);
    const facing = crown.z < 1 ? Math.max(0, 1 - Math.max(Math.abs(crown.x), Math.abs(crown.y)) * 0.6) : 0;
    (this.rays.uniforms.uLight!.value as THREE.Vector2).set(crown.x * 0.5 + 0.5, crown.y * 0.5 + 0.5);
    this.rays.uniforms.uStrength!.value = this.opts.raw ? 0 : 1.4 * facing;
    this.bloom.strength = this.opts.raw ? 0 : 0.45;
    this.kuwahara.uniforms.uMix!.value = this.opts.raw ? 0 : 1;
    this.grade.uniforms.uTime!.value = this.time;
    this.grade.uniforms.uFade!.value = this.opts.still ? 1 : 1 - Math.pow(1 - this.intro, 2);
    this.composer.render(dt);
    if (this.ready && this.intro > 0 && this.onReady) {
      this.onReady();
      this.onReady = null;
    }
    if (!this.opts.still || !this.ready) this.raf = requestAnimationFrame(this.frame);
  };

  /** Walk or run where the keys point, relative to the camera; trees, rocks and the mist stop him. */
  private move(dt: number): void {
    if (!this.mage) return;
    const f = (this.keys.has("w") || this.keys.has("arrowup") ? 1 : 0) - (this.keys.has("s") || this.keys.has("arrowdown") ? 1 : 0);
    const r = (this.keys.has("d") || this.keys.has("arrowright") ? 1 : 0) - (this.keys.has("a") || this.keys.has("arrowleft") ? 1 : 0);
    const moving = f !== 0 || r !== 0;
    if (moving && this.sitting) this.standUp();
    if (this.sitting || this.current === "Sit_Floor_StandUp") {
      this.mage.position.copy(this.pos);
      this.mage.rotation.y = this.heading;
      return;
    }
    if (moving) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      let dx = fx * f + rx * r, dz = fz * f + rz * r;
      const L = Math.hypot(dx, dz) || 1;
      dx /= L;
      dz /= L;
      const run = this.keys.has("shift");
      const speed = (run ? RUN : WALK) * dt;
      const target = Math.atan2(dx, dz);
      let diff = target - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += diff * Math.min(1, TURN * dt);
      this.tryStep(dx * speed, dz * speed);
      this.play(run ? "Running_A" : "Walking_A");
    } else if (this.current === "Walking_A" || this.current === "Running_A") {
      this.play("Idle");
    }
    this.pos.y = this.ground.y(this.pos.x, this.pos.z);
    this.mage.position.copy(this.pos);
    this.mage.rotation.y = this.heading;
    // is a lantern close enough to rest at?
    let near: string | null = null;
    for (const l of this.lamps) if (Math.hypot(l.x - this.pos.x, l.z - this.pos.z) < 3.6 && l.spec.state !== "locked") near = l.spec.id;
    if (near !== this.near) {
      this.near = near;
      this.onNear?.(near);
    }
  }

  private tryStep(dx: number, dz: number): void {
    const ok = (x: number, z: number) => {
      const info = pathInfo(x, z);
      if (info.d > 44) return false;
      if (info.s > this.blockS && info.d < 60) {
        this.onBlocked?.(this.blockMessage);
        return false;
      }
      const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const c of this.circles.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.35) return false;
      return true;
    };
    const x = this.pos.x + dx, z = this.pos.z + dz;
    if (ok(x, z)) this.pos.set(x, this.pos.y, z);
    else if (ok(x, this.pos.z)) this.pos.x = x;
    else if (ok(this.pos.x, z)) this.pos.z = z;
  }

  /** Third-person: the camera trails him, never dips under the ground, and swoops in at the start. */
  private follow(dt: number): void {
    // aim a little ahead of him and above his head, so the horizon (and the Great Tree) sits in frame
    const ahead = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).multiplyScalar(3.5);
    const target = this.pos.clone().add(new THREE.Vector3(0, 2.1, 0)).add(ahead);
    const d = this.dist + 3.5, cp = Math.cos(this.pitch);
    const want = target.clone().add(new THREE.Vector3(Math.sin(this.yaw) * cp * d, Math.sin(this.pitch) * d, Math.cos(this.yaw) * cp * d));
    const ground = this.ground.y(want.x, want.z) + 0.6;
    if (want.y < ground) want.y = ground;
    if (this.intro < 1 && !this.opts.reducedMotion && !this.opts.still) {
      const k = 1 - Math.pow(1 - this.intro, 3);
      const high = target.clone().add(new THREE.Vector3(Math.sin(this.yaw) * 30, 26, Math.cos(this.yaw) * 30));
      want.lerpVectors(high, want, k);
    }
    const k = this.opts.reducedMotion || !this.ready ? 1 : Math.min(1, dt * 8);
    this.camera.position.lerp(want, k);
    this.camera.lookAt(target);
    // the sun's shadow box travels with him
    this.sun.position.copy(this.pos).addScaledVector(TREE_DIR, 160);
    this.sun.target.position.copy(this.pos);
    this.sun.target.updateMatrixWorld();
  }

  /** The three lantern lights go to the nearest lit or waiting lanterns; the staff glows in his hand. */
  private lightTheWay(): void {
    const lit = this.lamps
      .filter((l) => l.spec.state !== "locked")
      .map((l) => ({ l, d: Math.hypot(l.x - this.pos.x, l.z - this.pos.z) }))
      .sort((a, b) => a.d - b.d);
    this.lampLights.forEach((light, i) => {
      const hit = lit[i];
      if (!hit || hit.d > 80) {
        light.intensity = 0;
        return;
      }
      const flick = 0.9 + 0.1 * Math.sin(this.time * 9 + i * 2) * Math.sin(this.time * 3.3 + i);
      light.position.set(hit.l.x, hit.l.y + 2.3, hit.l.z);
      light.intensity = (hit.l.spec.state === "done" ? 26 : 12) * flick;
    });
    const pulse = 0.75 + 0.25 * Math.sin(this.time * 2.2);
    for (const l of this.lamps) if (l.spec.state === "cur") (l.halo.material as THREE.SpriteMaterial).opacity = pulse;
    if (this.staffTip) {
      this.staffTip.getWorldPosition(this.staffLight.position);
      this.staffLight.intensity = 3.5 + Math.sin(this.time * 5) * 0.4;
    }
  }

  // ---------- input ----------

  private readonly onDown = (e: PointerEvent): void => {
    this.drag = { x: e.clientX, y: e.clientY };
  };
  private readonly onMove = (e: PointerEvent): void => {
    if (!this.drag) return;
    this.yaw -= (e.clientX - this.drag.x) * 0.006;
    this.pitch = Math.max(-0.05, Math.min(1.1, this.pitch + (e.clientY - this.drag.y) * 0.004));
    this.drag = { x: e.clientX, y: e.clientY };
  };
  private readonly onUp = (): void => {
    this.drag = null;
  };
  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.dist = Math.max(3.2, Math.min(16, this.dist * Math.exp(e.deltaY * 0.001)));
  };
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|BUTTON)$/.test(e.target.tagName) && e.key === "Enter") return;
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) {
      e.preventDefault();
      this.keys.add(k);
    }
    if (k === "e") this.rest();
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };
  private readonly onBlur = (): void => {
    this.keys.clear();
  };
}
