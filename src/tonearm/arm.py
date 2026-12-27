# Renders the tonearm sprites. 1 unit = 1/10 of the cover square.
# Pivot at the origin, stylus tip at (0, -L). Orthographic view from above.
import bpy, math, sys
from mathutils import Vector, Matrix
PX = int(sys.argv[1]); SAMPLES = int(sys.argv[2]); OUT = sys.argv[3]; FINISH = sys.argv[4]
L = 6.6; OFF = math.radians(22)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
arm = bpy.data.collections.new('arm'); base = bpy.data.collections.new('base'); knob = bpy.data.collections.new('knob')
for c in (arm, base, knob): sc.collection.children.link(c)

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
satin  = mat('satin', (.60,.61,.63), rough=.22)
turned = mat('turned', (.50,.51,.53), rough=.22, bump=('ring', 60, .22))
brushed= mat('brushed', (.62,.63,.65), rough=.25, bump=('line', 190, .10))
plate  = mat('plate', (.17,.172,.18), rough=.30, bump=('line', 150, .12))
black  = mat('black', (.022,.022,.025), metal=.6, rough=.32)
blackt = mat('blackturned', (.03,.03,.034), metal=.8, rough=.3, bump=('ring', 40, .3))
graphite  = mat('graphite', (.150,.156,.168), rough=.25)
graphitet = mat('graphiteturned', (.125,.130,.140), rough=.25, bump=('ring', 60, .22))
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

# ---------------- finish ----------------
if FINISH == 'silver': body, tubem, ring, weight, accent = turned, satin, chrome, turned, black
else:                  body, tubem, ring, weight, accent = graphitet, graphite, satin, graphitet, black

# ---------------- base (does not move) ----------------
cyl(.62, .12, (0,0,.06), body, base, bevel=.045)
cyl(.47, .10, (0,0,.17), accent, base, bevel=.02)
cyl(.42, .22, (0,0,.26), body, base, bevel=.04)

# ---------------- volume knob (its mark is drawn by the add-on, as only that turns) ----------------
def ridges(n, r0, r1): return [((r0 if k%4 < 2 else r1)*math.cos(math.pi*k/(2*n)), (r0 if k%4 < 2 else r1)*math.sin(math.pi*k/(2*n))) for k in range(4*n)]
cyl(.47, .05, (0,0,.025), black, knob, bevel=.015)
prism(ridges(64, .405, .388), .04, .40, tubem, knob, bevel=.008)
cyl(.385, .10, (0,0,.40), body, knob, bevel=.05)

# ---------------- arm (turns about the origin) ----------------
H = Matrix.Translation((0,-L,0)) @ Matrix.Rotation(-OFF, 4, 'Z')   # +y runs back along the headshell from the stylus
def hp(x, y, z): return H @ Vector((x, y, z))
back = H.to_3x3() @ Vector((0,1,0))
Z, ZH = .72, .40
cyl(.29, .40, (0,0,.58), body, arm, bevel=.05)                    # bearing housing
cyl(.20, .05, (0,0,.80), ring, arm, bevel=.02)
cyl(.15, .04, (0,0,.83), body, arm, bevel=.015)
for s in (-1, 1): cyl(.085, .09, (s*.31,0,.62), ring, arm, (s,0,0), .02, 64)
A = Vector((0,-.18,Z-.08)); C = hp(0,1.22,ZH+.02); d = (C-A).normalized()
cyl(.155, .26, A+d*.20, body, arm, d, .03)                        # collar where the tube starts
cyl(.112, (C-A).length-.2, (A+d*.2+C)/2, tubem, arm, d, .0, 128, .078)
bpy.ops.mesh.primitive_uv_sphere_add(radius=.084, segments=64, ring_count=32, location=C); finish(bpy.context.object, tubem, arm, 0)  # elbow
cyl(.07, .5, (0,.42,Z-.08), ring, arm, (0,1,0), .01)              # counterweight on its stub
cyl(.265, .34, (0,.60,Z-.08), weight, arm, (0,1,0), .045)
cyl(.268, .035, (0,.52,Z-.08), accent, arm, (0,1,0), .008)
cyl(.10, .05, (0,.785,Z-.08), ring, arm, (0,1,0), .015)
# headshell: one slim plate that grows out of the tube
def smooth(a, b, n=14): return [(a[0]+(b[0]-a[0])*(3*t*t-2*t**3), a[1]+(b[1]-a[1])*t) for t in [k/n for k in range(n+1)]]
right = smooth((.16,.74), (.066,1.27))
o = [(-.16,.39),(-.148,.35),(-.115,.34),(.115,.34),(.148,.35),(.16,.39)] + right + [(-x,y) for x,y in reversed(right)]
prism(o, ZH-.02, ZH+.07, tubem, arm, (), H, .02)
for s in (-1,1): screw(s*.085, .62, ZH+.085, .046, arm, H, .5+s*.4, ring)
fl = [hp(*p) for p in ((.15,.60,ZH+.03),(.23,.60,ZH+.03),(.31,.57,ZH+.05),(.36,.50,ZH+.09))]
bz = []
for i, p in enumerate(fl):
    t = (fl[min(i+1,3)]-fl[max(i-1,0)])/6; bz.append((p-t, p, p+t))
tube(None, .022, tubem, arm, bez=bz)
# cartridge, cantilever and diamond
prism([(-.155,.80),(-.155,.24),(-.10,.12),(.10,.12),(.155,.24),(.155,.80)], .13, ZH-.03, plastic, arm, (), H, .03)
tube([hp(0,.17,.17), hp(0,.02,.05)], .017, ring, arm)
cyl(.024, .06, hp(0,0,.03), ring, arm, (0,0,-1), 0, 24, .006)

# ---------------- light: key from upper left, as on the record ----------------
def area(loc, size, power, col=(1,1,1), target=(0,-2,0)):
    d = bpy.data.lights.new('a','AREA'); d.shape='RECTANGLE'; d.size, d.size_y = size; d.energy = power; d.color = col
    o = bpy.data.objects.new('a', d); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
area((-9,5,9), (4,14), 1500, (1,.975,.94))
area((8,-3,7), (1.6,14), 330, (.86,.92,1))
area((-1.5,-3,14), (1.1,16), 260 if FINISH == 'silver' else 420)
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
def shoot(name, x0, x1, y0, y1, show, px=PX):
    for c in (arm, base, knob): c.hide_render = c is not show
    co.location = ((x0+x1)/2, (y0+y1)/2, 12); cam.ortho_scale = max(x1-x0, y1-y0)
    sc.render.resolution_x = round((x1-x0)*px); sc.render.resolution_y = round((y1-y0)*px)
    sc.render.filepath = f'{OUT}/{name}.png'; bpy.ops.render.render(write_still=True)
bpy.context.view_layer.update()
turn_lights(16); bpy.context.view_layer.update()
shoot('arm-'+FINISH, -.7, .9, -6.9, 1.0, arm)
turn_lights(-16); bpy.context.view_layer.update()
shoot('base-'+FINISH, -.8, .8, -.8, .8, base)
shoot('knob-'+FINISH, -.5, .5, -.5, .5, knob, 360)
