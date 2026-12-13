"""Цяло — polished silver planet mark (from planet.svg), studio-lit, colourless. Same build as the logotype.
Geometry from the merged SVG outline; soft rounded bevels; mirror-polished faces, brushed walls;
subtle imperfections layered as a 'label' (mixed shader with an opacity mask), custom studio lighting:
gradient softboxes + strip lights, no HDRI. Renders a hero still (+ transparent PNG) and saves the .blend."""
import bpy, bmesh, math, os, time
from mathutils import Matrix, Vector
OUT = os.environ.get('OUT', '/home/claude/work/metal')
W, H = int(os.environ.get('W', 1600)), int(os.environ.get('H', 640))
SAMPLES = int(os.environ.get('SAMPLES', 64))
SHOT = os.environ.get('SHOT', 'front')
os.makedirs(OUT, exist_ok=True); T0 = time.time()
def log(*a): print(f'[{time.time()-T0:6.1f}s]', *a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

# ---------------- geometry ----------------
bpy.ops.import_curve.svg(filepath=os.environ.get('SVG', '/home/claude/work/planet_src.svg'))
cu = [o for o in scn.objects if o.type == 'CURVE'][0]
bpy.context.view_layer.objects.active = cu; cu.select_set(True)
cu.data.dimensions = '3D'; bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
cd = cu.data; cd.dimensions = '2D'; cd.fill_mode = 'BOTH'; cd.resolution_u = 32
s = 1.2316315 / cu.dimensions.x
U = 1.2316315 / 136.559           # world units per SVG unit (planet is 136.6 × 87.9)
BEV = float(os.environ.get('BEVU', 0.42)) * U    # crisp, fine bevel: keeps the vector's sharp corners
HALF = float(os.environ.get('DEPTHU', 5.0)) * U / 2   # total depth in SVG units (stroke width ≈ 4.5–6)
cd.extrude = (HALF - BEV) / s
cd.bevel_mode = 'ROUND'; cd.bevel_depth = BEV / s; cd.bevel_resolution = 8; cd.offset = -BEV / s
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(cu.evaluated_get(dg), depsgraph=dg)
mo = bpy.data.objects.new('Tsyalo_planet', me); scn.collection.objects.link(mo)
bpy.data.objects.remove(cu, do_unlink=True)
me.transform(Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Scale(s, 4))
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
lo = [min(v.co[i] for v in me.vertices) for i in range(3)]; hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
me.transform(Matrix.Translation([-(lo[i] + hi[i]) / 2 for i in range(3)]))
me.materials.clear()
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = mo; mo.select_set(True)
# keep the flat faces truly flat: sharp edge where a face meets its bevel, smooth around the bevel itself
bm = bmesh.new(); bm.from_mesh(me)
for e in bm.edges:
    if len(e.link_faces) == 2:
        a, b = (abs(f.normal.y) > 0.9995 for f in e.link_faces)
        if a != b: e.smooth = False
bm.to_mesh(me); bm.free()
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(30), keep_sharp_edges=True)
log('mesh', len(me.vertices), 'verts', [round(hi[i]-lo[i], 4) for i in range(3)])

# ---------------- material: polished silver ----------------
mat = bpy.data.materials.new('Tsyalo_planet_silver'); mat.use_nodes = True
nt = mat.node_tree; N = nt.nodes; L = nt.links
for n in list(N): N.remove(n)
def node(t, x, y, **kw):
    n = N.new(t); n.location = (x, y)
    for k, v in kw.items():
        if k in n.inputs: n.inputs[k].default_value = v
        else: setattr(n, k, v)
    return n
tc = node('ShaderNodeTexCoord', -1800, 0)
# which surfaces are walls (normal ⟂ to the view axis Y) vs faces (normal ∥ Y)
sepn = node('ShaderNodeSeparateXYZ', -1550, 500); L.new(tc.outputs['Normal'], sepn.inputs[0])
absy = node('ShaderNodeMath', -1350, 500, operation='ABSOLUTE'); L.new(sepn.outputs['Y'], absy.inputs[0])
wall = node('ShaderNodeMapRange', -1150, 500); wall.inputs['From Min'].default_value = 0.9; wall.inputs['From Max'].default_value = 0.2
L.new(absy.outputs[0], wall.inputs['Value'])                        # 1 on walls, 0 on faces
# brushed walls: fine lines that run around the perimeter (vary only with depth Y)
mapb = node('ShaderNodeMapping', -1550, 200); mapb.inputs['Scale'].default_value = (1.5, 260, 1.5)
L.new(tc.outputs['Object'], mapb.inputs['Vector'])
brush = node('ShaderNodeTexNoise', -1350, 200); brush.inputs['Scale'].default_value = 1.0; brush.inputs['Detail'].default_value = 0.0; brush.inputs['Roughness'].default_value = 0.5
L.new(mapb.outputs['Vector'], brush.inputs['Vector'])
# base polish: faces near-mirror, walls satin-brushed
r_face = 0.055
r_wall = node('ShaderNodeMapRange', -1100, 200); r_wall.inputs['To Min'].default_value = 0.14; r_wall.inputs['To Max'].default_value = 0.19
L.new(brush.outputs['Fac'], r_wall.inputs['Value'])
r_mix = node('ShaderNodeMix', -850, 250, data_type='FLOAT'); r_mix.inputs['A'].default_value = r_face
L.new(wall.outputs['Result'], r_mix.inputs['Factor']); L.new(r_wall.outputs['Result'], r_mix.inputs['B'])
# whisper of polish unevenness across faces
und = node('ShaderNodeTexNoise', -1350, -50); und.inputs['Scale'].default_value = 9; und.inputs['Detail'].default_value = 3
L.new(tc.outputs['Object'], und.inputs['Vector'])
und_r = node('ShaderNodeMapRange', -1100, -50); und_r.inputs['To Min'].default_value = -0.012; und_r.inputs['To Max'].default_value = 0.012
L.new(und.outputs['Fac'], und_r.inputs['Value'])
r_sum = node('ShaderNodeMath', -650, 200, operation='ADD', use_clamp=True); L.new(r_mix.outputs['Result'], r_sum.inputs[0]); L.new(und_r.outputs['Result'], r_sum.inputs[1])
# brushed lines also in the normal, very lightly, walls only
bb = node('ShaderNodeMath', -1100, 50, operation='MULTIPLY'); L.new(brush.outputs['Fac'], bb.inputs[0]); L.new(wall.outputs['Result'], bb.inputs[1])
bump_b = node('ShaderNodeBump', -650, -150); bump_b.inputs['Strength'].default_value = 0.012; bump_b.inputs['Distance'].default_value = 0.0002
L.new(bb.outputs[0], bump_b.inputs['Height'])
silver = node('ShaderNodeBsdfPrincipled', -300, 300)
silver.inputs['Base Color'].default_value = (0.91, 0.91, 0.91, 1); silver.inputs['Metallic'].default_value = 1.0
L.new(r_sum.outputs[0], silver.inputs['Roughness']); L.new(bump_b.outputs['Normal'], silver.inputs['Normal'])
# ---- imperfection 'label': smudges + hairline scratches, mixed in through an opacity mask ----
smud = node('ShaderNodeTexNoise', -1550, -400); smud.inputs['Scale'].default_value = 4.5; smud.inputs['Detail'].default_value = 8; smud.inputs['Roughness'].default_value = 0.65
L.new(tc.outputs['Object'], smud.inputs['Vector'])
smud_m = node('ShaderNodeMapRange', -1300, -400); smud_m.inputs['From Min'].default_value = 0.56; smud_m.inputs['From Max'].default_value = 0.72
L.new(smud.outputs['Fac'], smud_m.inputs['Value'])
scr_masks = []
for k, (ang, sc) in enumerate([(0.35, 520), (-0.9, 700), (1.4, 610)]):      # three hairline scratch families
    mp = node('ShaderNodeMapping', -1550, -650 - 220 * k); mp.inputs['Rotation'].default_value = (0, ang, 0); mp.inputs['Scale'].default_value = (sc, 3, 6)
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    nz = node('ShaderNodeTexNoise', -1350, -650 - 220 * k); nz.inputs['Scale'].default_value = 1; nz.inputs['Detail'].default_value = 1
    L.new(mp.outputs['Vector'], nz.inputs['Vector'])
    ln = node('ShaderNodeMapRange', -1150, -650 - 220 * k); ln.inputs['From Min'].default_value = 0.715; ln.inputs['From Max'].default_value = 0.74
    L.new(nz.outputs['Fac'], ln.inputs['Value'])
    gate = node('ShaderNodeTexNoise', -1350, -760 - 220 * k); gate.inputs['Scale'].default_value = 3 + k; L.new(tc.outputs['Object'], gate.inputs['Vector'])
    gr = node('ShaderNodeMapRange', -1150, -760 - 220 * k); gr.inputs['From Min'].default_value = 0.55; gr.inputs['From Max'].default_value = 0.66
    L.new(gate.outputs['Fac'], gr.inputs['Value'])
    gm = node('ShaderNodeMath', -950, -700 - 220 * k, operation='MULTIPLY'); L.new(ln.outputs['Result'], gm.inputs[0]); L.new(gr.outputs['Result'], gm.inputs[1])
    scr_masks.append(gm)
scr = node('ShaderNodeMath', -750, -700, operation='MAXIMUM'); L.new(scr_masks[0].outputs[0], scr.inputs[0]); L.new(scr_masks[1].outputs[0], scr.inputs[1])
scr2 = node('ShaderNodeMath', -600, -700, operation='MAXIMUM'); L.new(scr.outputs[0], scr2.inputs[0]); L.new(scr_masks[2].outputs[0], scr2.inputs[1])
# opacity: smudges at 18 %, scratches at 35 % — kept faint so they never read as dirt
sm_op = node('ShaderNodeMath', -750, -400, operation='MULTIPLY'); sm_op.inputs[1].default_value = 0.10; L.new(smud_m.outputs['Result'], sm_op.inputs[0])
sc_op = node('ShaderNodeMath', -450, -700, operation='MULTIPLY'); sc_op.inputs[1].default_value = 0.35; L.new(scr2.outputs[0], sc_op.inputs[0])
opac = node('ShaderNodeMath', -300, -500, operation='MAXIMUM', use_clamp=True); L.new(sm_op.outputs[0], opac.inputs[0]); L.new(sc_op.outputs[0], opac.inputs[1])
label = node('ShaderNodeBsdfPrincipled', -300, -150)
label.inputs['Base Color'].default_value = (0.86, 0.86, 0.86, 1); label.inputs['Metallic'].default_value = 1.0; label.inputs['Roughness'].default_value = 0.32
L.new(bump_b.outputs['Normal'], label.inputs['Normal'])
onface = node('ShaderNodeMath', -150, -500, operation='SUBTRACT'); onface.inputs[0].default_value = 1.0; L.new(wall.outputs['Result'], onface.inputs[1])
opac_f = node('ShaderNodeMath', -50, -450, operation='MULTIPLY'); L.new(opac.outputs[0], opac_f.inputs[0]); L.new(onface.outputs[0], opac_f.inputs[1])
mixs = node('ShaderNodeMixShader', 0, 150); L.new(opac_f.outputs[0], mixs.inputs['Fac']); L.new(silver.outputs['BSDF'], mixs.inputs[1]); L.new(label.outputs['BSDF'], mixs.inputs[2])
out = node('ShaderNodeOutputMaterial', 250, 150); L.new(mixs.outputs['Shader'], out.inputs['Surface'])
me.materials.append(mat)

# ---------------- studio: gradient softboxes + strips, invisible to camera ----------------
world = bpy.data.worlds.new('Studio'); scn.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.05, 0.05, 0.05, 1)
def softbox(name, size, loc, strength, grad=True, axis='X', soft_edge=True, stops=((0.25, 0.55), (0.5, 1.0), (0.75, 0.55))):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc); p = bpy.context.object; p.name = name
    p.scale = (size[0], size[1], 1)
    p.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('Z', 'Y').to_euler()
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    o = t.nodes.new('ShaderNodeOutputMaterial'); e = t.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = strength
    t.links.new(e.outputs[0], o.inputs[0])
    if grad:   # soft gradient across the box: hot centre line falling off to the edges
        tcn = t.nodes.new('ShaderNodeTexCoord'); sx = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(tcn.outputs['UV'], sx.inputs[0])
        cr = t.nodes.new('ShaderNodeValToRGB'); r = cr.color_ramp; r.interpolation = 'B_SPLINE'
        r.elements[0].position = 0.0; r.elements[0].color = (0.05, 0.05, 0.05, 1); r.elements[1].position = 1.0; r.elements[1].color = (0.05, 0.05, 0.05, 1)
        for pos, v in stops: el = r.elements.new(pos); el.color = (v, v, v, 1)
        t.links.new(sx.outputs[axis], cr.inputs['Fac']); t.links.new(cr.outputs['Color'], e.inputs['Color'])
    p.data.materials.append(m)
    p.visible_camera = False; p.visible_shadow = False
    return p
softbox('Top_softbox', (6.0, 2.4), (0.0, -0.6, 3.2), 9.0, axis='Y')          # broad overhead, gradient front→back
softbox('Strip_left', (0.7, 4.5), (-3.2, -1.2, 0.6), 14.0, axis='X')          # tall strip, gradient across
softbox('Strip_right', (0.7, 4.5), (3.4, 0.6, 0.9), 11.0, axis='X')           # tall strip, behind-right kicker
softbox('Front_card', (5.0, 1.2), (0.3, -3.4, -1.4), 2.6, axis='Y')           # low front card: fills the lower bevels
softbox('Floor_bounce', (8.0, 8.0), (0.0, 0.0, -3.0), 0.9, grad=False)       # faint grey bounce so blacks keep shape
# big card behind the camera: the flat faces mirror it. Horizontal chrome bands (bright sky, dark horizon band,
# hairline, dark floor, soft lift) — the high-contrast banding that makes polished silver read as chrome.
softbox('Camera_wall', (3.4, 9.0), (0.0, -7.5, 0.0), 2.2, axis='X',
        stops=((0.08, 0.22), (0.22, 0.03), (0.36, 0.02), (0.47, 0.55), (0.52, 1.0), (0.56, 0.12), (0.68, 0.05), (0.84, 0.9), (0.95, 0.6)))
softbox('Wall_glint', (0.35, 3.4), (-1.6, -7.2, 0.0), 6.0, axis='X')          # vertical glint card: a bright diagonal accent on the left
softbox('Side_card_L', (5.0, 4.0), (-6.5, -5.0, 0.8), 1.8, axis='X', stops=((0.2, 0.15), (0.45, 1.0), (0.6, 0.35), (0.8, 0.7)))   # angled views mirror these
softbox('Low_card_L', (6.0, 2.5), (-3.5, -4.5, -2.4), 1.4, axis='Y', stops=((0.3, 0.4), (0.55, 1.0), (0.75, 0.3)))
softbox('Back_rim', (4.0, 0.25), (0.0, 3.0, 1.2), 30.0, axis='Y')            # thin hairline rim on top edges

# ---------------- camera ----------------
cam = bpy.data.cameras.new('Cam'); cam.lens = 85; cam.dof.use_dof = False
co = bpy.data.objects.new('Cam', cam); scn.collection.objects.link(co); scn.camera = co
shots = {'front': ((0.0, -3.6, 0.0), (0, 0, 0)), 'three_q': ((1.5, -3.25, 0.75), (0.0, 0, 0)), 'turned': ((2.7, -2.3, 0.3), (0.0, 0, 0))}
loc, tgt = shots[SHOT]
co.location = loc; co.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()

# ---------------- render settings: crisp, contrasty, restrained bloom ----------------
r = scn.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = W, H; r.film_transparent = True
cy = scn.cycles; cy.device = 'CPU'; cy.samples = SAMPLES; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
cy.max_bounces = 12; cy.glossy_bounces = 8; cy.caustics_reflective = False; cy.filter_width = 1.2
scn.view_settings.view_transform = 'AgX'
try: scn.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
r.filepath = os.path.join(OUT, f'render_{SHOT}.png')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'tsyalo_planet.blend'))
log('rendering', SHOT, W, H, SAMPLES)
bpy.ops.render.render(write_still=True)
log('done')
