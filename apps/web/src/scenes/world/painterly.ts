// The finishing passes that make the 3D world read like his paintings: light streaming from the Great Tree, a
// Kuwahara filter (colour settles into flat strokes while edges stay crisp), then a warm grade with soft corners and
// a little grain. All three run on the scene's linear HDR colour, before tone mapping.
import * as THREE from "three";

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";

/** Crepuscular rays: march from each pixel toward the light on screen, gathering what's bright along the way. */
export const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uLight: { value: new THREE.Vector2(0.5, 0.7) },
    uStrength: { value: 0.0 },
  },
  vertexShader: VERT,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uLight; uniform float uStrength; varying vec2 vUv;
    #define SAMPLES 48
    void main(){
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      vec2 step_ = (vUv - uLight) / float(SAMPLES) * 0.92;
      vec2 uv = vUv; float decay = 1.0; vec3 acc = vec3(0.0);
      for (int i = 0; i < SAMPLES; i++){
        uv -= step_;
        vec3 s = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb;
        // only light near the tree on screen casts rays, so a bright staff or lantern never smears
        float near = smoothstep(0.45, 0.05, distance(uv, uLight));
        float l = max(dot(s, vec3(0.299, 0.587, 0.114)) - 1.6, 0.0) * near;
        acc += s * l * decay;
        decay *= 0.955;
      }
      gl_FragColor = vec4(base + acc * (uStrength / float(SAMPLES)) * vec3(1.0, 0.86, 0.6), 1.0);
    }`,
};

/** A four-quadrant Kuwahara filter: each pixel takes the average of its calmest neighbouring quadrant. */
export function kuwaharaShader(radius: number) {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uMix: { value: 1.0 },
    },
    vertexShader: VERT,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uMix; varying vec2 vUv;
      #define R ${Math.max(1, Math.round(radius))}
      void main(){
        vec2 px = 1.0 / uRes;
        vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
        vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
        for (int j = 0; j <= R; j++){
          for (int i = 0; i <= R; i++){
            vec3 a = texture2D(tDiffuse, vUv + vec2(-float(i), -float(j)) * px).rgb; m0 += a; s0 += a * a;
            vec3 b = texture2D(tDiffuse, vUv + vec2( float(i), -float(j)) * px).rgb; m1 += b; s1 += b * b;
            vec3 c = texture2D(tDiffuse, vUv + vec2(-float(i),  float(j)) * px).rgb; m2 += c; s2 += c * c;
            vec3 d = texture2D(tDiffuse, vUv + vec2( float(i),  float(j)) * px).rgb; m3 += d; s3 += d * d;
          }
        }
        float n = float((R + 1) * (R + 1));
        m0 /= n; m1 /= n; m2 /= n; m3 /= n;
        vec3 v0 = abs(s0 / n - m0 * m0), v1 = abs(s1 / n - m1 * m1), v2 = abs(s2 / n - m2 * m2), v3 = abs(s3 / n - m3 * m3);
        float q0 = v0.r + v0.g + v0.b, q1 = v1.r + v1.g + v1.b, q2 = v2.r + v2.g + v2.b, q3 = v3.r + v3.g + v3.b;
        vec3 col = m0; float best = q0;
        if (q1 < best) { best = q1; col = m1; }
        if (q2 < best) { best = q2; col = m2; }
        if (q3 < best) { best = q3; col = m3; }
        gl_FragColor = vec4(mix(texture2D(tDiffuse, vUv).rgb, col, uMix), 1.0);
      }`,
  };
}

/** Warm the light, cool the shadows a touch, soften the corners, add a whisper of grain. */
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uFade: { value: 0 },
  },
  vertexShader: VERT,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uFade; uniform vec2 uRes; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.95, 1.0, 1.02), vec3(1.06, 1.0, 0.9), smoothstep(0.05, 0.8, l));
      c = mix(vec3(l), c, 1.08);
      vec2 d = vUv - 0.5; d.x *= uRes.x / uRes.y;
      c *= mix(0.7, 1.0, smoothstep(0.95, 0.3, length(d)));
      c += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.02;
      gl_FragColor = vec4(c * uFade, 1.0);
    }`,
};
