/* ЦЯЛО — scroll hero: the metal logotype, full-screen transparent canvas.
   The approved Blender model (4K baked maps) lit by the Blender softbox studio (360° HDR).
   The page drives it every frame with set({ x, y, w, hover, flat, alpha }):
     x, y   centre on screen (css px), w  width on screen (css px)
     hover  0..1 how much it turns toward the cursor, flat 0..1 how much its depth is pressed flat,
     alpha  0..1 opacity (it hands over to the flat neon logo at the end of the scroll).
   Loading reports real byte progress for the page's 0–100 % loader. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, Group, Box3, Vector3, MathUtils,
  SRGBColorSpace, AgXToneMapping, EquirectangularReflectionMapping, LinearSRGBColorSpace,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const MOTION = { followYaw: 0.7, followPitch: 0.315, stiffness: 38, damping: 7.5, idleSway: 0.126, roll: 0.0315 };

async function fetchWithProgress(url, onp) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp(total ? got / total : 0.5); }
  onp(1);
  return URL.createObjectURL(new Blob(parts));
}

export function createHeroMetal({ base = 'metal/', onProgress = () => {} } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'hero-metal';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new Scene();
  const camera = new PerspectiveCamera(16, 1, 0.1, 100);
  camera.position.set(0, 0, 10);
  const pivot = new Group(); scene.add(pivot);
  const inner = new Group(); pivot.add(inner);
  let modelW = 1.2316, W = 0, H = 0;

  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(Math.min(2.5, Math.max(1.5, (devicePixelRatio || 1) * 1.25)));   // supersampled on 1× screens, native+ on retina
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  resize(); addEventListener('resize', resize);

  // loading with real progress (HDR + GLB), weighted by size
  const prog = { hdr: 0, glb: 0 };
  const report = () => onProgress(prog.hdr * 0.45 + prog.glb * 0.55);
  const load = Promise.all([
    fetchWithProgress(base + 'studio.hdr', p => { prog.hdr = p; report(); }),
    fetchWithProgress(base + 'tsyalo-metal.glb', p => { prog.glb = p; report(); }),
  ]).then(async ([hdrUrl, glbUrl]) => {
    const [hdr, gltf] = await Promise.all([new HDRLoader().loadAsync(hdrUrl), new GLTFLoader().loadAsync(glbUrl)]);
    hdr.mapping = EquirectangularReflectionMapping; hdr.colorSpace = LinearSRGBColorSpace;
    const pm = new PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(hdr).texture;
    hdr.dispose(); pm.dispose();
    const model = gltf.scene, box = new Box3().setFromObject(model);
    model.position.sub(box.getCenter(new Vector3())); modelW = box.getSize(new Vector3()).x;
    const an = renderer.capabilities.getMaxAnisotropy();
    model.traverse(o => { if (o.isMesh) { const m = o.material; m.envMapIntensity = 1; [m.map, m.metalnessMap, m.roughnessMap, m.normalMap].forEach(t => t && (t.anisotropy = an)); } });
    inner.add(model);
    renderer.compile(scene, camera);
  });

  const st = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, roll: 0 };
  const mouse = { x: 0, y: 0, has: false };
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; mouse.x = e.clientX; mouse.y = e.clientY; mouse.has = true; }, { passive: true });
  const tgt = { x: 0, y: 0, w: 1000, hover: 1, flat: 0, alpha: 1 };
  let last = 0;
  function set(o) { Object.assign(tgt, o); }

  function render(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    canvas.style.opacity = tgt.alpha;
    if (tgt.alpha <= 0.001 || !inner.children.length) return;
    // springs toward the cursor (relative to the logo), slow idle sway, both scaled by `hover`
    const tx = mouse.has ? MathUtils.clamp((mouse.x - tgt.x) / (W / 2), -1, 1) : 0;
    const ty = mouse.has ? MathUtils.clamp((mouse.y - tgt.y) / (H / 2), -1, 1) : 0;
    const sway = Math.sin(now / 2600) * MOTION.idleSway, swayP = Math.sin(now / 3700) * MOTION.idleSway * 0.35;
    const tYaw = (tx * MOTION.followYaw + sway) * tgt.hover, tPitch = (ty * MOTION.followPitch + swayP) * tgt.hover;
    st.vYaw += ((tYaw - st.yaw) * MOTION.stiffness - st.vYaw * MOTION.damping) * dt;
    st.vPitch += ((tPitch - st.pitch) * MOTION.stiffness - st.vPitch * MOTION.damping) * dt;
    st.yaw += st.vYaw * dt; st.pitch += st.vPitch * dt;
    st.roll = MathUtils.lerp(st.roll, MathUtils.clamp(-st.vYaw * MOTION.roll, -0.245, 0.245), 1 - Math.exp(-dt * 8));
    pivot.rotation.set(st.pitch, st.yaw, st.roll * tgt.hover, 'YXZ');
    // size: the model spans w css px; depth pressed toward flat as it shrinks into the neon logo
    const visH = 2 * camera.position.z * Math.tan(MathUtils.degToRad(camera.fov) / 2);
    const s = tgt.w * (visH / H) / modelW;
    inner.scale.set(s, s, s * Math.max(0.02, 1 - tgt.flat));
    // position by lens shift, so the perspective stays centred on the logo as it travels
    camera.setViewOffset(W, H, W / 2 - tgt.x, H / 2 - tgt.y, W, H);
    renderer.render(scene, camera);
  }
  return { set, render, ready: load, canvas };
}
