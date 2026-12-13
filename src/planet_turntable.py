"""Turntable of the approved planet: 90 frames over 180° around the vertical axis (the mark is symmetric, so
half a turn loops seamlessly). MODE=color renders the chrome; MODE=normal renders camera-space normals."""
import bpy, os, math
from mathutils import Vector
MODE = os.environ.get('MODE', 'color'); F0, F1 = int(os.environ.get('F0', 0)), int(os.environ.get('F1', 90))
bpy.ops.wm.open_mainfile(filepath='/home/claude/work/planet/tsyalo_planet.blend')
scn = bpy.context.scene; cam = scn.camera
cam.location = (0.0, -3.6, 0.0); cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
ob = bpy.data.objects['Tsyalo_planet']
r = scn.render; r.resolution_x, r.resolution_y = 560, 385; r.film_transparent = True
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
if MODE == 'color':
    scn.cycles.samples = int(os.environ.get('SAMPLES', 40))
else:
    m = bpy.data.materials.new('NormalOut'); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    g = t.nodes.new('ShaderNodeNewGeometry'); vt = t.nodes.new('ShaderNodeVectorTransform')
    vt.vector_type = 'NORMAL'; vt.convert_from = 'WORLD'; vt.convert_to = 'CAMERA'
    mp = t.nodes.new('ShaderNodeVectorMath'); mp.operation = 'MULTIPLY_ADD'; mp.inputs[1].default_value = (0.5, 0.5, 0.5); mp.inputs[2].default_value = (0.5, 0.5, 0.5)
    e = t.nodes.new('ShaderNodeEmission'); o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(g.outputs['Normal'], vt.inputs['Vector']); t.links.new(vt.outputs[0], mp.inputs[0]); t.links.new(mp.outputs[0], e.inputs['Color']); t.links.new(e.outputs[0], o.inputs[0])
    ob.data.materials.clear(); ob.data.materials.append(m)
    for o2 in scn.objects:
        if o2.type == 'MESH' and o2 is not ob: o2.hide_render = True
    scn.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    vs = scn.view_settings; vs.view_transform = 'Raw'; vs.look = 'None'; vs.exposure = 0; vs.gamma = 1; vs.use_curve_mapping = False
    scn.cycles.samples = 8; scn.cycles.use_denoising = False; scn.cycles.max_bounces = 0
for f in range(F0, F1):
    ob.rotation_euler = (0, 0, math.radians(2.0 * f))
    r.filepath = f'/home/claude/work/planet/tt/{MODE[0]}_{f:03d}.png'
    bpy.ops.render.render(write_still=True)
    print('FRAME', f, flush=True)
