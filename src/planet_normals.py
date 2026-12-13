"""Render a camera-space normal map of the planet from the approved front camera (same framing as the beauty)."""
import bpy, os
bpy.ops.wm.open_mainfile(filepath='/home/claude/work/planet/tsyalo_planet.blend')
scn = bpy.context.scene
cam = scn.camera
cam.location = (0.0, -3.6, 0.0); cam.rotation_euler = ((__import__('mathutils').Vector((0,0,0)) - cam.location).to_track_quat('-Z','Y').to_euler())
m = bpy.data.materials.new('NormalOut'); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
g = t.nodes.new('ShaderNodeNewGeometry'); vt = t.nodes.new('ShaderNodeVectorTransform')
vt.vector_type = 'NORMAL'; vt.convert_from = 'WORLD'; vt.convert_to = 'CAMERA'
mp = t.nodes.new('ShaderNodeVectorMath'); mp.operation = 'MULTIPLY_ADD'; mp.inputs[1].default_value = (0.5, 0.5, 0.5); mp.inputs[2].default_value = (0.5, 0.5, 0.5)
e = t.nodes.new('ShaderNodeEmission'); o = t.nodes.new('ShaderNodeOutputMaterial')
t.links.new(g.outputs['Normal'], vt.inputs['Vector']); t.links.new(vt.outputs[0], mp.inputs[0]); t.links.new(mp.outputs[0], e.inputs['Color']); t.links.new(e.outputs[0], o.inputs[0])
ob = bpy.data.objects['Tsyalo_planet']; ob.data.materials.clear(); ob.data.materials.append(m)
for o2 in scn.objects:
    if o2.type == 'MESH' and o2 is not ob: o2.hide_render = True
scn.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
scn.view_settings.view_transform = 'Raw'; scn.view_settings.look = 'None'; scn.view_settings.exposure = 0; scn.view_settings.gamma = 1; scn.view_settings.use_curve_mapping = False
scn.cycles.samples = 16; scn.cycles.use_denoising = False; scn.cycles.max_bounces = 0
r = scn.render; r.resolution_x, r.resolution_y = 1600, 1100; r.film_transparent = True
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
r.filepath = '/home/claude/work/planet/normal_front.png'
bpy.ops.render.render(write_still=True)
print('DBG links', [(l.from_node.bl_idname, l.from_socket.name, l.to_node.bl_idname, l.to_socket.name) for l in t.links])
print('DBG slots', [(s.link, s.material.name if s.material else None) for s in ob.material_slots], 'vt', scn.view_settings.view_transform)
print('DBG mp inputs', [i.name for i in mp.inputs], [tuple(i.default_value) if hasattr(i.default_value,'__len__') else i.default_value for i in mp.inputs])
