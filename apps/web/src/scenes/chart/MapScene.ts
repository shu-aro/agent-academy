// The Chart: his painted map of Veilwood, lit live, with a traveller he walks from lantern to lantern.
// One shader pass draws the painting, the trail (walked in gold, the next stretch flowing, the way ahead as faint
// dots) and the golden cloud that covers unexplored land and parts as lanterns are lit. Lanterns, labels and the
// traveller are real elements over it, so they stay crisp, clickable and keyboard-reachable.
import * as THREE from "three";

export type NodeState = "done" | "cur" | "open" | "locked";

export interface MapNode {
  id: string;
  /** Position on the painting, in its pixels. */
  x: number;
  y: number;
  label: string;
  num: number | null;
  state: NodeState;
}

export interface MapEdge {
  a: string;
  b: string;
  /** Bends between a and b, in painting pixels, so the trail follows the painted path. */
  via?: [number, number][];
}

export interface MapRegion {
  name: string;
  sub: string;
  x: number;
  y: number;
  /** Share of the region's lanterns lit, 0..1: the land clears and warms as it rises. */
  alive: number;
}

export interface MapSpec {
  src: string;
  width: number;
  height: number;
  nodes: MapNode[];
  edges: MapEdge[];
  regions: MapRegion[];
  /** Where the traveller starts: the lantern he last rested at, else the current one. */
  start: string;
}

export interface MapOpts {
  still: boolean;
  reducedMotion: boolean;
}

const MAX_SEGS = 96;

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPlate, uReveal;
uniform vec4 uView;          // painting px shown: x0, y0, x1, y1
uniform vec2 uSize;          // painting size in px
uniform float uTime, uMotion, uIntro;
uniform vec4 uSegs[${MAX_SEGS}];   // trail segments: ax, ay, bx, by (painting px)
uniform vec4 uMeta[${MAX_SEGS}];   // state (0 walked, 1 next, 2 ahead, 3 hidden), length before, length, ahead index
uniform int uCount;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++){ a += w * noise(p); p = p * 2.03 + 1.7; w *= 0.5; } return a; }

void main(){
  vec2 p = mix(uView.xy, uView.zw, vec2(vUv.x, 1.0 - vUv.y));
  vec2 uv = p / uSize;
  vec3 col = texture2D(uPlate, uv).rgb;
  float t = uTime * uMotion;
  float reveal = texture2D(uReveal, uv).r;

  // Unexplored land is quieter: a little hazier and less saturated, warming as it is explored.
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(mix(vec3(l), col, 0.55) * 0.92 + 0.05, col, smoothstep(0.08, 0.7, reveal));

  // The trail.
  float px = (uView.z - uView.x) / 1600.0;   // painting px per screen-ish px, so widths hold steady when zooming
  vec3 trail = vec3(0.0); float ta = 0.0;
  for (int i = 0; i < ${MAX_SEGS}; i++){
    if (i >= uCount) break;
    vec4 s = uSegs[i]; vec4 m = uMeta[i];
    if (m.x > 2.5) continue;
    vec2 a = s.xy, b = s.zw, ab = b - a;
    float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
    float d = length(p - a - ab * h) / max(px, 0.35);
    float along = (m.y + h * m.z) / max(px, 0.35);
    if (m.x < 0.5){            // walked: a warm gold line with a soft glow
      float core = smoothstep(2.6, 1.2, d), glow = exp(-d * d / 60.0);
      trail += vec3(1.0, 0.82, 0.45) * (core * 1.1 + glow * 0.45); ta = max(ta, core + glow * 0.5);
    } else if (m.x < 1.5){     // the next stretch: gold dashes flowing toward the next lantern
      float dash = step(0.5, fract(along / 22.0 - t * 0.6));
      float core = smoothstep(2.4, 1.0, d) * mix(0.35, 1.0, dash), glow = exp(-d * d / 40.0) * 0.35;
      trail += vec3(1.0, 0.86, 0.52) * (core + glow); ta = max(ta, core + glow);
    } else {                   // the way ahead: faint dots, fading with distance
      float k = 1.0 - clamp(m.w / 6.0, 0.0, 0.8);
      float dot_ = smoothstep(2.4, 1.0, length(vec2(mod(along, 14.0) - 7.0, d)));
      trail += vec3(1.0, 0.95, 0.82) * dot_ * 0.75 * k; ta = max(ta, dot_ * 0.6 * k);
    }
  }
  col = mix(col, col + trail, clamp(ta, 0.0, 1.0));

  // Golden cloud over what he hasn't reached, drifting, parting where lanterns are lit.
  vec2 q = uv * vec2(uSize.x / uSize.y, 1.0) * 3.2;
  float n1 = fbm(q + vec2(t * 0.012, t * 0.004));
  float n2 = fbm(q * 2.1 - vec2(t * 0.02, 0.0) + 4.0);
  float dens = smoothstep(0.38, 0.75, n1 * 0.7 + n2 * 0.4);
  float cover = (1.0 - smoothstep(0.1, 0.62, reveal)) * mix(0.55, 1.0, dens);
  vec3 cloud = mix(vec3(0.86, 0.84, 0.78), vec3(1.0, 0.97, 0.9), smoothstep(0.3, 0.8, n2));
  col = mix(col, cloud, cover * 0.88);

  // Edges soften, and the light comes up at the start.
  vec2 c = vUv - 0.5;
  col *= mix(0.8, 1.0, smoothstep(0.85, 0.3, length(c)));
  gl_FragColor = vec4(col * uIntro, 1.0);
}`;

interface Seg { a: THREE.Vector2; b: THREE.Vector2; edge: number }

/** The path network the traveller walks: each edge is a polyline from node a to node b. */
interface Edge { a: string; b: string; pts: THREE.Vector2[]; len: number; cum: number[] }

export class MapScene {
  /** Called when the traveller arrives at a lantern (or one is clicked from afar), and with null when he leaves. */
  onArrive: ((id: string | null) => void) | null = null;
  /** Called with a short line when he tries a path that's still under cloud. */
  onBlocked: ((message: string) => void) | null = null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly mat: THREE.ShaderMaterial;
  private readonly maskCanvas = document.createElement("canvas");
  private readonly maskTex: THREE.CanvasTexture;
  private readonly nodes = new Map<string, MapNode>();
  private readonly edges: Edge[] = [];
  private readonly els = new Map<string, HTMLElement>();
  private readonly traveller: HTMLElement;
  private raf = 0;
  private time = 0;
  private intro = 0;
  private alive = true;
  private readonly clock = new THREE.Clock();
  // The view: centre and zoom (painting px per CSS px).
  private cx: number;
  private cy: number;
  private zoom: number;
  private target: { cx: number; cy: number; zoom: number };
  private follow = true;
  // The traveller: on an edge at a distance along it, or resting at a node.
  private at: { edge: number; s: number } | null = null;
  private restingAt: string | null;
  private route: { edge: number; forward: boolean }[] = [];
  private readonly keys = new Set<string>();
  private facing = 1;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly overlay: HTMLElement, private readonly spec: MapSpec, private readonly opts: MapOpts) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: opts.still });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    spec.nodes.forEach((n) => this.nodes.set(n.id, n));
    spec.edges.forEach((e) => {
      const A = this.nodes.get(e.a), B = this.nodes.get(e.b);
      if (!A || !B) return;
      const pts = [new THREE.Vector2(A.x, A.y), ...(e.via ?? []).map(([x, y]) => new THREE.Vector2(x, y)), new THREE.Vector2(B.x, B.y)];
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + pts[i]!.distanceTo(pts[i - 1]!));
      this.edges.push({ a: e.a, b: e.b, pts, len: cum[cum.length - 1]!, cum });
    });

    // The reveal mask: soft light where lanterns are lit, a little around the next ones, the regions as they wake.
    this.maskCanvas.width = 512;
    this.maskCanvas.height = Math.round((512 * spec.height) / spec.width);
    this.maskTex = new THREE.CanvasTexture(this.maskCanvas);
    this.maskTex.flipY = false;
    this.paintMask();

    const plate = new THREE.TextureLoader().load(spec.src);
    plate.colorSpace = THREE.NoColorSpace;
    plate.flipY = false;
    plate.minFilter = THREE.LinearMipmapLinearFilter;
    plate.anisotropy = 4;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPlate: { value: plate },
        uReveal: { value: this.maskTex },
        uView: { value: new THREE.Vector4() },
        uSize: { value: new THREE.Vector2(spec.width, spec.height) },
        uTime: { value: 0 },
        uMotion: { value: opts.still || opts.reducedMotion ? 0 : 1 },
        uIntro: { value: opts.still || opts.reducedMotion ? 1 : 0 },
        uSegs: { value: Array.from({ length: MAX_SEGS }, () => new THREE.Vector4()) },
        uMeta: { value: Array.from({ length: MAX_SEGS }, () => new THREE.Vector4()) },
        uCount: { value: 0 },
      },
    });
    this.writeTrail();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);

    // Start framed on the whole map, then settle toward where he is.
    this.zoom = Math.max(spec.width / innerWidth, spec.height / innerHeight);
    this.cx = spec.width / 2;
    this.cy = spec.height / 2;
    const start = this.nodes.get(spec.start) ?? spec.nodes.find((n) => n.state === "cur") ?? spec.nodes[0]!;
    this.restingAt = start.id;
    this.target = { cx: start.x, cy: start.y, zoom: this.zoom * 0.55 };

    // Lanterns and labels.
    for (const n of spec.nodes) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `lamp ${n.state}`;
      b.dataset.id = n.id;
      const num = n.num !== null ? `<span class="n">${n.num}</span>` : "";
      b.innerHTML = `<i class="flame" aria-hidden="true"></i><span class="name">${num}${escapeHtml(n.label)}</span>`;
      b.setAttribute("aria-label", `${n.num !== null ? `Lesson ${n.num}, ` : ""}${n.label}, ${STATE_WORDS[n.state]}`);
      b.addEventListener("click", () => this.walkTo(n.id));
      this.overlay.appendChild(b);
      this.els.set(n.id, b);
    }
    for (const r of spec.regions) {
      const d = document.createElement("div");
      d.className = `region${r.alive >= 1 ? " awake" : r.alive > 0 ? " waking" : ""}`;
      d.innerHTML = `${escapeHtml(r.name)}<small>${escapeHtml(r.sub)}</small>`;
      d.style.setProperty("--alive", r.alive.toFixed(2));
      this.overlay.appendChild(d);
      this.els.set(`region:${r.name}`, d);
    }
    this.traveller = document.createElement("div");
    this.traveller.className = "traveller";
    this.traveller.setAttribute("aria-hidden", "true");
    this.traveller.innerHTML = `<i class="glow"></i><i class="body"></i><i class="lantern"></i>`;
    this.overlay.appendChild(this.traveller);

    canvas.addEventListener("pointerdown", this.onDown);
    addEventListener("pointermove", this.onMove);
    addEventListener("pointerup", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    addEventListener("keydown", this.onKeyDown);
    addEventListener("keyup", this.onKeyUp);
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
  }

  /** Walk to a lantern along the paths, if it can be reached; otherwise say why. */
  walkTo(id: string): void {
    const goal = this.nodes.get(id);
    if (!goal) return;
    if (goal.state === "locked") {
      this.onArrive?.(id);
      this.onBlocked?.("That lantern is still under the cloud. Finish the lessons before it to clear the way.");
      return;
    }
    const from = this.restingAt ?? this.nearestNode();
    const path = this.findRoute(from, id);
    if (!path) return;
    this.route = path;
    this.follow = true;
    if (!path.length) this.arrive(id);
    else {
      this.restingAt = null;
      this.onArrive?.(null);
      const first = path[0]!;
      this.at = { edge: first.edge, s: first.forward ? 0 : this.edges[first.edge]!.len };
    }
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
    this.els.forEach((el) => el.remove());
    this.traveller.remove();
    this.mat.dispose();
    (this.mat.uniforms.uPlate!.value as THREE.Texture).dispose();
    this.maskTex.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ---------- the path network ----------
  private open(id: string): boolean {
    const n = this.nodes.get(id);
    return !!n && n.state !== "locked";
  }

  private findRoute(from: string, to: string): { edge: number; forward: boolean }[] | null {
    if (from === to) return [];
    const prev = new Map<string, { node: string; edge: number; forward: boolean }>();
    const queue = [from];
    const seen = new Set([from]);
    while (queue.length) {
      const cur = queue.shift()!;
      this.edges.forEach((e, i) => {
        const next = e.a === cur ? e.b : e.b === cur ? e.a : null;
        if (!next || seen.has(next) || !this.open(next)) return;
        seen.add(next);
        prev.set(next, { node: cur, edge: i, forward: e.a === cur });
        queue.push(next);
      });
    }
    if (!prev.has(to)) return null;
    const out: { edge: number; forward: boolean }[] = [];
    for (let n = to; n !== from; ) {
      const p = prev.get(n)!;
      out.unshift({ edge: p.edge, forward: p.forward });
      n = p.node;
    }
    return out;
  }

  private nearestNode(): string {
    const pos = this.travellerPos();
    let best = this.spec.nodes[0]!.id, d = Infinity;
    for (const n of this.spec.nodes) {
      const k = Math.hypot(n.x - pos.x, n.y - pos.y);
      if (k < d && n.state !== "locked") { d = k; best = n.id; }
    }
    return best;
  }

  private pointOn(edge: Edge, s: number): { p: THREE.Vector2; dir: THREE.Vector2 } {
    const k = Math.max(0, Math.min(edge.len, s));
    let i = 1;
    while (i < edge.cum.length - 1 && edge.cum[i]! < k) i++;
    const a = edge.pts[i - 1]!, b = edge.pts[i]!, seg = edge.cum[i]! - edge.cum[i - 1]!;
    const t = seg > 0 ? (k - edge.cum[i - 1]!) / seg : 0;
    return { p: a.clone().lerp(b, t), dir: b.clone().sub(a).normalize() };
  }

  private travellerPos(): THREE.Vector2 {
    if (this.at) return this.pointOn(this.edges[this.at.edge]!, this.at.s).p;
    const n = this.nodes.get(this.restingAt ?? this.spec.start) ?? this.spec.nodes[0]!;
    return new THREE.Vector2(n.x, n.y);
  }

  private arrive(id: string): void {
    this.at = null;
    this.route = [];
    this.restingAt = id;
    try {
      localStorage.setItem("academy-map-rest", id);
    } catch {
      // He simply starts at the current lantern next time.
    }
    this.onArrive?.(id);
  }

  /** Arrow keys: walk along whichever open path points most the way he's pressing. */
  private stepByKeys(dt: number): void {
    const want = new THREE.Vector2(
      (this.keys.has("ArrowRight") || this.keys.has("d") ? 1 : 0) - (this.keys.has("ArrowLeft") || this.keys.has("a") ? 1 : 0),
      (this.keys.has("ArrowDown") || this.keys.has("s") ? 1 : 0) - (this.keys.has("ArrowUp") || this.keys.has("w") ? 1 : 0),
    );
    if (!want.lengthSq()) return;
    want.normalize();
    this.route = [];
    this.follow = true;
    const speed = 240 * dt;
    if (!this.at) {
      // Resting at a lantern: leave along the open edge that best matches the keys.
      const here = this.restingAt ?? this.nearestNode();
      let best: { edge: number; forward: boolean; score: number } | null = null;
      let blocked = false;
      this.edges.forEach((e, i) => {
        if (e.a !== here && e.b !== here) return;
        const forward = e.a === here;
        const dir = forward ? e.pts[1]!.clone().sub(e.pts[0]!) : e.pts[e.pts.length - 2]!.clone().sub(e.pts[e.pts.length - 1]!);
        const score = dir.normalize().dot(want);
        if (score < 0.3) return;
        if (!this.open(forward ? e.b : e.a)) { blocked = true; return; }
        if (!best || score > best.score) best = { edge: i, forward, score };
      });
      if (!best) {
        if (blocked) this.onBlocked?.("The cloud is too thick that way. Finish this lantern's lesson to clear the path.");
        return;
      }
      const chosen: { edge: number; forward: boolean } = best;
      this.restingAt = null;
      this.onArrive?.(null);
      this.at = { edge: chosen.edge, s: chosen.forward ? 0 : this.edges[chosen.edge]!.len };
    }
    const at = this.at!;
    const edge = this.edges[at.edge]!;
    const { dir } = this.pointOn(edge, at.s);
    const sign = dir.dot(want) >= 0 ? 1 : -1;
    at.s += sign * speed;
    this.facing = (dir.x * sign) < 0 ? -1 : 1;
    if (at.s >= edge.len) this.arrive(edge.b);
    else if (at.s <= 0) this.arrive(edge.a);
  }

  /** Click-to-walk: follow the planned route at a steady pace. */
  private stepByRoute(dt: number): void {
    if (!this.at || !this.route.length) return;
    const leg = this.route[0]!;
    const edge = this.edges[leg.edge]!;
    const speed = 300 * dt;
    this.at.s += leg.forward ? speed : -speed;
    const { dir } = this.pointOn(edge, this.at.s);
    this.facing = (dir.x * (leg.forward ? 1 : -1)) < 0 ? -1 : 1;
    const done = leg.forward ? this.at.s >= edge.len : this.at.s <= 0;
    if (!done) return;
    const node = leg.forward ? edge.b : edge.a;
    this.route.shift();
    if (!this.route.length) this.arrive(node);
    else {
      const next = this.route[0]!;
      this.at = { edge: next.edge, s: next.forward ? 0 : this.edges[next.edge]!.len };
    }
  }

  // ---------- drawing ----------
  private paintMask(): void {
    const g = this.maskCanvas.getContext("2d")!;
    const W = this.maskCanvas.width, H = this.maskCanvas.height, k = W / this.spec.width;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "lighter";
    const blob = (x: number, y: number, r: number, a: number) => {
      const gr = g.createRadialGradient(x * k, y * k, 0, x * k, y * k, r * k);
      gr.addColorStop(0, `rgba(255,255,255,${a})`);
      gr.addColorStop(0.55, `rgba(255,255,255,${a * 0.8})`);
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    };
    const R = this.spec.width * 0.07;
    for (const n of this.spec.nodes) {
      if (n.state === "done") blob(n.x, n.y, R * 1.25, 1);
      else if (n.state === "cur") blob(n.x, n.y, R, 1);
      else if (n.state === "open") blob(n.x, n.y, R * 0.6, 0.55);
    }
    // Walked stretches clear along their length.
    for (const e of this.edges) {
      const A = this.nodes.get(e.a)!, B = this.nodes.get(e.b)!;
      if (A.state === "locked" || B.state === "locked") continue;
      const strong = A.state === "done" && (B.state === "done" || B.state === "cur");
      for (let i = 0; i <= 12; i++) {
        const p = this.pointOn(e, (e.len * i) / 12).p;
        blob(p.x, p.y, R * (strong ? 0.7 : 0.4), strong ? 0.9 : 0.4);
      }
    }
    // A region that is waking clears around its heart; a finished one clears entirely.
    for (const r of this.spec.regions) if (r.alive > 0) blob(r.x, r.y, R * (1.5 + r.alive * 3), 0.35 + r.alive * 0.65);
    this.maskTex.needsUpdate = true;
  }

  private writeTrail(): void {
    const segs = this.mat.uniforms.uSegs!.value as THREE.Vector4[];
    const meta = this.mat.uniforms.uMeta!.value as THREE.Vector4[];
    const cur = this.spec.nodes.find((n) => n.state === "cur");
    const order = (id: string) => this.spec.nodes.findIndex((n) => n.id === id);
    const curIdx = cur ? order(cur.id) : this.spec.nodes.length;
    let count = 0;
    for (const e of this.edges) {
      const A = this.nodes.get(e.a)!, B = this.nodes.get(e.b)!;
      const state = A.state === "done" && B.state === "done" ? 0 : B.state === "cur" && A.state === "done" ? 1 : 2;
      const ahead = Math.max(0, order(e.b) - curIdx);
      for (let i = 1; i < e.pts.length && count < MAX_SEGS; i++, count++) {
        const a = e.pts[i - 1]!, b = e.pts[i]!;
        segs[count]!.set(a.x, a.y, b.x, b.y);
        meta[count]!.set(state, e.cum[i - 1]!, b.distanceTo(a), ahead);
      }
    }
    this.mat.uniforms.uCount!.value = count;
  }

  private place(): void {
    const w = innerWidth, h = innerHeight;
    const toScreen = (x: number, y: number) => [(x - this.cx) / this.zoom + w / 2, (y - this.cy) / this.zoom + h / 2] as const;
    for (const n of this.spec.nodes) {
      const el = this.els.get(n.id)!;
      const [x, y] = toScreen(n.x, n.y);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.classList.toggle("here", this.restingAt === n.id);
    }
    for (const r of this.spec.regions) {
      const [x, y] = toScreen(r.x, r.y);
      this.els.get(`region:${r.name}`)!.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    const p = this.travellerPos();
    const [tx, ty] = toScreen(p.x, p.y);
    const bob = this.at && !this.opts.reducedMotion ? Math.sin(this.time * 12) * 1.6 : 0;
    this.traveller.style.transform = `translate(${tx.toFixed(1)}px, ${(ty + bob).toFixed(1)}px) scaleX(${this.facing})`;
    this.traveller.classList.toggle("walking", !!this.at);
  }

  private readonly frame = (): void => {
    if (!this.alive) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    this.intro = Math.min(1, this.intro + dt / 1.6);
    if (this.route.length) this.stepByRoute(dt);
    else this.stepByKeys(dt);
    // The camera follows the traveller unless he's dragging the map around.
    if (this.follow) {
      const p = this.travellerPos();
      this.target.cx = p.x;
      this.target.cy = p.y;
    }
    const k = Math.min(1, dt * (this.opts.reducedMotion ? 30 : 2.6));
    this.cx += (this.target.cx - this.cx) * k;
    this.cy += (this.target.cy - this.cy) * k;
    this.zoom += (this.target.zoom - this.zoom) * k;
    this.clampView();
    const halfW = (innerWidth * this.zoom) / 2, halfH = (innerHeight * this.zoom) / 2;
    (this.mat.uniforms.uView!.value as THREE.Vector4).set(this.cx - halfW, this.cy - halfH, this.cx + halfW, this.cy + halfH);
    this.mat.uniforms.uTime!.value = this.time + 20;
    if (!this.opts.reducedMotion && !this.opts.still) this.mat.uniforms.uIntro!.value = 1 - Math.pow(1 - this.intro, 3);
    this.renderer.render(this.scene, this.camera);
    this.place();
    if (!this.opts.still) this.raf = requestAnimationFrame(this.frame);
  };

  private clampView(): void {
    const fit = Math.max(this.spec.width / innerWidth, this.spec.height / innerHeight);
    const minZoom = fit * 0.28, maxZoom = Math.min(this.spec.width / innerWidth, this.spec.height / innerHeight);
    this.target.zoom = Math.max(minZoom, Math.min(maxZoom, this.target.zoom));
    this.zoom = Math.max(minZoom, Math.min(maxZoom, this.zoom));
    const halfW = (innerWidth * this.zoom) / 2, halfH = (innerHeight * this.zoom) / 2;
    const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    this.cx = clamp(this.cx, halfW, this.spec.width - halfW);
    this.cy = clamp(this.cy, halfH, this.spec.height - halfH);
    this.target.cx = clamp(this.target.cx, halfW, this.spec.width - halfW);
    this.target.cy = clamp(this.target.cy, halfH, this.spec.height - halfH);
  }

  // ---------- input ----------
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  private readonly onDown = (e: PointerEvent): void => {
    this.drag = { x: e.clientX, y: e.clientY, cx: this.target.cx, cy: this.target.cy, moved: false };
  };
  private readonly onMove = (e: PointerEvent): void => {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
    if (Math.hypot(dx, dy) > 4) this.drag.moved = true;
    if (!this.drag.moved) return;
    this.follow = false;
    this.target.cx = this.drag.cx - dx * this.zoom;
    this.target.cy = this.drag.cy - dy * this.zoom;
  };
  private readonly onUp = (): void => {
    this.drag = null;
  };
  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.target.zoom *= Math.exp(e.deltaY * 0.0012);
  };
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d"].includes(k)) {
      e.preventDefault();
      this.keys.add(k);
    }
    if (k === "=" || k === "+") this.target.zoom *= 0.8;
    if (k === "-") this.target.zoom *= 1.25;
    if (k === "f") this.follow = true;
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    this.keys.delete(k);
  };
}

const STATE_WORDS: Record<NodeState, string> = {
  done: "lantern lit",
  cur: "you are here",
  open: "open",
  locked: "still under the cloud",
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
