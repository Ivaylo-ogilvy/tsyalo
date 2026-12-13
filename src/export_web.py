"""Export the approved silver logotype for the web:
 - same geometry/material as metal_logo.py (exec'd up to the camera section)
 - UV unwrap; bake effective base colour, effective roughness (polish + brushing + smudge/scratch label)
   and the brushing normal to RES² maps; pack ORM; GLB with JPEG textures and the sharp/smooth split normals
 - the softbox studio rendered as a 360° HDR from the logo's position (three.js equirect convention:
   image centre = +X, right = −Y (the logo's front), up = +Z)"""
import os, time
SRC = open(os.environ.get('SRCFILE', '/home/claude/work/metal_logo.py')).read().split('# ---------------- camera')[0]
exec(SRC)                                     # builds mesh `mo`/`me`, material nodes, softboxes
import numpy as np
RES = int(os.environ.get('RES', 4096))
OUT = os.environ.get('OUT', '/home/claude/work/web_export'); os.makedirs(OUT, exist_ok=True)

# ---------- UVs ----------
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = mo; mo.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0.003, area_weight=1.0, correct_aspect=True)
try: bpy.ops.uv.pack_islands(rotate=True, margin=0.002, shape_method='CONCAVE')
except Exception: bpy.ops.uv.pack_islands(rotate=True, margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')
log('uv')

# ---------- effective channels as emission sources ----------
eff_r = node('ShaderNodeMix', 300, -300, data_type='FLOAT'); eff_r.inputs['B'].default_value = 0.32
L.new(opac_f.outputs[0], eff_r.inputs['Factor']); L.new(r_sum.outputs[0], eff_r.inputs['A'])
eff_c = node('ShaderNodeMix', 300, -500, data_type='RGBA'); eff_c.inputs['A'].default_value = (0.91, 0.91, 0.91, 1); eff_c.inputs['B'].default_value = (0.86, 0.86, 0.86, 1)
L.new(opac_f.outputs[0], eff_c.inputs['Factor'])
emi = node('ShaderNodeEmission', 500, -300)
tex = node('ShaderNodeTexImage', 700, -400)
for n in N: n.select = False
tex.select = True; N.active = tex
scn.render.engine = 'CYCLES'; cy = scn.cycles; cy.device = 'CPU'
for o in scn.objects:
    if o is not mo: o.hide_render = True        # bakes see only the logo
def new_img(name, non_color):
    im = bpy.data.images.new(name, RES, RES, alpha=False); im.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'; return im
def bake(kind, img, samples, src=None):
    tex.image = img
    for l in list(out.inputs['Surface'].links): L.remove(l)
    if src is not None: L.new(src, emi.inputs['Color']); L.new(emi.outputs['Emission'], out.inputs['Surface'])
    else: L.new(mixs.outputs['Shader'], out.inputs['Surface'])
    cy.samples = samples; t = time.time()
    if kind == 'NORMAL': bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=24)
    else: bpy.ops.object.bake(type='EMIT', margin=24)
    log('baked', img.name, f'{time.time()-t:.0f}s')
col_img = new_img('basecolor', False); bake('EMIT', col_img, 4, eff_c.outputs['Result'])
rgh_img = new_img('roughness', True);  bake('EMIT', rgh_img, 4, eff_r.outputs['Result'])
nrm_img = new_img('normal', True);     bake('NORMAL', nrm_img, 4)
def px(im): a = np.empty(RES * RES * 4, dtype=np.float32); im.pixels.foreach_get(a); return a.reshape(RES, RES, 4)
orm = np.ones((RES, RES, 4), dtype=np.float32); orm[..., 1] = px(rgh_img)[..., 0]; orm[..., 2] = 1.0
orm_img = bpy.data.images.new('orm', RES, RES, alpha=False); orm_img.colorspace_settings.name = 'Non-Color'; orm_img.pixels.foreach_set(orm.ravel())
for im in (col_img, rgh_img, nrm_img, orm_img):
    im.filepath_raw = os.path.join(OUT, im.name + '.png'); im.file_format = 'PNG'; im.save()
log('maps saved')

# ---------- clean glTF material ----------
gm = bpy.data.materials.new('Tsyalo_silver_web'); gm.use_nodes = True; g = gm.node_tree; GN = g.nodes; GL = g.links
for n in list(GN): GN.remove(n)
gb = GN.new('ShaderNodeBsdfPrincipled'); go = GN.new('ShaderNodeOutputMaterial'); GL.new(gb.outputs['BSDF'], go.inputs['Surface'])
tcol = GN.new('ShaderNodeTexImage'); tcol.image = col_img; GL.new(tcol.outputs['Color'], gb.inputs['Base Color'])
torm = GN.new('ShaderNodeTexImage'); torm.image = orm_img; sep = GN.new('ShaderNodeSeparateColor'); GL.new(torm.outputs['Color'], sep.inputs['Color'])
GL.new(sep.outputs['Green'], gb.inputs['Roughness']); GL.new(sep.outputs['Blue'], gb.inputs['Metallic'])
tn = GN.new('ShaderNodeTexImage'); tn.image = nrm_img; nm = GN.new('ShaderNodeNormalMap'); GL.new(tn.outputs['Color'], nm.inputs['Color']); GL.new(nm.outputs['Normal'], gb.inputs['Normal'])
me.materials.clear(); me.materials.append(gm)
bpy.ops.object.select_all(action='DESELECT'); mo.select_set(True); bpy.context.view_layer.objects.active = mo
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'tsyalo-metal.glb'), export_format='GLB', use_selection=True,
                          export_image_format='JPEG', export_jpeg_quality=95, export_yup=True, export_apply=True,
                          export_texcoords=True, export_normals=True, export_tangents=True, export_materials='EXPORT')
log('glb', os.path.getsize(os.path.join(OUT, 'tsyalo-metal.glb')) // 1024, 'KB')

# ---------- 360° studio HDR (the softboxes as the reflections see them) ----------
mo.hide_render = True
for o in scn.objects:
    if o.type == 'MESH' and o is not mo: o.hide_render = False; o.visible_camera = True
cam = bpy.data.cameras.new('Pano'); cam.type = 'PANO'
try: cam.panorama_type = 'EQUIRECTANGULAR'
except Exception: cam.cycles.panorama_type = 'EQUIRECTANGULAR'
pc = bpy.data.objects.new('Pano', cam); scn.collection.objects.link(pc); scn.camera = pc
pc.location = (0, 0, 0)
pc.rotation_euler = (math.radians(90), 0, math.radians(-90))   # look along +X, up +Z
r = scn.render; r.resolution_x, r.resolution_y, r.resolution_percentage = 2048, 1024, 100; r.film_transparent = False
cy.samples = 64; cy.use_denoising = True
scn.view_settings.view_transform = 'Standard'; scn.view_settings.look = 'None'
r.image_settings.file_format = 'HDR'; r.filepath = os.path.join(OUT, 'studio.hdr')
bpy.ops.render.render(write_still=True)
log('hdr', os.path.getsize(os.path.join(OUT, 'studio.hdr')) // 1024, 'KB')
mo.hide_render = False
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'tsyalo_metal_web.blend'))
log('done')
