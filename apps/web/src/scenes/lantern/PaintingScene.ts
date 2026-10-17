// The Lantern home: a painted scene, lit live. The painting is the plate. Everything that moves is drawn over it:
// one shader pass for the light (the tree's breathing glow, water that ripples, mist that drifts, the lantern's
// flame) and a few hundred motes with depth, so the scene parallaxes a little as the pointer moves.
import * as THREE from "three";

export interface PaintingOpts {
  still: boolean;
  reducedMotion: boolean;
}

/** Where things are in the painting, in its own coordinates: 0..1, x to the right, y down. */
export interface PaintingSpec {
  src: string;
  /** Width over height of the painting. */
  aspect: number;
  /** The Great Tree's glow: centre, radius, strength. */
  light: { x: number; y: number; r: number; k: number };
  /** The lantern's flame. */
  lamp: { x: number; y: number; r: number };
  /** The lake, if the painting has one: it ripples and its reflections breathe with the tree. */
  water?: { left: number; top: number; right: number; bottom: number };
  /** The band where mist drifts. */
  mist: { top: number; bottom: number };
  /** Where Continue travels to. */
  focus: { x: number; y: number };
  /** Where motes drift, in painting coordinates. */
  motes: { left: number; top: number; right: number; bottom: number };
  /** Show the painting mirrored left to right (positions above stay in the original painting's coordinates). */
  mirror?: boolean;
}

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPlate;
uniform float uTime, uAspect, uIntro, uTravel, uMotion, uMirror;
uniform vec2 uRes, uPointer, uFocus;
uniform vec4 uLight, uLamp, uWater;
uniform vec2 uMist;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++){ a += w * noise(p); p = p * 2.03 + 1.7; w *= 0.5; } return a; }

// Screen to painting: cover the window, breathe slowly, lean toward the pointer, and travel toward the focus.
vec2 plateUV(vec2 s){
  float screen = uRes.x / uRes.y;
  vec2 uv = s - 0.5;
  if (screen > uAspect) uv.y *= uAspect / screen; else uv.x *= screen / uAspect;
  float zoom = 1.0 / (1.04 + 0.014 * sin(uTime / 23.0) * uMotion + uTravel * uTravel * 0.55);
  vec2 focus = vec2(uFocus.x - 0.5, 0.5 - uFocus.y);
  uv = uv * zoom + focus * uTravel * 0.85 + uPointer * 0.007 * uMotion;
  uv += 0.5;
  return vec2(uv.x, 1.0 - uv.y);
}

void main(){
  vec2 p = plateUV(vUv);
  float t = uTime * uMotion;

  // The lake: a slow ripple that grows toward us, so reflections waver like real water.
  float lake = 0.0;
  if (uWater.z > 0.0){
    lake = smoothstep(uWater.x, uWater.x + 0.05, p.x) * smoothstep(uWater.z, uWater.z - 0.03, p.x)
         * smoothstep(uWater.y, uWater.y + 0.025, p.y) * smoothstep(uWater.w, uWater.w - 0.06, p.y);
    float near = clamp((p.y - uWater.y) / (uWater.w - uWater.y), 0.0, 1.0);
    float w = noise(vec2(p.x * 7.0 + t * 0.05, p.y * (150.0 - near * 60.0) - t * 0.55)) - 0.5;
    float v = noise(vec2(p.x * 26.0, p.y * 80.0 + t * 0.3)) - 0.5;
    p.x += w * 0.0042 * lake * (0.35 + near);
    p.y += v * 0.0011 * lake;
  }
  vec3 col = texture2D(uPlate, vec2(uMirror > 0.5 ? 1.0 - p.x : p.x, p.y)).rgb;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));

  // The Great Tree breathes: a soft aura, and rays that slowly turn through the haze around it.
  vec2 d = (p - uLight.xy) * vec2(uAspect, 1.0);
  float r = length(d);
  float breathe = 0.86 + 0.14 * sin(t * 0.8) * sin(t * 0.31 + 1.3);
  float aura = exp(-r * r / (uLight.z * uLight.z)) * uLight.w * breathe;
  float ang = atan(d.y, d.x);
  float rays = smoothstep(0.45, 0.9, fbm(vec2(ang * 4.0, t * 0.04))) * exp(-r / (uLight.z * 2.6)) * smoothstep(0.02, 0.12, r);
  vec3 gold = vec3(1.0, 0.78, 0.42);
  col += gold * (aura * 0.30 + rays * 0.10 * uLight.w * breathe);
  // Its reflection breathes with it: lift only what's already bright in the water.
  col += gold * lake * smoothstep(0.25, 0.7, lum) * (breathe - 0.86) * 0.9;

  // Mist drifts across the band, gold near the tree and cool everywhere else.
  float band = smoothstep(uMist.x, uMist.x + 0.06, p.y) * smoothstep(uMist.y, uMist.y - 0.08, p.y);
  if (band > 0.001){
    float m1 = fbm(vec2(p.x * 2.6 - t * 0.010, p.y * 10.0));
    float m2 = fbm(vec2(p.x * 5.5 + t * 0.016, p.y * 17.0 + 3.0));
    float mist = smoothstep(0.42, 0.88, m1 * 0.62 + m2 * 0.5) * band;
    vec3 tint = mix(vec3(0.52, 0.6, 0.74), vec3(1.0, 0.84, 0.55), exp(-abs(p.x - uLight.x) * 5.0));
    col += tint * mist * 0.16;
  }

  // The lantern: a flame that flickers, and the small pool of light it throws.
  float fl = 0.8 + 0.2 * noise(vec2(t * 6.5, 0.5)) * (0.6 + 0.4 * noise(vec2(t * 1.9, 4.0)));
  vec2 dl = (p - uLamp.xy) * vec2(uAspect, 1.0);
  float dd = dot(dl, dl), rr = uLamp.z * uLamp.z;
  col += vec3(1.0, 0.68, 0.32) * (exp(-dd / rr) * 0.42 * fl + exp(-dd / (rr * 18.0)) * 0.12 * (fl - 0.7));

  // Grade: soften the corners, a whisper of grain, the light swelling as he travels, and the fade in (or out).
  vec2 c = vUv - 0.5; c.x *= uRes.x / uRes.y;
  col *= mix(0.62, 1.0, smoothstep(1.05, 0.38, length(c)));
  float swell = sin(min(uTravel, 1.0) * 3.14159);
  col = mix(col * (1.0 + 0.2 * swell), vec3(1.0, 0.96, 0.88), swell * 0.42);
  col += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.022;
  col *= uIntro * (1.0 - smoothstep(0.55, 1.0, uTravel));
  gl_FragColor = vec4(col, 1.0);
}`;

const MOTE_VERT = `
attribute float aDepth; attribute float aSeed;
uniform float uTime, uMotion, uDpr, uIntro;
uniform vec2 uPointer;
varying float vA; varying float vDepth;
void main(){
  float t = uTime * uMotion;
  vec3 p = position;
  // Drift up and sideways; near motes move more, and more with the pointer.
  float life = fract(aSeed * 7.13 + t * (0.012 + 0.02 * (1.0 - aDepth)));
  p.y += life * 0.5 - 0.25;
  p.x += sin(t * 0.3 + aSeed * 40.0) * 0.03 + uPointer.x * 0.02 * (1.0 - aDepth);
  p.y += cos(t * 0.23 + aSeed * 23.0) * 0.02 - uPointer.y * 0.015 * (1.0 - aDepth);
  vA = sin(life * 3.14159) * (0.55 + 0.45 * sin(t * (1.0 + aSeed * 2.0) + aSeed * 30.0)) * uIntro;
  vDepth = aDepth;
  gl_Position = vec4(p.xy, 0.0, 1.0);
  gl_PointSize = mix(26.0, 3.0, aDepth) * uDpr;
}`;

const MOTE_FRAG = `
precision highp float;
varying float vA; varying float vDepth;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  // Far motes are sharp points; near ones are soft, out-of-focus discs.
  float soft = mix(0.5, 0.18, vDepth);
  float a = smoothstep(0.5, 0.5 - soft, d) * vA * mix(0.35, 1.0, vDepth);
  gl_FragColor = vec4(vec3(1.0, 0.8, 0.45) * 1.25 * a, a);
}`;

export class PaintingScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly plate: THREE.ShaderMaterial;
  private readonly motes: THREE.ShaderMaterial;
  private readonly clock = new THREE.Clock();
  private readonly pointer = new THREE.Vector2();
  private readonly pointerTarget = new THREE.Vector2();
  private raf = 0;
  private time = 0;
  private intro = 0;
  private travel: { t: number; done: () => void } | null = null;
  private alive = true;
  private ready = false;
  private odd = false;

  constructor(canvas: HTMLCanvasElement, private readonly spec: PaintingSpec, private readonly opts: PaintingOpts) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: opts.still });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const motion = opts.still || opts.reducedMotion ? 0 : 1;

    const texture = new THREE.TextureLoader().load(spec.src, () => {
      this.ready = true;
      if (opts.still) this.draw();
    });
    texture.colorSpace = THREE.NoColorSpace;
    texture.flipY = false; // sample in the painting's own coordinates, y down
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = 4;
    // Positions come in the original painting's coordinates; a mirrored painting flips them.
    const fx = (x: number) => (spec.mirror ? 1 - x : x);
    const W = spec.water ? { ...spec.water, left: fx(spec.water.right), right: fx(spec.water.left) } : undefined;
    this.plate = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPlate: { value: texture },
        uTime: { value: 0 },
        uAspect: { value: spec.aspect },
        uIntro: { value: opts.still || opts.reducedMotion ? 1 : 0 },
        uTravel: { value: 0 },
        uMotion: { value: motion },
        uMirror: { value: spec.mirror ? 1 : 0 },
        uRes: { value: new THREE.Vector2(innerWidth, innerHeight) },
        uPointer: { value: this.pointer },
        uFocus: { value: new THREE.Vector2(fx(spec.focus.x), spec.focus.y) },
        uLight: { value: new THREE.Vector4(fx(spec.light.x), spec.light.y, spec.light.r, spec.light.k) },
        uLamp: { value: new THREE.Vector4(fx(spec.lamp.x), spec.lamp.y, spec.lamp.r, 1) },
        uWater: { value: W ? new THREE.Vector4(W.left, W.top, W.right, W.bottom) : new THREE.Vector4(0, 0, 0, 0) },
        uMist: { value: new THREE.Vector2(spec.mist.top, spec.mist.bottom) },
      },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.plate);
    quad.frustumCulled = false;
    this.scene.add(quad);

    // Motes live in screen space over the painting's mote region; depth sets their size, softness and parallax.
    const N = opts.still ? 0 : 220;
    const pos = new Float32Array(N * 3), depth = new Float32Array(N), seed = new Float32Array(N);
    let a = 7;
    const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const x = spec.motes.left + rnd() * (spec.motes.right - spec.motes.left);
      const y = spec.motes.top + rnd() * (spec.motes.bottom - spec.motes.top);
      pos[i * 3] = x * 2 - 1;
      pos[i * 3 + 1] = 1 - y * 2;
      depth[i] = Math.pow(rnd(), 0.45);
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aDepth", new THREE.BufferAttribute(depth, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.motes = new THREE.ShaderMaterial({
      vertexShader: MOTE_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uMotion: { value: motion },
        uDpr: { value: this.renderer.getPixelRatio() },
        uIntro: { value: 0 },
        uPointer: { value: this.pointer },
      },
    });
    const points = new THREE.Points(geo, this.motes);
    points.frustumCulled = false;
    this.scene.add(points);
  }

  /** Start the loop: the light comes up over two seconds, then the scene lives. */
  start(): void {
    if (!this.alive) return;
    cancelAnimationFrame(this.raf);
    this.clock.getDelta();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Match the canvas to the window. */
  resize(): void {
    if (!this.alive) return;
    this.renderer.setSize(innerWidth, innerHeight, false);
    (this.plate.uniforms.uRes!.value as THREE.Vector2).set(innerWidth, innerHeight);
    if (this.opts.still) this.draw();
  }

  /** Lean the scene a little toward the pointer. */
  setPointer(x: number, y: number): void {
    this.pointerTarget.set((x / innerWidth) * 2 - 1, (y / innerHeight) * 2 - 1);
  }

  /** Travel into the lantern, then resolve, so the page can open the lesson. */
  continueTransition(): Promise<void> {
    return new Promise((done) => {
      if (this.opts.still || this.opts.reducedMotion || !this.alive) return done();
      this.travel = { t: 0, done };
    });
  }

  /** Stop drawing and free the GPU. */
  dispose(): void {
    if (!this.alive) return;
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.travel?.done();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
    (this.plate.uniforms.uPlate!.value as THREE.Texture).dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private draw(): void {
    if (this.ready) this.renderer.render(this.scene, this.camera);
  }

  private readonly frame = (): void => {
    if (!this.alive) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    if (this.ready) this.intro = Math.min(1, this.intro + dt / 2.2);
    const ease = 1 - Math.pow(1 - this.intro, 3);
    this.pointer.lerp(this.pointerTarget, Math.min(1, dt * 2.2));
    const u = this.plate.uniforms;
    u.uTime!.value = this.time + 30;
    if (!this.opts.reducedMotion) u.uIntro!.value = ease;
    this.motes.uniforms.uTime!.value = this.time + 30;
    this.motes.uniforms.uIntro!.value = ease;
    if (this.travel) {
      this.travel.t += dt / 1.25;
      const k = Math.min(1, this.travel.t);
      u.uTravel!.value = k * k * (3 - 2 * k);
      if (k >= 1) {
        const done = this.travel.done;
        this.travel = null;
        done();
      }
    }
    // Idle, the scene moves slowly enough that every other frame is plenty; the intro and travel get every frame.
    this.odd = !this.odd;
    if (this.intro < 1 || this.travel || this.odd) this.draw();
    if (!this.opts.still) this.raf = requestAnimationFrame(this.frame);
  };
}
