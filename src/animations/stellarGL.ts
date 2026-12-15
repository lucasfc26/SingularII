/* ------------------------------------------------------------------
   Stellar life cycle, WebGL renderer.

   One full-screen fragment shader, grounded in the physics instead of
   decorative effects:
   - colours come from blackbody temperatures (Sun ≈ 5 600 K, red giant
     ≈ 3 300 K, white dwarf ≈ 28 000 K);
   - the photosphere has convection cells (granulation → giant plumes)
     and quadratic limb darkening;
   - light theme: the giant sheds its envelope into a planetary nebula and
     the core is left as a white dwarf;
   - dark theme: core collapse, supernova, filamentary remnant expanding
     homologously, then a Schwarzschild black hole. Light bending is
     integrated per pixel, which gives the shadow, the photon ring and the
     lensed far side of the disk; the disk has Keplerian shear, Doppler
     beaming and gravitational redshift.

   Like the 2D renderer, everything is a pure function of (progress, time),
   so scrolling back and forth stays consistent.
------------------------------------------------------------------- */

import type { StellarOptions, StellarTheme } from './stellarRenderer';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const frag = (hi: boolean) => `
precision highp float;
#define OCT ${hi ? 4 : 3}
#define STEPS 80
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uMinPx;
uniform float uSkyPx;
uniform float uTime;
uniform float uScroll;
uniform float uLight;
uniform float uR;
uniform float uT;
uniform float uLum;
uniform float uGiant;
uniform float uTurb;
uniform float uStarA;
uniform float uFlash;
uniform float uShellR;
uniform float uShellA;
uniform float uStyle;
uniform float uSkyK;
uniform float uBH;
uniform float uRs;
uniform vec3 uBg;

float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float hash31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y)*p.z); }
vec3 hash33(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx)*p.zyx); }

float vnoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a*vnoise(p); p = p*2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s/0.875; }
float fbm(vec3 p){ float s = 0.0, a = 0.5, n = 0.0; for (int i = 0; i < OCT; i++){ s += a*vnoise(p); n += a; p = p*2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s/n; }

// F1, F2 of 3D cellular noise: bright convection cells, dark lanes between them
vec2 worley(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 r = g + hash33(i + g) - f;
    float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; } else if (d < d2){ d2 = d; }
  }
  return sqrt(vec2(d1, d2));
}

// blackbody colour (sRGB, fit by T. Helland), then to linear
vec3 blackbody(float t){
  t = clamp(t, 1000.0, 40000.0)/100.0;
  float r = t <= 66.0 ? 1.0 : clamp(1.29293618606*pow(t - 60.0, -0.1332047592), 0.0, 1.0);
  float g = t <= 66.0 ? clamp(0.39008157876*log(t) - 0.63184144378, 0.0, 1.0) : clamp(1.12989086089*pow(t - 60.0, -0.0755148492), 0.0, 1.0);
  float b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.54320678911*log(t - 10.0) - 1.19625408914, 0.0, 1.0));
  return pow(vec3(r, g, b), vec3(2.2));
}

vec3 aces(vec3 x){ return clamp((x*(2.51*x + 0.03))/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

/* ---------- sky: point-like stars (2 px PSF) and a faint galactic band ---------- */
vec3 stars(vec2 p){
  vec3 acc = vec3(0.0);
  for (int l = 0; l < 3; l++){
    float fl = float(l);
    float scale = 14.0 + fl*16.0;
    vec2 g = (p + vec2(0.0, uScroll*(0.05 + fl*0.04)))*scale + fl*31.7;
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash21(id + fl*17.0);
    if (h > (uLight > 0.5 ? 0.935 : 0.962)){
      vec2 o = (vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5)*0.7;
      float dpx = length(f - o)/scale*uSkyPx; // distance in CSS px, so stars look the same at any resolution
      float m = pow(hash21(id + 11.3), 8.0)*1.6 + 0.05;
      float tw = 0.85 + 0.15*sin(uTime*(0.7 + h*2.0) + h*40.0);
      float psf = exp(-dpx*dpx/1.5) + 0.03*m*exp(-dpx/3.6);
      acc += blackbody(mix(3200.0, 11000.0, hash21(id + 5.9)))*m*psf*tw*(1.0 - fl*0.22)*mix(0.7, 1.0, uLight);
    }
  }
  return acc;
}
vec3 galaxy(vec2 p){
  vec2 m = rot(0.55)*(p + vec2(0.0, uScroll*0.12));
  float band = exp(-m.y*m.y*2.6);
  if (band < 0.02) return vec3(0.0);
  float glow = fbm3(vec3(m*1.3, 4.0));
  float dust = smoothstep(0.42, 0.68, vnoise(vec3(m*3.4 + 9.0, 1.0)));
  vec3 c = mix(vec3(0.10, 0.11, 0.20), vec3(0.20, 0.15, 0.13), glow);
  return c*band*(0.35 + glow)*(1.0 - 0.75*dust)*0.04;
}

/* ---------- the star ---------- */
vec3 photosphere(vec2 q, float r){
  float mu = sqrt(max(1.0 - r*r, 0.0));
  vec3 n = vec3(q/uR, mu);
  n.xz = rot(uTime*0.025)*n.xz;
  float cells = 46.0;
  vec3 sp = n*cells;
  vec3 warp = vec3(vnoise(sp*0.6 + uTime*0.07), vnoise(sp*0.6 + 17.0 + uTime*0.07), vnoise(sp*0.6 + 31.0 - uTime*0.07)) - 0.5;
  sp += warp*(0.7 + 0.8*uTurb);
  // fine granulation only while the star is compact (the 27-cell search is the costliest part)
  float cell = 0.6;
  if (uGiant < 0.85){
    vec2 w = worley(sp + vec3(0.0, 0.0, uTime*0.05));
    cell = smoothstep(0.0, 0.16, w.y - w.x);
  }
  float big = fbm(n*mix(3.0, 1.7, uGiant) + warp*0.6*uGiant + vec3(uTime*0.012));
  // giant: a handful of huge convective plumes, soft-edged (no visible cell pattern)
  float plume = smoothstep(0.32, 0.72, fbm(n*2.1 + vec3(0.0, 0.0, uTime*0.02) + warp*0.5));
  float dT = (cell - 0.6)*0.035*(1.0 - uGiant)*(1.0 - uGiant) + (big - 0.5)*mix(0.05, 0.16, uGiant) + (plume - 0.5)*0.22*uGiant;
  dT *= 1.0 + uTurb*1.6;
  float T = uT*(1.0 + dT)*mix(0.7, 1.0, pow(mu, 0.45));
  float u1 = mix(0.48, 0.70, uGiant), u2 = mix(0.22, 0.16, uGiant);
  float limb = 1.0 - u1*(1.0 - mu) - u2*(1.0 - mu)*(1.0 - mu);
  return blackbody(T)*limb*mix(0.94 + 0.12*cell, 0.62 + 0.75*plume, uGiant)*mix(1.3, 1.0, uGiant);
}

vec3 star(vec2 q){
  float d = length(q);
  float r = d/uR;
  vec3 col = vec3(0.0);
  float edge = max(1.6/(uR*uMinPx), mix(0.004, 0.035, uGiant));
  float inside = 1.0 - smoothstep(1.0 - edge, 1.0, r);
  if (inside > 0.0) col += photosphere(q, min(r, 0.9999))*inside;

  float x = max(d - uR, 0.0);
  vec3 gc = blackbody(uT*0.92);
  float compact = 1.0 - smoothstep(0.015, 0.06, uR);
  float halo = mix(0.3, 0.5, uGiant)*exp(-x/(uR*mix(0.1, 0.28, uGiant) + 0.003))
             + 0.035*uR*uR/(d*d + 1e-5)
             + compact*0.00035/(d*d + 0.00012);
  col += gc*halo*(1.0 - inside)*mix(0.55, 1.0, uLight); // dark sky: less haze around the star

  // corona streamers around the compact star
  if (uGiant < 0.95 && d < uR*4.0 && d > uR*0.98){
    float ang = atan(q.y, q.x);
    float s = fbm3(vec3(cos(ang)*2.4, sin(ang)*2.4, uTime*0.03 + x/uR*0.6));
    float cor = pow(uR/d, 3.6)*(0.25 + 1.1*s*s)*(1.0 - uGiant)*0.18;
    col += vec3(1.0, 0.96, 0.9)*cor;
  }
  // dusty, slowly lost outer atmosphere of the giant
  if (uGiant > 0.05 && d > uR*0.9 && d < uR*2.0){
    float haze = fbm3(vec3(q/uR*2.2, uTime*0.02));
    col += blackbody(2400.0)*haze*haze*exp(-x/(uR*0.28))*uGiant*mix(0.15, 0.3, uLight);
  }
  return col*uLum*uStarA;
}

/* ---------- expanding shell: supernova remnant (style 0) or planetary nebula (style 1) ---------- */
vec3 shell(vec2 q){
  if (uShellA <= 0.001) return vec3(0.0);
  vec2 s = q;
  if (uStyle > 0.5){ s = rot(0.45)*q; s.y /= 0.8; }
  float d = length(s);
  vec2 dir = s/max(d, 1e-4);
  float wob = fbm3(vec3(dir*1.7, 3.1 + uStyle*5.0)) - 0.5;
  float rr = uShellR*(1.0 + wob*mix(0.4, 0.16, uStyle));
  float n = fbm(vec3(s/uShellR*3.0, 7.3 + uStyle*11.0));
  float ridge = pow(1.0 - abs(2.0*n - 1.0), mix(6.0, 4.5, uStyle));
  float k = (d - rr)/(uShellR*mix(0.07, 0.2, uStyle));
  float rim = exp(-k*k);
  float inner = smoothstep(rr*1.02, rr*0.25, d);
  vec3 c;
  if (uStyle < 0.5){
    // shocked rim in O III / X-ray blue, Hα and S II filaments inside
    vec3 fil = mix(vec3(1.0, 0.28, 0.14), vec3(1.0, 0.68, 0.32), n);
    c = vec3(0.3, 0.68, 1.0)*rim*(0.08 + 0.9*ridge)*0.55
      + fil*ridge*ridge*inner*smoothstep(0.2, 1.0, d/rr)*0.9
      + vec3(0.5, 0.6, 1.0)*inner*0.015;
  } else {
    // Ring / Helix look: textured O III core, Hα ring broken into radial filaments (cometary knots), faint halo
    float ang = atan(s.y, s.x);
    float radial = fbm3(vec3(cos(ang)*9.0, sin(ang)*9.0, d/uShellR*1.6 + 2.0));
    float knots = pow(radial, 3.0)*2.6;
    c = vec3(0.2, 0.52, 0.62)*inner*(0.1 + 0.9*n*n)*0.42
      + vec3(0.85, 0.26, 0.22)*rim*(0.12 + 0.95*ridge)*(0.35 + 0.85*knots)*0.75
      + vec3(0.9, 0.42, 0.34)*exp(-max(k, 0.0)*1.1)*step(0.0, k)*0.05;
  }
  return c*uShellA;
}

/* ---------- black hole: photon paths integrated in Schwarzschild geometry (rs = 1) ---------- */
vec4 disk(vec3 hp, float hr, vec3 vel){
  float prof = pow(3.0/hr, 3.0)*(1.0 - sqrt(3.0/hr))/0.0567;
  float temp = 5200.0*pow(max(prof, 0.0), 0.25);
  float ang = atan(hp.z, hp.x) + uTime*2.4*pow(hr, -1.5);
  float tex = fbm(vec3(cos(ang)*4.0, sin(ang)*4.0, hr*2.6));
  float dens = smoothstep(2.7, 3.6, hr)*smoothstep(13.0, 6.5, hr)*pow(0.25 + 1.1*tex, 2.0);
  float beta = sqrt(0.5/(hr - 1.0));
  vec3 tdir = normalize(vec3(-hp.z, 0.0, hp.x));
  float cosA = dot(tdir, -normalize(vel));
  float D = 1.0/((1.0/sqrt(1.0 - beta*beta))*(1.0 - beta*cosA));
  float g = D*sqrt(1.0 - 1.0/hr);
  vec3 e = blackbody(temp*g)*prof*pow(g, 3.4)*dens*1.1;
  return vec4(e, clamp(dens*1.4, 0.0, 0.94));
}
vec4 blackHole(vec2 q){
  vec2 b = q/uRs;
  if (dot(b, b) > 324.0) return vec4(0.0);
  float tilt = 0.16;
  float c = cos(tilt), s = sin(tilt);
  vec3 pos = vec3(b.x, c*b.y + s*22.0, s*b.y - c*22.0);
  vec3 vel = vec3(0.0, -s, c);
  vec3 hv = cross(pos, vel);
  float h2 = dot(hv, hv);
  vec3 col = vec3(0.0);
  float trans = 1.0;
  for (int i = 0; i < STEPS; i++){
    float r2 = dot(pos, pos);
    float r = sqrt(r2);
    if (r < 1.0) return vec4(col, 1.0);
    if (r > 26.0 && dot(pos, vel) > 0.0) break;
    float dt = clamp(0.08*r, 0.025, 1.5);
    vel += -1.5*h2*pos/(r2*r2*r)*dt;
    vec3 np = pos + vel*dt;
    if (pos.y*np.y < 0.0){
      vec3 hp = mix(pos, np, pos.y/(pos.y - np.y));
      float hr = length(hp.xz);
      if (hr > 2.6 && hr < 13.0){
        vec4 e = disk(hp, hr, vel);
        col += trans*e.rgb*e.a;
        trans *= 1.0 - e.a;
      }
    }
    pos = np;
    if (trans < 0.02) break;
  }
  return vec4(col, 1.0 - trans);
}

void main(){
  vec2 q = (gl_FragCoord.xy - uCenter)/uMinPx;
  vec2 skyQ = q;
  vec4 bh = vec4(0.0);
  if (uBH > 0.001){
    float bl2 = dot(q, q)/(uRs*uRs);
    skyQ = mix(q, q*(1.0 - 7.0/max(bl2, 1.0)), uBH);
    bh = blackHole(q);
  }
  // star density per CSS px is fixed: small screens get fewer stars, not a denser field
  vec3 sky = stars(skyQ*uSkyK);
  vec3 obj = shell(q) + star(q);
  float fd = length(q);
  obj += vec3(0.95, 0.97, 1.0)*uFlash*(16.0*exp(-fd*fd/0.0005) + 1.2*exp(-fd/0.06) + 0.07*exp(-fd/0.3));

  vec3 col;
  float grain = (hash21(gl_FragCoord.xy + fract(uTime*7.0)*91.0) - 0.5)/255.0*2.0;
  if (uLight < 0.5){
    vec3 E = (sky + galaxy(skyQ))*(1.0 - bh.a*uBH) + bh.rgb*uBH + obj;
    col = pow(aces(E*1.15), vec3(1.0/2.2));
    col = clamp(mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.18), 0.0, 1.0);
    vec2 v = (gl_FragCoord.xy/uRes - 0.5)*vec2(uRes.x/uRes.y, 1.0);
    col *= mix(1.0, 0.72, smoothstep(0.5, 1.3, length(v)));
    col = uBg + col*(1.0 - uBg);
  } else {
    // light theme: the scene is printed on the page colour instead of glowing out of black
    vec3 tm = aces(obj*1.1);
    float a = max(tm.r, max(tm.g, tm.b));
    vec3 hue = pow(tm/max(a, 1e-4), vec3(1.0/2.2));
    float l = dot(hue, vec3(0.299, 0.587, 0.114));
    float L = dot(tm, vec3(0.299, 0.587, 0.114));
    float cov = 1.0 - exp(-L*3.0);
    // near-white light (the star, the white dwarf) gets its temperature tint pushed, or it vanishes on white
    float sat = max(hue.r, max(hue.g, hue.b)) - min(hue.r, min(hue.g, hue.b));
    hue = clamp(mix(vec3(l), hue, mix(4.0, 0.85, clamp(sat*3.0, 0.0, 1.0))), 0.02, 1.0);
    float ink = clamp(dot(sky, vec3(0.33))*0.9, 0.0, 1.0);
    col = mix(uBg, vec3(0.2, 0.28, 0.5), ink*0.4);
    // multiply blend, like pigment on paper: denser emission = deeper colour
    col *= pow(hue, vec3(cov*1.7));
  }
  gl_FragColor = vec4(col + grain, 1.0);
}`;

const UNIFORMS = ['uRes', 'uCenter', 'uMinPx', 'uSkyPx', 'uSkyK', 'uTime', 'uScroll', 'uLight', 'uR', 'uT', 'uLum', 'uGiant', 'uTurb', 'uStarA', 'uFlash', 'uShellR', 'uShellA', 'uStyle', 'uBH', 'uRs', 'uBg'] as const;
type U = (typeof UNIFORMS)[number];

const BG: Record<StellarTheme, [number, number, number]> = { dark: [5 / 255, 6 / 255, 10 / 255], light: [245 / 255, 247 / 255, 252 / 255] };

export class StellarRendererGL {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram | null = null;
  private loc = {} as Record<U, WebGLUniformLocation | null>;
  private w = 0;
  private h = 0;
  private scale = 1;
  private target = 0;
  private p = 0;
  private t = 0;
  private intro = 0;
  private last = 0;
  private raf = 0;
  private active = true;
  private lost = false;
  private theme: StellarTheme = 'dark';
  private ro: ResizeObserver;

  /** Throws when WebGL or the shader is unavailable, so the caller can fall back to 2D. */
  constructor(private canvas: HTMLCanvasElement, private opts: StellarOptions) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL indisponível');
    this.gl = gl;
    this.build();
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    window.addEventListener('resize', this.onViewport);
    window.visualViewport?.addEventListener('resize', this.onViewport);
    this.resize();
    if (opts.reducedMotion) this.intro = 1;
  }

  /* ---------- public API (same as the 2D renderer) ---------- */
  setTarget(p: number) {
    this.target = clamp(p);
    if (this.opts.reducedMotion) this.p = this.target;
    if (!this.raf) this.draw();
  }
  setTheme(theme: StellarTheme) {
    this.theme = theme;
    this.draw();
  }
  setActive(active: boolean) {
    this.active = active;
    if (active && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }
  start() {
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.ro.disconnect();
    window.removeEventListener('resize', this.onViewport);
    window.visualViewport?.removeEventListener('resize', this.onViewport);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    if (this.prog && !this.lost) this.gl.deleteProgram(this.prog);
  }

  /* ---------- setup ---------- */
  private build() {
    const { gl } = this;
    const hi = this.opts.quality === 'high';
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag(hi)));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`program: ${gl.getProgramInfoLog(prog)}`);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const u of UNIFORMS) this.loc[u] = gl.getUniformLocation(prog, u);
    this.prog = prog;
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };
  private onRestored = () => {
    this.lost = false;
    try {
      this.build();
      this.resize();
    } catch (err) {
      console.warn('[stellar] could not restore WebGL', err);
    }
  };
  private onViewport = () => requestAnimationFrame(() => this.resize());

  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) {
      requestAnimationFrame(() => this.resize());
      return;
    }
    const hi = this.opts.quality === 'high';
    this.w = rect.width;
    this.h = rect.height;
    // the scene is soft: render below device resolution and cap the pixel count.
    // Small screens are few pixels anyway: render them at 1 px per CSS px, or they look blocky.
    let s = Math.min(window.devicePixelRatio || 1, hi ? 0.6 : 1);
    const maxPx = hi ? 0.6e6 : 0.36e6;
    if (this.w * this.h * s * s > maxPx) s = Math.sqrt(maxPx / (this.w * this.h));
    this.scale = s;
    this.canvas.width = Math.max(1, Math.round(this.w * s));
    this.canvas.height = Math.max(1, Math.round(this.h * s));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.draw();
  }

  /* ---------- loop ---------- */
  private loop = (now: number) => {
    // the scene moves slowly: 30 fps is enough and halves the GPU work
    if (now - this.last < 31) {
      this.raf = this.active ? requestAnimationFrame(this.loop) : 0;
      return;
    }
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    if (!this.opts.reducedMotion) {
      this.t += dt;
      this.intro = Math.min(1, this.intro + dt / 1.6);
      this.p += (this.target - this.p) * (1 - Math.exp(-dt * 6));
    }
    this.draw();
    this.raf = this.active ? requestAnimationFrame(this.loop) : 0;
  };

  private draw() {
    const { gl, loc, w, h } = this;
    if (!w || !h || !this.prog || this.lost) return;
    const p = this.p;
    const t = this.t;
    const dark = this.theme === 'dark';
    const mobile = w < 768;
    const base = mobile ? 0.1 : 0.085;

    // main sequence → red giant (shared by both endings)
    const rise = smooth(0, 0.12, p);
    const pulse = smooth(0.1, 0.24, p) * (1 - smooth(0.56, 0.62, p));
    const expand = smooth(0.28, 0.56, p);
    const osc = Math.sin(t * 1.9) * 0.6 + Math.sin(t * 0.73 + 1.1) * 0.4;
    const giantR = base * (0.8 + 0.2 * rise) * (1 + 2.9 * expand);
    let R = giantR * (1 + pulse * 0.018 * osc);
    let T = lerp(5000, 3000, expand);
    let lum = (1 + pulse * 0.12 * osc) * lerp(1, 0.72, expand);
    const turb = smooth(0.5, 0.64, p);
    let starA = this.intro;
    let flash = 0;
    let shellR = 0;
    let shellA = 0;
    let style = 0;
    let bh = 0;
    let rs = 0;

    if (dark) {
      // core collapse → supernova → remnant + black hole
      const collapse = smooth(0.62, 0.7, p);
      R *= 1 - 0.97 * Math.pow(collapse, 1.6);
      T = lerp(T, 16000, smooth(0.672, 0.7, p)); // the envelope keeps its colour; only the bare core is hot
      lum *= 1 + 1.2 * collapse;
      flash = smooth(0.692, 0.71, p) * (1 - smooth(0.715, 0.8, p));
      starA *= 1 - smooth(0.702, 0.722, p);
      const grow = smooth(0.7, 1, p);
      shellR = lerp(0.03, mobile ? 0.62 : 0.78, Math.pow(grow, 0.6));
      shellA = smooth(0.7, 0.735, p) * lerp(1, 0.22, smooth(0.8, 1, p));
      bh = smooth(0.78, 0.95, p);
      rs = (mobile ? 0.026 : 0.024) * (0.7 + 0.3 * bh);
    } else {
      // the envelope drifts away as a planetary nebula; the core is left as a white dwarf
      const shed = smooth(0.58, 0.8, p);
      R = lerp(R, mobile ? 0.016 : 0.013, Math.pow(shed, 0.55));
      T = lerp(T, 28000, smooth(0.62, 0.86, p));
      lum *= lerp(1, 1.6, shed);
      style = 1;
      shellR = lerp(giantR * 1.05, mobile ? 0.34 : 0.32, smooth(0.58, 0.97, p));
      shellA = smooth(0.58, 0.7, p);
    }

    const cx = w / 2;
    const cy = lerp(h * 0.8, h * 0.5, rise);
    const s = this.scale;
    gl.uniform2f(loc.uRes, w * s, h * s);
    gl.uniform2f(loc.uCenter, cx * s, (h - cy) * s);
    const minCss = Math.min(w, h);
    const skyK = clamp(minCss / 800, 0.4, 1);
    gl.uniform1f(loc.uMinPx, minCss * s);
    gl.uniform1f(loc.uSkyK, skyK);
    gl.uniform1f(loc.uSkyPx, minCss / skyK);
    gl.uniform1f(loc.uTime, t);
    gl.uniform1f(loc.uScroll, p);
    gl.uniform1f(loc.uLight, dark ? 0 : 1);
    gl.uniform1f(loc.uR, Math.max(R, 0.0015));
    gl.uniform1f(loc.uT, T);
    gl.uniform1f(loc.uLum, lum);
    gl.uniform1f(loc.uGiant, expand);
    gl.uniform1f(loc.uTurb, turb);
    gl.uniform1f(loc.uStarA, starA);
    gl.uniform1f(loc.uFlash, flash);
    gl.uniform1f(loc.uShellR, Math.max(shellR, 0.001));
    gl.uniform1f(loc.uShellA, shellA);
    gl.uniform1f(loc.uStyle, style);
    gl.uniform1f(loc.uBH, bh);
    gl.uniform1f(loc.uRs, Math.max(rs, 0.001));
    gl.uniform3f(loc.uBg, ...BG[this.theme]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
