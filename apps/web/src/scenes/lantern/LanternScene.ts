// The Rootfall Lantern scene: a verbatim port of the canvas painter in design/concepts/home.html.
// Same seeds, numbers, layer order, glow technique, grade and grain. What's new is only the types and
// the start / stop / dispose plumbing, so the page can mount and unmount it cleanly.

export interface LanternSceneOpts {
  still: boolean;
  reducedMotion: boolean;
}

type Rng = () => number;
type G = CanvasRenderingContext2D;
type Pair = [HTMLCanvasElement, G];

interface Tree {
  lines: HTMLCanvasElement;
  glow: HTMLCanvasElement;
  cx: number;
  cy: number;
  top: number;
  base: number;
  left: number;
  right: number;
}
interface Lamp {
  ax: number;
  ay: number;
  gy: (x: number) => number;
}
interface Sprite {
  c: HTMLCanvasElement;
  w: number;
  h: number;
  mid: number;
  glassY: number;
}
interface Layers {
  rays: HTMLCanvasElement;
  sky: HTMLCanvasElement;
  mid: HTMLCanvasElement;
  near: HTMLCanvasElement;
  fg: HTMLCanvasElement;
  lantern: Sprite;
  pool: HTMLCanvasElement;
  grade: HTMLCanvasElement;
  vig: HTMLCanvasElement;
}
interface ForestOpts {
  base: number;
  color: string;
  hmin: number;
  hmax: number;
  wmin: number;
  wmax: number;
  gapmin: number;
  gapmax: number;
  leafy: number;
  seed: number;
  undul: number;
  gap?: [number, number];
}
interface Mote { x: number; y: number; r: number; v: number; w: number; p: number; a: number }
interface Leaf { x: number; y: number; r: number; vy: number; vx: number; p: number; a: number }
interface Fly { x: number; y: number; r: number; ax: number; ay: number; sx: number; sy: number; tw: number; p: number; a: number }
interface Puff { x: number; y: number; r: number; v: number; a: number }

interface Engine {
  start(): void;
  stop(): void;
  resize(): void;
  setPointer(x: number, y: number): void;
  dispose(): void;
}

/** How long the continue push-in holds before the page eases back, as in the concept. */
const TRAVEL_MS = 2600;

export class LanternScene {
  private readonly engine: Engine;
  private travel = 0;

  constructor(canvas: HTMLCanvasElement, opts: LanternSceneOpts) {
    this.engine = createEngine(canvas, opts);
  }

  /** Paint the first frame and keep animating (a single frame in still or reduced-motion mode). */
  start(): void {
    this.engine.start();
  }

  /** Stop the animation loop. */
  stop(): void {
    this.engine.stop();
  }

  /** Rebuild every layer for the new window size, 150 ms after the last resize. */
  resize(): void {
    this.engine.resize();
  }

  /** Move the parallax and the cursor light toward a pointer position in CSS pixels. */
  setPointer(x: number, y: number): void {
    this.engine.setPointer(x, y);
  }

  /** Resolve when the continue push-in is over and the page should ease back. */
  continueTransition(): Promise<void> {
    return new Promise((resolve) => {
      window.clearTimeout(this.travel);
      this.travel = window.setTimeout(resolve, TRAVEL_MS);
    });
  }

  /** Stop everything and free the offscreen canvases. */
  dispose(): void {
    window.clearTimeout(this.travel);
    this.engine.dispose();
  }
}

function createEngine(cv: HTMLCanvasElement, opts: LanternSceneOpts): Engine {
  const still = opts.still;
  const reduce = opts.reducedMotion;
  const ctx = cv.getContext('2d')!;
  let W = 0, H = 0, DPR = 1, S = 1, raf = 0, mx = 0, my = 0, px = 0, py = 0, cx = -999, cy = -999, wx = -999, wy = -999;
  let t0: number | null = null;
  let L = {} as Layers;
  let tree!: Tree;
  let lamp!: Lamp;
  let grain!: HTMLCanvasElement;
  let motes: Mote[] = [], leaves: Leaf[] = [], flies: Fly[] = [], puffs: Puff[] = [];
  let built = false, rt = 0;
  const rng32 = (a: number): Rng => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const noise1 = (r: Rng, n = 512) => { const v = Array.from({ length: n }, () => r()); return (x: number) => { const i = Math.floor(x), f = x - i, a = v[((i % n) + n) % n]!, b = v[(((i + 1) % n) + n) % n]!, t = f * f * (3 - 2 * f); return a + (b - a) * t; }; };
  const mk = (w = W, h = H): Pair => { const c = document.createElement('canvas'); c.width = Math.round(w * DPR); c.height = Math.round(h * DPR); const g = c.getContext('2d')!; g.setTransform(DPR, 0, 0, DPR, 0, 0); return [c, g]; };
  const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  function blurInto(g: G, src: HTMLCanvasElement, passes: [number, number][]) {
    for (const [k, a] of passes) {
      const sm = document.createElement('canvas'); sm.width = Math.ceil(W / k); sm.height = Math.ceil(H / k);
      const sg = sm.getContext('2d')!; sg.imageSmoothingQuality = 'high'; sg.drawImage(src, 0, 0, sm.width, sm.height);
      g.globalAlpha = a; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, W, H);
    }
    g.globalAlpha = 1;
  }

  function conifer(g: G, x: number, base: number, h: number, w: number, r: Rng) {
    const tiers = 6 + Math.floor(r() * 4), pts: [number, number, number][] = [];
    for (let i = 1; i <= tiers; i++) { const t = i / tiers, y = base - h + t * h * 0.94, hw = w * 0.5 * Math.pow(t, 0.85) * (0.8 + r() * 0.4); pts.push([hw, y, hw * (0.38 + r() * 0.22)]); }
    g.beginPath(); g.moveTo(x, base - h - h * 0.04);
    for (const [hw, y, ihw] of pts) { g.lineTo(x + hw, y); g.lineTo(x + ihw, y + h * 0.02); }
    g.lineTo(x + w * 0.06, base + 3); g.lineTo(x - w * 0.06, base + 3);
    for (let k = pts.length - 1; k >= 0; k--) { const [hw, y, ihw] = pts[k]!; g.lineTo(x - ihw, y + h * 0.02); g.lineTo(x - hw, y); }
    g.closePath(); g.fill();
  }
  function gnarled(g: G, x: number, base: number, h: number, w: number, r: Rng) {
    g.beginPath(); g.moveTo(x - w * 0.08, base + 3);
    g.bezierCurveTo(x - w * 0.02, base - h * 0.25, x - w * 0.16, base - h * 0.42, x - w * 0.1, base - h * 0.6);
    g.lineTo(x + w * 0.04, base - h * 0.6);
    g.bezierCurveTo(x + w * 0.02, base - h * 0.4, x + w * 0.12, base - h * 0.22, x + w * 0.08, base + 3); g.closePath(); g.fill();
    for (let i = 0; i < 26 + r() * 16; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * w * 0.46; g.beginPath(); g.arc(x + Math.cos(a) * d, base - h * 0.74 + Math.sin(a) * d * 0.5, w * (0.05 + r() * 0.09), 0, Math.PI * 2); g.fill(); }
  }
  function forest(g: G, o: ForestOpts) {
    const r = rng32(o.seed), n = noise1(r), yAt = (x: number) => o.base + (n(x / 200) - 0.5) * o.undul * 2;
    g.fillStyle = o.color; g.beginPath(); g.moveTo(-40, H);
    for (let x = -40; x <= W + 48; x += 8) g.lineTo(x, yAt(x));
    g.lineTo(W + 48, H); g.closePath(); g.fill();
    let x = -40;
    while (x < W + 60) {
      const h = o.hmin + (o.hmax - o.hmin) * Math.pow(r(), 1.2) * (0.55 + 0.9 * n(x / 100 + 40)), w = o.wmin + (o.wmax - o.wmin) * r();
      if (!(o.gap && x > o.gap[0] && x < o.gap[1])) { if (r() < o.leafy) gnarled(g, x, yAt(x), h * 0.85, w * 1.7, r); else conifer(g, x, yAt(x), h, w, r); }
      x += o.gapmin + (o.gapmax - o.gapmin) * r();
    }
  }
  function ridge(g: G, base: number, amp: number, color: string, seed: number) {
    const n = noise1(rng32(seed)); g.fillStyle = color; g.beginPath(); g.moveTo(-40, H);
    for (let x = -40; x <= W + 48; x += 6) g.lineTo(x, base - n(x / 260) * amp - n(x / 70 + 9) * amp * 0.25);
    g.lineTo(W + 48, H); g.closePath(); g.fill();
  }
  function haze(g: G, y0: number, y1: number, a: number) {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, 'rgba(150,176,166,0)'); gr.addColorStop(0.5, `rgba(150,176,166,${a})`); gr.addColorStop(1, 'rgba(150,176,166,0)');
    g.fillStyle = gr; g.fillRect(-40, y0, W + 80, y1 - y0);
  }
  function greatTree(x: number, base: number, s: number): Tree {
    const r = rng32(7), tips: [number, number][] = [];
    const [tc, t] = mk(); t.lineCap = 'round'; t.lineJoin = 'round';
    function br(x0: number, y0: number, len: number, ang: number, wid: number, depth: number) {
      const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len, bend = (r() - 0.5) * 0.7;
      const qx = (x0 + x1) / 2 + Math.cos(ang + Math.PI / 2) * len * bend * 0.3, qy = (y0 + y1) / 2 + Math.sin(ang + Math.PI / 2) * len * bend * 0.3;
      t.strokeStyle = `rgba(252,${190 + Math.floor(r() * 30)},${96 + Math.floor(r() * 40)},${Math.min(0.92, 0.3 + wid * 0.08)})`;
      t.lineWidth = Math.max(0.6, wid); t.beginPath(); t.moveTo(x0, y0); t.quadraticCurveTo(qx, qy, x1, y1); t.stroke();
      if (depth <= 0 || len < 3) { tips.push([x1, y1]); return; }
      const kids = r() < 0.32 ? 3 : 2;
      for (let i = 0; i < kids; i++) {
        let a = ang + (i - (kids - 1) / 2) * (0.36 + r() * 0.4) + (r() - 0.5) * 0.24;
        a += a < -Math.PI / 2 ? -0.09 : 0.09;
        if (depth <= 2) a += a < -Math.PI / 2 ? -0.2 : 0.2;
        a = Math.max(-Math.PI * 1.08, Math.min(Math.PI * 0.08, a));
        br(x1, y1, len * (0.64 + r() * 0.22) * (r() < 0.12 ? 1.22 : 1), a, wid * 0.68, depth - 1);
      }
    }
    for (let k = 0; k < 8; k++) {
      const o = k - 3.5, fx = x + o * 5 * s, fy = base - (230 + r() * 40) * s;
      t.strokeStyle = 'rgba(250,206,120,.92)'; t.lineWidth = 8 * s;
      t.beginPath(); t.moveTo(x + o * 14 * s, base + 20 * s);
      t.bezierCurveTo(x + o * 3 * s + Math.sin(k * 1.7) * 22 * s, base - 80 * s, x + o * 9 * s - Math.sin(k * 2.3) * 18 * s, base - 170 * s, fx, fy);
      t.stroke();
      br(fx, fy, (96 + r() * 44) * s, -Math.PI / 2 + o * 0.2 + (r() - 0.5) * 0.12, 6.5 * s, 7 + (r() < 0.5 ? 1 : 0));
    }
    for (const [tx, ty] of tips) for (let j = 0; j < 4; j++) {
      t.fillStyle = `rgba(255,${206 + Math.floor(r() * 34)},${120 + Math.floor(r() * 60)},${0.12 + r() * 0.32})`;
      t.beginPath(); t.arc(tx + (r() - 0.5) * 22 * s, ty + (r() - 0.5) * 16 * s, (0.7 + r() * 2.1) * s, 0, Math.PI * 2); t.fill();
    }
    let minY = Infinity, minX = Infinity, maxX = -Infinity; for (const [a, b] of tips) { minY = Math.min(minY, b); minX = Math.min(minX, a); maxX = Math.max(maxX, a); }
    const [gc, gg] = mk(); gg.globalCompositeOperation = 'lighter';
    const cy0 = base - 380 * s, halo = gg.createRadialGradient(x, cy0, 10, x, cy0, 640 * s);
    halo.addColorStop(0, 'rgba(255,212,128,.30)'); halo.addColorStop(0.4, 'rgba(240,190,100,.10)'); halo.addColorStop(1, 'rgba(240,190,100,0)');
    gg.fillStyle = halo; gg.fillRect(0, 0, W, H); blurInto(gg, tc, [[20, 0.85], [7, 0.5]]);
    return { lines: tc, glow: gc, cx: x, cy: cy0, top: minY, base, left: minX, right: maxX };
  }
  function godRays(cxr: number, cyr: number) {
    const [rc, rg] = mk(); rg.globalCompositeOperation = 'lighter';
    for (const [a, wid] of [[-0.62, 0.07], [-0.4, 0.05], [-0.22, 0.09], [-0.05, 0.06], [0.12, 0.08], [0.3, 0.05], [0.48, 0.07]] as [number, number][]) {
      const ang = Math.PI / 2 + a, len = H * 1.25, gr = rg.createLinearGradient(cxr, cyr, cxr + Math.cos(ang) * len, cyr + Math.sin(ang) * len);
      gr.addColorStop(0, 'rgba(255,214,140,0)'); gr.addColorStop(0.18, 'rgba(255,214,140,.16)'); gr.addColorStop(0.6, 'rgba(255,214,140,.06)'); gr.addColorStop(1, 'rgba(255,214,140,0)');
      rg.fillStyle = gr; rg.beginPath(); rg.moveTo(cxr, cyr);
      rg.lineTo(cxr + Math.cos(ang - wid / 2) * len, cyr + Math.sin(ang - wid / 2) * len); rg.lineTo(cxr + Math.cos(ang + wid / 2) * len, cyr + Math.sin(ang + wid / 2) * len); rg.closePath(); rg.fill();
    }
    const [oc, og] = mk(); og.globalCompositeOperation = 'lighter'; blurInto(og, rc, [[10, 0.9], [4, 0.5]]); return oc;
  }
  function foreground(g: G, s: number): Lamp {
    const r = rng32(301), ink = '#030605';
    g.fillStyle = ink; g.strokeStyle = ink;
    // an old trunk at the left edge, its bough reaching in along the top
    g.beginPath(); g.moveTo(-60, H);
    g.bezierCurveTo(W * 0.035, H * 0.9, W * 0.02, H * 0.6, W * 0.04, H * 0.38);
    g.bezierCurveTo(W * 0.05, H * 0.2, W * 0.03, H * 0.08, W * 0.05, -30);
    g.lineTo(W * 0.12, -30);
    g.bezierCurveTo(W * 0.1, H * 0.1, W * 0.115, H * 0.3, W * 0.095, H * 0.5);
    g.bezierCurveTo(W * 0.085, H * 0.75, W * 0.11, H * 0.9, W * 0.16, H); g.closePath(); g.fill();
    const by0 = H * 0.14, bx0 = W * 0.09, bx1 = W * 0.44;
    const boughY = (u: number) => by0 - Math.sin(u * Math.PI) * H * 0.04 + u * H * 0.02;
    g.beginPath(); g.moveTo(bx0, by0 - H * 0.03);
    for (let u = 0; u <= 1.001; u += 0.05) g.lineTo(bx0 + (bx1 - bx0) * u, boughY(u) - (1 - u) * H * 0.028);
    for (let u = 1; u >= -0.001; u -= 0.05) g.lineTo(bx0 + (bx1 - bx0) * u, boughY(u) + (1 - u) * H * 0.028 + 2);
    g.closePath(); g.fill();
    for (let i = 0; i < 6; i++) {
      const u = 0.25 + r() * 0.65, bx = bx0 + (bx1 - bx0) * u, by = boughY(u), dir = r() < 0.7 ? 1 : -1, ex = bx + dir * (24 + r() * 34) * s, ey = by - (8 + r() * 16) * s;
      g.lineWidth = 1 + r() * 1.6; g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + dir * 10 * s, by - 2 * s, ex, ey); g.stroke();
    }
    for (let i = 0; i < 30; i++) {
      const u = 0.06 + r() * 0.86, bx = bx0 + (bx1 - bx0) * u, by = boughY(u) + (1 - u) * H * 0.02, len = 12 * s + Math.pow(r(), 1.7) * 100 * s;
      g.lineWidth = 0.7 + r() * 1.4; g.beginPath(); g.moveTo(bx, by);
      g.bezierCurveTo(bx + (r() - 0.5) * 10, by + len * 0.35, bx + (r() - 0.5) * 12, by + len * 0.7, bx + (r() - 0.5) * 8, by + len); g.stroke();
    }
    const n = noise1(rng32(91)), gy = (x: number) => H * 0.91 - Math.sin((x / W) * Math.PI) * 14 + (n(x / 70) - 0.5) * 12;
    g.beginPath(); g.moveTo(-40, H); for (let x = -40; x <= W + 48; x += 6) g.lineTo(x, gy(x)); g.lineTo(W + 48, H); g.closePath(); g.fill();
    for (let i = 0; i < 1300; i++) {
      const x = r() * W, yb = gy(x) + 5, h = 8 + r() * 30, lean = (r() - 0.5) * 18;
      g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, yb); g.quadraticCurveTo(x + lean * 0.3, yb - h * 0.6, x + lean, yb - h); g.stroke();
    }
    const u = 0.66; return { ax: bx0 + (bx1 - bx0) * u, ay: boughY(u) + 4, gy };
  }
  function lanternSprite(s: number): Sprite {
    const w = 70, h = 150, [c, g] = mk(w * s, h * s), mid = (w * s) / 2, chain = 62 * s, ink = '#030605';
    g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(mid, 0); g.lineTo(mid, chain - 4 * s); g.stroke();
    g.beginPath(); g.arc(mid, chain - 7 * s, 3.6 * s, 0, Math.PI * 2); g.stroke();
    const ly = chain + 12 * s, glass = g.createLinearGradient(0, ly, 0, ly + 40 * s);
    glass.addColorStop(0, '#FFF2C6'); glass.addColorStop(0.55, '#F7C76A'); glass.addColorStop(1, '#DA8F3A');
    g.fillStyle = glass; g.beginPath(); g.moveTo(mid - 12 * s, ly); g.lineTo(mid + 12 * s, ly); g.lineTo(mid + 14 * s, ly + 38 * s); g.lineTo(mid - 14 * s, ly + 38 * s); g.closePath(); g.fill();
    g.fillStyle = ink;
    g.beginPath(); g.moveTo(mid - 18 * s, ly + 1 * s); g.quadraticCurveTo(mid - 7 * s, ly - 7 * s, mid, ly - 18 * s); g.quadraticCurveTo(mid + 7 * s, ly - 7 * s, mid + 18 * s, ly + 1 * s); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(mid - 16 * s, ly + 37 * s); g.lineTo(mid + 16 * s, ly + 37 * s); g.lineTo(mid + 8 * s, ly + 47 * s); g.lineTo(mid - 8 * s, ly + 47 * s); g.closePath(); g.fill();
    for (const bx of [-13, -4.5, 4.5, 13]) g.fillRect(mid + (bx - 1) * s, ly, 2 * s, 38 * s);
    g.fillRect(mid - 1 * s, ly + 47 * s, 2 * s, 8 * s);
    return { c, w: w * s, h: h * s, mid, glassY: ly + 19 * s };
  }

  function build() {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; S = Math.max(0.6, Math.min(W / 1440, H / 900));
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const s = S, r = rng32(23);
    const [bc, b] = mk();
    const sky = b.createLinearGradient(0, 0, 0, H * 0.75);
    sky.addColorStop(0, '#020607'); sky.addColorStop(0.45, '#0A1918'); sky.addColorStop(1, '#1D3431');
    b.fillStyle = sky; b.fillRect(0, 0, W, H);
    for (let i = 0; i < 220; i++) { b.fillStyle = `rgba(228,216,184,${0.04 + r() * 0.26})`; b.beginPath(); b.arc(r() * W, r() * H * 0.5, 0.2 + r() * 1.1, 0, Math.PI * 2); b.fill(); }
    tree = greatTree(W * 0.62, H * 0.66, s * 1.05);
    b.drawImage(tree.lines, 0, 0, W, H);
    ridge(b, H * 0.66, 70 * s, 'rgba(24,46,42,.92)', 4); haze(b, H * 0.5, H * 0.72, 0.18);
    L.rays = godRays(tree.cx, tree.cy + 40 * s);
    L.sky = bc;
    const [mc, m] = mk();
    forest(m, { base: H * 0.69, color: '#132622', hmin: 22 * s, hmax: 86 * s, wmin: 14 * s, wmax: 30 * s, gapmin: 6 * s, gapmax: 14 * s, leafy: 0.1, seed: 11, undul: 10 * s });
    haze(m, H * 0.6, H * 0.78, 0.13);
    forest(m, { base: H * 0.75, color: '#0C1A17', hmin: 60 * s, hmax: 170 * s, wmin: 26 * s, wmax: 58 * s, gapmin: 16 * s, gapmax: 34 * s, leafy: 0.14, seed: 12, undul: 14 * s });
    haze(m, H * 0.68, H * 0.86, 0.09);
    L.mid = mc;
    const [nc, nn] = mk();
    forest(nn, { base: H * 0.84, color: '#060E0C', hmin: 130 * s, hmax: 320 * s, wmin: 46 * s, wmax: 100 * s, gapmin: 50 * s, gapmax: 120 * s, leafy: 0.22, seed: 13, undul: 16 * s, gap: [W * 0.2, W * 0.42] });
    L.near = nc;
    const [fc, f] = mk(); lamp = foreground(f, s); L.fg = fc;
    L.lantern = lanternSprite(s);
    const [pc, pg] = mk(); pg.globalCompositeOperation = 'lighter';
    pg.save(); pg.translate(lamp.ax, lamp.gy(lamp.ax)); pg.scale(1, 0.22);
    const pool = pg.createRadialGradient(0, 0, 4, 0, 0, 300 * s); pool.addColorStop(0, 'rgba(244,190,100,.40)'); pool.addColorStop(1, 'rgba(244,190,100,0)');
    pg.fillStyle = pool; pg.beginPath(); pg.arc(0, 0, 300 * s, 0, Math.PI * 2); pg.fill(); pg.restore(); L.pool = pc;
    const [gc, gg] = mk(); const gr = gg.createLinearGradient(0, H, W, 0);
    gr.addColorStop(0, 'rgba(18,72,74,.9)'); gr.addColorStop(0.55, 'rgba(70,90,70,.4)'); gr.addColorStop(1, 'rgba(255,196,110,.85)'); gg.fillStyle = gr; gg.fillRect(0, 0, W, H); L.grade = gc;
    const [vc, vg] = mk(); const v = vg.createRadialGradient(W * 0.55, H * 0.42, Math.min(W, H) * 0.22, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.7)'); vg.fillStyle = v; vg.fillRect(0, 0, W, H); L.vig = vc;
    grain = document.createElement('canvas'); grain.width = grain.height = 256; const gx = grain.getContext('2d')!, id = gx.createImageData(256, 256), gr2 = rng32(9);
    for (let i = 0; i < id.data.length; i += 4) { const k = 110 + gr2() * 146; id.data[i] = id.data[i + 1] = id.data[i + 2] = k; id.data[i + 3] = 255; }
    gx.putImageData(id, 0, 0);
    const pr = rng32(5);
    motes = Array.from({ length: 60 }, () => ({ x: lamp.ax + (pr() - 0.5) * 90 * s, y: lamp.ay + 120 * s + pr() * 60 * s, r: 0.6 + pr() * 1.5, v: 0.12 + pr() * 0.3, w: 0.6 + pr() * 1.4, p: pr() * 9, a: 0.3 + pr() * 0.6 }));
    leaves = Array.from({ length: 90 }, () => ({ x: tree.left + pr() * (tree.right - tree.left), y: tree.top + pr() * (tree.base - tree.top) * 0.75, r: 0.7 + pr() * 1.7, vy: 0.1 + pr() * 0.28, vx: 0.04 + pr() * 0.12, p: pr() * 9, a: 0.25 + pr() * 0.55 }));
    flies = Array.from({ length: 36 }, () => ({ x: W * (0.2 + pr() * 0.75), y: H * (0.66 + pr() * 0.24), r: 0.8 + pr() * 1.3, ax: 6 + pr() * 24, ay: 4 + pr() * 14, sx: 0.0003 + pr() * 0.0007, sy: 0.0003 + pr() * 0.0006, tw: 0.002 + pr() * 0.003, p: pr() * 9, a: 0.3 + pr() * 0.5 }));
    puffs = Array.from({ length: 9 }, () => ({ x: pr() * W, y: H * (0.7 + pr() * 0.22), r: (200 + pr() * 280) * s, v: 0.006 + pr() * 0.016, a: 0.04 + pr() * 0.05 }));
    built = true;
  }

  function layer(img: HTMLCanvasElement, k: number, alpha = 1) { const m = 16; ctx.globalAlpha = alpha; ctx.drawImage(img, -m - px * k, -m - py * k * 0.6, W + m * 2, H + m * 2); ctx.globalAlpha = 1; }
  function frame(now: number) {
    if (t0 === null) t0 = now;
    const T = still ? 9000 : now - t0, intro = still || reduce ? 1 : ease((T - 300) / 2600), late = still || reduce ? 1 : ease((T - 1200) / 2400);
    if (!reduce && !still) { px += (mx - px) * 0.04; py += (my - py) * 0.04; wx += (cx - wx) * 0.08; wy += (cy - wy) * 0.08; }
    ctx.globalCompositeOperation = 'source-over';
    layer(L.sky, 0.12);
    ctx.globalCompositeOperation = 'lighter';
    layer(tree.glow, 0.12, intro * (0.86 + 0.14 * Math.sin(T / 2600)));
    layer(L.rays, 0.2, late * (0.72 + 0.28 * Math.sin(T / 1900 + 1)));
    ctx.globalCompositeOperation = 'source-over';
    layer(L.mid, 0.25);
    for (const m of puffs) {
      const x = ((m.x + (reduce ? 0 : T * m.v)) % (W + m.r * 2)) - m.r, gr = ctx.createRadialGradient(x, m.y, 0, x, m.y, m.r);
      gr.addColorStop(0, `rgba(150,176,166,${m.a})`); gr.addColorStop(1, 'rgba(150,176,166,0)');
      ctx.save(); ctx.fillStyle = gr; ctx.translate(x, m.y); ctx.scale(1, 0.32); ctx.translate(-x, -m.y); ctx.beginPath(); ctx.arc(x, m.y, m.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    layer(L.near, 0.5);
    // the lantern sways on its chain; its light swings with it
    const sway = reduce || still ? 0 : 0.035 * Math.sin(T / 1500) + 0.012 * Math.sin(T / 610), lt = L.lantern;
    const ax = lamp.ax - px, ay = lamp.ay - py * 0.6, gxp = ax + Math.sin(-sway) * lt.glassY, gyp = ay + Math.cos(sway) * lt.glassY;
    const flick = intro * (0.86 + 0.14 * Math.sin(T * 0.011) * Math.sin(T * 0.0037 + 1.3));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; layer(L.pool, 1, flick); ctx.restore();
    layer(L.fg, 1);
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(sway); ctx.drawImage(lt.c, -lt.mid, 0, lt.w, lt.h); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const m of motes) {
      const life = ((T * 0.001 * m.v + m.p) % 1), x = m.x + Math.sin(T * 0.0012 * m.w + m.p) * 18 - px, y = m.y - life * 300 * S - py * 0.6;
      ctx.fillStyle = `rgba(255,226,150,${intro * m.a * Math.sin(life * Math.PI)})`; ctx.beginPath(); ctx.arc(x, y, m.r, 0, Math.PI * 2); ctx.fill();
    }
    for (const f of flies) {
      const x = f.x + Math.sin(T * f.sx + f.p) * f.ax - px, y = f.y + Math.cos(T * f.sy + f.p) * f.ay - py * 0.6, a = late * f.a * (0.55 + 0.45 * Math.sin(T * f.tw + f.p));
      const gr = ctx.createRadialGradient(x, y, 0, x, y, f.r * 6); gr.addColorStop(0, `rgba(255,226,150,${a})`); gr.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, f.r * 6, 0, Math.PI * 2); ctx.fill();
    }
    for (const l of leaves) {
      if (!reduce && !still) { l.y += l.vy; l.x += Math.sin(T * 0.0007 + l.p) * 0.25 + l.vx; if (l.y > tree.base) { l.y = tree.top + Math.random() * 80; l.x = tree.left + Math.random() * (tree.right - tree.left); } }
      ctx.fillStyle = `rgba(255,215,130,${intro * l.a})`; ctx.beginPath(); ctx.ellipse(l.x - px * 0.15, l.y, l.r * 1.7, l.r * 0.7, Math.sin(T * 0.002 + l.p), 0, Math.PI * 2); ctx.fill();
    }
    if (wx > -500) { const g = ctx.createRadialGradient(wx, wy, 0, wx, wy, 190 * S); g.addColorStop(0, 'rgba(255,220,150,.10)'); g.addColorStop(1, 'rgba(255,220,150,0)'); ctx.fillStyle = g; ctx.fillRect(wx - 200 * S, wy - 200 * S, 400 * S, 400 * S); }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.55; ctx.drawImage(L.grade, 0, 0, W, H); ctx.restore();
    ctx.drawImage(L.vig, 0, 0, W, H);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = flick;
    const halo = ctx.createRadialGradient(gxp, gyp, 1, gxp, gyp, 380 * S);
    halo.addColorStop(0, 'rgba(255,226,150,.85)'); halo.addColorStop(0.05, 'rgba(255,206,120,.42)'); halo.addColorStop(0.22, 'rgba(244,178,88,.14)'); halo.addColorStop(0.55, 'rgba(240,160,80,.04)'); halo.addColorStop(1, 'rgba(240,160,80,0)');
    ctx.fillStyle = halo; ctx.fillRect(gxp - 400 * S, gyp - 400 * S, 800 * S, 800 * S);
    ctx.save(); ctx.translate(gxp, gyp + 250 * S); ctx.scale(0.62, 1); // soft elliptical spill of light below the lantern
    const cone = ctx.createRadialGradient(0, -120 * S, 0, 0, 0, 430 * S);
    cone.addColorStop(0, 'rgba(255,206,120,.10)'); cone.addColorStop(0.5, 'rgba(255,196,110,.045)'); cone.addColorStop(1, 'rgba(255,196,110,0)');
    ctx.fillStyle = cone; ctx.fillRect(-440 * S, -440 * S, 880 * S, 880 * S); ctx.restore();
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.07;
    ctx.translate(-((T * 0.37) % 256), -((T * 0.23) % 256)); ctx.fillStyle = ctx.createPattern(grain, 'repeat')!; ctx.fillRect(0, 0, W + 256, H + 256); ctx.restore();
    if (!reduce && !still) raf = requestAnimationFrame(frame);
  }

  /** Shrink every offscreen canvas to nothing so the browser frees its memory at once. */
  function release() {
    if (!built) return;
    for (const c of [L.sky, L.rays, L.mid, L.near, L.fg, L.pool, L.grade, L.vig, L.lantern.c, tree.lines, tree.glow, grain]) { c.width = 0; c.height = 0; }
    L = {} as Layers; motes = []; leaves = []; flies = []; puffs = []; built = false;
  }

  return {
    start() { if (!built) build(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },
    stop() { cancelAnimationFrame(raf); raf = 0; window.clearTimeout(rt); },
    resize() { window.clearTimeout(rt); rt = window.setTimeout(() => { cancelAnimationFrame(raf); build(); raf = requestAnimationFrame(frame); }, 150); },
    setPointer(x: number, y: number) { mx = (x / W - 0.5) * 16; my = (y / H - 0.5) * 10; cx = x; cy = y; if (wx < -500) { wx = cx; wy = cy; } },
    dispose() { cancelAnimationFrame(raf); raf = 0; window.clearTimeout(rt); release(); },
  };
}
