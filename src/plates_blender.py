"""ЦЯЛО — metal nav plates (ЗА НАС / ПРОЕКТИ / КОНТАКТ): embossed type on a metal plate, built in the approved
planet scene so material, studio lights and camera are identical. One row is rendered at the planet's scale
(so the faces get the same chrome banding) and sliced into one image per plate."""
import bpy, bmesh, math, os
from mathutils import Matrix, Vector
OUT = os.environ.get('OUT', '/home/claude/work/plates'); SAMPLES = int(os.environ.get('SAMPLES', 96))
W, Hpx = int(os.environ.get('W', 1800)), int(os.environ.get('H', 300))
WORDS = ['ЗА НАС', 'ПРОЕКТИ', 'КОНТАКТ']
bpy.ops.wm.open_mainfile(filepath='/home/claude/work/planet/tsyalo_planet.blend')
scn = bpy.context.scene
mat = bpy.data.materials['Tsyalo_planet_silver']
def satin_metal(name, face_base, face_rough, edge_rough=0.06):
    """Planet silver, but readable: flat faces are satin (steady tone, no mirror bands), bevels/walls stay
    mirror-polished so the light plays on the strokes. A faint horizontal brushing on the faces."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links
    for n in list(N): N.remove(n)
    tc = N.new('ShaderNodeTexCoord'); g = N.new('ShaderNodeNewGeometry')
    sx = N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Normal'], sx.inputs[0])
    ab = N.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; L.new(sx.outputs['Y'], ab.inputs[0])
    wall = N.new('ShaderNodeMapRange'); wall.inputs['From Min'].default_value = 0.97; wall.inputs['From Max'].default_value = 0.6
    L.new(ab.outputs[0], wall.inputs['Value'])                                    # 0 on flat faces, 1 on bevels/walls
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2.0, 2.0, 900.0); L.new(tc.outputs['Object'], mp.inputs['Vector'])
    br = N.new('ShaderNodeTexNoise'); br.inputs['Scale'].default_value = 1.0; br.inputs['Detail'].default_value = 1.0; L.new(mp.outputs['Vector'], br.inputs['Vector'])
    brr = N.new('ShaderNodeMapRange'); brr.inputs['To Min'].default_value = face_rough - 0.04; brr.inputs['To Max'].default_value = face_rough + 0.04
    L.new(br.outputs['Fac'], brr.inputs['Value'])
    rmix = N.new('ShaderNodeMix'); rmix.data_type = 'FLOAT'; rmix.inputs['B'].default_value = edge_rough
    L.new(wall.outputs['Result'], rmix.inputs['Factor']); L.new(brr.outputs['Result'], rmix.inputs['A'])
    cmix = N.new('ShaderNodeMix'); cmix.data_type = 'RGBA'
    cmix.inputs['A'].default_value = (face_base, face_base, face_base * 1.01, 1); cmix.inputs['B'].default_value = (0.92, 0.92, 0.93, 1)
    L.new(wall.outputs['Result'], cmix.inputs['Factor'])
    bs = N.new('ShaderNodeBsdfPrincipled'); bs.inputs['Metallic'].default_value = 1.0
    L.new(cmix.outputs['Result'], bs.inputs['Base Color']); L.new(rmix.outputs['Result'], bs.inputs['Roughness'])
    o = N.new('ShaderNodeOutputMaterial'); L.new(bs.outputs['BSDF'], o.inputs['Surface'])
    return m
mat_plate = satin_metal('Plate_satin', float(os.environ.get('PB_', 0.30)), float(os.environ.get('PR_', 0.42)))
mat_type = satin_metal('Type_satin', float(os.environ.get('TB_', 0.97)), float(os.environ.get('TR_', 0.30)))
bpy.data.objects.remove(bpy.data.objects['Tsyalo_planet'], do_unlink=True)
font = bpy.data.fonts.load('/home/claude/work/plates/tsyalo-mono-500.ttf')
H = float(os.environ.get('PH', 0.058))   # plate height (world): half the planet scale → each plate mirrors a smooth slice of the studio
PAD, GAP = 0.22 * H, 0.21 * H     # side padding and gap between plates (from the layout)
T = 0.16 * H                      # plate thickness
PB = 0.022 * H                    # plate bevel: crisp, like the planet
E = 0.10 * H                      # emboss height of the type
TB = 0.035 * H                    # rounded bevel on the type (grows outward)

def mesh_from(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    return me

def make_text(word):
    cu = bpy.data.curves.new('T_' + word, 'FONT'); cu.body = word; cu.font = font
    cu.size = 1.0; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 24
    ob = bpy.data.objects.new('T_' + word, cu); scn.collection.objects.link(ob)
    return ob

# measure: cap height of the font at size 1 (using a cap-only word)
probe = make_text('НАС'); me = mesh_from(probe)
zs = [v.co.y for v in me.vertices]; CAP1 = max(zs) - min(zs)
bpy.data.objects.remove(probe, do_unlink=True); bpy.data.meshes.remove(me)
SIZE = 0.60 * H / CAP1            # cap height = 60 % of the plate height (fills the plate as in the layout)

pieces = []
for word in WORDS:
    ob = make_text(word); cu = ob.data; cu.size = SIZE
    cu.extrude = max(1e-5, E / 2 - TB); cu.bevel_mode = 'ROUND'; cu.bevel_depth = TB; cu.bevel_resolution = 6; cu.offset = 0.0   # outward bevel: no spikes on overlapping glyph contours
    me = mesh_from(ob); bpy.data.objects.remove(ob, do_unlink=True)
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]
    tw = max(xs) - min(xs); cx = (max(xs) + min(xs)) / 2; cy = (max(ys) + min(ys)) / 2
    me.transform(Matrix.Translation((-cx, -cy, 0)))
    pieces.append((word, me, tw + 2 * PAD))

total = sum(p[2] for p in pieces) + GAP * (len(pieces) - 1)
x = -total / 2
for word, tme, pw in pieces:
    xc = x + pw / 2
    # plate: box with a crisp bevel, front face at y = 0
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * pw, v.co.y * T + T / 2, v.co.z * H))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=PB, segments=4, profile=0.5, affect='EDGES')
    pm = bpy.data.meshes.new('Plate_' + word); bm.to_mesh(pm); bm.free()
    po = bpy.data.objects.new('Plate_' + word, pm); scn.collection.objects.link(po)
    po.location = (xc, 0, 0); pm.materials.append(mat_plate)
    for f in pm.polygons: f.use_smooth = True
    # type: stands up (XZ plane), raised from the plate face toward the camera
    tme.transform(Matrix.Rotation(math.radians(90), 4, 'X'))
    to = bpy.data.objects.new('Type_' + word, tme); scn.collection.objects.link(to)
    to.location = (xc, -E / 2 + 0.002 * H, 0); tme.materials.clear(); tme.materials.append(mat_type)
    for ob in (po, to):
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35)); ob.select_set(False)
    x += pw + GAP
print('ROW', round(total, 4), 'H', H, 'widths', [round(p[2] / H, 3) for p in pieces], flush=True)

cam = scn.camera; cam.location = (0.0, -3.6, 0.0)
cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
r = scn.render; r.resolution_x, r.resolution_y = W, Hpx; r.film_transparent = True
scn.cycles.samples = SAMPLES
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
r.filepath = os.path.join(OUT, 'plates_row.png')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'tsyalo_plates.blend'))
bpy.ops.render.render(write_still=True)
if os.environ.get('MASK'):
    em = bpy.data.materials.new('MaskW'); em.use_nodes = True; t = em.node_tree; t.nodes.clear()
    e = t.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = 1; oo = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(e.outputs[0], oo.inputs[0])
    ek = bpy.data.materials.new('MaskK'); ek.use_nodes = True; t = ek.node_tree; t.nodes.clear()
    e = t.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (0, 0, 0, 1); oo = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(e.outputs[0], oo.inputs[0])
    for ob in scn.objects:
        if ob.name.startswith('Type_'): ob.data.materials.clear(); ob.data.materials.append(em)
        elif ob.name.startswith('Plate_'): ob.data.materials.clear(); ob.data.materials.append(ek)
        elif ob.type == 'MESH': ob.hide_render = True
    vs = scn.view_settings; vs.view_transform = 'Standard'; vs.look = 'None'
    scn.cycles.samples = 4; scn.cycles.use_denoising = False
    r.filepath = os.path.join(OUT, 'plates_mask.png'); bpy.ops.render.render(write_still=True)
print('DONE', flush=True)
