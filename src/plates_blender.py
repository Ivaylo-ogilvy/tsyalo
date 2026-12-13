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
    po.location = (xc, 0, 0); pm.materials.append(mat)
    for f in pm.polygons: f.use_smooth = True
    # type: stands up (XZ plane), raised from the plate face toward the camera
    tme.transform(Matrix.Rotation(math.radians(90), 4, 'X'))
    to = bpy.data.objects.new('Type_' + word, tme); scn.collection.objects.link(to)
    to.location = (xc, -E / 2 + 0.002 * H, 0); tme.materials.clear(); tme.materials.append(mat)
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
print('DONE', flush=True)
