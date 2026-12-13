/* ЦЯЛО — light-only relief logotype (v2: sharp edges).
   A flat, static low relief in dark silver. The edges are a narrow quarter-round bevel computed
   analytically from a signed distance field of the logo, so the rim lines stay pin-sharp at any size.
   Lighting: one point light (the cursor / intro sweep) gives the bright edge lines, the sheen on the
   faces, a short bloom and a contour shadow; a dim fixed top light keeps the whole outline faintly
   readable. The page itself is never lit. Each pixel is shaded from 4 sub-samples.
   Usage: const r = createRelief(svgPathD, 3640, 403); r.build(cssW);
          each frame r.render(now, { x, y, w, alpha, power, light:{x,y,z} }) */
(function () {
  'use strict';
  const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec4 uRect;          // texture rect on screen, css px
uniform float uDpr, uCanvasH, uSc, uB, uPower, uAlpha, uTime, uPageGlow, uShadow;
uniform vec3 uFace;
uniform vec3 uLight;         // css px, z = height above the page
out vec4 o;
float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec4 T(vec2 p){ return texture(uTex, (p - uRect.xy) / uRect.zw); }

const vec3 LT = vec3(0.0, -0.55, 0.835);        // fixed dim top light (y down)

// shade one sub-sample of the metal; returns colour (straight) and coverage
vec4 metal(vec2 p, float att){
  vec4 t = T(p);
  float sd = t.r * uSc;                                    // css px, + inside
  float cov = clamp(sd * uDpr * 2.0 + 0.5, 0., 1.);
  if (cov <= 0.) return vec4(0.);
  vec2 g = t.gb; g /= max(length(g), 1e-4);               // points inward
  float u = 1.0 - clamp(sd / uB, 0., 1.);                 // 1 at the silhouette → 0 where the face starts
  vec3 n = vec3(-g * u, sqrt(max(1.0 - u * u, 0.)));       // quarter-round bevel normal
  vec3 P = vec3(p, uB * (1.0 - u * u));
  vec3 L = uLight - P; vec3 l = normalize(L);
  vec3 h = normalize(l + vec3(0., 0., 1.));
  float nh = max(dot(n, h), 0.);
  float line = pow(nh, 140.) * 9.0 + pow(nh, 26.) * 1.3;   // sharp edge line + its tight falloff
  float sheen = pow(nh, 10.) * 0.30;                        // broad silver sheen on faces near the light
  float key = (line * step(0.002, u) + sheen) * att * uPower;
  float top = pow(max(dot(n, normalize(LT + vec3(0., 0., 1.))), 0.), 60.) * 0.9 * step(0.002, u);
  float fres = pow(u, 2.5) * 0.10 + pow(u, 8.0) * 0.55;     // thin silver line on every edge                          // faint outline everywhere
  float facing = dot(-g, normalize(l.xy + 1e-5));          // edge turned toward / away from the light
  vec3 col = uFace * (1.0 - 0.75 * u * max(-facing, 0.));  // bevels turned away fall into shadow
  float hi = key + top + fres;
  col = mix(col, vec3(0.97, 0.98, 1.0), 1.0 - exp(-hi * 1.25));   // highlights blend toward white, never clip flat
  col += (hash(p * 3.1 + 17.0) - 0.5) * 0.012;              // fine brushed grain (static)
  return vec4(col, cov);
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uCanvasH - gl_FragCoord.y) / uDpr;
  vec2 uv = (p - uRect.xy) / uRect.zw;
  if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) { o = vec4(0.); return; }
  vec3 Lc = uLight - vec3(p, 0.);
  float dist = length(Lc);
  float att = 1.0 / (1.0 + pow(dist / 1100.0, 2.0));

  // metal: 2×2 sub-samples
  float q = 0.25 / uDpr;
  vec4 a = metal(p + vec2(-q, -q), att), b = metal(p + vec2(q, -q), att),
       c = metal(p + vec2(-q, q), att), d = metal(p + vec2(q, q), att);
  float cov = (a.a + b.a + c.a + d.a) * 0.25;
  vec3 mcol = (a.rgb * a.a + b.rgb * b.a + c.rgb * c.a + d.rgb * d.a) * 0.25;   // premultiplied

  vec4 t = T(p);
  vec2 g = t.gb; g /= max(length(g), 1e-4);
  vec2 ld = normalize(Lc.xy + 1e-5);
  // contour shadow on the page: short, falling away from the light
  float len = uB * 1.1 * clamp(length(Lc.xy) / max(uLight.z, 1.0), 0.3, 3.0);
  float sdS = T(p + ld * len).r * uSc;
  float shadow = smoothstep(-uB * 0.9, uB * 0.5, sdS) * 0.55 * uShadow;
  // bloom around the lit edge lines
  float facing = max(dot(-g, ld), 0.);
  float glow = t.a * pow(facing, 2.0) * att * uPower * 0.60;
  glow += t.a * 0.055;                                    // a breath of glow along the whole outline
  vec3 rgb = mcol + vec3(0.95, 0.97, 1.0) * glow * mix(uPageGlow, 0.4, cov);   // uPageGlow: bloom spilling onto the page
  float alpha = cov + (1.0 - cov) * shadow;
  o = vec4(rgb, clamp(alpha + glow * 0.0, 0., 1.)) * uAlpha;
}`;

  function edt(inside, w, h) {         // distance from each pixel where inside[i] is true to the nearest false pixel
    const INF = 1e20, N = Math.max(w, h), f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1), g = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = inside[i] ? INF : 0;
    const pass = n => { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < n; q++) { let s; for (;;) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k]) k--; else break; } k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
      k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; } };
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; pass(h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; pass(w); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
    const out = new Float32Array(w * h); for (let i = 0; i < w * h; i++) out[i] = Math.sqrt(g[i]); return out;
  }
  function blur(src, w, h, r, passes = 3) {
    r = Math.max(1, Math.round(r)); const a = Float32Array.from(src), b = new Float32Array(src.length), inv = 1 / (2 * r + 1);
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < h; y++) { const o = y * w; let s = 0;
        for (let k = -r; k <= r; k++) s += a[o + Math.min(w - 1, Math.max(0, k))];
        for (let x = 0; x < w; x++) { b[o + x] = s * inv; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
      for (let x = 0; x < w; x++) { let s = 0;
        for (let k = -r; k <= r; k++) s += b[Math.min(h - 1, Math.max(0, k)) * w + x];
        for (let y = 0; y < h; y++) { a[y * w + x] = s * inv; s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
    }
    return a;
  }

  window.createRelief = function (pathD, vbW, vbH) {
    const canvas = document.createElement('canvas');
    canvas.className = 'relief';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uTex', 'uRect', 'uDpr', 'uCanvasH', 'uSc', 'uB', 'uLight', 'uPower', 'uAlpha', 'uTime', 'uPageGlow', 'uShadow', 'uFace'].forEach(k => U[k] = gl.getUniformLocation(prog, k));
    const tex = gl.createTexture();

    // ---- signed distance field from the SVG (built once; scales cleanly because the bevel is analytic) ----
    const path = new Path2D(pathD);
    let built = null;
    function build(cssW) {
      const maxT = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      const tw = Math.min(maxT - 64, Math.round(cssW * 2));               // ≥ 2 texels per css px
      const k = tw / vbW, th = Math.round(vbH * k);
      const pad = Math.round(th * 0.2), W = tw + 2 * pad, H = th + 2 * pad;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.setTransform(k, 0, 0, k, pad, pad); g.fillStyle = '#fff'; g.fill(path, 'evenodd');
      const img = g.getImageData(0, 0, W, H).data, N = W * H;
      const ins = new Uint8Array(N), outs = new Uint8Array(N);
      for (let i = 0; i < N; i++) { const c = img[i * 4 + 3]; ins[i] = c >= 128; outs[i] = c < 128; }
      const dIn = edt(ins, W, H), dOut = edt(outs, W, H);
      let sd = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const c = img[i * 4 + 3] / 255;
        sd[i] = ins[i] ? dIn[i] - 0.5 : -(dOut[i] - 0.5);
        if (c > 0 && c < 1 && (dIn[i] <= 1.5 || dOut[i] <= 1.5)) sd[i] = c - 0.5;   // sub-pixel edge from the antialiased fill
      }
      sd = blur(sd, W, H, 1, 2);                                           // removes stair-steps, keeps the edge exact
      const bevT = th * 0.022 * 1.0;                                       // bevel width in texels
      const band = new Float32Array(N);
      for (let i = 0; i < N; i++) band[i] = Math.max(0, 1 - Math.abs(sd[i] - bevT * 0.4) / (bevT * 1.2));
      const glow = blur(band, W, H, th * 0.028, 3);
      let gm = 0; for (let i = 0; i < N; i++) if (glow[i] > gm) gm = glow[i];
      const sg = blur(sd, W, H, 2, 3);                                     // smoother field for edge directions
      const data = new Float32Array(N * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const gx = (sg[y * W + Math.min(W - 1, x + 1)] - sg[y * W + Math.max(0, x - 1)]) * 0.5;
        const gy = (sg[Math.min(H - 1, y + 1) * W + x] - sg[Math.max(0, y - 1) * W + x]) * 0.5;
        data[i * 4] = Math.max(-80, Math.min(80, sd[i]));
        data[i * 4 + 1] = gx; data[i * 4 + 2] = gy;
        data[i * 4 + 3] = glow[i] / (gm || 1);
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.FLOAT, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      built = { W, H, tw, th, pad, bevT };
    }
    let dpr = 1;
    function resize() {
      dpr = Math.min(2, devicePixelRatio || 1);
      canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    }
    resize(); addEventListener('resize', resize);
    return {
      canvas,
      build,
      get built() { return built; },
      render(now, s) {
        if (!built || s.alpha <= 0.001) { if (canvas.style.visibility !== 'hidden') { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); canvas.style.visibility = 'hidden'; } return; }
        canvas.style.visibility = 'visible';
        const sc = s.w / built.tw, rw = built.W * sc, rh = built.H * sc;   // css px per texel, rect size
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1i(U.uTex, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform4f(U.uRect, s.x - rw / 2, s.y - rh / 2, rw, rh);
        gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uCanvasH, canvas.height);
        gl.uniform1f(U.uSc, sc); gl.uniform1f(U.uB, Math.max(0.8, built.bevT * sc));
        gl.uniform3f(U.uLight, s.light.x, s.light.y, s.light.z);
        gl.uniform1f(U.uPower, s.power); gl.uniform1f(U.uAlpha, s.alpha); gl.uniform1f(U.uTime, now / 1000); gl.uniform1f(U.uPageGlow, s.pageGlow ?? 1); gl.uniform1f(U.uShadow, s.shadow ?? 1);
        const f = s.face || [0.108, 0.111, 0.118]; gl.uniform3f(U.uFace, f[0], f[1], f[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  };
})();
