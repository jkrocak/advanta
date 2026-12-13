"""
LQUID trading floor room, v10 (Dec 11, 2026): the upper-level trading room of the EXDAP building. v10c (Dec 13): restyled
from a hotel-lobby look to a high-end trading floor: floor-to-ceiling glass side walls in the building's navy steel grid
looking out on open country at night (no city: the building stands in open land), a fine walnut slat ceiling cut by
linear light slots (neutral warm white), honed charcoal stone tiles, a graphite fin feature wall with one thin gold line,
a black stone and walnut trading counter with a satin steel edge, and a dark ring with steel rims. v10b (Dec 12): no
desks; one long curved trading counter carries the half ticker band.

The whole room is generated from the settings in P below; change a number and re-render. The script renders ONE static
background image (the plate) from the fixed camera, with every live surface left blank (the half ticker band, the ticker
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
    # the trading counter and the half ticker band (drawn live): arcs around an axis arc_cy beyond the camera, so the
    # band bulges toward the viewer like the ring's front. band_a / counter_a: half-spread in radians
    arc_cy=17.5, band_r=12.75, band_z=(0.75, 1.7), band_a=0.53,  # Dec 12: band brought forward to near the counter's front edge
    counter=(12.4, 12.95, 0.72), counter_a=0.6, chairs=0,
    # the ceiling ticker ring (two faces, drawn live)
    ring_cy=7.4, ring_r=2.6, ring_z0=4.05, ring_h=0.33, ring_gap=0.09,
    # the market screen on the feature wall (left, right, bottom, top; its foot hides behind the counter) and the side
    # screens (y from, y to, z from, z to)
    wall_scr=(-6.1, 6.1, 0.45, 4.3),
    side_scr=(7.7, 11.8, 1.8, 4.62),
    glass_corner=0.9,       # (v10b) glass at each end of the front wall; v10c: the whole front wall is glass
    front_glass_back=0.6,   # the front glass wall sits this far behind the market screen
    plank=0.3, downl_x=(-4.5, -1.5, 1.5, 4.5), downl_w=28, graze_w=900,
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


def marble(base, vein, scale=1.0):
    """Polished dark stone with thin light veins: where a noise field crosses its middle value (thin, branching lines)."""
    def f(nt, b):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = scale
        ns.inputs['Detail'].default_value = 7.0
        ns.inputs['Roughness'].default_value = 0.55
        ns.inputs['Distortion'].default_value = 0.6
        nt.links.new(tc.outputs['Object'], ns.inputs['Vector'])
        sub = nt.nodes.new('ShaderNodeMath')
        sub.operation = 'SUBTRACT'
        sub.inputs[1].default_value = 0.5
        ab = nt.nodes.new('ShaderNodeMath')
        ab.operation = 'ABSOLUTE'
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].position = 0.0
        cr.color_ramp.elements[0].color = (*vein, 1)
        cr.color_ramp.elements[1].position = 0.012
        cr.color_ramp.elements[1].color = (*base, 1)
        nt.links.new(ns.outputs['Fac'], sub.inputs[0])
        nt.links.new(sub.outputs['Value'], ab.inputs[0])
        nt.links.new(ab.outputs['Value'], cr.inputs['Fac'])
        nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    return f


def tiles(c1, c2, grout, size=1.2):
    """Large-format honed stone tiles: two close tones, a hairline joint."""
    def f(nt, b):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        br_ = nt.nodes.new('ShaderNodeTexBrick')
        br_.offset = 0.0
        br_.inputs['Color1'].default_value = (*c1, 1)
        br_.inputs['Color2'].default_value = (*c2, 1)
        br_.inputs['Mortar'].default_value = (*grout, 1)
        br_.inputs['Scale'].default_value = 1.0 / size
        br_.inputs['Mortar Size'].default_value = 0.004
        br_.inputs['Brick Width'].default_value = 1.0
        br_.inputs['Row Height'].default_value = 1.0
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = 60.0
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        mx.blend_type = 'MULTIPLY'
        mx.inputs['Factor'].default_value = 0.18
        nt.links.new(tc.outputs['Object'], br_.inputs['Vector'])
        nt.links.new(tc.outputs['Object'], ns.inputs['Vector'])
        nt.links.new(br_.outputs['Color'], mx.inputs['A'])
        nt.links.new(ns.outputs['Color'], mx.inputs['B'])
        nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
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
    o.visible_glossy = False
    o.visible_camera = False
    scn.collection.objects.link(o)


# ----------------------------------------------------------------------------------------------------------------------
# Materials
# ----------------------------------------------------------------------------------------------------------------------
M = dict(
    # honed charcoal stone in 1.2 m tiles (no veining), soft reflections
    floor=mat('floor', (0.01, 0.01, 0.011), rough=0.13, tex=tiles((0.011, 0.011, 0.012), (0.0085, 0.0085, 0.0095), (0.003, 0.003, 0.0035))),
    ceil=mat('ceil', (0.02, 0.02, 0.022), rough=0.9),
    slat=mat('slat', (0.3, 0.18, 0.1), rough=0.5, tex=wood((0.16, 0.09, 0.05), (0.36, 0.22, 0.12), 9.0)),
    panel=mat('panel', (0.3, 0.18, 0.1), rough=0.45, tex=wood((0.12, 0.065, 0.035), (0.34, 0.2, 0.11), 5.0, vertical=True)),
    feature=mat('feature', (0.018, 0.018, 0.02), rough=0.55),
    fin=mat('fin', (0.035, 0.035, 0.038), rough=0.4, metal=0.3),
    walnut=mat('walnut', (0.06, 0.035, 0.02), rough=0.35, tex=wood((0.022, 0.013, 0.008), (0.065, 0.04, 0.022), 14.0)),
    black=mat('black', (0.012, 0.012, 0.014), rough=0.35, metal=0.4),
    steel=mat('steel', (0.022, 0.034, 0.06), rough=0.32, metal=0.85),
    satin=mat('satin', (0.55, 0.56, 0.58), rough=0.28, metal=1.0),
    bronze=mat('bronze', (0.55, 0.56, 0.58), rough=0.28, metal=1.0),
    stone=mat('stone', (0.02, 0.02, 0.022), rough=0.12),
    chair=mat('chair', (0.018, 0.018, 0.02), rough=0.6),
    glass=None,
    blank=mat('blank', (0.0, 0.0, 0.0), rough=0.2, emit=(0.008, 0.016, 0.011), strength=1.0),
    cove=mat('cove', (1, 0.9, 0.8), emit=(1.0, 0.86, 0.7), strength=10.0),
    slot=mat('slot', (1, 0.95, 0.9), emit=(1.0, 0.93, 0.84), strength=9.0),
    downl=mat('downl', (1, 0.9, 0.8), emit=(1.0, 0.84, 0.66), strength=12.0),
    gold=mat('gold', (0.48, 0.33, 0.18), rough=0.3, metal=1.0),
    underglow=mat('underglow', (1, 0.9, 0.8), emit=(1.0, 0.88, 0.75), strength=1.2),
    green=mat('green', (0.2, 0.9, 0.5), emit=(0.24, 1.0, 0.55), strength=4.0),
)
g = bpy.data.materials.new('glass')
g.use_nodes = True
gb = g.node_tree.nodes['Principled BSDF']
gb.inputs['Base Color'].default_value = (0.75, 0.82, 0.9, 1)
gb.inputs['Roughness'].default_value = 0.02
gb.inputs['Transmission Weight'].default_value = 1.0
gb.inputs['IOR'].default_value = 1.05
M['glass'] = g

# ----------------------------------------------------------------------------------------------------------------------
# The room
# ----------------------------------------------------------------------------------------------------------------------
W2, FY, BY, CH = P['room_w'] / 2, P['front_y'], P['back_y'], P['ceil']
box('floor', (0, (FY + BY) / 2, -0.05), (P['room_w'] + 2, FY - BY + 2, 0.1), M['floor'])
box('ceiling', (0, (FY + BY) / 2, CH + 0.05), (P['room_w'] + 2, FY - BY + 2, 0.1), M['ceil'])
# ceiling: a dark acoustic deck under fine walnut slats running front to back (as seen through the building's glass),
# cut by four linear light slots; neutral warm white (3500 K), no amber
for k in range(int(P['room_w'] / 0.16)):
    x = -W2 + 0.08 + k * 0.16
    if min(abs(x - lx) for lx in P['downl_x']) < 0.2 or abs(x) > W2 - 0.7:
        continue
    box(f'slat{k}', (x, (FY + BY) / 2, CH - 0.06), (0.07, FY - BY, 0.12), M['slat'])
for s_ in (-1, 1):
    box(f'perim{s_}', (s_ * (W2 - 0.35), (FY + BY) / 2, CH - 0.02), (0.7, FY - BY, 0.04), M['ceil'])
for lx in P['downl_x']:
    box(f'slot{lx}', (lx, (FY + BY) / 2, CH - 0.015), (0.06, FY - BY - 0.6, 0.01), M['slot'])
    light_area((lx, (FY + BY) / 2, CH - 0.04), (0.08, FY - BY - 0.6), 1300, (1.0, 0.9, 0.78))
# side walls: floor-to-ceiling glass in the building's navy steel grid (1.5 m modules, a transom at 3.3 m), the
# open country at night beyond; a slim black base and a steel head
gc = P['glass_corner']
for s_ in (-1, 1):
    xw = s_ * (W2 + 0.03)
    quad(f'sglass{s_}', [(xw, BY, 0), (xw, FY, 0), (xw, FY, CH), (xw, BY, CH)], M['glass'])
    for k in range(int((FY - BY) / 1.5) + 1):
        box(f'smull{s_}{k}', (s_ * W2, BY + k * 1.5, CH / 2), (0.1, 0.07, CH), M['steel'])
    for z in (0.05, 3.3, CH - 0.05):
        box(f'strans{s_}{z}', (s_ * W2, (FY + BY) / 2, z), (0.1, FY - BY, 0.08 if z != 0.05 else 0.1), M['steel'])
# front: a full glass wall in the same navy steel grid as the sides (1.5 m modules, a transom at 3.3 m), set back
# behind the market screen, which hangs on a slim black steel frame in front of the glass; a thin ceiling header with
# one gold line (the EXDAP gold, used sparingly). Open country shows around and above the screen.
gy = FY + P['front_glass_back']
quad('fglass', [(-W2, gy, 0), (W2, gy, 0), (W2, gy, CH), (-W2, gy, CH)], M['glass'])
for k in range(int(P['room_w'] / 1.5) + 1):
    box(f'fmull{k}', (-W2 + k * 1.5, gy, CH / 2), (0.07, 0.1, CH), M['steel'])
for z in (0.05, 3.3, CH - 0.05):
    box(f'ftrans{z}', (0, gy, z), (P['room_w'], 0.1, 0.08 if z != 0.05 else 0.1), M['steel'])
box('fheader', (0, gy - 0.1, CH - 0.04), (P['room_w'], 0.3, 0.08), M['ceil'])
box('fbrass', (0, gy - 0.255, CH - 0.08), (P['room_w'], 0.01, 0.01), M['gold'])
# the screen's steel spine: two posts and a rail behind the screen, hidden by it
for x in (-3.0, 3.0):
    box(f'spine{x}', (x, FY + 0.06, CH / 2), (0.12, 0.1, CH), M['black'])
# outside: open country at night, as around the EXDAP building (no city): a dome of deep blue sky lightening to the
# horizon, dark ground a floor below, low tree lines far off and a few warm lights along a distant road
sky = bpy.data.materials.new('sky')
sky.use_nodes = True
nt = sky.node_tree
for n in list(nt.nodes):
    nt.nodes.remove(n)
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); em_ = nt.nodes.new('ShaderNodeEmission'); tc_ = nt.nodes.new('ShaderNodeTexCoord')
sp_ = nt.nodes.new('ShaderNodeSeparateXYZ'); mt_ = nt.nodes.new('ShaderNodeMath'); mt_.operation = 'DIVIDE'; mt_.inputs[1].default_value = 900.0
cr_ = nt.nodes.new('ShaderNodeValToRGB')
cr_.color_ramp.elements[0].position = 0.0
cr_.color_ramp.elements[0].color = (0.05, 0.08, 0.15, 1)
cr_.color_ramp.elements[1].position = 0.35
cr_.color_ramp.elements[1].color = (0.005, 0.01, 0.028, 1)
nt.links.new(tc_.outputs['Object'], sp_.inputs['Vector']); nt.links.new(sp_.outputs['Z'], mt_.inputs[0])
nt.links.new(mt_.outputs['Value'], cr_.inputs['Fac']); nt.links.new(cr_.outputs['Color'], em_.inputs['Color'])
nt.links.new(em_.outputs['Emission'], o_.inputs['Surface'])
bpy.ops.mesh.primitive_uv_sphere_add(radius=900, segments=64, ring_count=32, location=(0, 0, 0))
bpy.context.object.name = 'sky'
bpy.context.object.data.materials.append(sky)
bpy.context.object.visible_diffuse = False
bpy.context.object.visible_glossy = False
bpy.context.object.visible_volume_scatter = False
ground = mat('ground', (0.012, 0.015, 0.012), rough=0.9)
box('ground', (0, 0, -6.0), (1700, 1700, 0.1), ground)
treem = mat('trees', (0.004, 0.006, 0.006), rough=1.0)
import random
rnd_ = random.Random(11)  # fixed seed: the same picture every render (presentation only)
for _ in range(420):
    a = rnd_.uniform(-1.4, 1.4)
    d = rnd_.uniform(160, 420)
    h = rnd_.uniform(7, 16)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=10, ring_count=6, location=(d * math.sin(a), d * math.cos(a), -6 + h * 0.55))
    t_ = bpy.context.object
    t_.scale = (rnd_.uniform(5, 11), rnd_.uniform(5, 11), h * 0.55)
    t_.data.materials.append(treem)
lamp = mat('farlamp', (1, 0.7, 0.4), emit=(1.0, 0.68, 0.38), strength=30.0)
for k in range(26):
    a = -1.25 + 2.5 * k / 25 + rnd_.uniform(-0.03, 0.03)
    d = 120 + 25 * math.sin(k * 0.7)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.25, segments=8, ring_count=4, location=(d * math.sin(a), d * math.cos(a), -5.2))
    bpy.context.object.data.materials.append(lamp)
moon = bpy.data.lights.new('moon', 'SUN')
moon.energy = 0.05
moon.color = (0.6, 0.7, 1.0)
mo_ = bpy.data.objects.new('moon', moon)
mo_.rotation_euler = (math.radians(60), 0, math.radians(30))
scn.collection.objects.link(mo_)
# the market screen (live surface): a slim black frame, its foot behind the counter
wl, wr, wb, wt = P['wall_scr']
box('wframe', (0, FY - 0.03, (wb + wt) / 2), (wr - wl + 0.1, 0.06, wt - wb + 0.1), M['black'])
wall_scr = quad('wall_screen', [(wl, FY - 0.065, wb), (wr, FY - 0.065, wb), (wr, FY - 0.065, wt), (wl, FY - 0.065, wt)], M['blank'])
LIVE.append(wall_scr)
light_area((0, FY - 0.6, (wb + wt) / 2), (wr - wl, wt - wb), 260, (0.55, 1.0, 0.75), rot=(math.radians(-90), 0, 0))
# side screens (live surfaces), floor-standing at 1.6 m up to just under the ceiling: Potential Buys left, In Trades right
sy0, sy1, sz0, sz1 = P['side_scr']
sides = {}
for s, key in ((-1, 'sideWait'), (1, 'sideTrades')):
    x = s * (W2 - 0.09)
    for yy in (sy0 + 0.6, sy1 - 0.6):
        box(f'spost{s}{yy}', (s * (W2 - 0.02), yy, sz0 / 2), (0.06, 0.12, sz0), M['black'])
    box(f'sframe{s}', (s * (W2 - 0.05), (sy0 + sy1) / 2, (sz0 + sz1) / 2), (0.06, sy1 - sy0 + 0.1, sz1 - sz0 + 0.08), M['black'])
    near, far = (x, sy0), (x, sy1)
    # bottom-left, bottom-right, top-right, top-left as seen from the camera
    pts = [(near[0], near[1], sz0), (far[0], far[1], sz0), (far[0], far[1], sz1), (near[0], near[1], sz1)] if s < 0 else \
          [(far[0], far[1], sz0), (near[0], near[1], sz0), (near[0], near[1], sz1), (far[0], far[1], sz1)]
    o = quad(key, pts, M['blank'])
    LIVE.append(o)
    sides[key] = pts
    light_area((s * (W2 - 0.7), (sy0 + sy1) / 2, (sz0 + sz1) / 2), (sy1 - sy0, sz1 - sz0), 70, (0.55, 1.0, 0.75), rot=(0, math.radians(-90 * s), 0))


# ----------------------------------------------------------------------------------------------------------------------
# The trading counter: one long curved counter carrying the half ticker (a screen band drawn live by the page). Both
# follow an arc around an axis beyond the front wall, so the band bulges toward the viewer like the ring's front.
# ----------------------------------------------------------------------------------------------------------------------
C = Vector((0, P['arc_cy'], 0))


def arc_solid(name, r0, r1, z0, z1, a0, a1, m, segs=96):
    """An annulus sector around C (r0..r1, angles from the camera's side, + to the right), extruded z0..z1."""
    bm = bmesh.new()
    vs = []
    for i in range(segs + 1):
        a = a0 + (a1 - a0) * i / segs
        d = Vector((math.sin(a), -math.cos(a), 0))
        pi, po = C + d * r0, C + d * r1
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


def on_arc(r, a, z):
    return (C.x + r * math.sin(a), C.y - r * math.cos(a), z)


br, (bz0, bz1), ba = P['band_r'], P['band_z'], P['band_a']
ca = P['counter_a']
c_in, c_out, c_top = P['counter']
# a trading counter: black stone top with a satin steel nosing, a horizontal-grain walnut front, recessed black plinth
# with a faint neutral toe light; the band's housing in matte black under a slim satin cap
arc_solid('counter_top', c_in, c_out + 0.05, c_top - 0.05, c_top, -ca, ca, M['stone'])
arc_solid('counter_nose', c_out + 0.05, c_out + 0.065, c_top - 0.05, c_top, -ca, ca, M['satin'])
arc_solid('counter_front', c_out - 0.06, c_out, 0.1, c_top - 0.05, -ca + 0.004, ca - 0.004, M['walnut'])
arc_solid('counter_body', c_in + 0.05, c_out - 0.06, 0.1, c_top - 0.05, -ca + 0.01, ca - 0.01, M['black'])
arc_solid('counter_plinth', c_in + 0.05, c_out - 0.14, 0.0, 0.1, -ca + 0.01, ca - 0.01, M['black'])
arc_solid('counter_glow', c_out - 0.16, c_out - 0.14, 0.085, 0.095, -ca + 0.02, ca - 0.02, M['underglow'])
arc_solid('band_housing', br - 0.12, br - 0.04, c_top, bz1 + 0.06, -ba - 0.015, ba + 0.015, M['black'])
arc_solid('band_cap', br - 0.13, br - 0.03, bz1 + 0.06, bz1 + 0.075, -ba - 0.015, ba + 0.015, M['satin'])
# the band (live surface): the near face of a cylinder around C
bm = bmesh.new()
segs = 160
bot = [bm.verts.new(on_arc(br, -ba + 2 * ba * i / segs, bz0)) for i in range(segs + 1)]
top = [bm.verts.new(on_arc(br, -ba + 2 * ba * i / segs, bz1)) for i in range(segs + 1)]
for i in range(segs):
    bm.faces.new((bot[i], bot[i + 1], top[i + 1], top[i]))
me = bpy.data.meshes.new('band')
bm.to_mesh(me)
bm.free()
band = bpy.data.objects.new('band', me)
scn.collection.objects.link(band)
band.data.materials.append(M['blank'])
LIVE.append(band)
# the band's glow on the counter top and the floor
for k in range(-3, 4):
    a = ba * k / 3.5
    p = Vector(on_arc(br + 0.03, a, (bz0 + bz1) / 2))
    light_area(p, (2.6, bz1 - bz0), 12, (0.5, 1.0, 0.7), rot=(math.radians(-90), 0, a))
# low-back chairs on the viewer's side, kept below the band's foot in the view (off: the floor reads cleaner without)
for k in range(P['chairs'] if P['chairs'] > 1 else 0):
    a = -ca * 0.82 + 2 * ca * 0.82 * k / (P['chairs'] - 1)
    cp = Vector(on_arc(c_out + 0.55, a, 0))
    box(f'chair{k}_seat', cp + Vector((0, 0, 0.45)), (0.5, 0.48, 0.07), M['chair'], a)
    n = Vector((math.sin(a), -math.cos(a), 0))
    box(f'chair{k}_back', cp + n * 0.24 + Vector((0, 0, 0.6)), (0.48, 0.05, 0.24), M['chair'], a)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.025, depth=0.4, location=cp + Vector((0, 0, 0.21)))
    bpy.context.object.data.materials.append(M['bronze'])
    bpy.ops.mesh.primitive_cylinder_add(radius=0.26, depth=0.025, location=cp + Vector((0, 0, 0.015)))
    bpy.context.object.data.materials.append(M['black'])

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


check('band', [on_arc(br, ba * k / 8, z) for k in range(-8, 9) for z in (bz0 + 0.01, (bz0 + bz1) / 2, bz1 - 0.01)], 'band')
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
    order=[3, 2, 4, 1, 5, 0, 6, 9, 8, 10, 7, 11],
    monitors=[],
    wall=[T(v) for v in [(wl, FY - 0.065, wb), (wr, FY - 0.065, wb), (wr, FY - 0.065, wt), (wl, FY - 0.065, wt)]],
    sideWait=[T(v) for v in sides['sideWait']],
    sideTrades=[T(v) for v in sides['sideTrades']],
    # the half ticker: the near face of a cylinder (axis c in x, z; radius r; y0..y1 high); angles in radians, + to the right
    arc=dict(c=[0.0, -P['arc_cy']], r=br, y0=bz0, y1=bz1, a0=-ba, a1=ba),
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
scn.view_settings.exposure = 0.4
scn.render.image_settings.file_format = 'JPEG'
scn.render.image_settings.quality = 88
scn.render.filepath = os.path.join(OUT, 'room10-plate.jpg')
if '--no-render' not in argv:
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scn.render.filepath, pw, 'x', ph)
