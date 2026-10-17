// The living forest behind every lesson: layered fog and trunks, light shafts, fireflies, and the place's lantern,
// which brightens as the lesson goes on. One fragment shader at half resolution, capped at 30 frames a second,
// paused while the tab is hidden. With reduced motion it draws a single still frame.

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;uniform vec2 R;uniform float T,L,S,M;uniform vec2 LP;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float fb(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p*=2.03;a*=.5;}return v;}
float tr(vec2 uv,float sd,float dn,float wd){float x=uv.x*dn+sd;float id=floor(x),fx=fract(x);float pr=step(.32,h(vec2(id,sd)));
  float c=.3+.4*h(vec2(id+7.,sd));float w=wd*(.6+.9*h(vec2(id+3.,sd)));float wb=(n(vec2(id*3.1,uv.y*1.6+sd))-.5)*.09;
  return pr*smoothstep(w,w*.55,abs(fx-c-wb));}
void main(){vec2 uv=gl_FragCoord.xy/R;float as=R.x/R.y;vec2 p=vec2(uv.x*as,uv.y);
  vec3 col=mix(vec3(.008,.018,.016),vec3(.035,.075,.066),smoothstep(0.,.8,uv.y));
  col+=vec3(.05,.095,.085)*fb(p*1.5+vec2(T*.012,0.))*.6;
  col=mix(col,vec3(.04,.07,.064),tr(vec2(p.x+T*.002+M*.01,uv.y),1.7,9.,.10)*.55);
  col+=vec3(.045,.08,.072)*fb(p*2.3+vec2(-T*.018,T*.005))*.4*smoothstep(0.,.7,uv.y);
  col=mix(col,vec3(.017,.032,.03),tr(vec2(p.x+T*.004+M*.03,uv.y),5.3,5.,.09)*.85);
  col+=vec3(.05,.085,.078)*fb(p*3.+vec2(T*.03,0.))*smoothstep(.38,0.,uv.y)*.7;
  col=mix(col,vec3(.006,.012,.011),tr(vec2(p.x+T*.006+M*.07,uv.y),9.1,2.4,.07)*.96);
  vec2 sp=uv-vec2(.86,1.15);float an=atan(sp.y,sp.x);
  col+=vec3(.95,.82,.55)*pow(n(vec2(an*11.,T*.04)),3.)*smoothstep(1.25,.15,length(sp))*.09;
  vec2 lp=vec2(LP.x*as,LP.y);float ld=length(p-lp);float fl=.88+.12*n(vec2(T*3.,1.));
  col+=vec3(1.,.74,.38)*L*fl*(.010/(ld*ld+.010))*.6+vec3(1.,.93,.75)*smoothstep(.016,.0,ld)*(.25+L);
  for(int i=0;i<24;i++){float fi=float(i);vec2 hm=vec2(h(vec2(fi,1.))*as,h(vec2(fi,2.))*.75+.08);
    vec2 wd=hm+.05*vec2(sin(T*.3+fi*1.7),cos(T*.23+fi*2.3));vec2 ob=lp+.075*vec2(cos(T*.9+fi),sin(T*1.1+fi*1.3))*(.6+.6*h(vec2(fi,5.)));
    vec2 fp=mix(wd,ob,S*(.5+.5*h(vec2(fi,9.))));float fd=length(p-fp);float tw=.55+.45*sin(T*2.2+fi*4.);
    col+=vec3(1.,.82,.45)*(.00012/(fd*fd+.00006))*tw*(.35+.65*S+.25);}
  col*=smoothstep(1.3,.3,length(uv-vec2(.5,.45)));col+=(h(gl_FragCoord.xy+T)-.5)*.012;gl_FragColor=vec4(col,1.);}`;

type Uniform = "R" | "T" | "L" | "S" | "M" | "LP";

export class ForestBackdrop {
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
    for (const u of ["R", "T", "L", "S", "M", "LP"] as Uniform[]) this.loc[u] = gl.getUniformLocation(program, u);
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

  dispose(): void {
    this.stop();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private draw(t: number): void {
    const { gl, loc } = this;
    gl.uniform2f(loc.R, this.canvas.width, this.canvas.height);
    gl.uniform1f(loc.T, t);
    gl.uniform1f(loc.L, this.lantern);
    gl.uniform1f(loc.S, this.swarm);
    gl.uniform1f(loc.M, this.mx);
    gl.uniform2f(loc.LP, 0.93, 0.62);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
