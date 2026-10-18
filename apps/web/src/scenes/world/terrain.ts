// The ground, baked once: heights on a 2 m grid that the terrain mesh, the grass shader and the wizard's feet all
// share, so nothing floats or sinks. Coloured in the painting's palette: sunlit meadow, a warm dirt path, pale rock.
import * as THREE from "three";
import { edgeOf, fbm, height, noise2, pathDist, smooth } from "./ground";

export class Ground {
  readonly x0 = -300;
  readonly z0 = -320;
  readonly step = 2;
  readonly nx = 301;
  readonly nz = 321;
  readonly h: Float32Array;
  readonly pd: Float32Array;
  readonly edge: Float32Array;

  constructor() {
    const n = this.nx * this.nz;
    this.h = new Float32Array(n);
    this.pd = new Float32Array(n);
    this.edge = new Float32Array(n);
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++) {
        const x = this.x0 + i * this.step, z = this.z0 + j * this.step, k = j * this.nx + i;
        this.h[k] = height(x, z);
        this.pd[k] = pathDist(x, z);
        this.edge[k] = edgeOf(x, z);
      }
  }

  /** Bilinear height under (x, z), matching the rendered mesh. */
  y(x: number, z: number): number {
    const fx = Math.max(0, Math.min(this.nx - 1.001, (x - this.x0) / this.step));
    const fz = Math.max(0, Math.min(this.nz - 1.001, (z - this.z0) / this.step));
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * this.nx + i;
    const a = this.h[k]!, b = this.h[k + 1]!, c = this.h[k + this.nx]!, d = this.h[k + this.nx + 1]!;
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  /** Height, path distance and edge as a float texture, for the grass to read in its vertex shader. */
  texture(): THREE.DataTexture {
    const data = new Float32Array(this.nx * this.nz * 4);
    for (let k = 0; k < this.nx * this.nz; k++) {
      data[k * 4] = this.h[k]!;
      data[k * 4 + 1] = this.pd[k]!;
      data[k * 4 + 2] = this.edge[k]!;
      data[k * 4 + 3] = 1;
    }
    const t = new THREE.DataTexture(data, this.nx, this.nz, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  }

  /** The terrain mesh, vertex-coloured: meadow greens with golden light, the path, rock on steep ground, cliffs. */
  mesh(): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.nx * this.nz * 3), col = new Float32Array(this.nx * this.nz * 3);
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++) {
        const k = j * this.nx + i;
        pos[k * 3] = this.x0 + i * this.step;
        pos[k * 3 + 1] = this.h[k]!;
        pos[k * 3 + 2] = this.z0 + j * this.step;
      }
    const idx: number[] = [];
    for (let j = 0; j < this.nz - 1; j++)
      for (let i = 0; i < this.nx - 1; i++) {
        const a = j * this.nx + i, b = a + 1, c = a + this.nx, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal!;
    const meadowDark = new THREE.Color("#4c7429"), meadow = new THREE.Color("#7ea23d"), golden = new THREE.Color("#b6b257");
    const dirt = new THREE.Color("#b49a68"), dirtDark = new THREE.Color("#7f6a47"), rock = new THREE.Color("#a29d8f"), cliff = new THREE.Color("#7b7363");
    const c = new THREE.Color();
    for (let k = 0; k < this.nx * this.nz; k++) {
      const x = pos[k * 3]!, z = pos[k * 3 + 2]!, y = pos[k * 3 + 1]!, slope = 1 - nrm.getY(k);
      c.copy(meadowDark).lerp(meadow, 0.5 + 0.5 * fbm(x * 0.02, z * 0.02, 3));
      c.lerp(golden, smooth((noise2(x * 0.012, z * 0.012) + 0.1) / 0.5) * 0.45);
      const d = this.pd[k]!;
      c.lerp(dirtDark, smooth(1 - (d - 1.6) / 1.4) * 0.7);
      c.lerp(dirt, smooth(1 - d / 2.0) * 0.9);
      c.lerp(rock, smooth((slope - 0.22) / 0.2) * 0.85);
      if (y < -4) c.lerp(cliff, smooth((-4 - y) / 12));
      col[k * 3] = c.r;
      col[k * 3 + 1] = c.g;
      col[k * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
    mesh.receiveShadow = true;
    return mesh;
  }
}
