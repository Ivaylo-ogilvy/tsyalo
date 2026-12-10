/* ЦЯЛО — metal logotype for the neon mode.
   The approved Blender model (4K baked colour / roughness / normal) lit by the same softbox studio,
   rendered as a 360° HDR from Blender. Transparent canvas over the page, centred where the flat logo is.
   Hover: the logo turns toward the cursor on springs (the calmer settings from the hero), idles with a
   slow sway, and the studio reflections sweep across it as it turns. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, Group, Box3, Vector3, MathUtils,
  SRGBColorSpace, AgXToneMapping, EquirectangularReflectionMapping, LinearSRGBColorSpace,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const MOTION = { followYaw: 0.7, followPitch: 0.315, stiffness: 38, damping: 7.5, idleSway: 0.126, roll: 0.0315 };

export function createMetalLogo({ base = 'metal/', logoWidth = () => 192, logoHeight = () => 30.85 } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'metal-logo';
  wrap.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  wrap.appendChild(canvas);
  document.body.appendChild(wrap);

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new Scene();
  const camera = new PerspectiveCamera(18, 1, 0.05, 50);
  const pivot = new Group(); scene.add(pivot);

  let model = null, ready = false, active = false, raf = 0, last = 0;
  const st = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, roll: 0 };
  const mouse = { x: 0, y: 0, has: false };
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.has = true; }, { passive: true });

  // canvas = the logo's footprint with room around it for the turn; the model at rest is exactly logo-sized
  const PAD_X = 1.55, PAD_Y = 6.0;
  let modelW = 1.2316;
  function layout() {
    const lw = logoWidth(), lh = logoHeight();
    const cw = Math.round(lw * PAD_X), ch = Math.round(lh * PAD_Y);
    wrap.style.width = cw + 'px'; wrap.style.height = ch + 'px';
    const dpr = Math.min(3, (devicePixelRatio || 1) * 2);          // supersampled: crisp bevels and hairlines
    renderer.setPixelRatio(dpr); renderer.setSize(cw, ch, false);
    camera.aspect = cw / ch;
    // distance so the model's width spans exactly lw pixels at rest
    const visW = modelW * cw / lw, hfov = 2 * Math.atan(Math.tan(MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
    camera.position.set(0, 0, (visW / 2) / Math.tan(hfov / 2));
    camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  }

  const load = Promise.all([
    new HDRLoader().loadAsync(base + 'studio.hdr'),
    new GLTFLoader().loadAsync(base + 'tsyalo-metal.glb'),
  ]).then(([hdr, gltf]) => {
    hdr.mapping = EquirectangularReflectionMapping; hdr.colorSpace = LinearSRGBColorSpace;
    const pm = new PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(hdr).texture;
    scene.environmentRotation.set(0, 0, 0);
    hdr.dispose(); pm.dispose();
    model = gltf.scene;
    const box = new Box3().setFromObject(model), c = box.getCenter(new Vector3()), s = box.getSize(new Vector3());
    model.position.sub(c); modelW = s.x;
    model.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material;
      m.envMapIntensity = 1.0;
      [m.map, m.metalnessMap, m.roughnessMap, m.normalMap].forEach(t => { if (t) t.anisotropy = renderer.capabilities.getMaxAnisotropy(); });
    });
    pivot.add(model);
    layout();
    renderer.compile(scene, camera);
    ready = true;
  });

  function step(now) {
    raf = requestAnimationFrame(step);
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    // target: turn toward the cursor (relative to the logo, normalised by the viewport), plus a slow idle sway
    const cx = innerWidth / 2, cy = innerHeight / 2;
    const tx = mouse.has ? MathUtils.clamp((mouse.x - cx) / cx, -1, 1) : 0;
    const ty = mouse.has ? MathUtils.clamp((mouse.y - cy) / cy, -1, 1) : 0;
    const sway = Math.sin(now / 2600) * MOTION.idleSway, swayP = Math.sin(now / 3700) * MOTION.idleSway * 0.35;
    const tYaw = tx * MOTION.followYaw + sway, tPitch = ty * MOTION.followPitch + swayP;
    st.vYaw += ((tYaw - st.yaw) * MOTION.stiffness - st.vYaw * MOTION.damping) * dt;
    st.vPitch += ((tPitch - st.pitch) * MOTION.stiffness - st.vPitch * MOTION.damping) * dt;
    st.yaw += st.vYaw * dt; st.pitch += st.vPitch * dt;
    st.roll = MathUtils.lerp(st.roll, MathUtils.clamp(-st.vYaw * MOTION.roll, -0.245, 0.245), 1 - Math.exp(-dt * 8));
    pivot.rotation.set(st.pitch, st.yaw, st.roll, 'YXZ');
    renderer.render(scene, camera);
  }

  async function show() {
    active = true;
    await load;
    if (!active) return;
    layout();
    if (!raf) { last = 0; raf = requestAnimationFrame(step); }
    wrap.classList.add('on');
  }
  function hide() {
    active = false;
    wrap.classList.remove('on');
    setTimeout(() => { if (!active && raf) { cancelAnimationFrame(raf); raf = 0; } }, 900);
  }
  addEventListener('resize', () => { if (ready) layout(); });
  return { show, hide, preload: () => load, el: wrap };
}
