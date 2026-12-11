"""
LQUID trading floor room, v10 (Dec 11, 2026): the upper-level trading room of the EXDAP building (warm wood ceiling with
recessed lights, wood-panelled walls, a dark stone feature wall with an amber cove framing the market screen, polished
dark stone floor, glass corners in a navy steel grid looking out on the blue night). Our backs are to the building's
glass front.

The whole room is generated from the settings in P below; change a number and re-render. The script renders ONE static
background image (the plate) from the fixed camera, with every live surface left blank (desk monitor screens, the ticker
ring's faces, the market screen and the two side screens), and writes the layout file (manifest) the floor code reads:
the same format as manifest-r9.json, in three.js coordinates (y up). It also checks that nothing in the plate sits in front
of a live surface (the floor code draws those over the plate and cannot hide them behind plate objects).

Run (as dev, headless):
  ~/tools/blender/blender -b -P scripts/floor/build_room.py -- --out client/public/floor            # final, 2560 wide
  ~/tools/blender/blender -b -P scripts/floor/build_room.py -- --preview --out /tmp/room10          # quick look
Outputs: room10-plate.jpg and manifest-r10.json in --out. Presentation only: nothing here touches trading.
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

# ----------------------------------------------------------------------------------------------------------------------
# Settings (metres, Blender coordinates: x right, y forward from the camera, z up)
# ----------------------------------------------------------------------------------------------------------------------
P = dict(
    room_w=15.0,            # wall to wall
    front_y=12.5,           # the feature wall (market screen) distance from the camera
    back_y=-4.0,            # the glass front of the building, behind the camera
    ceil=4.7,               # ceiling height
    cam_z=2.75,             # eye height; the camera looks straight ahead (verticals stay vertical); framing by shift
    tx=1.0,                 # half-width tangent of the view (1.0 = 90 degrees across)
    top=0.40,               # top edge tangent of the plate (just above the ticker ring, a strip of ceiling)
    bottom=-0.95,           # bottom edge tangent (tall/portrait screens crop the sides, never past this)
    plate_w=2560,
    # desks: two rows on arcs around a centre beyond the front wall, spread over arc_deg; the far row stands on a tier
    arc_deg=60.0, arc_cy=17.5,
    near_r=12.3, near_n=7, mon_near=1.75,
    far_r=9.6, far_n=5, mon_far=1.95, far_rise=0.55,
    desk_h=0.74, desk_d=0.85,
    # the ceiling ticker ring (two faces, drawn live)
    ring_cy=8.4, ring_r=3.3, ring_z0=4.0, ring_h=0.36, ring_gap=0.09,
    # the market screen on the feature wall (left, right, bottom, top) and the side screens (y from, y to, z from, z to)
    wall_scr=(-5.0, 5.0, 2.4, 4.3),
    side_scr=(7.7, 11.8, 1.9, 3.5),
    side_html_top=4.45,     # Dec 11 test: the side-screen HTML reaches up to the ceiling cove (the plate's frames not yet)
    glass_corner=1.1,       # glass at each end of the front wall
    samples=28, preview_samples=12, preview_w=1100,
)

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = '--preview' in argv
OUT = os.path.abspath(argv[argv.index('--out') + 1]) if '--out' in argv else os.path.abspath('room10-out')
os.makedirs(OUT, exist_ok=True)

# ----------------------------------------------------------------------------------------------------------------------
# Scene reset and helpers
# ----------------------------------------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
LIVE = []  # objects that are live surfaces (blank in the plate, drawn by the floor code)


def mat(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0, tex=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    if tex:
        tex(nt, b)
    return m


def wood(dark, light, scale=6.0, bands=True, vertical=False):
    def f(nt, b):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (1, 1, 1)
        wv = nt.nodes.new('ShaderNodeTexWave')
        wv.wave_type = 'BANDS'
        wv.bands_direction = 'Z' if vertical else 'X'
        wv.inputs['Scale'].default_value = scale
        wv.inputs['Distortion'].default_value = 6.0
        wv.inputs['Detail'].default_value = 3.0
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = 40.0
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'FLOAT'
        mix.inputs['Factor'].default_value = 0.25
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].color = (*dark, 1)
        cr.color_ramp.elements[1].color = (*light, 1)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], wv.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], ns.inputs['Vector'])
        nt.links.new(wv.outputs['Fac'], mix.inputs['A'])
        nt.links.new(ns.outputs['Fac'], mix.inputs['B'])
        nt.links.new(mix.outputs['Result'], cr.inputs['Fac'])
        nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    return f


def stone(base, vein, scale=3.0):
    def f(nt, b):
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = scale
        ns.inputs['Detail'].default_value = 8.0
        ns.inputs['Roughness'].default_value = 0.6
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].position = 0.42
        cr.color_ramp.elements[0].color = (*base, 1)
        cr.color_ramp.elements[1].position = 0.62
        cr.color_ramp.elements[1].color = (*vein, 1)
        nt.links.new(ns.outputs['Fac'], cr.inputs['Fac'])
        nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    return f


def box(name, center, size, m, rot_z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center, rotation=(0, 0, rot_z))
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(m)
    return o


def quad(name, pts, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in pts], [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new(name, me)
    scn.collection.objects.link(o)
    o.data.materials.append(m)
    return o


def cyl_band(name, c, r, z0, z1, m, segs=160, inside=False):
    bm = bmesh.new()
    bot = [bm.verts.new((c[0] + r * math.cos(2 * math.pi * i / segs), c[1] + r * math.sin(2 * math.pi * i / segs), z0)) for i in range(segs)]
    top = [bm.verts.new((v.co.x, v.co.y, z1)) for v in bot]
    for i in range(segs):
        j = (i + 1) % segs
        f = bm.faces.new((bot[i], bot[j], top[j], top[i]))
        if inside:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scn.collection.objects.link(o)
    o.data.materials.append(m)
    return o


def ring_solid(name, c, r0, r1, z0, z1, a0, a1, m, segs=64):
    """An annulus sector (r0..r1, angles a0..a1 measured from -y) extruded z0..z1: the far row's tier."""
    bm = bmesh.new()
    pts = []
    for i in range(segs + 1):
        a = a0 + (a1 - a0) * i / segs
        d = Vector((math.sin(a), -math.cos(a), 0))
        pts.append((Vector((c[0], c[1], 0)) + d * r0, Vector((c[0], c[1], 0)) + d * r1))
    vs = []
    for (pi, po) in pts:
        vs.append([bm.verts.new((pi.x, pi.y, z0)), bm.verts.new((po.x, po.y, z0)), bm.verts.new((po.x, po.y, z1)), bm.verts.new((pi.x, pi.y, z1))])
    for i in range(segs):
        a, b2 = vs[i], vs[i + 1]
        for k in range(4):
            bm.faces.new((a[k], b2[k], b2[(k + 1) % 4], a[(k + 1) % 4]))
    bm.faces.new(vs[0][::-1])
    bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scn.collection.objects.link(o)
    o.data.materials.append(m)
    return o


def light_point(loc, watts, color=(1.0, 0.78, 0.55), radius=0.05):
    ld = bpy.data.lights.new('L', 'POINT')
    ld.energy = watts
    ld.color = color
    ld.shadow_soft_size = radius
    o = bpy.data.objects.new('L', ld)
    o.location = loc
    scn.collection.objects.link(o)


def light_area(loc, size, watts, color, rot=(0, 0, 0)):
    ld = bpy.data.lights.new('A', 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y = size
    ld.energy = watts
    ld.color = color
    o = bpy.data.objects.new('A', ld)
    o.location = loc
    o.rotation_euler = rot
    scn.collection.objects.link(o)


# ----------------------------------------------------------------------------------------------------------------------
# Materials
# ----------------------------------------------------------------------------------------------------------------------
M = dict(
    floor=mat('floor', (0.05, 0.045, 0.04), rough=0.22, tex=stone((0.035, 0.032, 0.03), (0.11, 0.095, 0.08), 2.5)),
    ceil=mat('ceil', (0.4, 0.25, 0.14), rough=0.55, tex=wood((0.22, 0.12, 0.06), (0.52, 0.32, 0.17), 9.0)),
    panel=mat('panel', (0.3, 0.18, 0.1), rough=0.45, tex=wood((0.12, 0.065, 0.035), (0.34, 0.2, 0.11), 5.0, vertical=True)),
    feature=mat('feature', (0.06, 0.05, 0.045), rough=0.35, tex=stone((0.03, 0.026, 0.024), (0.09, 0.075, 0.062), 1.6)),
    walnut=mat('walnut', (0.12, 0.07, 0.04), rough=0.3, tex=wood((0.06, 0.035, 0.02), (0.17, 0.1, 0.055), 14.0)),
    black=mat('black', (0.012, 0.012, 0.014), rough=0.35, metal=0.4),
    steel=mat('steel', (0.03, 0.045, 0.075), rough=0.3, metal=0.8),
    bronze=mat('bronze', (0.25, 0.16, 0.08), rough=0.25, metal=1.0),
    chair=mat('chair', (0.018, 0.018, 0.02), rough=0.6),
    glass=None,
    blank=mat('blank', (0.0, 0.0, 0.0), rough=0.2, emit=(0.008, 0.016, 0.011), strength=1.0),
    cove=mat('cove', (1, 0.6, 0.3), emit=(1.0, 0.58, 0.26), strength=14.0),
    downl=mat('downl', (1, 0.9, 0.8), emit=(1.0, 0.86, 0.7), strength=30.0),
    green=mat('green', (0.2, 0.9, 0.5), emit=(0.24, 1.0, 0.55), strength=4.0),
)
g = bpy.data.materials.new('glass')
g.use_nodes = True
gb = g.node_tree.nodes['Principled BSDF']
gb.inputs['Base Color'].default_value = (0.6, 0.7, 0.8, 1)
gb.inputs['Roughness'].default_value = 0.02
gb.inputs['Transmission Weight'].default_value = 1.0
M['glass'] = g
# the night outside: deep blue with scattered warm windows far away
night = bpy.data.materials.new('night')
night.use_nodes = True
nt = night.node_tree
for n in list(nt.nodes):
    nt.nodes.remove(n)
out = nt.nodes.new('ShaderNodeOutputMaterial')
em = nt.nodes.new('ShaderNodeEmission')
tc = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
grad = nt.nodes.new('ShaderNodeValToRGB')
grad.color_ramp.elements[0].color = (0.006, 0.012, 0.03, 1)
grad.color_ramp.elements[1].color = (0.02, 0.045, 0.1, 1)
vor = nt.nodes.new('ShaderNodeTexVoronoi')
vor.inputs['Scale'].default_value = 26.0
lit = nt.nodes.new('ShaderNodeMath')
lit.operation = 'LESS_THAN'
lit.inputs[1].default_value = 0.06
mixc = nt.nodes.new('ShaderNodeMix')
mixc.data_type = 'RGBA'
mixc.inputs['B'].default_value = (1.0, 0.62, 0.3, 1)
nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
nt.links.new(sep.outputs['Z'], grad.inputs['Fac'])
nt.links.new(tc.outputs['Generated'], vor.inputs['Vector'])
nt.links.new(vor.outputs['Distance'], lit.inputs[0])
nt.links.new(grad.outputs['Color'], mixc.inputs['A'])
nt.links.new(lit.outputs['Value'], mixc.inputs['Factor'])
nt.links.new(mixc.outputs['Result'], em.inputs['Color'])
em.inputs['Strength'].default_value = 1.0
nt.links.new(em.outputs['Emission'], out.inputs['Surface'])

# ----------------------------------------------------------------------------------------------------------------------
# The room
# ----------------------------------------------------------------------------------------------------------------------
W2, FY, BY, CH = P['room_w'] / 2, P['front_y'], P['back_y'], P['ceil']
box('floor', (0, (FY + BY) / 2, -0.05), (P['room_w'] + 2, FY - BY + 2, 0.1), M['floor'])
box('ceiling', (0, (FY + BY) / 2, CH + 0.05), (P['room_w'] + 2, FY - BY + 2, 0.1), M['ceil'])
# ceiling plank seams and recessed downlights
for i, y in enumerate([BY + 1.5 + k * 2.2 for k in range(int((FY - BY) / 2.2))]):
    for x in [-5.4, -1.8, 1.8, 5.4]:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.01, location=(x, y, CH - 0.004))
        bpy.context.object.data.materials.append(M['downl'])
        light_point((x, y, CH - 0.12), 70)
# side walls: wood panels with a reveal line every 1.2 m
gc = P['glass_corner']
for s in (-1, 1):
    box(f'wall{s}', (s * (W2 + 0.05), (FY + BY) / 2, CH / 2), (0.1, FY - BY, CH), M['panel'])
    for k in range(int((FY - BY) / 1.2)):
        box(f'reveal{s}{k}', (s * (W2 - 0.002), BY + k * 1.2, CH / 2), (0.01, 0.012, CH), M['black'])
    box(f'base{s}', (s * (W2 - 0.02), (FY + BY) / 2, 0.05), (0.04, FY - BY, 0.1), M['black'])
    # a cove along the top of each side wall
    box(f'scove{s}', (s * (W2 - 0.12), (FY + BY) / 2, CH - 0.18), (0.04, FY - BY, 0.03), M['cove'])
# front: the stone feature wall between two glass corners in a navy steel grid
fw = P['room_w'] - 2 * gc
box('feature', (0, FY + 0.06, CH / 2), (fw, 0.12, CH), M['feature'])
box('fcove_top', (0, FY - 0.05, P['wall_scr'][3] + 0.32), (fw - 0.6, 0.06, 0.035), M['cove'])
box('fcove_soffit', (0, FY - 0.25, P['wall_scr'][3] + 0.36), (fw - 0.4, 0.45, 0.05), M['feature'])
box('fcove_low', (0, FY - 0.05, 0.12), (fw - 0.6, 0.06, 0.03), M['cove'])
for s in (-1, 1):
    x0 = s * (fw / 2 + gc / 2)
    quad(f'glass{s}', [(x0 - gc / 2, FY + 0.02, 0), (x0 + gc / 2, FY + 0.02, 0), (x0 + gc / 2, FY + 0.02, CH), (x0 - gc / 2, FY + 0.02, CH)], M['glass'])
    for z in (0.02, 1.4, 2.9, CH - 0.02):
        box(f'mull_h{s}{z}', (x0, FY + 0.02, z), (gc, 0.08, 0.06), M['steel'])
    for dx in (-gc / 2, 0, gc / 2):
        box(f'mull_v{s}{dx}', (x0 + dx, FY + 0.02, CH / 2), (0.07, 0.09, CH), M['steel'])
night_pl = quad('night', [(-40, FY + 30, -20), (40, FY + 30, -20), (40, FY + 30, 40), (-40, FY + 30, 40)], night)
# the market screen (live surface) with a slim black frame
wl, wr, wb, wt = P['wall_scr']
box('wframe', (0, FY - 0.03, (wb + wt) / 2), (wr - wl + 0.14, 0.06, wt - wb + 0.14), M['black'])
wall_scr = quad('wall_screen', [(wl, FY - 0.065, wb), (wr, FY - 0.065, wb), (wr, FY - 0.065, wt), (wl, FY - 0.065, wt)], M['blank'])
LIVE.append(wall_scr)
light_area((0, FY - 0.6, (wb + wt) / 2), (wr - wl, wt - wb), 220, (0.55, 1.0, 0.75), rot=(math.radians(-90), 0, 0))
# side screens (live surfaces): Potential Buys on the left, In Trades on the right
sy0, sy1, sz0, sz1 = P['side_scr']
sides = {}
for s, key in ((-1, 'sideWait'), (1, 'sideTrades')):
    x = s * (W2 - 0.09)
    box(f'sframe{s}', (s * (W2 - 0.05), (sy0 + sy1) / 2, (sz0 + sz1) / 2), (0.06, sy1 - sy0 + 0.14, sz1 - sz0 + 0.14), M['black'])
    near, far = (x, sy0), (x, sy1)
    # bottom-left, bottom-right, top-right, top-left as seen from the camera
    pts = [(near[0], near[1], sz0), (far[0], far[1], sz0), (far[0], far[1], sz1), (near[0], near[1], sz1)] if s < 0 else \
          [(far[0], far[1], sz0), (near[0], near[1], sz0), (near[0], near[1], sz1), (far[0], far[1], sz1)]
    o = quad(key, pts, M['blank'])
    LIVE.append(o)
    sides[key] = pts
    light_area((s * (W2 - 0.7), (sy0 + sy1) / 2, (sz0 + sz1) / 2), (sy1 - sy0, sz1 - sz0), 70, (0.55, 1.0, 0.75), rot=(0, math.radians(-90 * s), 0))

# ----------------------------------------------------------------------------------------------------------------------
# Desks: two arcs, the far row on a tier with an amber step light
# ----------------------------------------------------------------------------------------------------------------------
C = Vector((0, P['arc_cy'], 0))
half = math.radians(P['arc_deg'] / 2)
monitors = []


def desk(slot, row, ang, R, mw, rise):
    n = Vector((math.sin(ang), -math.cos(ang), 0))  # faces the camera side
    t = Vector((math.cos(ang), math.sin(ang), 0))    # along the desk, to the camera's right
    p = C + n * R
    rot = ang
    dw = mw + 0.3
    top_z = rise + P['desk_h']
    box(f'desk{slot}', p + Vector((0, 0, top_z - 0.025)), (dw, P['desk_d'], 0.05), M['walnut'], rot)
    box(f'desk{slot}_panel', p - n * (P['desk_d'] / 2 - 0.04) + Vector((0, 0, rise + P['desk_h'] / 2)), (dw - 0.04, 0.04, P['desk_h'] - 0.05), M['black'], rot)
    for s in (-1, 1):
        box(f'desk{slot}_leg{s}', p + t * s * (dw / 2 - 0.05) + Vector((0, 0, rise + P['desk_h'] / 2)), (0.06, P['desk_d'] - 0.1, P['desk_h'] - 0.05), M['black'], rot)
    box(f'desk{slot}_led', p + n * (P['desk_d'] / 2 - 0.01) + Vector((0, 0, top_z - 0.06)), (dw - 0.1, 0.01, 0.012), M['green'], rot)
    mh = mw / 2
    mc = p - n * 0.18 + Vector((0, 0, top_z + 0.16 + mh / 2))
    box(f'mon{slot}_bezel', mc - n * 0.03, (mw + 0.05, 0.045, mh + 0.05), M['black'], rot)
    box(f'mon{slot}_stand', p - n * 0.26 + Vector((0, 0, top_z + 0.09)), (0.08, 0.05, 0.18), M['black'], rot)
    sc = mc + n * 0.0
    up = Vector((0, 0, 1))
    q = [sc - t * mw / 2 - up * mh / 2, sc + t * mw / 2 - up * mh / 2, sc + t * mw / 2 + up * mh / 2, sc - t * mw / 2 + up * mh / 2]
    o = quad(f'screen{slot}', q, M['blank'])
    LIVE.append(o)
    light_area(sc + n * 0.35, (mw, mh), 18, (0.5, 1.0, 0.7), rot=(math.radians(90), 0, ang))
    # a chair on the camera side, facing the desk
    cp = p + n * (P['desk_d'] / 2 + 0.55) + Vector((0, 0, rise))
    box(f'chair{slot}_seat', cp + Vector((0, 0, 0.47)), (0.52, 0.5, 0.08), M['chair'], rot)
    box(f'chair{slot}_back', cp + n * 0.26 + Vector((0, 0, 0.8)), (0.5, 0.06, 0.6), M['chair'], rot)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.03, depth=0.42, location=cp + Vector((0, 0, 0.22)))
    bpy.context.object.data.materials.append(M['black'])
    bpy.ops.mesh.primitive_cylinder_add(radius=0.3, depth=0.03, location=cp + Vector((0, 0, 0.03)))
    bpy.context.object.data.materials.append(M['black'])
    tag = sc - up * (mh / 2 + 0.075)
    monitors.append(dict(slot=slot, row=row, quad=q, tag=tag, tagW=mw * 0.5))


def angles(n):
    return [-half + 2 * half * i / (n - 1) for i in range(n)] if n > 1 else [0.0]


# slot numbers: near row 0..6 left to right, far row 7..11 left to right
for i, a in enumerate(angles(P['near_n'])):
    desk(i, 'inner', a, P['near_r'], P['mon_near'], 0.0)
fr = P['far_rise']
ring_solid('tier', C, P['far_r'] - 1.3, P['far_r'] + 0.75, 0, fr, -half - 0.12, half + 0.12, M['walnut'])
ring_solid('tier_step', C, P['far_r'] + 0.75, P['far_r'] + 0.79, fr - 0.04, fr - 0.01, -half - 0.12, half + 0.12, M['cove'])
for i, a in enumerate(angles(P['far_n'])):
    desk(P['near_n'] + i, 'outer', a, P['far_r'], P['mon_far'], fr)

# ----------------------------------------------------------------------------------------------------------------------
# The ticker ring (both faces live), bronze rims and rods to the ceiling
# ----------------------------------------------------------------------------------------------------------------------
rc = (0, P['ring_cy'])
r0, rh, rr = P['ring_z0'], P['ring_h'], P['ring_r']
LIVE.append(cyl_band('ring_outer', rc, rr, r0, r0 + rh, M['blank']))
LIVE.append(cyl_band('ring_inner', rc, rr - P['ring_gap'], r0, r0 + rh, M['blank'], inside=True))
for z in (r0 - 0.03, r0 + rh):
    bm_o = cyl_band(f'rim{z}', rc, rr + 0.02, z, z + 0.03, M['bronze'])
for k in range(6):
    a = 2 * math.pi * k / 6 + 0.26
    bpy.ops.mesh.primitive_cylinder_add(radius=0.012, depth=CH - (r0 + rh), location=(rc[0] + (rr - 0.04) * math.cos(a), rc[1] + (rr - 0.04) * math.sin(a), (CH + r0 + rh) / 2))
    bpy.context.object.data.materials.append(M['bronze'])

# ----------------------------------------------------------------------------------------------------------------------
# Camera: straight ahead, framing by shift so the plate covers the tangent box [-tx, tx] x [bottom, top]
# ----------------------------------------------------------------------------------------------------------------------
cd = bpy.data.cameras.new('cam')
cd.sensor_fit = 'HORIZONTAL'
cd.sensor_width = 36.0
cd.lens = 18.0 / P['tx']
cd.clip_end = 200
span_h = P['top'] - P['bottom']
cd.shift_y = ((P['top'] + P['bottom']) / 2) / (2 * P['tx'])
cam = bpy.data.objects.new('cam', cd)
cam.location = (0, 0, P['cam_z'])
cam.rotation_euler = (math.radians(90), 0, 0)  # look along +y
scn.collection.objects.link(cam)
scn.camera = cam
pw = P['preview_w'] if PREVIEW else P['plate_w']
ph = round(pw * span_h / (2 * P['tx']))
scn.render.resolution_x, scn.render.resolution_y = pw, ph
scn.render.resolution_percentage = 100

# world: a faint blue night fill
wd = bpy.data.worlds.new('w')
wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.008, 0.02, 1)
wd.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
scn.world = wd

# ----------------------------------------------------------------------------------------------------------------------
# Checks: every live surface's corners in frame and unobstructed from the camera
# ----------------------------------------------------------------------------------------------------------------------
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
eye = cam.location.copy()
live_names = {o.name for o in LIVE}
problems = []


def to_tan(p):
    d = Vector(p) - eye
    return (d.x / d.y, (d.z) / d.y)


def check(label, pts, own):
    for p in pts:
        p = Vector(p)
        tx_, ty_ = to_tan(p)
        if abs(tx_) > P['tx'] or ty_ > P['top'] or ty_ < P['bottom']:
            problems.append(f'{label}: corner {tuple(round(v, 2) for v in p)} outside the frame ({tx_:.2f}, {ty_:.2f})')
        d = p - eye
        hit, loc, nrm, idx, obj, _ = scn.ray_cast(dg, eye, d.normalized(), distance=d.length - 0.03)
        if hit and obj.name not in live_names and obj.name != own:
            problems.append(f'{label}: blocked by {obj.name} at {tuple(round(v, 2) for v in loc)}')


for m in monitors:
    # sample inside the screen too, not only the corners
    q = [Vector(v) for v in m['quad']]
    pts = q + [(q[0] + q[2]) / 2, (q[0] * 3 + q[2]) / 4, (q[0] + q[2] * 3) / 4]
    check(f"monitor {m['slot']}", pts, f"screen{m['slot']}")
check('market screen', [(wl, FY - 0.07, wb), (wr, FY - 0.07, wb), (wr, FY - 0.07, wt), (wl, FY - 0.07, wt)], 'wall_screen')
for k, pts in sides.items():
    check(k, pts, k)

# ----------------------------------------------------------------------------------------------------------------------
# Manifest (three.js coordinates: x, y up, z = -y)
# ----------------------------------------------------------------------------------------------------------------------
T = lambda v: [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]
man = dict(
    units='m', version='r10', file='room10-plate.jpg',
    frame=dict(tx=P['tx'], top=P['top']),
    plate=dict(w=pw, h=ph, left=-P['tx'], right=P['tx'], top=P['top'], bottom=P['bottom']),
    camera=dict(pos=T(eye), fwd=[0.0, 0.0, -1.0], up=[0.0, 1.0, 0.0]),
    # desks fill the slots in this order: the near row centre-out, then the far row centre-out
    order=[3, 2, 4, 1, 5, 0, 6, 9, 8, 10, 7, 11],
    monitors=[dict(slot=m['slot'], row=m['row'], quad=[T(v) for v in m['quad']], tag=T(m['tag']), tagW=round(m['tagW'], 4)) for m in monitors],
    wall=[T(v) for v in [(wl, FY - 0.065, wb), (wr, FY - 0.065, wb), (wr, FY - 0.065, wt), (wl, FY - 0.065, wt)]],
    sideWait=[T((v[0], v[1], P['side_html_top'] if v[2] > sz0 else v[2])) for v in sides['sideWait']],
    sideTrades=[T((v[0], v[1], P['side_html_top'] if v[2] > sz0 else v[2])) for v in sides['sideTrades']],
    ticker=dict(outer=dict(c=[rc[0], 0.0, -rc[1]], r=rr, y0=r0, y1=r0 + rh), inner=dict(c=[rc[0], 0.0, -rc[1]], r=rr - P['ring_gap'], y0=r0, y1=r0 + rh)),
    settings=P,
)
with open(os.path.join(OUT, 'manifest-r10.json'), 'w') as f:
    json.dump(man, f, indent=1)

print('CHECKS:', 'ok' if not problems else f'{len(problems)} problem(s)')
for p_ in problems:
    print('  ', p_)

# ----------------------------------------------------------------------------------------------------------------------
# Render
# ----------------------------------------------------------------------------------------------------------------------
scn.render.engine = 'CYCLES'
scn.cycles.device = 'CPU'
scn.cycles.samples = P['preview_samples'] if PREVIEW else P['samples']
scn.cycles.use_denoising = True
scn.cycles.max_bounces = 6
scn.view_settings.view_transform = 'AgX'
scn.view_settings.look = 'AgX - Medium High Contrast'
scn.view_settings.exposure = 0.0
scn.render.image_settings.file_format = 'JPEG'
scn.render.image_settings.quality = 88
scn.render.filepath = os.path.join(OUT, 'room10-plate.jpg')
if '--no-render' not in argv:
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scn.render.filepath, pw, 'x', ph)
