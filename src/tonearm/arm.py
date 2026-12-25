# Renders the tonearm sprites. 1 unit = 1/10 of the cover square.
# Pivot at the origin, stylus tip at (0, -L). Orthographic view from above.
import bpy, math, sys
from mathutils import Vector, Matrix
PX = int(sys.argv[1]); SAMPLES = int(sys.argv[2]); OUT = sys.argv[3]
L = 6.36; OFF = math.radians(22)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
arm = bpy.data.collections.new('arm'); base = bpy.data.collections.new('base')
sc.collection.children.link(arm); sc.collection.children.link(base)

def mat(name, col, metal=1.0, rough=.2, aniso=0, bump=None, coat=0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Anisotropic'].default_value = aniso
    b.inputs['Coat Weight'].default_value = coat
    if bump:  # ('ring'|'line', scale, strength): turned rings around z, or grain along y
        tc = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 1; n.inputs['Detail'].default_value = 3
        if bump[0] == 'ring':
            sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
            flat = nt.nodes.new('ShaderNodeCombineXYZ')
            nt.links.new(sep.outputs[0], flat.inputs[0]); nt.links.new(sep.outputs[1], flat.inputs[1])
            ln = nt.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'
            nt.links.new(flat.outputs[0], ln.inputs[0])
            mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = bump[1]
            nt.links.new(ln.outputs['Value'], mul.inputs[0])
            c = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(mul.outputs[0], c.inputs[0])
            nt.links.new(c.outputs[0], n.inputs['Vector'])
        else:
            mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (bump[1], bump[1]*.02, bump[1])
            nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs['Vector'])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump[2]; bp.inputs['Distance'].default_value = .02
        nt.links.new(n.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])
    return m

chrome = mat('chrome', (.86,.87,.89), rough=.09)
satin  = mat('satin', (.74,.75,.77), rough=.26)
turned = mat('turned', (.70,.71,.73), rough=.24, bump=('ring', 42, .35))
brushed= mat('brushed', (.62,.63,.65), rough=.25, bump=('line', 190, .10))
plate  = mat('plate', (.17,.172,.18), rough=.30, bump=('line', 150, .12))
black  = mat('black', (.022,.022,.025), metal=.6, rough=.32)
blackt = mat('blackturned', (.03,.03,.034), metal=.8, rough=.3, bump=('ring', 40, .3))
plastic= mat('plastic', (.018,.018,.02), metal=0, rough=.28, coat=.4)
red    = mat('red', (.45,.012,.012), metal=0, rough=.25, coat=.6)
white  = mat('white', (.85,.85,.85), metal=0, rough=.5)
gold   = mat('gold', (.95,.68,.30), rough=.18)

def finish(o, m, coll, bevel=.03, seg=4, smooth=True):
    for c in list(o.users_collection): c.objects.unlink(o)
    coll.objects.link(o)
    if m: o.data.materials.clear(); o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(40)
    if smooth and o.type == 'MESH':
        for p in o.data.polygons: p.use_smooth = True
        o.modifiers.new('w', 'WEIGHTED_NORMAL').keep_sharp = True
    return o

def cyl(r, h, loc, m, coll, axis=(0,0,1), bevel=.03, verts=128, r2=None):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=loc)
    else: bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=h, vertices=verts, location=loc)
    o = bpy.context.object
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0,0,1)).rotation_difference(Vector(axis).normalized())
    return finish(o, m, coll, bevel)

def box(size, loc, m, coll, rotz=0, bevel=.04):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object
    o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler[2] = rotz
    return finish(o, m, coll, bevel)

def tube(pts, r, m, coll, bez=None, taper=None):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 16; cu.resolution_u = 48; cu.use_fill_caps = True
    if bez:
        s = cu.splines.new('BEZIER'); s.bezier_points.add(len(bez)-1)
        for bp, (h1, p, h2) in zip(s.bezier_points, bez): bp.co = p; bp.handle_left = h1; bp.handle_right = h2
    else:
        s = cu.splines.new('POLY'); s.points.add(len(pts)-1)
        for q, p in zip(s.points, pts): q.co = (*p, 1)
    o = bpy.data.objects.new('t', cu); coll.objects.link(o); cu.materials.append(m)
    for s in cu.splines: s.use_smooth = True
    return o

def prism(outline, z0, z1, m, coll, holes=(), M=Matrix(), bevel=.03):
    cu = bpy.data.curves.new('p', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = (z1-z0)/2 - bevel; cu.bevel_depth = bevel; cu.bevel_resolution = 4; cu.offset = -bevel
    for ring in (outline, *holes):
        s = cu.splines.new('POLY'); s.points.add(len(ring)-1); s.use_cyclic_u = True
        for q, p in zip(s.points, ring): q.co = (p[0], p[1], 0, 1)
    o = bpy.data.objects.new('p', cu); coll.objects.link(o); cu.materials.append(m)
    o.matrix_world = M @ Matrix.Translation((0, 0, (z0+z1)/2))
    return o

def rrect(x0, y0, x1, y1, r, n=10):
    out = []
    for cx, cy, a in ((x1-r,y1-r,0),(x0+r,y1-r,90),(x0+r,y0+r,180),(x1-r,y0+r,270)):
        out += [(cx+r*math.cos(math.radians(a+90*i/n)), cy+r*math.sin(math.radians(a+90*i/n))) for i in range(n+1)]
    return out
def circ(x, y, r, n=32): return [(x+r*math.cos(2*math.pi*i/n), y+r*math.sin(2*math.pi*i/n)) for i in range(n)]

def screw(x, y, z, r, coll, M=Matrix(), rot=.5, m=None):
    p = M @ Vector((x, y, z))
    cyl(r, .06, p, m or satin, coll, bevel=.015, verts=48)
    a = M.to_euler().z + rot
    box((r*1.45, r*.26, .012), (p.x, p.y, p.z+.031), black, coll, a, 0)

# ---------------- base (does not move) ----------------
# armboard: a capsule plate that carries the pivot base and the arm rest
R0, R1, D = .98, .36, 2.75; RX = .44   # RX: where the S tube crosses the rest
al = math.acos((R0-R1)/D)
pts = [(R0*math.cos(t), R0*math.sin(t)) for t in [(-math.pi/2+al) + i*(2*math.pi-2*al)/64 for i in range(65)]]
pts += [(R1*math.cos(t), -D+R1*math.sin(t)) for t in [(-math.pi/2-al) + i*(2*al)/32 for i in range(33)]]
o = prism(pts, -.02, .12, plate, base, bevel=.035); o.rotation_euler[2] = math.atan2(RX, D)
cyl(.90, .16, (0,0,.17), blackt, base, bevel=.03)
for i in range(60):
    a = math.radians(i*6); big = i % 5 == 0; ln = .10 if big else .055
    box((ln, .014, .004), (math.cos(a)*(.865-ln/2), math.sin(a)*(.865-ln/2), .252), white, base, a, 0)
cyl(.72, .26, (0,0,.30), turned, base, bevel=.05)
cyl(.60, .10, (0,0,.46), blackt, base, bevel=.02)
cyl(.52, .20, (0,0,.52), turned, base, bevel=.03)
# arm rest: post, cradle and two prongs
cyl(.21, .08, (RX,-D,.15), turned, base, bevel=.02, verts=64)
cyl(.10, .5, (RX,-D,.35), chrome, base, bevel=.02, verts=64)
box((.56, .17, .09), (RX, -D, .60), black, base, 0, .035)
for s in (-1, 1): cyl(.05, .34, (RX+s*.235, -D, .74), black, base, bevel=.02, verts=32)

# ---------------- arm (turns about the origin) ----------------
Z = .98
cyl(.44, .34, (0,0,.84), satin, arm, bevel=.05)                 # bearing housing
cyl(.36, .05, (0,0,1.03), blackt, arm, bevel=.015)
cyl(.27, .16, (0,0,1.08), turned, arm, bevel=.03)
cyl(.10, .06, (0,0,1.18), chrome, arm, bevel=.02, verts=6)
for s in (-1, 1):                                               # horizontal bearing caps
    cyl(.17, .18, (s*.50,0,.86), turned, arm, (s,0,0), .025, 64)
    cyl(.085, .10, (s*.60,0,.86), gold, arm, (s,0,0), .015, 6)
cyl(.215, .42, (0,-.55,Z-.12), turned, arm, (0,-1,0), .03)      # front collar
cyl(.175, .22, (0,-.84,Z-.12), black, arm, (0,-1,0), .02)
# counterweight
cyl(.12, 1.25, (0,.85,Z-.12), chrome, arm, (0,1,0), .02)
cyl(.40, .16, (0,.70,Z-.12), blackt, arm, (0,1,0), .02)
for i in range(40):
    a = math.radians(i*9); big = i % 5 == 0
    o = box((.014, .11 if big else .065, .006), (math.sin(a)*.402, .70-(0 if big else .02), Z-.12+math.cos(a)*.402), white, arm, 0, 0)
    o.rotation_euler = (0, a, 0)
cyl(.455, .56, (0,1.08,Z-.12), satin, arm, (0,1,0), .05)
for i in range(110):                                            # knurled grip
    a = 2*math.pi*i/110
    o = box((.013, .26, .013), (math.sin(a)*.457, 1.12, Z-.12+math.cos(a)*.457), satin, arm, 0, 0); o.rotation_euler = (0, a+math.pi/4, 0)
cyl(.30, .05, (0,1.385,Z-.12), blackt, arm, (0,1,0), .02)
cyl(.15, .10, (0,1.45,Z-.12), chrome, arm, (0,1,0), .02)

# headshell frame: +y backwards along the shell, origin at the stylus tip
H = Matrix.Translation((0,-L,0)) @ Matrix.Rotation(-OFF, 4, 'Z')
ZH = .42
def hp(x, y, z): return H @ Vector((x, y, z))
fwd = (H.to_3x3() @ Vector((0,1,0)))
col = hp(0, 1.86, ZH)
za = Z-.12
p0 = Vector((0,-.9,za)); p1 = Vector((0,-1.5,za-.04))
tube(None, .125, chrome, arm, bez=[(p0, p0, p0.lerp(p1,.4)), (p0.lerp(p1,.6), p1, p1+Vector((0,-1.45,-.12))),
                                   (col+fwd*1.55+Vector((0,0,.12)), col, col)])
cyl(.175, .30, hp(0,1.72,ZH), turned, arm, fwd, .03)            # locking collar
for i in range(36):
    a = 2*math.pi*i/36
    o = box((.02,.18,.02), (0,0,0), satin, arm, 0, 0)
    o.matrix_world = H @ Matrix.Translation((math.sin(a)*.176, 1.72, ZH+math.cos(a)*.176)) @ Matrix.Rotation(a+math.pi/4, 4, 'Y')
cyl(.13, .14, hp(0,1.51,ZH), black, arm, fwd, .015)
# plate, tapering to the collar, with two adjustment slots and lightening holes
w = .27
o = [(-w,.62),(-w+.05,.52),(w-.05,.52),(w,.62),(w,1.18),(.15,1.46),(-.15,1.46),(-w,1.18)]
slots = [rrect(s*.165-.036, .66, s*.165+.036, 1.06, .035) for s in (-1,1)]
holes = [circ(0,.74,.048), circ(0,.90,.048), circ(0,1.06,.048), circ(0,1.24,.058)]
prism(o, ZH+.02, ZH+.12, brushed, arm, slots+holes, H, .022)
for s in (-1,1): screw(s*.165, .84, ZH+.14, .068, arm, H, .6+s*.3, chrome)
# finger lift on the outer side
fl = [hp(*p) for p in ((.22,.98,ZH+.10),(.36,.97,ZH+.10),(.50,.93,ZH+.12),(.60,.85,ZH+.18),(.64,.74,ZH+.25))]
bz = []
for i, p in enumerate(fl):
    t = (fl[min(i+1,4)]-fl[max(i-1,0)])/6; bz.append((p-t, p, p+t))
tube(None, .036, chrome, arm, bez=bz)
# cartridge
prism(rrect(-.225,.40,.225,1.16,.05), .16, ZH, plastic, arm, (), H, .03)
prism([(-.215,.56),(-.215,.40),(-.10,.20),(.10,.20),(.215,.40),(.215,.56)], .14, .37, red, arm, (), H, .03)
box((.012,.20,.006), hp(0,.42,.374), white, arm, -OFF, 0)
for i,x in enumerate((-.105,-.035,.035,.105)):                   # lead wires to the shell
    c = [(.75,.02,.02),(.85,.85,.85),(.03,.35,.08),(.03,.12,.6)][i]
    tube([hp(x,1.12,.33), hp(x,1.24,.36), hp(x*.8,1.36,.40)], .016, mat('w%d'%i, c, 0, .4), arm)
# cantilever and diamond
tube([hp(0,.26,.22), hp(0,.02,.06)], .026, chrome, arm)
cyl(.036, .07, hp(0,.0,.035), gold, arm, (0,0,-1), 0, 24, .008)

# ---------------- light: key from upper left, as on the record ----------------
def area(loc, size, power, col=(1,1,1), target=(0,-2,0)):
    d = bpy.data.lights.new('a','AREA'); d.shape='RECTANGLE'; d.size, d.size_y = size; d.energy = power; d.color = col
    o = bpy.data.objects.new('a', d); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
area((-9,5,9), (4,14), 1500, (1,.975,.94))
area((8,-3,7), (1.6,14), 330, (.86,.92,1))
area((-1.5,-3,14), (1.1,16), 260)
w_ = bpy.data.worlds.new('w'); sc.world = w_; w_.use_nodes = True; nt = w_.node_tree
bg = nt.nodes['Background']; tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
r = nt.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
mix = nt.nodes.new('ShaderNodeVectorMath'); mix.operation='DOT_PRODUCT'; mix.inputs[1].default_value = (-.42,.27,.23)
add = nt.nodes.new('ShaderNodeMath'); add.inputs[1].default_value = .42
nt.links.new(tc.outputs['Generated'], mix.inputs[0]); nt.links.new(mix.outputs['Value'], add.inputs[0]); nt.links.new(add.outputs[0], r.inputs[0])
e[0].position=.12; e[0].color=(.012,.013,.016,1); e[1].position=.95; e[1].color=(.8,.8,.82,1)
for p,c in ((.45,.05),(.60,.24),(.70,.42)): x=e.new(p); x.color=(c,c,c*1.03,1)
nt.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.0

cam = bpy.data.cameras.new('c'); cam.type='ORTHO'; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=SAMPLES; sc.cycles.use_denoising=True
sc.cycles.max_bounces=8; sc.render.film_transparent=True; sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'

def turn_lights(deg):
    M = Matrix.Rotation(math.radians(deg), 4, 'Z')
    for o in sc.objects:
        if o.type == 'LIGHT': o.matrix_world = M @ o.matrix_world
    mix.inputs[1].default_value = M.to_3x3() @ Vector(mix.inputs[1].default_value)
def shoot(name, x0, x1, y0, y1, hide):
    for c in (arm, base): c.hide_render = c is hide
    co.location = ((x0+x1)/2, (y0+y1)/2, 12); cam.ortho_scale = max(x1-x0, y1-y0)
    sc.render.resolution_x = round((x1-x0)*PX); sc.render.resolution_y = round((y1-y0)*PX)
    sc.render.filepath = f'{OUT}/{name}.png'; bpy.ops.render.render(write_still=True)
bpy.context.view_layer.update()
turn_lights(18); bpy.context.view_layer.update()
shoot('arm', -1.0, 1.4, -6.6, 1.6, base)
turn_lights(-18); bpy.context.view_layer.update()
shoot('base', -1.2, 1.2, -3.3, 1.2, arm)
