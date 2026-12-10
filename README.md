# ЦЯЛО — carousel prototype

Live at https://tsyalo.vercel.app — every push to `main` redeploys it on Vercel.

- `index.html` — the carousel page
- `videos/`, `fonts/`, `img/` — its assets (loaded by relative path)

Local preview: run `npx serve .` here (opening the file directly won't play the videos in WebGL).

## Neon / metal mode
- `//MODE` (top left) switches the page to neon green and swaps the centre logo for the metal one; click again to go back. `?neon` opens straight into it.
- `metal/metal-logo.js` — the metal logo (three.js bundled in, no CDN); `metal/tsyalo-metal.glb` — the Blender model with 4K baked maps; `metal/studio.hdr` — the Blender softbox studio as a 360° image (the reflections).
- `src/` — sources: `metal-logo.src.js` (bundle with `npx esbuild src/metal-logo.src.js --bundle --format=esm --minify --outfile=metal/metal-logo.js` after `npm i three esbuild`), and the Blender scripts that build/render (`metal_logo.py`) and export (`export_web.py`) the model.
