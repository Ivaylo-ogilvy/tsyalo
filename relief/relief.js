/* ЦЯЛО — light-only relief logotype.
   The logo is a low relief of the same dark material as the page: its faces are invisible, its rounded
   edges show only as light — sharp glowing glints on the side facing the light, a soft halo around them,
   and dark shadow contours falling away from it. The shape never moves; the light does (the cursor,
   or a sweep during the intro). Built from the logo SVG: distance field → rounded-bevel height field,
   shaded per pixel in one WebGL2 pass, premultiplied over the page (no background light is drawn).
   Usage: const r = createRelief(svgPathD, 3640, 403);  each frame  r.render(now, { x, y, w, alpha, light:{x,y}, power }) */
(function () {
  'use strict';
  const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const FS2 = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec4 uRect;
uniform float uDpr, uCanvasH, uH, uHs;
uniform vec3 uLight;
uniform float uPower, uAlpha, uTime, uShadow;
out vec4 o;
float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uCanvasH - gl_FragCoord.y) / uDpr;        // css px, y down
  vec2 uv = (p - uRect.xy) / uRect.zw;
  if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) { o = vec4(0.); return; }
  vec2 ts = vec2(textureSize(uTex, 0));
  vec2 du = 1.0 / ts;
  float pxPerTex = uRect.z / ts.x;                                        // css px per texel
  vec4 c = texture(uTex, uv);
  // normals of the sharp and the soft height fields (finite differences, in css px)
  float hx = texture(uTex, uv + vec2(du.x, 0.)).r - texture(uTex, uv - vec2(du.x, 0.)).r;
  float hy = texture(uTex, uv + vec2(0., du.y)).r - texture(uTex, uv - vec2(0., du.y)).r;
  vec3 n = normalize(vec3(-hx * uH / (2. * pxPerTex), -hy * uH / (2. * pxPerTex), 1.));
  vec2 d2 = du * 3.0;
  float sx = texture(uTex, uv + vec2(d2.x, 0.)).g - texture(uTex, uv - vec2(d2.x, 0.)).g;
  float sy = texture(uTex, uv + vec2(0., d2.y)).g - texture(uTex, uv - vec2(0., d2.y)).g;
  vec3 ns = normalize(vec3(-sx * uHs / (6. * pxPerTex), -sy * uHs / (6. * pxPerTex), 1.));
  vec3 P = vec3(p, c.r * uH);
  vec3 L = uLight - P; float dist = length(L); vec3 l = L / dist;
  vec3 h = normalize(l + vec3(0., 0., 1.));
  float att = 1.0 / (1.0 + pow(dist / 900.0, 2.0));
  // only slopes respond: flat faces and the flat page stay exactly the page colour
  float slope = smoothstep(0.004, 0.06, 1.0 - n.z);
  float spec = pow(max(dot(n, h), 0.), 90.) * slope;                     // sharp glint
  float rim  = pow(max(dot(normalize(n.xy + 1e-6), normalize(l.xy + 1e-6)), 0.), 3.) * slope * smoothstep(0.0, 0.35, 1.0 - n.z) ;
  float slopeS = smoothstep(0.002, 0.05, 1.0 - ns.z);
  float halo = pow(max(dot(ns, h), 0.), 18.) * slopeS;                   // soft glow around the edges
  float away = max(-dot(normalize(n.xy + 1e-6), normalize(l.xy + 1e-6)), 0.) * slope;   // edge turned from the light
  // cast shadow on the page, falling away from the light
  vec2 sh = -l.xy / max(l.z, 0.45) * uH * 0.7;              // short, soft: hugs the contour
  float castSh = texture(uTex, uv - sh / uRect.zw).a * (1.0 - c.b);
  float light = (spec * 2.6 + rim * 0.55 + halo * 0.5) * uPower * att;
  light = 1.0 - exp(-light * 1.6);                                       // soft shoulder: shining, never clipped flat
  light += (hash(p * uDpr + fract(uTime * 7.1) * 97.) - 0.5) * 0.035 * light;   // fine grain in the glow
  float dark = clamp(away * 0.55 + castSh * uShadow, 0., 0.85) * (1.0 - light);
  vec3 col = vec3(0.97, 0.98, 1.0) * light;
  o = vec4(col, clamp(dark + light, 0., 1.)) * uAlpha;                   // premultiplied
}`;

  function edt(mask, w, h) {
    const INF = 1e20, N = Math.max(w, h), f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1), g = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = mask[i] > 0.5 ? INF : 0;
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
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS2)); gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uTex', 'uRect', 'uDpr', 'uCanvasH', 'uH', 'uHs', 'uLight', 'uPower', 'uAlpha', 'uTime', 'uShadow'].forEach(k => U[k] = gl.getUniformLocation(prog, k));
    const tex = gl.createTexture();

    // ---- height field from the SVG (built once, at the hero size) ----
    const path = new Path2D(pathD);
    let built = null;
    function build(cssW) {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const tw = Math.min(3600, Math.round(cssW * dpr));
      const k = tw / vbW, th = Math.round(vbH * k);
      const pad = Math.round(th * 0.32), W = tw + 2 * pad, H = th + 2 * pad;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.setTransform(k, 0, 0, k, pad, pad); g.fillStyle = '#fff'; g.fill(path, 'evenodd');
      const img = g.getImageData(0, 0, W, H).data, cov = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) cov[i] = img[i * 4 + 3] / 255;
      const d = edt(cov, W, H);
      const bev = Math.max(3, th * 0.045);                                 // rounded bevel width (texels)
      const hgt = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) { const q = Math.min(1, d[i] / bev); hgt[i] = cov[i] > 0.5 ? Math.sqrt(1 - (1 - q) * (1 - q)) : 0; }
      const hS = blur(hgt, W, H, 0.5, 1);
      const hSoft = blur(hgt, W, H, th * 0.045, 3);
      const covS = blur(cov, W, H, th * 0.06, 3);
      const data = new Float32Array(W * H * 4);
      for (let i = 0; i < W * H; i++) { data[i * 4] = hS[i]; data[i * 4 + 1] = hSoft[i]; data[i * 4 + 2] = cov[i]; data[i * 4 + 3] = covS[i]; }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.FLOAT, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      built = { W, H, tw, th, pad, bevCss: bev / dpr * (cssW / (tw / dpr)) };
    }
    let cw = 0, ch = 0, dpr = 1;
    function resize() {
      dpr = Math.min(2, devicePixelRatio || 1);
      cw = innerWidth; ch = innerHeight;
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    }
    resize(); addEventListener('resize', resize);
    return {
      canvas,
      build,
      get built() { return built; },
      render(now, s) {
        if (!built || s.alpha <= 0.001) { if (canvas.style.visibility !== 'hidden') { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); canvas.style.visibility = 'hidden'; } return; }
        canvas.style.visibility = 'visible';
        // texture rect on screen: the logo (without padding) spans s.w css px centred on (s.x, s.y)
        const sc = s.w / built.tw, rw = built.W * sc, rh = built.H * sc;
        const hCss = built.th * sc * 0.045 * 0.9;                           // relief height ≈ bevel width → ~45° edges
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1i(U.uTex, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform4f(U.uRect, s.x - rw / 2, s.y - rh / 2, rw, rh);
        gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uCanvasH, canvas.height);
        gl.uniform1f(U.uH, hCss); gl.uniform1f(U.uHs, hCss * 2.2);
        gl.uniform3f(U.uLight, s.light.x, s.light.y, s.light.z);
        gl.uniform1f(U.uPower, s.power); gl.uniform1f(U.uAlpha, s.alpha); gl.uniform1f(U.uTime, now / 1000); gl.uniform1f(U.uShadow, 0.38);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  };
})();
