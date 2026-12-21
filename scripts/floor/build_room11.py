"""
LQUID trading floor room, v11 (Dec 21, 2026; Jeremy approved the v2 mockup): the curved floor in the EXDAP-building style.
One seamless curved LED wall with softly rounded corners (a flat centre face joined to two angled wings by smooth curved
corners: a rounded square in plan, so text on each face stays undistorted), set into a curved bronze-wood wall with a
razor-thin warm-amber cove around the display's outline and along the ceiling reveal; matte obsidian stone pilasters, a
dark polished veined marble floor, dusk-blue glass at the far left and right, and one floating matte-black console desk
with an amber under-glow in front. No ticker ring, no desks or chairs, no desk monitors, no side towers.

Live surfaces (blank in the plate, drawn by the page over it): the NEWS & MARKET INFO ribbon (top of the centre face), the
market wall (Portfolio, chart, Sectors/Market/Crypto: centre face), Potential Buys (left wing), In Trades (right wing), the
rolling stock strip along the bottom of the whole display (a path in plan, around the corners) and the console readout on
the desk's front. The manifest is the r10 format plus `ribbon`, `console` and `strip` (the strip's plan path).

Run (as dev, headless):
  ~/tools/blender/blender -b -P scripts/floor/build_room11.py -- --out client/public/floor        # final
  ~/tools/blender/blender -b -P scripts/floor/build_room11.py -- --preview --out /tmp/room11      # quick look
Outputs: room11-plate.jpg and manifest-r11.json in --out. Presentation only: nothing here touches trading.
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

P = dict(
    cam_z=2.75, tx=1.0, top=0.38, bottom=-0.95, plate_w=2048,
    # the display in plan: centre face at y0 (half-width cw), corner fillets (radius rf, turning by theta), wings (length wl)
    y0=7.6, cw=3.15, rf=1.0, theta=38.0, wl=2.3,
    disp_z=(0.72, 4.62), corner=0.36,
    # live areas on the display (z ranges)
    strip_z=(0.88, 1.62), panel_z=(1.82, 4.46), ribbon_z=(4.04, 4.46), wall_z=(1.82, 3.92), inset=0.12,
    # the housing wall behind the display (offset behind it, extra length past the wing ends) and the room
    house_back=0.34, house_extra=0.06, ceil=5.4, room_half=9.6, back_y=9.4,
    # the floating console desk (centre y, half width, depth, top height, bottom height) and its readout on the front
    desk=(5.15, 2.25, 0.86, 1.0, 0.3), console=(1.15, 0.52, 0.88),
    samples=24, preview_samples=10, preview_w=1000,
)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = '--preview' in argv
OUT = os.path.abspath(argv[argv.index('--out') + 1]) if '--out' in argv else os.path.abspath('room11-out')
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
LIVE = []


def mat(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0, tex=None, coat=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.05
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    if tex:
        tex(nt, b)
    return m


def planks(dark, light, scale=2.2):
    """Horizontal dark bronze-wood planks: wave bands along z with fine grain noise and hairline joints."""
    def f(nt, b):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
        wv = nt.nodes.new('ShaderNodeTexWave')
        wv.wave_type = 'BANDS'
        wv.bands_direction = 'Z'
        wv.inputs['Scale'].default_value = scale
        wv.inputs['Distortion'].default_value = 3.0
        wv.inputs['Detail'].default_value = 4.0
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = 3.0
        ns.inputs['Detail'].default_value = 6.0
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (0.15, 0.15, 6.0)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], ns.inputs['Vector'])
        nt.links.new(tc.outputs['Object'], wv.inputs['Vector'])
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'FLOAT'
        mix.inputs['Factor'].default_value = 0.55
        nt.links.new(wv.outputs['Fac'], mix.inputs['A'])
        nt.links.new(ns.outputs['Fac'], mix.inputs['B'])
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].color = (*dark, 1)
        cr.color_ramp.elements[1].color = (*light, 1)
        nt.links.new(mix.outputs['Result'], cr.inputs['Fac'])
        # hairline joints every 0.34 m
        md = nt.nodes.new('ShaderNodeMath'); md.operation = 'MODULO'; md.inputs[1].default_value = 0.34
        nt.links.new(sep.outputs['Z'], md.inputs[0])
        lt = nt.nodes.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'; lt.inputs[1].default_value = 0.006
        nt.links.new(md.outputs['Value'], lt.inputs[0])
        mj = nt.nodes.new('ShaderNodeMix'); mj.data_type = 'RGBA'; mj.inputs['B'].default_value = (0.004, 0.003, 0.002, 1)
        nt.links.new(lt.outputs['Value'], mj.inputs['Factor'])
        nt.links.new(cr.outputs['Color'], mj.inputs['A'])
        nt.links.new(mj.outputs['Result'], b.inputs['Base Color'])
    return f


def marble(base, vein, scale=0.55):
    """Dark polished marble: thin light veins where a distorted noise field crosses its middle value."""
    def f(nt, b):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = scale
        ns.inputs['Detail'].default_value = 9.0
        ns.inputs['Roughness'].default_value = 0.62
        ns.inputs['Distortion'].default_value = 1.4
        nt.links.new(tc.outputs['Object'], ns.inputs['Vector'])
        sub = nt.nodes.new('ShaderNodeMath'); sub.operation = 'SUBTRACT'; sub.inputs[1].default_value = 0.5
        ab = nt.nodes.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].position = 0.0
        cr.color_ramp.elements[0].color = (*vein, 1)
        cr.color_ramp.elements[1].position = 0.0045
        cr.color_ramp.elements[1].color = (*base, 1)
        nt.links.new(ns.outputs['Fac'], sub.inputs[0])
        nt.links.new(sub.outputs['Value'], ab.inputs[0])
        nt.links.new(ab.outputs['Value'], cr.inputs['Fac'])
        nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    return f


def stone(base, var, scale=4.0):
    def f(nt, b):
        ns = nt.nodes.new('ShaderNodeTexNoise')
        ns.inputs['Scale'].default_value = scale
        ns.inputs['Detail'].default_value = 8.0
        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].color = (*base, 1)
        cr.color_ramp.elements[1].color = (*var, 1)
        nt.links.new(ns.outputs['Fac'], cr.inputs['Fac'])
        nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    return f


M = dict(
    floor=mat('floor', (0.012, 0.011, 0.011), rough=0.08, tex=marble((0.0105, 0.0098, 0.0094), (0.045, 0.04, 0.036), 0.32), coat=0.55),
    ceil=mat('ceil', (0.012, 0.010, 0.009), rough=0.85),
    wood=mat('wood', (0.04, 0.024, 0.014), rough=0.45, tex=planks((0.010, 0.006, 0.0035), (0.045, 0.027, 0.015))),
    obsidian=mat('obsidian', (0.012, 0.012, 0.013), rough=0.55, tex=stone((0.008, 0.008, 0.009), (0.022, 0.021, 0.022))),
    black=mat('black', (0.006, 0.006, 0.007), rough=0.38, coat=0.4),
    bezel=mat('bezel', (0.01, 0.01, 0.011), rough=0.3, metal=0.5),
    screen=mat('screen', (0.0, 0.0, 0.0), rough=0.12, emit=(0.0035, 0.0095, 0.0062), strength=1.0),
    amber=mat('amber', (1, 0.7, 0.45), emit=(1.0, 0.58, 0.28), strength=6.0),
    amber_soft=mat('amber_soft', (1, 0.7, 0.45), emit=(1.0, 0.56, 0.26), strength=2.5),
    downl=mat('downl', (1, 0.9, 0.8), emit=(1.0, 0.82, 0.62), strength=40.0),
)
g = bpy.data.materials.new('glass')
g.use_nodes = True
gn = g.node_tree.nodes['Principled BSDF']
gn.inputs['Base Color'].default_value = (0.7, 0.8, 0.95, 1)
gn.inputs['Roughness'].default_value = 0.02
gn.inputs['Transmission Weight'].default_value = 1.0
gn.inputs['IOR'].default_value = 1.05
M['glass'] = g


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


def mesh_obj(name, bm, m):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scn.collection.objects.link(o)
    o.data.materials.append(m)
    return o


def light_area(loc, size, watts, color, rot=(0, 0, 0), glossy=False):
    ld = bpy.data.lights.new('A', 'AREA')
    ld.shape = 'RECTANGLE'
    ld.size, ld.size_y = size
    ld.energy = watts
    ld.color = color
    o = bpy.data.objects.new('A', ld)
    o.location = loc
    o.rotation_euler = rot
    o.visible_glossy = glossy
    o.visible_camera = False
    scn.collection.objects.link(o)


def light_spot(loc, watts, size_deg=40, color=(1.0, 0.8, 0.6)):
    ld = bpy.data.lights.new('S', 'SPOT')
    ld.energy = watts
    ld.color = color
    ld.spot_size = math.radians(size_deg)
    ld.spot_blend = 0.6
    ld.shadow_soft_size = 0.05
    o = bpy.data.objects.new('S', ld)
    o.location = loc
    scn.collection.objects.link(o)


# ----------------------------------------------------------------------------------------------------------------------
# The display's plan: s = arc length from the centre (+ right). pos(s) on the screen surface, tan(s) the direction of
# increasing s, nrm(s) toward the viewer.
# ----------------------------------------------------------------------------------------------------------------------
Y0, CW, RF, TH, WL = P['y0'], P['cw'], P['rf'], math.radians(P['theta']), P['wl']
S1, S2 = CW, CW + RF * TH
SMAX = S2 + WL


def half(s):
    if s <= S1:
        return Vector((s, Y0)), Vector((1, 0))
    if s <= S2:
        ph = (s - S1) / RF
        return Vector((CW + RF * math.sin(ph), Y0 - RF + RF * math.cos(ph))), Vector((math.cos(ph), -math.sin(ph)))
    e = Vector((CW + RF * math.sin(TH), Y0 - RF + RF * math.cos(TH)))
    t = Vector((math.cos(TH), -math.sin(TH)))
    return e + t * (s - S2), t


def plan(s, off=0.0):
    """point on the plan curve, pushed `off` toward the viewer (negative = behind the screen), and the tangent"""
    p, t = half(abs(s))
    if s < 0:
        p, t = Vector((-p.x, p.y)), Vector((t.x, -t.y))
    n = Vector((t.y, -t.x)) if s >= 0 else Vector((-t.y, t.x))
    n = Vector((t.y, -t.x))
    return p + n * off, t, n


def rr_inside(s, z, s0, s1, z0, z1, r):
    """inside a rounded rectangle in (s, z)"""
    if s < s0 or s > s1 or z < z0 or z > z1:
        return False
    cx = min(max(s, s0 + r), s1 - r)
    cz = min(max(z, z0 + r), z1 - r)
    return (s - cx) ** 2 + (z - cz) ** 2 <= r * r + 1e-9


def surface(name, s0, s1, z0, z1, off, m, radius=0.0, ring_out=None, ns=600, nz=70):
    """a grid over (s, z) on the plan surface; cells inside the rounded rect (or, with ring_out, in the ring between two)"""
    bm = bmesh.new()
    S = [s0 + (s1 - s0) * i / ns for i in range(ns + 1)]
    Z = [z0 + (z1 - z0) * j / nz for j in range(nz + 1)]
    vs = {}

    def v(i, j):
        if (i, j) not in vs:
            p, _, _ = plan(S[i], off)
            vs[(i, j)] = bm.verts.new((p.x, p.y, Z[j]))
        return vs[(i, j)]
    for i in range(ns):
        for j in range(nz):
            sc, zc = (S[i] + S[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2
            if ring_out:
                a0, a1, b0, b1, r2 = ring_out
                if not (rr_inside(sc, zc, a0, a1, b0, b1, r2) and not rr_inside(sc, zc, -SMAX, SMAX, P['disp_z'][0], P['disp_z'][1], P['corner'])):
                    continue
            elif radius and not rr_inside(sc, zc, s0, s1, z0, z1, radius):
                continue
            f = bm.faces.new((v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm, m)


DZ0, DZ1, RC = P['disp_z'][0], P['disp_z'][1], P['corner']
# the screen itself (dark glass; the page draws the live areas over it)
disp = surface('display', -SMAX, SMAX, DZ0, DZ1, 0.0, M['screen'], radius=RC, ns=1500, nz=240)  # fine grid: smooth rounded corners
LIVE.append(disp)
# the bezel (a thin black body behind the glass) and the amber LED cove recessed around its outline
surface('bezel', -SMAX - 0.02, SMAX + 0.02, DZ0 - 0.02, DZ1 + 0.02, -0.05, M['bezel'], radius=RC + 0.02, ns=900, nz=150)
surface('cove', -SMAX - 0.04, SMAX + 0.04, DZ0 - 0.04, DZ1 + 0.04, -0.07, M['amber'],
        ring_out=(-SMAX - 0.04, SMAX + 0.04, DZ0 - 0.04, DZ1 + 0.04, RC + 0.04), ns=2400, nz=420)
# the curved housing wall behind (bronze-wood planks), floor to ceiling, a little past the wing ends
HB = P['house_back']
HS = SMAX + P['house_extra']
surface('housing', -HS, HS, 0.0, P['ceil'], -HB, M['wood'], ns=240, nz=24)
# its amber ceiling reveal (a razor-thin line where the housing meets the ceiling) and a floor reveal
surface('reveal_top', -HS, HS, P['ceil'] - 0.035, P['ceil'] - 0.02, -HB + 0.01, M['amber'], ns=240, nz=1)
surface('reveal_floor', -HS, HS, 0.015, 0.03, -HB + 0.01, M['amber_soft'], ns=240, nz=1)
# housing ends: obsidian stone pilasters
for sg in (-1, 1):
    p, t, n = plan(sg * HS, -HB)
    ang = math.atan2(t.y, t.x)
    box(f'pilaster{sg}', (p.x + sg * 0.16 * t.x, p.y + sg * 0.16 * t.y, P['ceil'] / 2), (0.32, 0.5, P['ceil']), M['obsidian'], ang)

# ----------------------------------------------------------------------------------------------------------------------
# The room: marble floor, dark ceiling with a few warm downlights, obsidian side walls with dusk-blue glass at the far ends
# ----------------------------------------------------------------------------------------------------------------------
RH, BYW, CH = P['room_half'], P['back_y'], P['ceil']
box('floor', (0, 3.0, -0.05), (2 * RH + 4, 20, 0.1), M['floor'])
box('ceiling', (0, 3.0, CH + 0.05), (2 * RH + 4, 20, 0.1), M['ceil'])
box('backwall', (0, BYW + 0.1, CH / 2), (2 * 0.9 * BYW, 0.2, CH), M['obsidian'])  # open behind the corner glass
for sg in (-1, 1):
    box(f'sidewall{sg}', (sg * (RH + 0.1), 0.0, CH / 2), (0.2, 18, CH), M['obsidian'])
    # tall glass at the far corners (peeks past the housing): dusk sky beyond
    gx0 = 0.8 * BYW
    quad(f'glass{sg}', [(sg * RH, BYW - 0.05, 0.0), (sg * gx0, BYW - 0.05, 0.0), (sg * gx0, BYW - 0.05, CH), (sg * RH, BYW - 0.05, CH)], M['glass'])
    for k in range(3):
        box(f'mull{sg}{k}', (sg * (gx0 + 0.45 * k), BYW - 0.08, CH / 2), (0.04, 0.06, CH), M['black'])
    box(f'gtrans{sg}', (sg * (gx0 + RH) / 2, BYW - 0.08, 3.4), (RH - gx0, 0.06, 0.05), M['black'])
# ceiling downlights (warm, small) and the reveal over the room
for x, y in ((-3.1, 7.25), (3.1, 7.25)):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.045, depth=0.01, location=(x, y, CH - 0.004))
    bpy.context.object.data.materials.append(M['downl'])
for x, y in ((-3.1, 7.25), (3.1, 7.25), (-2.4, 3.6), (2.4, 3.6), (0.0, 2.2)):
    light_spot((x, y, CH - 0.05), 90, 36)
# dusk sky beyond the glass
sky = bpy.data.materials.new('sky')
sky.use_nodes = True
nt = sky.node_tree
for nn in list(nt.nodes):
    nt.nodes.remove(nn)
o_ = nt.nodes.new('ShaderNodeOutputMaterial'); em_ = nt.nodes.new('ShaderNodeEmission'); tc_ = nt.nodes.new('ShaderNodeTexCoord')
sp_ = nt.nodes.new('ShaderNodeSeparateXYZ'); mt_ = nt.nodes.new('ShaderNodeMath'); mt_.operation = 'DIVIDE'; mt_.inputs[1].default_value = 400.0
cr_ = nt.nodes.new('ShaderNodeValToRGB')
cr_.color_ramp.elements[0].position = 0.0
cr_.color_ramp.elements[0].color = (0.09, 0.13, 0.26, 1)
cr_.color_ramp.elements[1].position = 0.4
cr_.color_ramp.elements[1].color = (0.012, 0.02, 0.06, 1)
nt.links.new(tc_.outputs['Object'], sp_.inputs['Vector']); nt.links.new(sp_.outputs['Z'], mt_.inputs[0])
nt.links.new(mt_.outputs['Value'], cr_.inputs['Fac']); nt.links.new(cr_.outputs['Color'], em_.inputs['Color'])
em_.inputs['Strength'].default_value = 3.2
nt.links.new(em_.outputs['Emission'], o_.inputs['Surface'])
bpy.ops.mesh.primitive_uv_sphere_add(radius=400, segments=48, ring_count=24, location=(0, 0, 0))
bpy.context.object.data.materials.append(sky)
bpy.context.object.visible_diffuse = False
bpy.context.object.visible_glossy = False
box('ground', (0, 0, -6.0), (900, 900, 0.1), mat('ground', (0.01, 0.012, 0.01), rough=0.9))

# ----------------------------------------------------------------------------------------------------------------------
# The floating console desk: one matte-black slab with softly rounded ends, floating on a recessed plinth, an amber
# under-glow on the marble; its front carries the strategy readout (live)
# ----------------------------------------------------------------------------------------------------------------------
dy, dhw, dd, dtop, dbot = P['desk']


def slab(name, hw, d, z0, z1, m, segs=24):
    """a stadium (rounded ends) in plan around (0, dy), extruded z0..z1"""
    bm = bmesh.new()
    r = d / 2
    pts = []
    for i in range(segs + 1):
        a = -math.pi / 2 + math.pi * i / segs
        pts.append((hw - r + r * math.cos(a), dy + r * math.sin(a)))
    for i in range(segs + 1):
        a = math.pi / 2 + math.pi * i / segs
        pts.append((-hw + r + r * math.cos(a), dy + r * math.sin(a)))
    bot = [bm.verts.new((x, y, z0)) for x, y in pts]
    top = [bm.verts.new((x, y, z1)) for x, y in pts]
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm, m)


slab('desk', dhw, dd, dbot, dtop, M['black'])
slab('desk_plinth', dhw - 0.9, dd - 0.5, 0.0, dbot - 0.02, mat('plinth', (0.003, 0.003, 0.004), rough=0.3, metal=0.6))
slab('desk_glow', dhw - 0.45, dd - 0.32, dbot - 0.018, dbot - 0.006, mat('deskglow', (1, 0.7, 0.45), emit=(1.0, 0.58, 0.28), strength=0.7))
light_area((0, dy, dbot - 0.03), (2 * dhw - 0.4, dd - 0.2), 0.0, (1.0, 0.58, 0.28), rot=(math.radians(180), 0, 0))
cx_, cz0, cz1 = P['console']
fy = dy - dd / 2 - 0.004
console = quad('console', [(-cx_, fy, cz0), (cx_, fy, cz0), (cx_, fy, cz1), (-cx_, fy, cz1)], M['screen'])
LIVE.append(console)

# warm washes from the coves onto the bronze wood: along the ceiling reveal (grazing down) and behind the display outline
for i in range(-6, 7):
    s_ = (SMAX + 0.1) * i / 6
    p_, t_, n_ = plan(s_, -HB + 0.12)
    ang = math.atan2(t_.y, t_.x)
    light_area((p_.x, p_.y, P['ceil'] - 0.12), (0.9 * (SMAX / 6) + 0.3, 0.06), 15, (1.0, 0.58, 0.28), rot=(math.radians(-22), 0, ang))
    p2, _, _ = plan(s_, -0.03)
    light_area((p2.x, p2.y, DZ1 + 0.02), (0.9 * (SMAX / 6) + 0.3, 0.05), 7, (1.0, 0.58, 0.28), rot=(math.radians(-160), 0, ang))
    light_area((p2.x, p2.y, DZ0 - 0.02), (0.9 * (SMAX / 6) + 0.3, 0.05), 4, (1.0, 0.58, 0.28), rot=(math.radians(-20), 0, ang))
for sg in (-1, 1):
    p3, t3, _ = plan(sg * SMAX, -0.03)
    for zz in (1.4, 2.7, 4.0):
        light_area((p3.x + sg * 0.04 * t3.x, p3.y + sg * 0.04 * t3.y, zz), (0.05, 1.2), 6, (1.0, 0.58, 0.28), rot=(math.radians(-90), 0, math.atan2(t3.y, t3.x) + sg * math.radians(70)))
# soft fill: the display's own glow on the floor and the desk, very low warm fill from behind the camera
light_area((0, Y0 - 1.2, 2.5), (6.0, 3.0), 220, (0.5, 0.95, 0.7), rot=(math.radians(-90), 0, 0))
light_area((0, -2.0, 4.6), (6.0, 2.0), 60, (1.0, 0.85, 0.7), rot=(math.radians(-60), 0, 0))

# ----------------------------------------------------------------------------------------------------------------------
# Camera (as r10: straight ahead, framing by shift)
# ----------------------------------------------------------------------------------------------------------------------
cd = bpy.data.cameras.new('cam')
cd.sensor_fit = 'HORIZONTAL'
cd.sensor_width = 36.0
cd.lens = 18.0 / P['tx']
cd.clip_end = 900
span_h = P['top'] - P['bottom']
cd.shift_y = ((P['top'] + P['bottom']) / 2) / (2 * P['tx'])
cam = bpy.data.objects.new('cam', cd)
cam.location = (0, 0, P['cam_z'])
cam.rotation_euler = (math.radians(90), 0, 0)
scn.collection.objects.link(cam)
scn.camera = cam
pw = P['preview_w'] if PREVIEW else P['plate_w']
ph = round(pw * span_h / (2 * P['tx']))
scn.render.resolution_x, scn.render.resolution_y = pw, ph
scn.render.resolution_percentage = 100
wd = bpy.data.worlds.new('w')
wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs['Color'].default_value = (0.003, 0.004, 0.008, 1)
scn.world = wd

# ----------------------------------------------------------------------------------------------------------------------
# Live areas (three.js coordinates: x, y up, z = -y) and checks
# ----------------------------------------------------------------------------------------------------------------------
T = lambda v: [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]
IN = P['inset']
OFF = 0.006  # the live areas sit just in front of the glass


def face_quad(s0, s1, z0, z1):
    """bottom-left, bottom-right, top-right, top-left as seen from the camera"""
    a, _, _ = plan(s0, OFF)
    b, _, _ = plan(s1, OFF)
    return [(a.x, a.y, z0), (b.x, b.y, z0), (b.x, b.y, z1), (a.x, a.y, z1)]


cin = CW - IN
pz0, pz1 = P['panel_z']
ribbon = face_quad(-cin, cin, *P['ribbon_z'])
wall = face_quad(-cin, cin, *P['wall_z'])
side_wait = face_quad(-(SMAX - IN), -(S2 + 0.08), pz0, pz1)
side_trades = face_quad(S2 + 0.08, SMAX - IN, pz0, pz1)
sz0, sz1 = P['strip_z']
strip_path = []
N = 240
for i in range(N + 1):
    s = -(SMAX - IN) + 2 * (SMAX - IN) * i / N
    p, _, _ = plan(s, OFF)
    strip_path.append([round(p.x, 4), round(-p.y, 4)])
console_q = [(-cx_, fy - 0.002, cz0), (cx_, fy - 0.002, cz0), (cx_, fy - 0.002, cz1), (-cx_, fy - 0.002, cz1)]

bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
eye = cam.location.copy()
live_names = {o.name for o in LIVE}
problems = []


def check(label, pts):
    for p in pts:
        p = Vector(p)
        d = p - eye
        tx_, ty_ = d.x / d.y, d.z / d.y
        if abs(tx_) > P['tx'] or ty_ > P['top'] or ty_ < P['bottom']:
            problems.append(f'{label}: corner {tuple(round(v, 2) for v in p)} outside the frame ({tx_:.2f}, {ty_:.2f})')
        hit, loc, nrm, idx, obj, _ = scn.ray_cast(dg, eye, d.normalized(), distance=d.length - 0.02)
        if hit and obj.name not in live_names:
            problems.append(f'{label}: blocked by {obj.name} at {tuple(round(v, 2) for v in loc)}')


for lab, q in (('ribbon', ribbon), ('wall', wall), ('sideWait', side_wait), ('sideTrades', side_trades), ('console', console_q)):
    check(lab, q)
check('strip', [(x, -z, zz) for x, z in strip_path[::12] for zz in (sz0 + 0.01, sz1 - 0.01)])
ends = [plan(-SMAX)[0], plan(SMAX)[0]]
print('display wing-end tangents:', [round(e.x / e.y, 3) for e in ends])

man = dict(
    units='m', version='r11', file='room11-plate.jpg',
    frame=dict(tx=P['tx'], top=P['top']),
    plate=dict(w=pw, h=ph, left=-P['tx'], right=P['tx'], top=P['top'], bottom=P['bottom']),
    camera=dict(pos=T(eye), fwd=[0.0, 0.0, -1.0], up=[0.0, 1.0, 0.0]),
    order=[], monitors=[],
    wall=[T(v) for v in wall],
    sideWait=[T(v) for v in side_wait],
    sideTrades=[T(v) for v in side_trades],
    ribbon=[T(v) for v in ribbon],
    console=[T(v) for v in console_q],
    # the rolling stock strip: the display's plan curve (x, z in three.js units, left to right) between heights y0..y1
    strip=dict(path=strip_path, y0=sz0, y1=sz1),
    settings=P,
)
with open(os.path.join(OUT, 'manifest-r11.json'), 'w') as f:
    json.dump(man, f, indent=1)
print('CHECKS:', 'ok' if not problems else f'{len(problems)} problem(s)')
for p_ in problems[:30]:
    print('  ', p_)

scn.render.engine = 'CYCLES'
scn.cycles.device = 'CPU'
scn.cycles.samples = P['preview_samples'] if PREVIEW else P['samples']
scn.cycles.use_denoising = True
scn.cycles.max_bounces = 5
scn.view_settings.view_transform = 'AgX'
scn.view_settings.look = 'AgX - Medium High Contrast'
scn.view_settings.exposure = float(argv[argv.index('--exposure') + 1]) if '--exposure' in argv else 1.1
scn.render.image_settings.file_format = 'JPEG'
scn.render.image_settings.quality = 86
scn.render.filepath = os.path.join(OUT, 'room11-plate.jpg')
if '--no-render' not in argv:
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scn.render.filepath, pw, 'x', ph)
