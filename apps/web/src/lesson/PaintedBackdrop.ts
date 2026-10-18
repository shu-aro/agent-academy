// The world behind every lesson: his painting of Rootfall Glade, softened and dimmed so the reading panels stay crisp,
// mirrored like the home. The painted lantern brightens as the lesson goes on, and fireflies gather at it when a check
// passes. One fragment shader at half resolution, capped at 30 frames a second, paused while the tab is hidden. With
// reduced motion it draws a single still frame.
import { painting } from "../data/lantern";

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;
uniform vec2 R; uniform float T, L, S, M, A, K, F; uniform vec2 LP, TP; uniform sampler2D P;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
void main(){
  vec2 uv = gl_FragCoord.xy / R;
  // Cover the window with the painting, leaning with the pointer. q is in the painting's own coordinates (y down);
  // F mirrors it on screen, like the home.
  float s = R.x / R.y; vec2 c = uv - .5;
  if (s > A) c.y *= A / s; else c.x *= s / A;
  c *= .94; c.x += M * .012;
  vec2 q = vec2(F > .5 ? .5 - c.x : c.x + .5, .5 - c.y);
  // A soft blur: twelve taps on a small copy of the painting.
  vec3 col = vec3(0.);
  for (int i = 0; i < 12; i++){
    float a = float(i) * 2.39996, r = sqrt((float(i) + .5) / 12.) * .007;
    col += texture2D(P, q + vec2(cos(a), sin(a)) * r * vec2(1., A)).rgb;
  }
  col /= 12.;
  float l = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(l), col, .86) * .3 * K;
  // The Great Tree's light, faint through the dusk.
  vec2 dt = (q - TP) * vec2(A, 1.);
  col += vec3(1., .86, .56) * exp(-dot(dt, dt) / .09) * .07 * K;
  // Light drifting across the glade.
  col += vec3(.06, .05, .025) * n(vec2(q.x * 3. + T * .02, q.y * 4.)) * .5 * K;
  // The painted lantern: brighter as the lesson goes on.
  vec2 d = (q - LP) * vec2(A, 1.); float ld = length(d); float fl = .88 + .12 * n(vec2(T * 3., 1.));
  col += vec3(1., .74, .38) * L * fl * (.0016 / (ld * ld + .0016)) * .55 + vec3(1., .93, .75) * smoothstep(.007, .0, ld) * (.25 + L);
  // Fireflies drift in the glade and gather at the lantern when a check passes.
  for (int i = 0; i < 24; i++){
    float fi = float(i);
    vec2 home = vec2(h(vec2(fi, 1.)), h(vec2(fi, 2.)) * .6 + .3);
    vec2 wd = home + .03 * vec2(sin(T * .3 + fi * 1.7), cos(T * .23 + fi * 2.3));
    vec2 ob = LP + .03 * vec2(cos(T * .9 + fi), sin(T * 1.1 + fi * 1.3)) * (.6 + .6 * h(vec2(fi, 5.)));
    vec2 fp = mix(wd, ob, S * (.5 + .5 * h(vec2(fi, 9.))));
    float fd = length((q - fp) * vec2(A, 1.)); float tw = .55 + .45 * sin(T * 2.2 + fi * 4.);
    col += vec3(1., .82, .45) * (.00004 / (fd * fd + .00002)) * tw * (.35 + .65 * S + .25);
  }
  col *= smoothstep(1.3, .3, length(uv - vec2(.5, .45)));
  col += (h(gl_FragCoord.xy + T) - .5) * .012;
  gl_FragColor = vec4(col, 1.);
}`;

type Uniform = "R" | "T" | "L" | "S" | "M" | "A" | "K" | "F" | "LP" | "TP" | "P";

export class PaintedBackdrop {
  /** How lit the place's lantern is, 0 to 1. */
  lantern = 0.14;
  /** How far the fireflies have gathered at the lantern, 0 to 1. */
  swarm = 0;
  /** Pointer position for parallax, -0.5 to 0.5. */
  mx = 0;
  private gl: WebGLRenderingContext;
  private loc = {} as Record<Uniform, WebGLUniformLocation | null>;
  private raf = 0;
  private last = 0;
  private fade = 0;
  private alive = true;
  private readonly texture: WebGLTexture | null;
  private readonly t0 = performance.now();
  private readonly onVisibility = () => (document.hidden ? this.stop() : this.start());

  constructor(private readonly canvas: HTMLCanvasElement, private readonly reducedMotion: boolean) {
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, powerPreference: "low-power" });
    if (!gl) throw new Error("WebGL is unavailable");
    this.gl = gl;
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) throw new Error("shader allocation failed");
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader failed");
      return s;
    };
    const program = gl.createProgram();
    if (!program) throw new Error("program allocation failed");
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const u of ["R", "T", "L", "S", "M", "A", "K", "F", "LP", "TP", "P"] as Uniform[]) this.loc[u] = gl.getUniformLocation(program, u);

    // A small copy of the painting is all a blurred backdrop needs, and it keeps the GPU idle.
    const texture = gl.createTexture();
    this.texture = texture;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([4, 8, 6, 255]));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const)
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.uniform1i(this.loc.P, 0);
    const img = new Image();
    img.onload = () => {
      if (!this.alive) return;
      const small = document.createElement("canvas");
      small.width = 768;
      small.height = Math.round(768 / painting.aspect);
      const g = small.getContext("2d");
      if (!g) return;
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, small.width, small.height);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, small);
      this.fade = this.reducedMotion ? 1 : 0.001;
      this.refresh();
    };
    img.src = painting.src;

    this.resize();
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  resize(): void {
    const k = 0.5;
    this.canvas.width = Math.max(1, Math.round(innerWidth * k));
    this.canvas.height = Math.max(1, Math.round(innerHeight * k));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (this.reducedMotion) this.draw(8);
  }

  start(): void {
    if (this.raf || document.hidden) return;
    if (this.reducedMotion) {
      this.draw(8);
      return;
    }
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      if (now - this.last < 33) return;
      this.last = now;
      if (this.fade > 0 && this.fade < 1) this.fade = Math.min(1, this.fade + 0.03);
      this.draw((now - this.t0) / 1000);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Redraw once, for changes made while motion is reduced. */
  refresh(): void {
    if (this.reducedMotion) this.draw(8);
  }

  /** Stop and free the painting. The context itself stays usable: a re-mount (React's development double mount)
   *  draws on the same canvas, and the browser reclaims the context once the canvas is gone. */
  dispose(): void {
    this.alive = false;
    this.stop();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.gl.deleteTexture(this.texture);
  }

  private draw(t: number): void {
    const { gl, loc } = this;
    gl.uniform2f(loc.R, this.canvas.width, this.canvas.height);
    gl.uniform1f(loc.T, t);
    gl.uniform1f(loc.L, this.lantern);
    gl.uniform1f(loc.S, this.swarm);
    gl.uniform1f(loc.M, this.mx);
    gl.uniform1f(loc.A, painting.aspect);
    gl.uniform1f(loc.K, this.fade);
    gl.uniform1f(loc.F, painting.mirror ? 1 : 0);
    gl.uniform2f(loc.LP, painting.lamp.x, painting.lamp.y);
    gl.uniform2f(loc.TP, painting.light.x, painting.light.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
