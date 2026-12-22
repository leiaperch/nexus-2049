"""Noyau de modelisation du kit de Meridienne : primitives, occlusion, export.

Repere Blender : X largeur, Y profondeur (facade principale vers -Y), Z hauteur.
Une unite vaut environ 7 m, un etage 0,5, une travee 0,6.
"""
import bpy, math, random, struct, json, os
from contextlib import contextmanager
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

CERAM, VERRE, BOIS, BRIQUE, MAISON, ACIER, LOGGIA, SERRE, TOIT, TUILE, UNI, FEUILLE, PLANCHE, SOLAIRE, TOUFFE = range(15)
TW, TH = 2.4, 2.0
FIXE, ASCENSEUR, VOLET, PETALE, CHARIOT, VERT, SOLEIL, FLOTTE, ROTOR, VENT, VANNE, MARCHE = range(12)

BLANC = (.95, .93, .88); ALU = (.7, .72, .72); NOIR = (.13, .14, .15); GRIS = (.45, .46, .46)
TERRE = (.66, .33, .21); PIERRE = (.78, .72, .6); BETON = (.8, .77, .7); ZINC = (.5, .55, .57)
CUIVRE = (.33, .55, .47); ROUILLE = (.55, .27, .15); JAUNE = (.9, .6, .12); BOISC = (.62, .42, .26)


class Kit:
    def __init__(self, name, seed=1):
        self.name = name
        self.V, self.F = [], []           # sommets, faces (indices)
        self.UV, self.C, self.L = [], [], []
        self.A, self.P = [], []
        self.NF = {}                      # normales imposees, par sommet
        self.M = [Matrix.Identity(4)]
        self.a, self.p = (FIXE, 0, 0), Vector((0, 0, 0))
        self.rng = random.Random(seed)

    @contextmanager
    def at(self, x=0, y=0, z=0, rot=0, s=1):
        self.M.append(self.M[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Scale(s, 4))
        yield
        self.M.pop()

    @contextmanager
    def anim(self, kind, phase=0.0, amp=0.0, pivot=(0, 0, 0)):
        o = self.a, self.p
        self.a, self.p = (kind, phase, amp), self.M[-1] @ Vector(pivot)
        yield
        self.a, self.p = o

    def face(self, pts, uv, layer, col=(1, 1, 1), tint=1.0):
        i = len(self.V)
        m = self.M[-1]
        for q, t in zip(pts, uv):
            self.V.append(m @ Vector(q)); self.UV.append(t)
            self.C.append((*col, tint)); self.L.append(layer); self.A.append(self.a); self.P.append(self.p.copy())
        self.F.append(tuple(range(i, i + len(pts))))

    def quad(self, a, b, c, d, layer, col=(1, 1, 1), tint=1.0, u0=0, v0=None):
        """a, b en bas, c, d en haut ; UV en unites de tuile, cales sur les longueurs."""
        a, b, c, d = map(Vector, (a, b, c, d))
        w = (b - a).length; h = (d - a).length
        v = (a.z if v0 is None else v0) / TH
        self.face((a, b, c, d), ((u0 / TW, v), ((u0 + w) / TW, v), ((u0 + w) / TW, v + h / TH), (u0 / TW, v + h / TH)), layer, col, tint)

    def box(self, x0, x1, y0, y1, z0, z1, col=BLANC, layer=UNI, top=None, tcol=None, tint=None, bottom=False):
        tint = (1.0 if layer != UNI else .35) if tint is None else tint
        q = self.quad
        w, d = x1 - x0, y1 - y0
        q((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), layer, col, tint, 0)
        q((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), layer, col, tint, w)
        q((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), layer, col, tint, w + d)
        q((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), layer, col, tint, 2 * w + d)
        self.top(x0, x1, y0, y1, z1, layer if top is None else top, col if tcol is None else tcol, tint)
        if bottom: self.face([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], [(0, 0)] * 4, UNI, col, tint)

    def top(self, x0, x1, y0, y1, z, layer=TOIT, col=(1, 1, 1), tint=1.0):
        self.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)],
                  [(x / TW, y / TH) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))], layer, col, tint)

    def beam(self, a, b, r, col=ALU, tint=.1):
        a, b = Vector(a), Vector(b); d = (b - a).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized() * r; v = d.cross(u)
        c = (u + v, v - u, -u - v, u - v)
        for i in range(4):
            j = (i + 1) % 4
            self.face([a + c[j], a + c[i], b + c[i], b + c[j]], [(0, 0), (.05, 0), (.05, .4), (0, .4)], UNI, col, tint)

    def prism(self, pts, z0, z1, layer, col=(1, 1, 1), pts1=None, top=TOIT, tcol=(1, 1, 1), tint=1.0):
        """Extrusion d'un contour ferme (sens direct) ; pts1 = contour haut."""
        pts1 = pts1 or pts; u = 0; n = len(pts)
        for i in range(n):
            a, b, c, d = pts[i], pts[(i + 1) % n], pts1[(i + 1) % n], pts1[i]
            w = math.dist(a, b)
            self.face([(*a, z0), (*b, z0), (*c, z1), (*d, z1)],
                      [(u / TW, z0 / TH), ((u + w) / TW, z0 / TH), ((u + w) / TW, z1 / TH), (u / TW, z1 / TH)], layer, col, tint)
            u += w
        if top is not None:
            self.face([(*p, z1) for p in pts1], [(p[0] / TW, p[1] / TH) for p in pts1], top, tcol, tint)

    def cyl(self, x, y, r, z0, z1, n=12, col=BLANC, layer=UNI, r1=None, top=None, tint=.2):
        c = lambda R: [(x + math.cos(2 * math.pi * i / n) * R, y + math.sin(2 * math.pi * i / n) * R) for i in range(n)]
        self.prism(c(r), z0, z1, layer, col, c(r if r1 is None else r1), layer if top is None else top, col, tint)

    def dome(self, x, y, z, r, h, n=12, m=3, col=BLANC, layer=UNI, tint=.2):
        for j in range(m):
            a, b = math.pi / 2 * j / m, math.pi / 2 * (j + 1) / m
            self.cyl(x, y, math.cos(a) * r, z + math.sin(a) * h, z + math.sin(b) * h, n, col, layer, max(.001, math.cos(b) * r), tint=tint)

    def gable(self, x0, x1, y0, y1, z, h, wall, wcol, roof=TUILE, rcol=(1, 1, 1), over=.1, along="x"):
        """Toit a deux pans ; along = axe du faitage."""
        if along == "x":
            ym = (y0 + y1) / 2
            e = over * h / ((y1 - y0) / 2)
            self.quad((x0 - over, y0 - over, z - e), (x1 + over, y0 - over, z - e), (x1 + over, ym, z + h), (x0 - over, ym, z + h), roof, rcol)
            self.quad((x1 + over, y1 + over, z - e), (x0 - over, y1 + over, z - e), (x0 - over, ym, z + h), (x1 + over, ym, z + h), roof, rcol)
            for x, s in ((x0, -1), (x1, 1)):
                p = [(x, y1, z), (x, y0, z), (x, ym, z + h)] if s < 0 else [(x, y0, z), (x, y1, z), (x, ym, z + h)]
                self.face(p, [(q[1] / TW, q[2] / TH) for q in p], wall, wcol)
        else:
            with self.at((x0 + x1) / 2, (y0 + y1) / 2, 0, math.pi / 2):
                w, d = (x1 - x0) / 2, (y1 - y0) / 2
                self.gable(-d, d, -w, w, z, h, wall, wcol, roof, rcol, over, "x")

    def blob(self, x, y, z, r, h=None, col=(1, 1, 1), n=7, m=4, jit=.22, layer=FEUILLE):
        """Masse de feuillage : ellipsoide bruite."""
        h = h or r; g = self.rng
        rings = []
        for j in range(m + 1):
            a = -math.pi / 2 + math.pi * j / m
            k = 1 if j in (0, m) else n
            ring = []
            for i in range(n):
                f = 1 + g.uniform(-jit, jit) if k > 1 else 1
                t = 2 * math.pi * (i + .5 * (j % 2)) / n
                ring.append((x + math.cos(t) * math.cos(a) * r * f, y + math.sin(t) * math.cos(a) * r * f, z + math.sin(a) * h * (f if k > 1 else 1)))
            rings.append(ring)
        for j in range(m):
            s = .7 + .45 * j / m
            c = tuple(q * s for q in col)
            for i in range(n):
                k = (i + 1) % n
                a, b, d, e = rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]
                pts = [a, d, e] if j == 0 else [a, b, e] if j == m - 1 else [a, b, d, e]
                # Deroule en longitude et latitude : une projection plane ecrase les faces vues par la tranche.
                u, w, lo, hi = 2 * math.pi * r * i / n, 2 * math.pi * r / n, math.pi * h * j / m, math.pi * h * (j + 1) / m
                uv = [(u + w / 2, lo), (u + w, hi), (u, hi)] if j == 0 else [(u, lo), (u + w, lo), (u + w / 2, hi)] if j == m - 1 else [(u, lo), (u + w, lo), (u + w, hi), (u, hi)]
                self.face(pts, [(p / TW, q / TH) for p, q in uv], FEUILLE if layer is None else layer, c, 0)

    def leaf(self, c, n, s, cell, shade, roll=0.0, soft=None):
        """Touffe de feuillage detouree ; `soft` impose la normale d'eclairage."""
        n = Vector(n).normalized(); c = Vector(c)
        u = n.cross(Vector((0, 0, 1)) if abs(n.z) < .95 else Vector((1, 0, 0))).normalized(); v = n.cross(u)
        u, v = u * math.cos(roll) + v * math.sin(roll), v * math.cos(roll) - u * math.sin(roll)
        x, y = (cell % 2) * .5, (cell // 2) * .5; i = len(self.V)
        self.face([c - u * s - v * s, c + u * s - v * s, c + u * s + v * s, c - u * s + v * s],
                  [(x, y), (x + .5, y), (x + .5, y + .5), (x, y + .5)], TOUFFE, (shade,) * 3, 0)
        m = self.M[-1].to_3x3()
        for k in range(4): self.NF[i + k] = (m @ Vector(soft or n)).normalized()

    def shrubs(self, x0, x1, y0, y1, z, n, s=.16, amp=0):
        """Rangee de buissons bas : boites de feuillage inegales."""
        g = self.rng
        for i in range(n):
            x, y = g.uniform(x0, x1), g.uniform(y0, y1); r = s * g.uniform(.7, 1.4); c = g.uniform(.75, 1.25)
            with self.at(x, y, z, g.uniform(0, 1.5)):
                self.prism([(-r, -r), (r, -r), (r, r), (-r, r)], -.02, r * 1.4, FEUILLE, (c, c * 1.02, c * .8),
                           [(-r * .5, -r * .55), (r * .6, -r * .5), (r * .5, r * .55), (-r * .55, r * .5)], FEUILLE, (c * 1.2, c * 1.25, c), 0)

    def railing(self, x0, x1, y0, y1, z, h=.13, col=ALU):
        t = .015
        for a, b, c, d in ((x0, x1, y0, y0 + t), (x0, x1, y1 - t, y1), (x0, x0 + t, y0, y1), (x1 - t, x1, y0, y1)):
            self.box(a, b, c, d, z + h * .82, z + h, col)

    def roof(self, x0, x1, y0, y1, z, parapet=.14, pcol=BETON, clutter=1, solar=True, green=True):
        """Toit-terrasse : acrotere, edicules, panneaux et vegetation conditionnels."""
        g = self.rng; t = .09
        for a, b, c, d in ((x0, x1, y0, y0 + t), (x0, x1, y1 - t, y1), (x0, x0 + t, y0 + t, y1 - t), (x1 - t, x1, y0 + t, y1 - t)):
            self.box(a, b, c, d, z - .02, z + parapet, pcol, tint=1)
        w, d = x1 - x0, y1 - y0
        if clutter and w > 2 and d > 2:
            cx, cy = x0 + w * g.uniform(.38, .62), y0 + d * g.uniform(.4, .6)
            self.box(cx - .5, cx + .5, cy - .4, cy + .4, z, z + .55, (.72, .7, .66), top=TOIT, tcol=(1, 1, 1))
            self.box(cx - .42, cx - .1, cy - .41, cy - .4, z, z + .36, NOIR)
            for i in range(int(2 + w * d * .06)):
                x, y = g.uniform(x0 + .4, x1 - .7), g.uniform(y0 + .4, y1 - .6)
                if abs(x - cx) < .9 and abs(y - cy) < .8: continue
                s = g.uniform(.16, .3)
                self.box(x, x + s * 1.6, y, y + s, z, z + s, ALU if g.random() < .6 else GRIS)
                self.cyl(x + s * .8, y + s / 2, s * .36, z + s, z + s * 1.25, 8, NOIR)
        else: cx = cy = 1e9
        nx = max(1, int((w - .5) / .75)); ny = max(1, int((d - .4) / .62))
        for i in range(nx):
            for j in range(ny):
                x, y = x0 + .3 + (i + .5) * (w - .6) / nx, y0 + .25 + (j + .5) * (d - .5) / ny
                if abs(x - cx) < .95 and abs(y - cy) < .75: continue
                side = (i / nx) < .5
                if side and solar:
                    with self.anim(SOLEIL, g.uniform(.3, .95), 0, (x, y, z)):
                        a, b = .33, .25
                        self.quad((x - a, y - b, z + .06), (x + a, y - b, z + .06), (x + a, y + b, z + .26), (x - a, y + b, z + .26), SOLAIRE, (1, 1, 1), 0)
                        self.quad((x + a, y + b, z), (x - a, y + b, z), (x - a, y + b, z + .26), (x + a, y + b, z + .26), UNI, GRIS, 0)
                elif not side and green:
                    with self.anim(VERT, g.uniform(.2, .8), 0, (x, y, z)):
                        a, b = (w - .6) / nx / 2, (d - .5) / ny / 2
                        self.top(x - a, x + a, y - b, y + b, z + .04, FEUILLE, (.95, 1.05, .7), 0)
                        self.shrubs(x - a * .7, x + a * .7, y - b * .7, y + b * .7, z + .03, 2, .11)

    # ---- finalisation ----
    def mesh(self):
        me = bpy.data.meshes.new(self.name); me.from_pydata([tuple(v) for v in self.V], [], self.F); me.update()
        return me

    def bake_ao(self, rays=14, dist=1.6):
        me = self.mesh()
        me.validate(verbose=False)
        ground = [(-60, -60, -.001), (60, -60, -.001), (60, 60, -.001), (-60, 60, -.001)]
        n0 = len(self.V)
        solid = [f for f in self.F if self.L[f[0]] != TOUFFE]
        bvh = BVHTree.FromPolygons([tuple(v) for v in self.V] + ground, solid + [(n0, n0 + 1, n0 + 2, n0 + 3)])
        dirs = []
        for i in range(rays):
            z = 1 - (i + .5) / rays; r = math.sqrt(1 - z * z); a = i * 2.399963
            dirs.append(Vector((r * math.cos(a), r * math.sin(a), z)))
        self.N = [None] * n0
        for f in self.F:
            p = [self.V[i] for i in f]
            n = Vector((0, 0, 0))
            for i in range(len(p)):
                a, b = p[i], p[(i + 1) % len(p)]
                n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
            n = n.normalized() if n.length > 1e-12 else Vector((0, 0, 1))
            q = Vector((0, 0, 1)).rotation_difference(n).to_matrix()
            D = [q @ d for d in dirs]
            c = sum(p, Vector((0, 0, 0))) / len(p)
            for i in f:
                self.N[i] = self.NF.get(i, n)
                if self.L[i] == TOUFFE: continue
                o = self.V[i] + (c - self.V[i]) * .06 + n * .012
                hit = 0
                for d in D:
                    h = bvh.ray_cast(o, d, dist)
                    if h[0] is not None: hit += 1 - h[3] / dist
                # Facettes bruitees non planes : le lancer de rayon s'y auto-occulte.
                k = .5 + .25 * (n.z + 1) if self.L[i] == FEUILLE else 1 - .8 * hit / rays
                r, g, b, t = self.C[i]; self.C[i] = (r * k, g * k, b * k, t)
        return me

    def pack(self):
        """Sommet sur 32 octets, quantifie ; repere three.js (Y en haut)."""
        out = bytearray(); idx = []
        cl = lambda v, a, b: int(max(a, min(b, round(v))))
        big = max(max(abs(c) for c in v) for v in self.V)
        S = 32000 / max(big, 1e-3)
        ur = max(1, max(max(abs(a) for a in u) for u in self.UV)); US = 32000 / ur
        for i, v in enumerate(self.V):
            n, p = self.N[i], self.P[i]; k, ph, am = self.A[i]; c = self.C[i]
            out += struct.pack("<3hh", cl(v.x * S, -32767, 32767), cl(v.z * S, -32767, 32767), cl(-v.y * S, -32767, 32767), 0)
            out += struct.pack("<3bB", cl(n.x * 127, -127, 127), cl(n.z * 127, -127, 127), cl(-n.y * 127, -127, 127), self.L[i])
            out += struct.pack("<2h", cl(self.UV[i][0] * US, -32767, 32767), cl(self.UV[i][1] * US, -32767, 32767))
            out += struct.pack("<4B", *(cl(min(1, x) * 255, 0, 255) for x in (c[0] * .8, c[1] * .8, c[2] * .8, c[3])))
            out += struct.pack("<3hh", cl(p.x * S, -32767, 32767), cl(p.z * S, -32767, 32767), cl(-p.y * S, -32767, 32767), cl(am * 1000, -32767, 32767))
            out += struct.pack("<BBH", k, cl(ph * 255, 0, 255), 0)
        for f in self.F:
            for j in range(1, len(f) - 1): idx += [f[0], f[j], f[j + 1]]
        xs = [v.x for v in self.V]; ys = [v.y for v in self.V]; zs = [v.z for v in self.V]
        return bytes(out), struct.pack(f"<{len(idx)}H", *idx), dict(
            name=self.name, verts=len(self.V), idx=len(idx), scale=1 / S, uvScale=1 / US,
            size=[round(max(xs) - min(xs), 3), round(max(zs), 3), round(max(ys) - min(ys), 3)])


def export(kits, out, blend=None):
    man = []; blob = bytearray()
    for k in kits:
        k.bake_ao()
        if len(k.V) > 65535: raise SystemExit(f"{k.name}: {len(k.V)} sommets, limite 65535")
        v, i, m = k.pack(); i += b"\0" * (-len(i) % 4)
        m["vOff"] = len(blob); blob += v; m["iOff"] = len(blob); blob += i
        man.append(m); print(f"KIT {k.name:14s} {m['idx'] // 3:6d} tri  {m['size']}")
    open(out + ".bin", "wb").write(blob); json.dump(man, open(out + ".json", "w"))
