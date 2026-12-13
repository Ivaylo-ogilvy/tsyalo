/* ЦЯЛО — chrome planet mark. The approved Blender render (front view) is the base image; a camera-space
   normal map baked from the same camera lets one light (the cursor) add live glints on the bevels and a soft
   sheen on the faces, and dim the edges turned away from it. The planet itself never moves.
   v2: a Blender turntable — 90 frames over 180° (the mark is symmetric, so half a turn loops) packed in a
   colour atlas and a normal atlas; playback cross-fades neighbouring frames, the cursor light applies to each.
   Usage: const p = createPlanet('planet/'); each frame p.render({ x, y, w, alpha, power, time, light:{x,y,z} })
          x, y = centre in css px, w = width in css px, time = seconds. */
(function () {
  'use strict';
  const VS = `#version 300 es
in vec2 p; out vec2 vUv;
void main(){ vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
precision highp float;
uniform sampler2D uCol, uNrm;
uniform vec4 uFr;            // frame A index, frame B index, blend, unused
uniform vec2 uGrid;          // atlas columns, rows
uniform vec2 uSize;          // canvas size, css px
uniform vec3 uLight;         // light relative to the canvas, css px (y down), z = height above the page
uniform float uPower, uAlpha;
in vec2 vUv; out vec4 o;
void main(){
  vec2 inset = vUv * 0.996 + 0.002;                           // stay inside the cell
  vec2 ca = (vec2(mod(uFr.x, uGrid.x), floor(uFr.x / uGrid.x)) + inset) / uGrid;
  vec2 cb = (vec2(mod(uFr.y, uGrid.x), floor(uFr.y / uGrid.x)) + inset) / uGrid;
  vec4 c = mix(texture(uCol, ca), texture(uCol, cb), uFr.z);  // straight alpha in the atlas
  if (c.a < 0.002) { o = vec4(0.); return; }
  vec4 na = texture(uCol, ca), nb = texture(uCol, cb);
  vec3 ea = texture(uNrm, ca).rgb, eb = texture(uNrm, cb).rgb;
  vec3 e = mix(ea * na.a + vec3(0.5, 0.5, 0.0) * (1. - na.a), eb * nb.a + vec3(0.5, 0.5, 0.0) * (1. - nb.a), uFr.z);
  c.rgb = (na.rgb * na.a * (1. - uFr.z) + nb.rgb * nb.a * uFr.z) / max(c.a, 1e-4);   // blend premultiplied, back to straight
  e = e * 2.0 - 1.0;
  vec3 n = normalize(vec3(e.x, -e.y, -e.z));                 // Blender camera space → screen (x right, y down, z to viewer)
  vec3 P = vec3(vUv * uSize, 0.);
  vec3 L = uLight - P; float dist = length(L); vec3 l = L / dist;
  vec3 h = normalize(l + vec3(0., 0., 1.));
  float nh = max(dot(n, h), 0.);
  float edge = smoothstep(0.03, 0.35, 1.0 - n.z);             // bevels and walls
  float att = 1.0 / (1.0 + pow(dist / 1400.0, 2.0));
  float glint = (pow(nh, 70.) * 3.6 + pow(nh, 18.) * 0.7) * edge;
  float sheen = pow(nh, 14.) * 0.16 * (1.0 - edge);
  float facing = dot(normalize(n.xy + 1e-5), normalize(l.xy + 1e-5));
  vec3 base = c.rgb * (1.0 - 0.45 * edge * max(-facing, 0.));
  float k = (glint + sheen) * uPower * att;
  vec3 col = mix(base, vec3(0.98, 0.99, 1.0), 1.0 - exp(-k * 1.3));
  o = vec4(col * c.a, c.a) * uAlpha;                          // premultiplied
}`;

  function createPlanetGL(base) {
    const canvas = document.createElement('canvas');
    canvas.className = 'planet';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { canvas.remove(); return null; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {}; ['uCol', 'uNrm', 'uFr', 'uGrid', 'uSize', 'uLight', 'uPower', 'uAlpha'].forEach(k => U[k] = gl.getUniformLocation(prog, k));
    const texs = [gl.createTexture(), gl.createTexture()];
    const META = { frames: 90, cols: 10, rows: 9, halfTurn: 10 };   // 2° per frame, 10 s per half turn
    let aspect = 1, loaded = 0;
    const load = (url, i) => new Promise((res, rej) => {
      const im = new Image(); im.decoding = 'async';
      im.onload = () => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texs[i]);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, i ? gl.RGB8 : gl.RGBA8, i ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (!i) aspect = (im.naturalWidth / META.cols) / (im.naturalHeight / META.rows);
        loaded++; res();
      };
      im.onerror = rej; im.src = url;
    });
    const ready = Promise.all([load(base + 'planet-turn-color.webp', 0), load(base + 'planet-turn-normal.webp', 1)]);
    let lastW = 0, lastH = 0;
    return {
      canvas, ready,
      render(s) {
        if (loaded < 2 || s.alpha <= 0.001) { canvas.style.visibility = 'hidden'; return; }
        canvas.style.visibility = 'visible';
        const w = s.w, h = w / aspect, dpr = Math.min(2, devicePixelRatio || 1);
        if (w !== lastW || h !== lastH) {
          canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
          canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); lastW = w; lastH = h;
        }
        const left = s.x - w / 2, top = s.y - h / 2;
        canvas.style.transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px)`;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1i(U.uCol, 0); gl.uniform1i(U.uNrm, 1);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texs[0]);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texs[1]);
        const fr = ((s.time || 0) / META.halfTurn * META.frames) % META.frames, fa = Math.floor(fr);
        gl.uniform4f(U.uFr, fa, (fa + 1) % META.frames, fr - fa, 0); gl.uniform2f(U.uGrid, META.cols, META.rows);
        gl.uniform2f(U.uSize, w, h);
        gl.uniform3f(U.uLight, s.light.x - left, s.light.y - top, s.light.z);
        gl.uniform1f(U.uPower, s.power); gl.uniform1f(U.uAlpha, s.alpha);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  /* Touch screens (and any browser where WebGL fails): the same turntable frames as a plain image sequence —
     no WebGL, no cursor light (there is no cursor). Two stacked layers cross-fade neighbouring frames. */
  const META_S = { frames: 90, cols: 10, rows: 9, halfTurn: 10, aspect: 320 / 209 };
  function createPlanetSprite(base) {
    const el = document.createElement('div');
    el.className = 'planet planet-sprite'; el.setAttribute('aria-hidden', 'true');
    const url = base + 'planet-turn-color.webp';
    const layer = () => { const d = document.createElement('div');
      d.style.cssText = `position:absolute;inset:0;background:url(${url}) no-repeat;background-size:${META_S.cols * 100}% ${META_S.rows * 100}%;`;
      el.appendChild(d); return d; };
    const a = layer(), b = layer();
    document.body.appendChild(el);
    const ready = new Promise((res, rej) => { const im = new Image(); im.onload = res; im.onerror = rej; im.src = url; });
    let ok = false; ready.then(() => ok = true, () => {});
    const pos = f => `${(f % META_S.cols) / (META_S.cols - 1) * 100}% ${Math.floor(f / META_S.cols) / (META_S.rows - 1) * 100}%`;
    let lastW = 0;
    return {
      canvas: el, ready,
      render(s) {
        if (!ok || s.alpha <= 0.001) { el.style.visibility = 'hidden'; return; }
        el.style.visibility = 'visible';
        const w = s.w, h = w / META_S.aspect;
        if (w !== lastW) { el.style.width = w + 'px'; el.style.height = h + 'px'; lastW = w; }
        el.style.transform = `translate(${(s.x - w / 2).toFixed(2)}px, ${(s.y - h / 2).toFixed(2)}px)`;
        el.style.opacity = s.alpha;
        const fr = ((s.time || 0) / META_S.halfTurn * META_S.frames) % META_S.frames, fa = Math.floor(fr);
        a.style.backgroundPosition = pos(fa); b.style.backgroundPosition = pos((fa + 1) % META_S.frames); b.style.opacity = fr - fa;
      },
    };
  }

  window.createPlanet = function (base) {
    const touch = matchMedia('(hover: none), (pointer: coarse)').matches || /[?&]sprite\b/.test(location.search);
    if (!touch) {
      try {
        const p = createPlanetGL(base);
        if (p) {
          // if the GL textures fail to load, swap to the image sequence
          let alt = null;
          const wrapped = { get canvas() { return (alt || p).canvas; },
            ready: p.ready.catch(() => { p.canvas.remove(); alt = createPlanetSprite(base); return alt.ready; }),
            render(s) { (alt || p).render(s); } };
          return wrapped;
        }
      } catch (e) { console.warn('planet GL failed, using image sequence', e); document.querySelectorAll('canvas.planet').forEach(c => c.remove()); }
    }
    return createPlanetSprite(base);
  };
})();
