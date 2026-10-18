// Rootfall Glade's ground: one height function shared by the terrain, the trees, the grass and the wizard's feet,
// and the footpath that winds from the glade toward the Great Tree, with a lantern for every lesson along it.
// World units are metres: x runs east, z runs south, and the Great Tree stands far to the north (negative z).

type Noise = (x: number, y: number) => number;

const rng32 = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const rng = rng32;

function perlin(seed: number): Noise {
  const r = rng32(seed), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  const P = new Uint8Array(512);
  for (let i = 0; i < 512; i++) P[i] = p[i & 255]!;
  const G = Array.from({ length: 256 }, (): [number, number] => {
    const a = r() * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  });
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), X = xi & 255, Y = yi & 255, xf = x - xi, yf = y - yi;
    const g = (ix: number, iy: number, dx: number, dy: number) => {
      const v = G[P[P[ix & 255]! + (iy & 255)]!]!;
      return v[0] * dx + v[1] * dy;
    };
    const u = f(xf), v = f(yf);
    const a = g(X, Y, xf, yf), b = g(X + 1, Y, xf - 1, yf), c = g(X, Y + 1, xf, yf - 1), d = g(X + 1, Y + 1, xf - 1, yf - 1);
    const ab = a + (b - a) * u, cd = c + (d - c) * u;
    return ab + (cd - ab) * v;
  };
}
const N1 = perlin(11), N2 = perlin(29), N3 = perlin(47);
export const fbm = (x: number, y: number, o = 5, n: Noise = N1) => {
  let a = 0, f = 1, w = 1, s = 0;
  for (let i = 0; i < o; i++) {
    a += n(x * f, y * f) * w;
    s += w;
    f *= 2;
    w *= 0.5;
  }
  return a / s;
};
export const noise2 = (x: number, y: number) => N2(x, y);
export const noise3 = (x: number, y: number) => N3(x, y);
export const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The island's extent; beyond it the land falls away into the sea of cloud. */
export const ISLAND = { rx: 230, rz: 250, cx: -10, cz: 0 };
/** The Great Tree, far to the north across the cloud. */
export const TREE = { x: 40, z: -1000, height: 470, base: -60 };
/** Where the wizard first stands: at the edge of the glade, by lantern 1. */
export const SPAWN = { x: -122, z: 196 };

/** The footpath, as points from the glade to the island's north edge. Lanterns sit along it. */
export const PATH_POINTS: [number, number][] = [
  [-128, 212], [-110, 182], [-88, 166], [-62, 154], [-42, 132], [-46, 104], [-34, 80], [-8, 70], [18, 62],
  [40, 42], [34, 14], [12, -6], [-14, -26], [-24, -50], [-8, -76], [20, -96], [48, -118], [40, -150],
  [14, -172], [-2, -200], [0, -236],
];

/** A smooth curve through the path points, sampled densely for distance queries. */
function sampleCurve(points: [number, number][], perSeg: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!, p1 = points[i]!, p2 = points[i + 1]!, p3 = points[Math.min(points.length - 1, i + 2)]!;
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg, t2 = t * t, t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}
export const PATH = sampleCurve(PATH_POINTS, 24);
/** Cumulative length along PATH, for placing lanterns at even-ish spacing. */
export const PATH_LEN: number[] = PATH.reduce<number[]>((acc, p, i) => {
  acc.push(i ? acc[i - 1]! + Math.hypot(p[0] - PATH[i - 1]![0], p[1] - PATH[i - 1]![1]) : 0);
  return acc;
}, []);

/** Distance from (x, z) to the footpath, and how far along it the nearest point is (metres). */
export function pathInfo(x: number, z: number): { d: number; s: number } {
  let best = Infinity, bestS = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i]!, b = PATH[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (L || 1)));
    const d = Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
    if (d < best) {
      best = d;
      bestS = PATH_LEN[i]! + Math.sqrt(L) * t;
    }
  }
  return { d: best, s: bestS };
}

/** Distance to the path from a grid baked once (1 m cells, capped at 30 m): fast enough for every terrain vertex. */
const GRID = { x0: -280, z0: -300, w: 540, h: 580, cap: 30 };
let grid: Float32Array | null = null;
function bakePathGrid(): Float32Array {
  const g = new Float32Array(GRID.w * GRID.h).fill(GRID.cap);
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i]!, b = PATH[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1;
    const minX = Math.floor(Math.min(a[0], b[0]) - GRID.cap - GRID.x0), maxX = Math.ceil(Math.max(a[0], b[0]) + GRID.cap - GRID.x0);
    const minZ = Math.floor(Math.min(a[1], b[1]) - GRID.cap - GRID.z0), maxZ = Math.ceil(Math.max(a[1], b[1]) + GRID.cap - GRID.z0);
    for (let gz = Math.max(0, minZ); gz <= Math.min(GRID.h - 1, maxZ); gz++)
      for (let gx = Math.max(0, minX); gx <= Math.min(GRID.w - 1, maxX); gx++) {
        const x = gx + GRID.x0, z = gz + GRID.z0;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L));
        const d = Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
        const k = gz * GRID.w + gx;
        if (d < g[k]!) g[k] = d;
      }
  }
  return g;
}
/** Distance from (x, z) to the path, bilinear from the baked grid, at most 30 m. */
export function pathDist(x: number, z: number): number {
  grid ??= bakePathGrid();
  const fx = x - GRID.x0, fz = z - GRID.z0;
  if (fx < 0 || fz < 0 || fx >= GRID.w - 1 || fz >= GRID.h - 1) return GRID.cap;
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, k = iz * GRID.w + ix;
  const a = grid[k]!, b = grid[k + 1]!, c = grid[k + GRID.w]!, d = grid[k + GRID.w + 1]!;
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
}

/** A point on the path at distance s, with its heading. */
export function pathAt(s: number): { x: number; z: number; dx: number; dz: number } {
  const total = PATH_LEN[PATH_LEN.length - 1]!;
  const k = Math.max(0, Math.min(total, s));
  let i = 1;
  while (i < PATH_LEN.length - 1 && PATH_LEN[i]! < k) i++;
  const a = PATH[i - 1]!, b = PATH[i]!, seg = PATH_LEN[i]! - PATH_LEN[i - 1]!;
  const t = seg > 0 ? (k - PATH_LEN[i - 1]!) / seg : 0;
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
  return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), dx: dx / L, dz: dz / L };
}

/** How far outside the island (x, z) is: below 1 inside, rising past the shore. */
export function edgeOf(x: number, z: number): number {
  const ex = (x - ISLAND.cx) / ISLAND.rx, ez = (z - ISLAND.cz) / ISLAND.rz;
  return Math.hypot(ex, ez) + fbm(x * 0.012 + 40, z * 0.012, 3, N3) * 0.22;
}

/** Ground height in metres. Rolling meadow, a flat glade, a path that keeps to gentle ground, cliffs at the edge. */
export function height(x: number, z: number): number {
  let h = fbm(x * 0.008, z * 0.008) * 16 + fbm(x * 0.03 + 9, z * 0.03, 3, N2) * 2.2;
  // ridges toward the east and west edges, a hill north-west
  h += smooth((Math.abs(x + 10) - 120) / 90) * 18;
  h += smooth(1 - Math.hypot((x + 120) / 60, (z + 60) / 70)) * 14;
  // the glade is a soft bowl
  h = lerp(h, 1.2 + fbm(x * 0.02, z * 0.02, 2, N2) * 0.6, smooth(1.15 - Math.hypot((x + 108) / 42, (z - 182) / 34)));
  // the path stays on easy ground
  const d = pathDist(x, z);
  h = lerp(h, h * 0.55 + 0.4, smooth(1 - d / 9) * 0.6);
  // the island ends in cliffs that drop into cloud
  const e = edgeOf(x, z);
  h -= 140 * Math.pow(smooth((e - 0.92) / 0.22), 1.3);
  return h;
}
