import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { ChartData, Node } from "../../types/chart";

const rng32 = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const smooth = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

const easeInOut = (t: number) => {
  const tt = Math.min(1, Math.max(0, t));
  return tt < 0.5 ? 4 * tt * tt * tt : 1 - Math.pow(-2 * tt + 2, 3) / 2;
};

function perlin(seed: number) {
  const r = rng32(seed);
  const pArr: number[] = Array.from({ length: 256 }, (_, k) => k);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const pi = pArr[i];
    const pj = pArr[j];
    pArr[i] = pj as number;
    pArr[j] = pi as number;
  }
  const P = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { const v = pArr[i & 255]; P[i] = v as number; }
  const G: number[][] = [] as any;
  for (let i = 0; i < 256; i++) {
    const a = r() * Math.PI * 2;
    G.push([Math.cos(a), Math.sin(a)] as number[]);
  }
  const f = (tt: number) => tt * tt * tt * (tt * (tt * 6 - 15) + 10);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const X = xi & 255;
    const Y = yi & 255;
    const xf = x - xi;
    const yf = y - yi;
    const g = (ix: number, iy: number, dx: number, dy: number) => {
      const p1 = P[ix & 255];
      const p2 = P[iy & 255];
      const idx = (((p1 ?? 0) + (p2 ?? 0)) & 511);
      const v = (G as any)[idx];
      if (!v || !Array.isArray(v) || v.length < 2) return 0;
      const vx = v[0]; const vy = v[1]; if (typeof vx !== "number" || typeof vy !== "number") return 0; return vx * dx + vy * dy;
    };
    const u = f(xf);
    const v = f(yf);
    const a = g(X, Y, xf, yf);
    const b = g(X + 1, Y, xf - 1, yf);
    const c = g(X, Y + 1, xf, yf - 1);
    const d = g(X + 1, Y + 1, xf - 1, yf - 1);
    const ab = a + (b - a) * u;
    const cd = c + (d - c) * u;
    return ab + (cd - ab) * v;
  };
}

const N1 = perlin(11);
const N2 = perlin(29);
const N3 = perlin(47);
const fbm = (n: (x: number, y: number) => number, x: number, y: number, o = 5) => {
  let a = 0;
  let f = 1;
  let w = 1;
  let s = 0;
  for (let i = 0; i < o; i++) {
    a += n(x * f, y * f) * w;
    s += w;
    f *= 2;
    w *= 0.5;
  }
  return a / s;
};

const to3 = (x: number, y: number) => ({ x: (x - 530) / 15, z: (y - 430) / 15 });
const litState = (s: string) => s === "demo" || s === "prac";

type Point3 = { x: number; z: number };
type Label = {
  el: HTMLElement;
  world: THREE.Vector3;
  node?: Node;
  region?: boolean;
  w?: number;
  h?: number;
};

export default class ChartScene {
  canvas: HTMLCanvasElement;
  labelsRoot: HTMLElement;
  data: ChartData;
  opts: { still: boolean; reducedMotion: boolean };

  renderer!: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  camera!: THREE.PerspectiveCamera;
  controls!: OrbitControls;
  composer!: EffectComposer;
  bloom!: UnrealBloomPass;
  grade!: ShaderPass;

  NODES: any[] = [];
  byId: Record<string, any> = {};
  LINKS: [string, string][] = [];
  RIVER: Point3[] = [];
  TREE: Point3 = { x: 0, z: 0 };
  LAKE: Point3 = { x: 0, z: 0 };
  REGIONS: any[] = [];
  DATA: Record<string, any> = {};
  STATE_TXT: Record<string, string> = { demo: "Demonstrated", prac: "Practised", cur: "In progress", seen: "Seen", edge: "Not reached yet" };

  labels: Label[] = [];
  markers: any[] = [];
  trails: any[] = [];
  fogLayers: any[] = [];

  maskTex!: THREE.CanvasTexture;
  MASK!: HTMLCanvasElement;
  mg!: CanvasRenderingContext2D;
  MIN = new THREE.Vector2(-60, -50);
  SIZE = new THREE.Vector2(120, 100);
  extraReveal: any = null;

  selected: string | null = null;
  flight: any = null;
  userActive = 0;
  kindle: any = null;
  down: [number, number] | null = null;
  T = 0;
  stillFrames = 0;
  introDur = 0;
  START = new THREE.Vector3(0, 150, 120);
  HOME_TARGET = new THREE.Vector3(-3, 5, -1);
  HOME_CAM = new THREE.Vector3(6, 50, 74);
  previewBtn!: HTMLButtonElement;
  card!: HTMLElement;
  banner!: HTMLElement;
  tally!: HTMLElement;
  clock!: THREE.Clock;
  frameId = 0;
  ray!: THREE.Raycaster;
  ptr!: THREE.Vector2;
  resizeHandler!: () => void;
  keyHandler!: (e: KeyboardEvent) => void;
  downHandler!: (e: PointerEvent) => void;
  upHandler!: (e: PointerEvent) => void;
  controlStartHandler!: () => void;
  onSelect?: (id: string | null) => void;

  constructor(
    canvas: HTMLCanvasElement,
    labelsRoot: HTMLElement,
    data: ChartData,
    opts: { still: boolean; reducedMotion: boolean },
  ) {
    this.canvas = canvas;
    this.labelsRoot = labelsRoot;
    this.data = data;
    this.opts = opts;
  }

  start() {
    // Implementation to follow
  }

  stop() {
    cancelAnimationFrame(this.frameId);
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
    if (this.grade.uniforms.uRes) {
      this.grade.uniforms.uRes.value.set(w, h);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  select(id: string, fly = true) {
    this.selected = id;
    this.renderCard(id);
    this.card.classList.add("open");
    this.labels.forEach((L) => {
      if (L.node) {
        L.el.classList.toggle("sel", L.node.id === id);
      }
    });
    if (fly && this.byId[id]) {
      const n = this.byId[id];
      const tgt = new THREE.Vector3(n.x, (n.m ? n.m.base : 0) + 0.8, n.z);
      const off = this.camera.position.clone().sub(this.controls.target).setLength(24);
      off.y = Math.max(off.y, 13);
      this.flight = { t: 0, d: 1.5, p0: this.camera.position.clone(), p1: tgt.clone().add(off), t0: this.controls.target.clone(), t1: tgt };
    }
    this.onSelect?.(id);
  }

  deselect() {
    if (!this.selected) return;
    this.selected = null;
    this.card.classList.remove("open");
    this.labels.forEach((L) => {
      if (L.node) {
        L.el.classList.remove("sel");
      }
    });
    this.flight = { t: 0, d: 1.6, p0: this.camera.position.clone(), p1: this.HOME_CAM.clone(), t0: this.controls.target.clone(), t1: this.HOME_TARGET.clone() };
    this.onSelect?.(null);
  }

  lightLantern(id?: string) {
    if (id) {
      const n = this.byId[id];
      if (n) {
        this.select(id);
        if (!this.kindle) {
          this.kindle = { t: parseFloat(id) ? 0 : -1.4 };
          if (this.previewBtn) this.previewBtn.disabled = true;
        }
      }
      return;
    }
    const n = this.byId.loops;
    if (this.kindle || !n || n.state !== "cur") return;
    if (this.previewBtn) this.previewBtn.disabled = true;
    this.select("loops");
    this.kindle = { t: -1.4 };
  }


  renderCard(id: string) {
    const n = this.byId[id];
    const d = (this.DATA as any)[id];
    if (!n || !d) return;
    if (this.card) {
      this.card.innerHTML = `<button class="x" type="button" aria-label="Close">×</button>
        <p class="eb">Rootfall Glade · CS101</p><h2>${n.label}</h2><span class="chip ${n.state}">${this.STATE_TXT[n.state] || n.state}</span>
        <p class="plain">${d.plain || ""}</p><p class="mis">${d.mis || ""}</p><p class="ev">${d.ev || ""}</p>
        <p class="tracks"><span><b>Solo</b>${d.solo || ""}</span><span><b>With agents</b>${d.ag || ""}</span></p>
        ${d.go ? `<a class="go" href="home.html">${d.go}</a>` : n.state === "edge" ? '<span class="go" aria-disabled="true">Opens after earlier missions</span>' : '<a class="go" href="#">Revisit this place</a>'}`;
      const x = this.card.querySelector(".x");
      if (x) x.addEventListener("click", () => this.deselect());
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener("resize", this.resizeHandler);
    window.removeEventListener("keydown", this.keyHandler);
    this.canvas.removeEventListener("pointerdown", this.downHandler);
    this.canvas.removeEventListener("pointerup", this.upHandler);
    this.controls.removeEventListener("start", this.controlStartHandler);

    this.scene.traverse((obj: any) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m: any) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.composer) this.composer.dispose();

    this.labelsRoot.innerHTML = "";
  }
}
