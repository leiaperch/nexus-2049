"""Rend les tuiles de facade de Meridienne (blender -b -P facades.py -- <sortie> <photos> [noms]).

Chaque tuile couvre 4 travees x 4 etages. Trois passes Cycles par tuile :
alb (couleur x occlusion), nr (normale XY + rugosite), win (masque des vitres).
"""
import bpy, sys, os, math, random
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1]
PHOTOS = sys.argv[sys.argv.index("--") + 2]
ONLY = sys.argv[sys.argv.index("--") + 3:]
CW, CH = 0.6, 0.5          # travee, etage
W, H = CW * 4, CH * 4
RES = 1024
os.makedirs(OUT, exist_ok=True)


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# nom: couleur, rugosite, variation par piece, texture, relief, masque de vitre
MATS = {
    "terre": ("b0694a", .72, .22, "noise", .15, 0),
    "terre2": ("8d4f37", .74, .25, "noise", .15, 0),
    "verre": ("1e2a30", .08, .35, None, 0, 1),
    "verreC": ("34464c", .1, .35, None, 0, 1),
    "acier": ("3b4146", .42, .15, "noise", .05, 0),
    "acierN": ("2a2e32", .5, .28, "streak", .1, 0),
    "alu": ("b9bcba", .35, .1, None, 0, 0),
    "store": ("c9bfae", .85, .2, None, 0, .55),
    "bois": ("a9794c", .78, .3, "wood", .35, 0),
    "boisF": ("7d5636", .8, .3, "wood", .35, 0),
    "boisG": ("8a7a68", .86, .35, "wood", .5, 0),
    "brique": ("96563d", .9, .0, "brick", .9, 0),
    "brique2": ("84503f", .9, .0, "brick", .9, 0),
    "pierre": ("c8bba2", .85, .12, "noise", .2, 0),
    "blanc": ("e2ddd0", .6, .06, None, 0, 0),
    "beton": ("cdc5b6", .86, .08, "noise", .2, 0),
    "betonF": ("9a9488", .88, .08, "noise", .2, 0),
    "poly": ("8fa3a3", .3, .2, None, 0, .7),
    "plante": ("4e7038", .9, .6, "noise", .6, .35),
    "plante2": ("7a9148", .9, .6, "noise", .6, .35),
    "gravier": ("857f76", .95, .0, "gravel", .8, 0),
    "tuile": ("6d5b4c", .88, .55, "wood", .3, 0),
    "uni": ("e8e6e0", .8, .0, "noise", .1, 0),
    "cellule": ("16233a", .16, .3, None, 0, 0),
}

# matiere photo : fichier, largeur et hauteur du motif (diviseurs entiers de la tuile), part de la teinte d'origine
PHOTO = {
    "terre": ("ceramique", .6, .5, .5), "terre2": ("ceramique", .3, .25, .6),
    "bois": ("bardage", .4, .5, .35), "boisF": ("bardage", .3, .5, .4),
    "brique": ("brique", .3, .25, 0), "brique2": ("brique-claire", .3, .25, .25),
    "pierre": ("beton", .6, .5, .6), "blanc": ("enduit", .6, .5, .6),
    "beton": ("beton", 1.2, 1.0, .5), "betonF": ("beton", .8, 1.0, .5),
    "acier": ("acier", .6, .5, .6), "acierN": ("acier", .6, .5, .4),
}


def photo_color(nt, name, pos, rnd):
    """Photo a plat sur la facade, ramenee a la clarte de la teinte de MATS ; rend couleur et relief."""
    N, L = nt.nodes.new, nt.links.new
    file, w, h, keep = PHOTO[name]
    img = bpy.data.images.load(os.path.join(PHOTOS, file + ".png"), check_existing=True)
    px = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(px)
    mean = px.reshape(-1, 4)[:, :3]
    mean = np.where(mean <= .04045, mean / 12.92, ((mean + .055) / 1.055) ** 2.4).mean(0)
    base = np.array(srgb(MATS[name][0])); lw = np.array((.3, .55, .15))
    gain = (base / mean) * keep + (base @ lw) / (mean @ lw) * (1 - keep)
    sep = N("ShaderNodeSeparateXYZ"); L(pos, sep.inputs[0])
    # Une piece etroite tire son morceau de photo au hasard ; les murs pleins gardent rnd = 0,5.
    def axis(parts, size, shift):
        add = N("ShaderNodeMath"); add.operation = "ADD"
        L(sep.outputs[parts[0]], add.inputs[0])
        if len(parts) > 1: L(sep.outputs[parts[1]], add.inputs[1])
        else: add.inputs[1].default_value = 0
        mul = N("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = 1 / size
        L(add.outputs[0], mul.inputs[0])
        off = N("ShaderNodeMath"); off.operation = "MULTIPLY_ADD"; off.inputs[1].default_value = shift
        L(rnd, off.inputs[0]); L(mul.outputs[0], off.inputs[2])
        return off.outputs[0]
    solid = file.startswith("brique")
    cb = N("ShaderNodeCombineXYZ")
    L(axis("XY", w, 0 if solid else 6), cb.inputs[0]); L(axis("Z", h, 0 if solid else 4), cb.inputs[1])
    ti = N("ShaderNodeTexImage"); ti.image = img; ti.extension = "REPEAT"
    L(cb.outputs[0], ti.inputs["Vector"])
    mul = N("ShaderNodeVectorMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = gain.tolist()
    L(ti.outputs["Color"], mul.inputs[0])
    bw = N("ShaderNodeRGBToBW"); L(ti.outputs["Color"], bw.inputs[0])
    return mul.outputs[0], bw.outputs[0]


def make_mat(name):
    hexc, rough, var, tex, bump, win = MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    out = N("ShaderNodeOutputMaterial")
    base = N("ShaderNodeRGB"); base.outputs[0].default_value = (*srgb(hexc), 1)
    rnd = N("ShaderNodeAttribute"); rnd.attribute_name = "rnd"
    geo = N("ShaderNodeNewGeometry")
    # variation de clarte par piece
    mr = N("ShaderNodeMapRange")
    mr.inputs[3].default_value = 1 - var; mr.inputs[4].default_value = 1 + var
    L(rnd.outputs["Fac"], mr.inputs[0])
    val = mr.outputs[0]
    height = None
    col = base.outputs[0]
    # Coordonnees : Generated serait etire, la position suit l'echelle reelle.
    pos = geo.outputs["Position"]
    if name in PHOTO:
        mr.inputs[3].default_value = 1 - var * .7; mr.inputs[4].default_value = 1 + var * .7
        col, height = photo_color(nt, name, pos, rnd.outputs["Fac"])
        tex, bump = None, .5
    if tex in ("noise", "wood", "streak", "gravel"):
        mp = N("ShaderNodeVectorMath"); mp.operation = "MULTIPLY"
        s = {"noise": (14, 14, 14), "wood": (60, 60, 5), "streak": (40, 40, 2.5), "gravel": (70, 70, 70)}[tex]
        mp.inputs[1].default_value = s
        L(pos, mp.inputs[0])
        ad = N("ShaderNodeVectorMath"); ad.operation = "ADD"
        L(mp.outputs[0], ad.inputs[0])
        sc = N("ShaderNodeVectorMath"); sc.operation = "SCALE"; sc.inputs[0].default_value = (91, 57, 33)
        L(rnd.outputs["Fac"], sc.inputs["Scale"]); L(sc.outputs[0], ad.inputs[1])
        nz = N("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1; nz.inputs["Detail"].default_value = 5
        L(ad.outputs[0], nz.inputs["Vector"])
        r2 = N("ShaderNodeMapRange"); amp = {"noise": .16, "wood": .32, "streak": .3, "gravel": .45}[tex]
        r2.inputs[1].default_value = .3; r2.inputs[2].default_value = .7
        r2.inputs[3].default_value = 1 - amp; r2.inputs[4].default_value = 1 + amp
        L(nz.outputs["Fac"], r2.inputs[0])
        mu = N("ShaderNodeMath"); mu.operation = "MULTIPLY"
        L(val, mu.inputs[0]); L(r2.outputs[0], mu.inputs[1]); val = mu.outputs[0]
        height = nz.outputs["Fac"]
    if tex == "brick":
        sw = N("ShaderNodeSeparateXYZ"); L(pos, sw.inputs[0])
        cb = N("ShaderNodeCombineXYZ")
        su = N("ShaderNodeMath"); su.operation = "ADD"
        L(sw.outputs["X"], su.inputs[0]); L(sw.outputs["Y"], su.inputs[1])
        L(su.outputs[0], cb.inputs[0]); L(sw.outputs["Z"], cb.inputs[1])
        bk = N("ShaderNodeTexBrick")
        bk.inputs["Scale"].default_value = 1
        # 0,1 x 0,03125 : diviseurs entiers de la tuile, donc raccord exact
        bk.inputs["Brick Width"].default_value = .1; bk.inputs["Row Height"].default_value = .03125
        bk.inputs["Mortar Size"].default_value = .0035; bk.inputs["Mortar Smooth"].default_value = .3
        c = srgb(hexc)
        bk.inputs["Color1"].default_value = (*[x * .72 for x in c], 1)
        bk.inputs["Color2"].default_value = (*[min(1, x * 1.4) for x in c], 1)
        bk.inputs["Mortar"].default_value = (*srgb("a59a8a"), 1)
        L(cb.outputs[0], bk.inputs["Vector"])
        col = bk.outputs["Color"]
        iv = N("ShaderNodeMath"); iv.operation = "SUBTRACT"; iv.inputs[0].default_value = 1
        L(bk.outputs["Fac"], iv.inputs[1]); height = iv.outputs[0]
    mx = N("ShaderNodeVectorMath"); mx.operation = "SCALE"
    L(col, mx.inputs[0]); L(val, mx.inputs["Scale"])
    ao = N("ShaderNodeAmbientOcclusion"); ao.samples = 8; ao.inputs["Distance"].default_value = .16
    aor = N("ShaderNodeMapRange"); aor.inputs[3].default_value = .3; L(ao.outputs["AO"], aor.inputs[0])
    m2 = N("ShaderNodeVectorMath"); m2.operation = "SCALE"
    L(mx.outputs[0], m2.inputs[0]); L(aor.outputs[0], m2.inputs["Scale"])
    e_alb = N("ShaderNodeEmission"); L(m2.outputs[0], e_alb.inputs["Color"])
    # normale : X ecran = +X, Y ecran = +Z, sortie = -Y
    nrm = geo.outputs["Normal"]
    if height and bump:
        b = N("ShaderNodeBump"); b.inputs["Strength"].default_value = bump; b.inputs["Distance"].default_value = .012
        L(height, b.inputs["Height"]); nrm = b.outputs["Normal"]
    sp = N("ShaderNodeSeparateXYZ"); L(nrm, sp.inputs[0])
    cn = N("ShaderNodeCombineXYZ")
    for i, ax in enumerate(("X", "Z")):
        h = N("ShaderNodeMath"); h.operation = "MULTIPLY_ADD"
        h.inputs[1].default_value = .5; h.inputs[2].default_value = .5
        L(sp.outputs[ax], h.inputs[0]); L(h.outputs[0], cn.inputs[i])
    cn.inputs[2].default_value = rough
    e_nr = N("ShaderNodeEmission"); L(cn.outputs[0], e_nr.inputs["Color"])
    # vitres : plafond clair, bas plus sombre
    e_win = N("ShaderNodeEmission")
    if win:
        sz = N("ShaderNodeSeparateXYZ"); L(pos, sz.inputs[0])
        md = N("ShaderNodeMath"); md.operation = "FLOORED_MODULO"; md.inputs[1].default_value = CH
        L(sz.outputs["Z"], md.inputs[0])
        g = N("ShaderNodeMapRange"); g.inputs[1].default_value = 0; g.inputs[2].default_value = CH
        g.inputs[3].default_value = win * .45; g.inputs[4].default_value = win
        L(md.outputs[0], g.inputs[0]); L(g.outputs[0], e_win.inputs["Color"])
    else:
        e_win.inputs["Color"].default_value = (0, 0, 0, 1)
    return m, out, {"alb": e_alb, "nr": e_nr, "win": e_win}


class Tile:
    def __init__(self, seed):
        self.v, self.f, self.mi, self.r, self.mats = [], [], [], [], []
        self.rng = random.Random(seed)

    def poly(self, pts, mat, rnd=None):
        if mat not in self.mats: self.mats.append(mat)
        r = self.rng.random() if rnd is None else rnd
        i = len(self.v)
        self.v += pts; self.r += [r] * len(pts)
        self.f.append(tuple(range(i, i + len(pts)))); self.mi.append(self.mats.index(mat))

    def box(self, x0, x1, y0, y1, z0, z1, mat, rot=0, rnd=None, tilt=0):
        """rot : rotation verticale ; tilt : bascule autour de X (radians)."""
        r = self.rng.random() if rnd is None else rnd
        cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        c, s = math.cos(rot), math.sin(rot); ct, st = math.cos(tilt), math.sin(tilt)
        P = []
        for z in (z0, z1):
            for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
                dx, dy, dz = x - cx, y - cy, z - cz
                dy, dz = dy * ct - dz * st, dy * st + dz * ct
                P.append((cx + dx * c - dy * s, cy + dx * s + dy * c, cz + dz))
        for q in ((0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)):
            self.poly([P[k] for k in q], mat, r)

    def cells(self):
        """Cellules avec debord d'une travee : l'occlusion raccorde aux bords."""
        for j in range(-1, 5):
            for i in range(-1, 5):
                yield i * CW, j * CH, random.Random((i % 4) * 31 + (j % 4) * 977 + 5), i % 4, j % 4


def arch_wall(t, x, z, w, z0, z1, rise, mat, depth):
    """Mur plein d'une cellule perce d'une baie cintree, avec tableaux."""
    cx = x + CW / 2; l, r = cx - w / 2, cx + w / 2
    P = [(x, 0, z), (l, 0, z), (l, 0, z + CH), (x, 0, z + CH)]; t.poly(P, mat, .5)
    t.poly([(r, 0, z), (x + CW, 0, z), (x + CW, 0, z + CH), (r, 0, z + CH)], mat, .5)
    t.poly([(l, 0, z), (r, 0, z), (r, 0, z0), (l, 0, z0)], mat, .5)
    n = 10; arc = []
    for k in range(n + 1):
        a = math.pi * k / n
        arc.append((cx - math.cos(a) * w / 2, z1 + math.sin(a) * rise))
    for k in range(n):
        (xa, za), (xb, zb) = arc[k], arc[k + 1]
        t.poly([(xa, 0, za), (xb, 0, zb), (xb, 0, z + CH), (xa, 0, z + CH)], mat, .5)
        t.poly([(xa, 0, za), (xb, 0, zb), (xb, depth, zb), (xa, depth, za)], mat, .3)
        # claveaux
        o = 1.16
        t.poly([(xa, -.004, za), (xb, -.004, zb), (cx + (xb - cx) * o, -.004, z1 + (zb - z1) * o + .012),
                (cx + (xa - cx) * o, -.004, z1 + (za - z1) * o + .012)], "terre2")
    t.poly([(l, 0, z0), (l, 0, z1), (l, depth, z1), (l, depth, z0)], mat, .3)
    t.poly([(r, 0, z0), (r, 0, z1), (r, depth, z1), (r, depth, z0)], mat, .3)


def ceram(t):
    for x, z, g, i, j in t.cells():
        t.box(x - .035, x + .035, -.07, .1, z, z + CH, "terre", rnd=g.random())
        t.box(x, x + CW, -.05, .1, z - .03, z + .035, "terre", rnd=g.random())
        t.box(x, x + CW, .06, .08, z, z + CH, "verre", rnd=g.random())
        t.box(x + CW / 2 - .008, x + CW / 2 + .008, .03, .08, z, z + CH, "acier")
        if g.random() < .3: t.box(x + .05, x + CW - .05, .05, .055, z + .28, z + CH, "store", rnd=g.random())
        if g.random() < .72:
            a = g.uniform(.25, 1.15)
            for k in range(6):
                xx = x + .085 + k * .086
                t.box(xx - .034, xx + .034, -.03, -.018, z + .05, z + CH - .045, "terre2", rot=a, rnd=g.random())


def verre(t):
    for x, z, g, i, j in t.cells():
        for k in range(2):
            x0 = x + k * CW / 2
            t.box(x0, x0 + CW / 2, 0, .02, z + .08, z + CH, "verreC" if g.random() < .3 else "verre",
                  rot=g.uniform(-.012, .012), tilt=g.uniform(-.012, .012), rnd=g.random())
            t.box(x0 - .009, x0 + .009, -.035, .02, z, z + CH, "alu", rnd=.4)
            if g.random() < .28:
                t.box(x0 + .012, x0 + CW / 2 - .012, -.002, .001, z + CH - g.uniform(.08, .3), z + CH, "store", rnd=g.random())
        t.box(x, x + CW, -.012, .02, z, z + .085, "acier", rnd=g.random())
        t.box(x, x + CW, -.05, .0, z + .078, z + .09, "alu", rnd=.3)


def bois(t):
    for x, z, g, i, j in t.cells():
        n = 10
        for k in range(n):
            a = x + k * CW / n
            wx0, wx1 = x + .13, x + .47
            if a + CW / n > wx0 and a < wx1:
                t.box(a + .002, a + CW / n - .002, 0, .05, z, z + .07, "bois", rnd=g.random())
                t.box(a + .002, a + CW / n - .002, 0, .05, z + .43, z + CH, "bois", rnd=g.random())
            else:
                t.box(a + .002, a + CW / n - .002, 0, .05, z, z + CH, "bois", rnd=g.random())
        t.box(x + .12, x + .48, .07, .09, z + .06, z + .44, "verre", rnd=g.random())
        for a, b, c, d in ((.12, .15, .06, .44), (.45, .48, .06, .44), (.12, .48, .06, .085), (.12, .48, .415, .44), (.29, .31, .06, .44)):
            t.box(x + a, x + b, -.012, .08, z + c, z + d, "boisF", rnd=g.random())
        if g.random() < .55:
            s = g.choice((0.0, .17, .08))
            for k in range(9):
                t.box(x + .13 + s, x + .3 + s, -.035, -.02, z + .07 + k * .04, z + .1 + k * .04, "boisF", rnd=g.random(), tilt=.5)
        t.box(x, x + CW, -.03, .05, z - .012, z + .014, "boisF", rnd=g.random())


def brique(t):
    for x, z, g, i, j in t.cells():
        arch_wall(t, x, z, .27, z + .1, z + .3, .085, "brique", .1)
        cx = x + CW / 2
        t.box(cx - .14, cx + .14, .09, .1, z + .09, z + .4, "verre", rnd=g.random())
        for k in (-.09, 0, .09): t.box(cx + k - .006, cx + k + .006, .07, .095, z + .1, z + .39, "acierN")
        for k in (.17, .24, .305): t.box(cx - .135, cx + .135, .07, .095, z + k - .005, z + k + .005, "acierN")
        t.box(cx - .165, cx + .165, -.03, .05, z + .075, z + .102, "pierre", rnd=g.random())
        if j == 0: t.box(x, x + CW, -.022, .02, z - .012, z + .02, "pierre", rnd=g.random())
        if i % 2 == 0: t.box(x - .008, x + .008, -.012, 0, z + .2, z + .3, "acierN")


def maison(t):
    for x, z, g, i, j in t.cells():
        l, r, b, h = x + .17, x + .43, z + .09, z + .41
        for P in ([(x, z), (l, z), (l, z + CH), (x, z + CH)], [(r, z), (x + CW, z), (x + CW, z + CH), (r, z + CH)],
                  [(l, z), (r, z), (r, b), (l, b)], [(l, h), (r, h), (r, z + CH), (l, z + CH)]):
            t.poly([(p[0], 0, p[1]) for p in P], "brique2", .5)
        t.box(l, r, .06, .07, b, h, "verre", rnd=g.random())
        for a, c, d, e in ((l, l + .022, b, h), (r - .022, r, b, h), (l, r, b, b + .022), (l, r, h - .022, h), (l, r, b + .19, b + .205), ((l + r) / 2 - .007, (l + r) / 2 + .007, b, h)):
            t.box(a, c, .02, .065, d, e, "blanc")
        t.box(l - .02, r + .02, -.022, .03, b - .025, b, "pierre", rnd=g.random())
        t.box(l - .02, r + .02, -.012, .03, h, h + .035, "pierre", rnd=g.random())
        if g.random() < .35: t.box(l + .02, r - .02, .05, .055, b + .1, h, "store", rnd=g.random())


def acier(t):
    for x, z, g, i, j in t.cells():
        if j == 3:
            t.box(x + .03, x + CW - .03, .02, .03, z + .08, z + .42, "poly", rnd=g.random())
            for k in range(5): t.box(x + .03 + k * .135 - .006, x + .03 + k * .135 + .006, -.01, .03, z + .08, z + .42, "acier")
            t.box(x, x + CW, -.005, .03, z, z + .08, "acierN", rnd=.4); t.box(x, x + CW, -.005, .03, z + .42, z + CH, "acierN", rnd=.4)
        else:
            q = g.random()
            for k in range(8):
                t.box(x + k * CW / 8 + .014, x + (k + 1) * CW / 8 - .014, -.028, 0, z, z + CH, "acierN", rnd=q)
            t.box(x, x + CW, 0, .02, z, z + CH, "acierN", rnd=q)
        if i % 2 == 0: t.box(x - .03, x + .03, -.07, .02, z, z + CH, "acier", rnd=.6)
        if j == 0: t.box(x, x + CW, -.045, .02, z - .02, z + .03, "acier", rnd=.5)


def loggia(t):
    for x, z, g, i, j in t.cells():
        t.box(x - .03, x + .03, -.03, .2, z, z + CH, "beton", rnd=.5)
        t.box(x, x + CW, -.035, .2, z - .035, z + .035, "beton", rnd=g.random())
        t.box(x, x + CW, .19, .2, z, z + CH, "verre", rnd=g.random())
        t.box(x + CW * .62, x + CW, .17, .2, z, z + CH, "betonF", rnd=g.random())
        t.box(x + CW * .3 - .01, x + CW * .3 + .01, .16, .2, z, z + CH, "alu")
        for k in range(15): t.box(x + .035 + k * .038, x + .043 + k * .038, -.012, -.004, z + .035, z + .19, "acier")
        t.box(x + .03, x + CW - .03, -.016, 0, z + .185, z + .2, "acier")
        if g.random() < .45:
            for k in range(9):
                a = x + g.uniform(.06, .5); s = g.uniform(.03, .06)
                t.box(a, a + s, .0, .04, z + .05, z + .05 + s * 2.4, g.choice(("plante", "plante2")), rot=g.random() * 3, tilt=g.uniform(-.5, .5), rnd=g.random())
        elif g.random() < .4:
            t.box(x + .04, x + .3, .0, .01, z + .04, z + CH - .04, "store", rnd=g.random())


def serre(t):
    for x, z, g, i, j in t.cells():
        t.box(x, x + CW, .16, .17, z, z + CH, "poly", rnd=.3)
        for s in range(2):
            zz = z + .06 + s * .22
            t.box(x, x + CW, .02, .15, zz - .012, zz, "alu")
            for k in range(26):
                a = x + g.random() * CW; h = g.uniform(.05, .15); w = g.uniform(.012, .03)
                t.box(a - w, a + w, g.uniform(.03, .1), .12, zz, zz + h, g.choice(("plante", "plante2")), rot=g.random() * 3, tilt=g.uniform(-.4, .4), rnd=g.random())
        for k in range(2): t.box(x + k * CW / 2 - .009, x + k * CW / 2 + .009, -.02, .01, z, z + CH, "blanc")
        t.box(x, x + CW, -.03, .02, z - .014, z + .014, "blanc")
        t.box(x, x + CW, -.012, 0, z + CH / 2 - .005, z + CH / 2 + .005, "blanc")


def toit(t):
    t.poly([(-1, 0, -1), (W + 1, 0, -1), (W + 1, 0, H + 1), (-1, 0, H + 1)], "gravier", .5)
    for x, z, g, i, j in t.cells():
        if i % 2 == 0: t.box(x - .006, x + .006, -.008, 0, z, z + CH, "betonF")
        if (i, j) == (1, 2): t.box(x, x + .3, -.1, 0, z + .05, z + .3, "alu"); t.box(x + .05, x + .25, -.12, -.1, z + .1, z + .25, "acier")
        if (i, j) == (3, 0): t.box(x, x + .1, -.06, 0, z + .2, z + .3, "acier")
        if (i, j) == (2, 3): t.box(x, x + .5, -.05, 0, z + .1, z + .14, "alu")


def tuile(t):
    for x, z, g, i, j in t.cells():
        for r in range(5):
            o = .05 if (j * 5 + r) % 2 else 0
            for k in range(6):
                a = x + k * .1 + o; b = z + r * .1
                t.box(a + .003, a + .097, -.012, 0, b - .02, b + .1, "tuile", tilt=.09, rnd=g.random())


def uni(t):
    t.poly([(-1, 0, -1), (W + 1, 0, -1), (W + 1, 0, H + 1), (-1, 0, H + 1)], "uni", .5)


def feuillage(t):
    t.poly([(-1, .1, -1), (W + 1, .1, -1), (W + 1, .1, H + 1), (-1, .1, H + 1)], "plante", .05)
    for x, z, g, i, j in t.cells():
        for k in range(150):
            a, b = x + g.random() * CW, z + g.random() * CH; s = g.uniform(.022, .045); y = g.uniform(-.06, .08)
            t.box(a - s, a + s, y, y + .003, b - s * .6, b + s * .6, g.choice(("plante", "plante", "plante2")), rot=g.uniform(-1, 1), tilt=g.uniform(-1, 1), rnd=g.random())


def planches(t):
    for x, z, g, i, j in t.cells():
        for k in range(5):
            t.box(x + .001, x + CW - .001, -.01, 0, z + k * .1 + .004, z + k * .1 + .096, "boisG", rnd=g.random())


def solaire(t):
    for x, z, g, i, j in t.cells():
        t.box(x + .012, x + CW - .012, -.01, 0, z + .012, z + CH - .012, "alu")
        for a in range(6):
            for b in range(5):
                t.box(x + .025 + a * .0925, x + .025 + a * .0925 + .088, -.013, -.009, z + .025 + b * .0905, z + .025 + b * .0905 + .086, "cellule", rnd=g.random())
        t.box(x, x + CW, .02, .03, z, z + CH, "acierN", rnd=.2)


TILES = [ceram, verre, bois, brique, maison, acier, loggia, serre, toit, tuile, uni, feuillage, planches, solaire]

for idx, fn in enumerate(TILES):
    name = fn.__name__
    if ONLY and name not in ONLY: continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    t = Tile(idx + 1); fn(t)
    me = bpy.data.meshes.new(name); me.from_pydata(t.v, [], t.f)
    at = me.attributes.new("rnd", "FLOAT", "POINT"); at.data.foreach_set("value", t.r)
    sets = [make_mat(m) for m in t.mats]
    for m, _, _ in sets: me.materials.append(m)
    me.polygons.foreach_set("material_index", t.mi)
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = W
    co = bpy.data.objects.new("c", cam); co.location = (W / 2, -5, H / 2); co.rotation_euler = (math.pi / 2, 0, 0)
    sc.collection.objects.link(co); sc.camera = co
    sc.render.engine = "CYCLES"; sc.cycles.samples = 16; sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.render.threads_mode = "FIXED"; sc.render.threads = 2
    # pixels non carres : la tuile 2,4 x 2,0 remplit une image carree
    sc.render.resolution_x = RES; sc.render.resolution_y = RES
    sc.render.pixel_aspect_x = W / H if W > H else 1; sc.render.pixel_aspect_y = 1
    sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
    sc.render.image_settings.file_format = "PNG"
    for p in ("alb", "nr", "win"):
        for m, out, em in sets: m.node_tree.links.new(em[p].outputs[0], out.inputs[0])
        sc.view_settings.view_transform = "Standard" if p == "alb" else "Raw"
        sc.render.filepath = os.path.join(OUT, f"{idx:02d}-{name}-{p}.png")
        bpy.ops.render.render(write_still=True)
