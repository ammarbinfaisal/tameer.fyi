"""
Tameer tower: architectural-model look (direction A).

Builds the scroll-animated, photoreal building and its site in Blender (no crane: it assembles itself),
saves blender/tower.blend and exports public/models/tower.glb.

Run headless:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P blender/build_tower.py
Optional args after `--`:  --preview out.png   (also renders a still from the site camera)

Conventions the site relies on (src/lib/scene.js):
  * Layout numbers are written in three.js coordinates (x, y-up, z toward viewer); P() converts.
  * Animated nodes carry custom props exported as glTF extras -> three `userData`:
      anim: grow | fade | drop | pop | slide     a, b: build-time window     off: [x,y,z] (slide)
    Origins sit at the base of each part so scale-Y "grows" upward.
  * Named nodes: Building, Landscape, Meta (timeline numbers in its props).
  * Material names Glass/GlassDark/Rail are transparent; Jali is alpha-cutout.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_GLB = os.path.join(ROOT, "public", "models", "tower.glb")
OUT_BLEND = os.path.join(ROOT, "blender", "tower.blend")

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None

random.seed(7)

# ---- timeline / programme (mirrors the original scene) -------------------------
W, D, BASE = 4.2, 3.2, 0.25
T_FOUND, T_FLOOR = 1.0, 1.2
PLAN = (
    [dict(type="lobby", h=1.5, w=W + 0.3, d=D + 0.3, ox=0, oz=0)]
    + [dict(type="typical", h=1, w=W, d=D, ox=0, oz=0) for _ in range(7)]
    + [dict(type="pent", h=1, w=W - 1.4, d=D - 0.6, ox=-0.7, oz=-0.3) for _ in range(2)]
)
FLOORS = len(PLAN)
ROOF_START = T_FOUND + FLOORS * T_FLOOR
BUILD_END = ROOF_START + 2.2
BUILD_BY = 0.86


def P(x, y, z):
    """three.js (y-up, +z toward camera) -> Blender (z-up)."""
    return Vector((x, -z, y))


def srgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))


def lin(c):
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)


# ---- scene reset ----------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"

# ---- textures (generated, packed into the .blend and .glb) ----------------------
def make_image(name, size, fn, alpha=False):
    img = bpy.data.images.new(name, size, size, alpha=alpha)
    px = [0.0] * (size * size * 4)
    for y in range(size):
        for x in range(size):
            r, g, b, a = fn(x / size, y / size, x, y)
            i = (y * size + x) * 4
            px[i : i + 4] = (r, g, b, a)
    img.pixels = px
    img.pack()
    return img


# Jali: diagonal lattice with interlocking rings (a simple Mughal screen motif).
def jali_px(u, v, x, y):
    lw = 0.075
    on = abs(u - v) < lw or abs(u - v) > 1 - lw or abs(u + v - 1) < lw
    for cx, cy in ((0.5, 0.5), (0, 0), (1, 0), (0, 1), (1, 1)):
        r = math.hypot(u - cx, v - cy)
        if abs(r - 0.32) < lw * 0.8:
            on = True
    if min(u, v, 1 - u, 1 - v) < lw * 0.5:
        on = True
    c = srgb("#e3d4be")
    s = random.uniform(-0.02, 0.02)
    return (c[0] + s, c[1] + s, c[2] + s, 1.0 if on else 0.0)


IMG_JALI = make_image("jali", 128, jali_px, alpha=True)

# ---- materials -------------------------------------------------------------------
# Photoreal surfaces use CC0 Poly Haven scans (blender/fetch_textures.mjs): colour, normal, roughness.
TEX_DIR = os.path.join(ROOT, "blender", "textures")
_img_cache = {}


def greened(tex_id, dark, light):
    """Recolour a scan's albedo into a green ramp by luminance (the leaf-litter scan is brown)."""
    import numpy as np

    out = os.path.join(TEX_DIR, tex_id, "diff_green_512.png")
    src = bpy.data.images.load(os.path.join(TEX_DIR, tex_id, "diff_512.jpg"))
    px = np.empty(len(src.pixels), dtype=np.float32)
    src.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    lum = px[:, :3] @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
    lum = (lum - lum.min()) / max(1e-5, float(lum.max() - lum.min()))
    a, b = np.array(srgb(dark), dtype=np.float32), np.array(srgb(light), dtype=np.float32)
    px[:, :3] = a + (b - a) * lum[:, None] ** 0.8
    src.pixels.foreach_set(px.ravel())
    src.filepath_raw = out
    src.file_format = "PNG"
    src.save()
    bpy.data.images.remove(src)
    return out


def scan(tex_id, kind):
    key = (tex_id, kind)
    if key not in _img_cache:
        path = os.path.join(TEX_DIR, tex_id, f"{kind}_512.jpg")
        if kind == "diff_green":
            path = greened(tex_id, "#2f4224", "#8aa564")
        img = bpy.data.images.load(path)
        img.name = f"{tex_id}_{kind}"
        if kind not in ("diff", "diff_green"):
            img.colorspace_settings.name = "Non-Color"
        img.pack()
        _img_cache[key] = img
    return _img_cache[key]


def material(name, hexcol, rough=0.8, metal=0.0, alpha=1.0, image=None, use_alpha=False, tex=None, tile=None,
             normal=1.0, albedo="diff"):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*lin(srgb(hexcol)), 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if tex:
        diff = nt.nodes.new("ShaderNodeTexImage")
        diff.image = scan(tex, albedo)
        nt.links.new(diff.outputs["Color"], bsdf.inputs["Base Color"])
        rgh = nt.nodes.new("ShaderNodeTexImage")
        rgh.image = scan(tex, "rough")
        nt.links.new(rgh.outputs["Color"], bsdf.inputs["Roughness"])
        nor = nt.nodes.new("ShaderNodeTexImage")
        nor.image = scan(tex, "nor")
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal
        nt.links.new(nor.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if image:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = image
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
        if use_alpha:
            nt.links.new(t.outputs["Alpha"], bsdf.inputs["Alpha"])
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
    if alpha < 1 or use_alpha:
        try:
            m.surface_render_method = "BLENDED" if alpha < 1 else "DITHERED"
        except AttributeError:
            m.blend_method = "BLEND"
    if tile:
        m["tile"] = tile  # world size (units) of one texture repeat, used for box UVs
    m.diffuse_color = (*lin(srgb(hexcol)), alpha)
    return m


M = dict(
    concrete=material("Plaster", "#f2efe9", tex="white_plaster_02", tile=0.7, normal=0.6),
    slab=material("Slab", "#ece6dc", tex="white_plaster_02", tile=0.9, normal=0.6),
    wall=material("Sandstone", "#e4d7c3", tex="beige_wall_001", tile=0.8),
    foundation=material("Concrete", "#bdb7ad", tex="concrete_floor_02", tile=1.0),
    plot=material("Paving", "#c9c2b5", tex="pavement_02", tile=0.55),
    ground=material("GroundGrass", "#7f9466", tex="leafy_grass", tile=0.9, albedo="diff_green"),
    lawn=material("Lawn", "#86a06a", tex="leafy_grass", tile=0.6, albedo="diff_green"),
    glass=material("Glass", "#22303a", 0.03, 0.3, alpha=0.94),
    glassDark=material("GlassDark", "#161e25", 0.04, 0.35, alpha=0.96),
    rail=material("Rail", "#cfe0e6", 0.03, 0.2, alpha=0.28),
    frame=material("Frame", "#3b3631", 0.35, 0.85),
    brick=material("Brick", "#a5583a", tex="red_brick", tile=0.45),
    jali=material("Jali", "#e3d4be", 0.9, image=IMG_JALI, use_alpha=True),
    wood=material("Teak", "#9c7448", tex="oak_veneer_01", tile=0.35),
    green=material("Leaf", "#5f7a45", tex="leafy_grass", tile=0.22, normal=1.5, albedo="diff_green"),
    trunk=material("Trunk", "#6e5845", tex="bark_brown_02", tile=0.25),
    solar=material("Solar", "#1f2b3d", 0.15, 0.7),
    accent=material("Terracotta", "#c2602c", 0.55),
    steel=material("Steel", "#7d7f86", 0.4, 0.8),
    ink=material("Ink", "#2a211b", 0.6, 0.2),
)
M["greenDark"] = M["green"]

# ---- mesh helpers ------------------------------------------------------------------
def finish(bm, smooth_angle=35, uv_tile=None):
    """Smooth-shade, keep hard edges past smooth_angle, optional world-scaled box UVs."""
    bm.normal_update()
    lim = math.radians(smooth_angle)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.link_faces[0].normal.angle(e.link_faces[1].normal, 0) < lim
        else:
            e.smooth = False
    if uv_tile:
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for l in f.loops:
                c = l.vert.co
                u, v = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[ax]
                l[uv].uv = (u / uv_tile, v / uv_tile)


def bevel_all(bm, width, segments=2):
    if width <= 0:
        return
    bmesh.ops.bevel(
        bm,
        geom=list(bm.edges) + list(bm.verts),
        offset=width,
        offset_type="OFFSET",
        segments=segments,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )


def add_box(bm, w, h, d, at=(0, 0, 0), anchor="base", mat_index=0, rot=None):
    """Box of size (w, h, d) in three axes; `at` is in three coords, local to the mesh."""
    m = Matrix.Translation(P(*at))
    if rot is not None:
        m = m @ rot
    m = m @ Matrix.Translation((0, 0, h / 2 if anchor == "base" else 0))
    m = m @ Matrix.Diagonal((w, d, h, 1))
    res = bmesh.ops.create_cube(bm, size=1, matrix=m)
    for v in res["verts"]:
        for f in v.link_faces:
            f.material_index = mat_index
    return res


def add_bar(bm, a, b, t, mat_index=0):
    """Square bar of thickness t between two three-coord points."""
    pa, pb = P(*a), P(*b)
    d = pb - pa
    q = d.to_track_quat("Z", "Y")
    m = Matrix.Translation((pa + pb) / 2) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((t, t, d.length, 1))
    res = bmesh.ops.create_cube(bm, size=1, matrix=m)
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat_index


def mesh_obj(name, bm, mats, parent=None, loc=(0, 0, 0), rot_y=0.0, rot_x=0.0, smooth=35, uv_tile=None):
    if uv_tile is None:
        tiles = [m["tile"] for m in mats if "tile" in m]
        uv_tile = min(tiles) if tiles else None
    finish(bm, smooth, uv_tile)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.parent = parent
    ob.location = P(*loc)
    ob.rotation_euler = (rot_x, 0, rot_y)  # three Y-rotation == Blender Z-rotation
    return ob


def box(name, w, h, d, mat, parent=None, loc=(0, 0, 0), anchor="base", bevel=0.018, uv_tile=None, **kw):
    bm = bmesh.new()
    add_box(bm, w, h, d, anchor=anchor)
    bevel_all(bm, min(bevel, w / 3, h / 3, d / 3))
    return mesh_obj(name, bm, [mat], parent, loc, uv_tile=uv_tile, **kw)


def cylinder(name, r, h, mat, parent=None, loc=(0, 0, 0), segs=20, r2=None, bevel=0.012):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h,
                          matrix=Matrix.Translation((0, 0, h / 2)))
    bevel_all(bm, bevel)
    return mesh_obj(name, bm, [mat], parent, loc, smooth=50, uv_tile=mat.get("tile"))


def sphere(name, r, mat, parent=None, loc=(0, 0, 0), squash=0.9, subdiv=2):
    """Foliage: a cluster of noise-displaced lobes so crowns read as leaf masses, not balls."""
    bm = bmesh.new()
    seed = Vector((random.uniform(0, 50), random.uniform(0, 50), random.uniform(0, 50)))
    lobes = [((0, 0, 0), 1.0)] + [
        ((math.cos(a) * r * 0.45, math.sin(a) * r * 0.45, random.uniform(-0.1, 0.35) * r), random.uniform(0.55, 0.75))
        for a in (random.uniform(0, 6.28) + k * 2.1 for k in range(3))
    ]
    for (x, yy, z), s in lobes:
        res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r * s,
                                         matrix=Matrix.Translation((x, yy, z)) @ Matrix.Diagonal((1, 1, squash, 1)))
        centre = Vector((x, yy, z))
        for v in res["verts"]:
            n = (v.co - centre).normalized()
            p = v.co * (7.0 / max(r, 0.1)) + seed
            v.co += n * r * s * (0.22 * noise.noise(p) + 0.1 * noise.noise(p * 2.7))
    return mesh_obj(name, bm, [mat], parent, loc, smooth=70)


def empty(name, parent=None, loc=(0, 0, 0), rot_y=0.0):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = "PLAIN_AXES"
    ob.empty_display_size = 0.2
    bpy.context.collection.objects.link(ob)
    ob.parent = parent
    ob.location = P(*loc)
    ob.rotation_euler = (0, 0, rot_y)
    return ob


def anim(ob, kind, a, b, off=None):
    ob["anim"] = kind
    ob["a"] = round(a, 4)
    ob["b"] = round(b, 4)
    if off is not None:
        ob["off"] = list(off)
    return ob


# ---- ground: a grass field (faded out at its rim by the site) with the paved plot ---------------
_bm = bmesh.new()
bmesh.ops.create_circle(_bm, cap_ends=True, segments=72, radius=10.0)
mesh_obj("Ground", _bm, [M["ground"]], loc=(0, -0.02, 0.1))
board_plot = box("SitePlot", 9.2, 0.012, 8.2, M["plot"], loc=(0, 0, 0.1), bevel=0.0)
anim(board_plot, "pop", 0.0, 0.5)

building = empty("Building")

# ---- foundation ---------------------------------------------------------------------
anim(box("Foundation", W + 0.9, BASE, D + 0.9, M["foundation"], building, bevel=0.03), "drop", 0, T_FOUND * 0.8)


def perimeter(w, d, nx, nz):
    pts = []
    for ix in range(nx):
        for iz in range(nz):
            if ix in (0, nx - 1) or iz in (0, nz - 1):
                pts.append((-w / 2 + 0.15 + ix * ((w - 0.3) / (nx - 1)), -d / 2 + 0.15 + iz * ((d - 0.3) / (nz - 1))))
    return pts


def glazed_panel(name, length, h, along_x, glass_mat, parent, loc, mullion_step=0.42):
    """Glass pane with slim bronze mullions and a sill: one object, two materials."""
    bm = bmesh.new()
    if along_x:
        add_box(bm, length, h, 0.03, mat_index=0)
    else:
        add_box(bm, 0.03, h, length, mat_index=0)
    n = max(1, round(length / mullion_step))
    for k in range(n + 1):
        o = -length / 2 + k * length / n
        at = (o, 0, 0) if along_x else (0, 0, o)
        add_box(bm, 0.025 if along_x else 0.05, h, 0.05 if along_x else 0.025, at=at, mat_index=1)
    sill = (length, 0.035, 0.06) if along_x else (0.06, 0.035, length)
    add_box(bm, *sill, mat_index=1)
    add_box(bm, *sill, at=(0, h - 0.035, 0), mat_index=1)
    return mesh_obj(name, bm, [glass_mat, M["frame"]], parent, loc)


def balcony(name, width, depth, with_plant, parent, loc, rot_y=0.0):
    g = empty(name, parent, loc, rot_y)
    box(f"{name}_slab", width, 0.08, depth, M["concrete"], g, bevel=0.02)
    box(f"{name}_soffit", width - 0.06, 0.012, depth - 0.06, M["wood"], g, loc=(0, -0.012, 0), bevel=0)
    box(f"{name}_railF", width, 0.36, 0.025, M["rail"], g, loc=(0, 0.08, depth / 2 - 0.02), bevel=0.004)
    for s in (-1, 1):
        box(f"{name}_railS{s}", 0.025, 0.36, depth, M["rail"], g, loc=(s * (width - 0.03) / 2, 0.08, 0), bevel=0.004)
    box(f"{name}_cap", width + 0.02, 0.03, 0.06, M["wood"], g, loc=(0, 0.44, depth / 2 - 0.02), bevel=0.01)
    if with_plant:
        box(f"{name}_pot", 0.26, 0.15, 0.26, M["wall"], g, loc=(width / 2 - 0.22, 0.08, -0.02), bevel=0.02)
        sphere(f"{name}_bush", 0.17, M["green"], g, loc=(width / 2 - 0.22, 0.34, -0.02))
    return g


# ---- floors ---------------------------------------------------------------------------
floor_tops = []
y = BASE
for i, f in enumerate(PLAN):
    g = empty(f"Floor_{i:02d}", building, (f["ox"], y, f["oz"]))
    s = T_FOUND + i * T_FLOOR
    w, d, h = f["w"], f["d"], f["h"]
    ih = h - 0.14
    t0 = s + 0.75
    lobby = f["type"] == "lobby"

    for k, (x, z) in enumerate(perimeter(w, d, 5 if lobby else 4, 3)):
        if lobby:
            c = cylinder(f"F{i}_col{k}", 0.1, h, M["concrete"], g, (x, 0, z))
        else:
            c = box(f"F{i}_col{k}", 0.15, h, 0.15, M["concrete"], g, (x, 0, z), bevel=0.02)
        anim(c, "grow", s + k * 0.012, s + 0.45 + k * 0.012)

    slab_t = 0.2 if lobby else 0.12
    anim(box(f"F{i}_slab", w + 0.22, slab_t, d + 0.22, M["slab"], g, (0, h, 0), anchor="center", bevel=0.025),
         "drop", s + 0.35, s + 0.85)

    def glazing(name, length, along_x, x, z, mat=M["glass"], k=0):
        p = glazed_panel(f"F{i}_{name}", length, ih, along_x, mat, g, (x, 0.06, z))
        anim(p, "fade", t0 + k * 0.05, t0 + 0.5 + k * 0.05)

    if lobby:
        glazing("glassF", w - 0.5, True, 0, d / 2 - 0.3, M["glassDark"], 0)
        glazing("glassB", w - 0.5, True, 0, -d / 2 + 0.3, M["glassDark"], 1)
        glazing("glassR", d - 0.6, False, w / 2 - 0.3, 0, M["glassDark"], 2)
        glazing("glassL", d - 0.6, False, -w / 2 + 0.3, 0, M["glassDark"], 3)
        canopy = box("Canopy", 1.9, 0.08, 1.1, M["accent"], g, (0.3, 1.05, d / 2 + 0.45), anchor="center", bevel=0.02)
        anim(canopy, "slide", s + 1.0, s + 1.4, off=(0, 0, -0.9))
        for k, x in enumerate((-0.5, 1.1)):
            anim(cylinder(f"CanopyPost{k}", 0.03, 1.05, M["frame"], g, (x, 0, d / 2 + 0.9), segs=10, bevel=0),
                 "grow", s + 1.25, s + 1.5)
        for k, x in enumerate((-1.45, 2.05)):
            anim(box(f"EntryPlanter{k}", 0.7, 0.22, 0.4, M["brick"], g, (x, 0, d / 2 + 0.5), bevel=0.02, uv_tile=0.6),
                 "grow", s + 1.1, s + 1.4)
            anim(sphere(f"EntryShrub{k}", 0.2, M["greenDark"], g, (x, 0.32, d / 2 + 0.5), squash=0.7), "pop",
                 s + 1.2 + k * 0.05, s + 1.5 + k * 0.05)

    elif f["type"] == "typical":
        spine_w = 1.0
        anim(box(f"F{i}_spine", spine_w, h - 0.12, 0.2, M["brick"], g, (w / 2 - spine_w / 2, 0.06, d / 2 + 0.03),
                 bevel=0.012, uv_tile=0.5), "grow", t0, t0 + 0.4)
        glazing("glassF", w - spine_w - 0.2, True, -spine_w / 2, d / 2 - 0.12, k=0)
        glazing("glassB", w - 0.2, True, 0, -d / 2 + 0.12, k=1)
        glazing("glassR", d - 0.2, False, w / 2 - 0.12, 0, k=2)
        anim(box(f"F{i}_core", 0.14, h - 0.12, d, M["wall"], g, (-w / 2 + 0.07, 0.06, 0), bevel=0.012),
             "grow", t0 + 0.1, t0 + 0.5)
        anim(box(f"F{i}_slot", 0.03, ih - 0.2, 0.22, M["glassDark"], g, (-w / 2 - 0.005, 0.16, 0.6 - (i % 2) * 1.2),
                 bevel=0.006), "grow", t0 + 0.3, t0 + 0.6)

        left = i % 2 == 1
        fb = balcony(f"F{i}_balF", 1.5, 0.7, i % 3 == 1, g, (-1.25 if left else 0.05, 0.06, d / 2 + 0.35))
        anim(fb, "slide", s + 0.95, s + 1.35, off=(0, 0, -0.7))
        if i % 2 == 0:
            sb = balcony(f"F{i}_balR", 1.3, 0.6, i % 4 == 0, g, (w / 2 + 0.3, 0.06, -0.55), rot_y=math.pi / 2)
            anim(sb, "slide", s + 1.05, s + 1.45, off=(-0.6, 0, 0))
            jl, jz = 1.0, 0.95
        else:
            jl, jz = 2.2, 0.1
        # carved jali screen standing proud of the east glazing
        anim(box(f"F{i}_jali", 0.03, ih - 0.04, jl, M["jali"], g, (w / 2 + 0.08, 0.08, jz), bevel=0, uv_tile=0.38),
             "grow", t0 + 0.2, t0 + 0.6)

    else:
        glazing("glassF", w - 0.2, True, 0, d / 2 - 0.12, k=0)
        glazing("glassB", w - 0.2, True, 0, -d / 2 + 0.12, k=1)
        glazing("glassR", d - 0.2, False, w / 2 - 0.12, 0, k=2)
        glazing("glassL", d - 0.2, False, -w / 2 + 0.12, 0, k=3)
        fins = round(w / 0.32)
        for k in range(1, fins):
            anim(box(f"F{i}_finF{k}", 0.045, ih + 0.04, 0.16, M["wood"], g, (-w / 2 + k * w / fins, 0.06, d / 2 + 0.03),
                     bevel=0.01), "grow", t0 + 0.2 + k * 0.025, t0 + 0.5 + k * 0.025)
        for k in range(1, 6):
            anim(box(f"F{i}_finR{k}", 0.16, ih + 0.04, 0.045, M["wood"], g, (w / 2 + 0.03, 0.06, -d / 2 + k * d / 6),
                     bevel=0.01), "grow", t0 + 0.3 + k * 0.025, t0 + 0.6 + k * 0.025)

        if i == FLOORS - 2:
            tg = empty("Terrace", g, (-f["ox"], 0.06, -f["oz"]))
            anim(box("TerraceRailF", W + 0.2, 0.42, 0.025, M["rail"], tg, (0, 0, D / 2 + 0.08), bevel=0.004),
                 "grow", s + 0.5, s + 0.8)
            anim(box("TerraceRailR", 0.025, 0.42, D + 0.2, M["rail"], tg, (W / 2 + 0.08, 0, 0), bevel=0.004),
                 "grow", s + 0.55, s + 0.85)
            for k, (x, z) in enumerate([(1.85, 1.3), (1.85, -1.2), (-0.9, 1.45), (0.4, 1.45), (1.85, 0.05)]):
                pg = empty(f"TerracePlant{k}", tg, (x, 0, z))
                box(f"TerracePot{k}", 0.34, 0.16, 0.34, M["wall"], pg, bevel=0.02)
                sphere(f"TerraceBush{k}", 0.2, M["greenDark" if k % 2 else "green"], pg, (0, 0.33, 0))
                anim(pg, "pop", s + 1.1 + k * 0.06, s + 1.4 + k * 0.06)
            pergola = empty("Pergola", tg, (1.4, 0, -0.2))
            for k, (x, z) in enumerate([(-0.5, -1.2), (0.5, -1.2), (-0.5, 0.9), (0.5, 0.9)]):
                box(f"PergolaPost{k}", 0.06, 0.9, 0.06, M["wood"], pergola, (x, 0, z), bevel=0.01)
            for k in range(7):
                box(f"PergolaSlat{k}", 1.2, 0.05, 0.06, M["wood"], pergola, (0, 0.92, -1.2 + k * 0.35), anchor="center", bevel=0.01)
            for k, x in enumerate((-0.5, 0.5)):
                box(f"PergolaBeam{k}", 0.06, 0.07, 2.3, M["wood"], pergola, (x, 0.86, -0.15), anchor="center", bevel=0.01)
            anim(pergola, "grow", s + 0.9, s + 1.3)

    y += h
    floor_tops.append(round(y, 4))

# ---- roof ------------------------------------------------------------------------------
top = PLAN[-1]
roof = empty("Roof", building, (top["ox"], y + 0.1, top["oz"]))
anim(box("Parapet", top["w"] + 0.22, 0.3, top["d"] + 0.22, M["concrete"], roof, bevel=0.025), "grow", ROOF_START, ROOF_START + 0.4)
anim(box("RoofBand", top["w"] + 0.26, 0.06, top["d"] + 0.26, M["accent"], roof, (0, 0.3, 0), bevel=0.015),
     "grow", ROOF_START + 0.3, ROOF_START + 0.6)
anim(box("WaterTank", 0.8, 0.55, 0.6, M["wall"], roof, (-0.6, 0, -0.5), bevel=0.03), "grow", ROOF_START + 0.4, ROOF_START + 0.8)
for k in range(2):
    sp = box(f"Solar{k}", 0.9, 0.04, 0.55, M["solar"], roof, (0.55, 0.32, -0.55 + k * 0.75), anchor="center",
             bevel=0.01, rot_x=0.45)
    anim(sp, "pop", ROOF_START + 0.6 + k * 0.1, ROOF_START + 0.95 + k * 0.1)

# ---- landscaping (handover) --------------------------------------------------------------
land = empty("Landscape")
anim(box("Path", 1.1, 0.03, 2.0, M["foundation"], land, (0.3, 0, D / 2 + 1.95), bevel=0.01), "pop", ROOF_START + 0.9, ROOF_START + 1.2)
for k, (x, z, lw, ld) in enumerate([(-2.1, 3.3, 2.6, 1.3), (2.6, 3.0, 2.0, 1.8), (3.6, -0.6, 1.2, 3.4)]):
    anim(box(f"Lawn{k}", lw, 0.04, ld, M["lawn"], land, (x, 0, z), bevel=0.015), "pop",
         ROOF_START + 0.95 + k * 0.05, ROOF_START + 1.25 + k * 0.05)
# low brick boundary wall with a gate gap on the path
for k, (x, z, lw, ld) in enumerate([(-2.35, 4.15, 4.3, 0.12), (3.0, 4.15, 3.2, 0.12), (4.55, 0.0, 0.12, 8.3),
                                     (-4.55, 0.0, 0.12, 8.3), (0.0, -4.15, 9.2, 0.12)]):
    anim(box(f"BoundaryWall{k}", lw, 0.22, ld, M["brick"], land, (x, 0, z), bevel=0.012, uv_tile=0.6), "grow",
         ROOF_START + 0.8 + k * 0.04, ROOF_START + 1.1 + k * 0.04)
for k, (x, z) in enumerate([(-3.1, 3.0), (-1.6, 3.1), (2.2, 3.0), (3.3, 2.2), (3.4, 0.4), (3.3, -1.6), (1.8, -2.8), (-3.3, 1.2)]):
    sc = 0.75 + ((k * 37) % 10) / 20
    tree = empty(f"Tree{k}", land, (x, 0, z), rot_y=k)
    cylinder(f"Tree{k}_trunk", 0.06, 0.7, M["trunk"], tree, r2=0.04, segs=8, bevel=0)
    sphere(f"Tree{k}_crown", 0.42 * sc, M["greenDark" if k % 3 == 0 else "green"], tree, (0, 0.65 + 0.3 * sc, 0))
    if k % 2 == 0:
        sphere(f"Tree{k}_crown2", 0.28 * sc, M["green" if k % 3 == 0 else "greenDark"], tree, (0.16, 1.0 + 0.4 * sc, 0.05))
    anim(tree, "pop", ROOF_START + 1.0 + k * 0.1, ROOF_START + 1.5 + k * 0.1)

# ---- meta for the runtime -----------------------------------------------------------------
meta = empty("Meta")
meta["floors"] = FLOORS
meta["floorTops"] = floor_tops
meta["tFound"] = T_FOUND
meta["tFloor"] = T_FLOOR
meta["roofStart"] = ROOF_START
meta["buildEnd"] = BUILD_END
meta["buildBy"] = BUILD_BY

# ---- save + export -------------------------------------------------------------------------
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, compress=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_extras=True,
    export_apply=True,
    export_yup=True,
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_image_format="WEBP",
    export_image_quality=80,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=7,
)
n_obj = sum(1 for o in bpy.data.objects if o.type == "MESH")
n_tri = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
print(f"[tameer] meshes={n_obj} tris={n_tri} glb={os.path.getsize(OUT_GLB) / 1024:.0f}KB")

# ---- optional preview render from the site's camera (scroll complete) ---------------------
if PREVIEW:
    shown = float(argv[argv.index("--shown") + 1]) if "--shown" in argv else 1.0
    ang = 0.55 + shown * 1.5
    r = 43 - shown * 2.5
    cam_d = bpy.data.cameras.new("Cam")
    cam_d.sensor_fit = "VERTICAL"
    cam_d.angle = math.radians(32)
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    cam.location = P(math.sin(ang) * r, 8.5 + shown * 4.5, math.cos(ang) * r)
    tgt = P(0, 5.6 + shown * 1.4, 0)
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    sun_d = bpy.data.lights.new("Sun", "SUN")
    sun_d.energy = 4.0
    sun_d.angle = math.radians(6)
    sun = bpy.data.objects.new("Sun", sun_d)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (P(9, 16, 7)).to_track_quat("Z", "Y").to_euler()
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    env = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(os.path.join(ROOT, "public", "env", "sky_1k.hdr"))
    world.node_tree.links.new(env.outputs["Color"], world.node_tree.nodes["Background"].inputs[0])
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = world
    scene.render.film_transparent = True
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.device = "CPU"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 800
    scene.view_settings.view_transform = "AgX"
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print(f"[tameer] preview -> {PREVIEW}")
