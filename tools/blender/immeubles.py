"""Modeles du kit (blender -b -P immeubles.py -- <sortie> <famille>)."""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

K = {}


def modele(fam, *a, **kw):
    def deco(fn):
        K.setdefault(fam, []).append((fn, a, kw)); return fn
    return deco


def ngon(r, n, rot=0, sx=1, sy=1):
    return [(math.cos(rot + 2 * math.pi * i / n) * r * sx, math.sin(rot + 2 * math.pi * i / n) * r * sy) for i in range(n)]


def pied(k, w, d, h=.5, col=(.5, .48, .45), marquise=True):
    """Rez-de-chaussee vitre en retrait et marquise."""
    k.box(-w, w, -d, d, 0, h, (1.1, 1, .9), VERRE, TOIT)
    if marquise:
        k.box(-w - .22, w + .22, -d - .3, d + .22, h - .05, h + .02, col, bottom=True)


def serre_dents(k, x0, x1, y0, y1, z, h, n, phase=0):
    """Serre de toiture en sheds, chassis ouvrants."""
    k.box(x0, x1, y0, y1, z, z + h, (1, 1, 1), SERRE, tint=.1)
    dx = (x1 - x0) / n
    for i in range(n):
        a = x0 + i * dx; m = a + dx / 2; z1 = z + h; p = z1 + dx * .42
        k.quad((a, y1, z1), (a, y0, z1), (m, y0, p), (m, y1, p), VERRE, (1.5, 1.6, 1.6), .1)
        for y, s in ((y0, 1), (y1, -1)):
            t = [(a, y, z1), (a + dx, y, z1), (m, y, p)]
            if s < 0: t = [t[1], t[0], t[2]]
            k.face(t, [(q[0] / TW, q[2] / TH) for q in t], SERRE, (1, 1, 1), .1)
        with k.anim(PETALE, i / n * .3, .75, (m, 0, p)):
            k.quad((a + dx, y0, z1), (a + dx, y1, z1), (m, y1, p), (m, y0, p), VERRE, (1.7, 1.8, 1.8), .1)
            k.beam((a + dx, y0, z1 + .01), (a + dx, y1, z1 + .01), .02, BLANC)
        k.beam((m, y0, p), (m, y1, p), .025, BLANC)


@modele("affaires", "tour_ceramique", 30)
@modele("affaires", "tour_ceramique_h", 42)
def tour_ceramique(name, etages):
    k = Kit(name, etages); r = 2.7; H = etages * .5
    pied(k, r + .15, r + .15, 1)
    # corps en deux moities autour d'une gaine vitree, ou courent les ascenseurs
    for s in (-1, 1):
        a, b = (-r, -.6) if s < 0 else (.6, r)
        k.box(a, b, -r, r, 1, H, (1, 1, 1), CERAM, TOIT)
    k.box(-.6, .6, -r + .35, r - .35, 1, H + .4, (.7, .75, .8), VERRE, TOIT)
    for s in (-1, 1):
        for x in (-.3, .3):
            k.beam((x, s * (r - .3), 1), (x, s * (r - .3), H), .03, NOIR)
            with k.anim(ASCENSEUR, .13 + .4 * (x > 0) + .2 * (s > 0), H - 2.4):
                k.box(x - .22, x + .22, s * (r - .1) - .16, s * (r - .1) + .16, 1.1, 1.75, (1.9, 1.7, 1.2), VERRE, UNI, BLANC, 0, True)
    # exosquelette
    for x in (-r, r):
        for y in (-r, r): k.box(x - .13, x + .13, y - .13, y + .13, 0, H + .1, TERRE)
    z = 1
    while z <= H + .01:
        k.box(-r - .09, r + .09, -r - .09, -r + .02, z - .09, z + .09, TERRE)
        k.box(-r - .09, r + .09, r - .02, r + .09, z - .09, z + .09, TERRE)
        for x in (-r, r): k.box(x - .09, x + .09, -r, r, z - .09, z + .09, TERRE)
        z += 2 if (H - 1) % 2 == 0 else (H - 1) / round((H - 1) / 2)
    # grands volets verticaux motorises
    for z0 in (H - 4, H - 8, H * .35):
        for i in range(5):
            u = -r + .32 + i * .42
            for sx in (-1, 1):
                for y, x in ((-r - .1, u if sx < 0 else -u), (r + .1, u if sx < 0 else -u)):
                    if abs(x) < .75: continue
                    with k.anim(VOLET, k.rng.random(), 1, (x, y, 0)):
                        k.box(x - .16, x + .16, y - .015, y + .015, z0 + .12, z0 + 1.88, (.78, .4, .27))
        for i in range(10):
            y = -r + .4 + i * .51
            for x in (-r - .1, r + .1):
                with k.anim(VOLET, k.rng.random(), 1, (x, y, 0)):
                    k.box(x - .015, x + .015, y - .18, y + .18, z0 + .12, z0 + 1.88, (.78, .4, .27))
    k.box(-r - .16, r + .16, -r - .16, r + .16, H, H + .14, TERRE, top=TOIT, tcol=(1, 1, 1))
    serre_dents(k, -r + .1, r - .1, -r + .1, r - .1, H + .14, 1.0, 5)
    return k


@modele("affaires", "tour_verre", 40)
def tour_verre(name, etages):
    k = Kit(name, 4); H = etages * .5
    pied(k, 2.7, 2.7, 1)
    def octo(r, c): return [(-r + c, -r), (r - c, -r), (r, -r + c), (r, r - c), (r - c, r), (-r + c, r), (-r, r - c), (-r, -r + c)]
    n = 5; R = [2.4, 2.5, 2.42, 2.2, 1.9, 1.5]; C = [.3, .55, .8, .95, .95, .85]
    zs = [1 + (H - 1) * i / n for i in range(n + 1)]
    for i in range(n):
        a, b = octo(R[i], C[i]), octo(R[i + 1], C[i + 1])
        k.prism(a, zs[i], zs[i + 1], VERRE, (1.1, 1.15, 1.2), b, TOIT if i == n - 1 else None)
        for j in range(8):
            p, q = a[j], b[(j + 1) % 8] if (i + j) % 2 else b[j]
            if (i + j) % 2 == 0: p = a[(j + 1) % 8]
            k.beam((*[c * 1.012 for c in p], zs[i]), (*[c * 1.012 for c in q], zs[i + 1]), .045, BLANC)
        for j in range(8):
            p, q = b[j], b[(j + 1) % 8]; k.beam((p[0] * 1.01, p[1] * 1.01, zs[i + 1]), (q[0] * 1.01, q[1] * 1.01, zs[i + 1]), .04, BLANC)
    t = octo(1.5, .85)
    for j in range(8): k.beam((*t[j], H), (t[j][0] * .82, t[j][1] * .82, H + 1.6), .04, BLANC); k.beam((t[j][0] * .82, t[j][1] * .82, H + 1.6), (t[(j + 1) % 8][0] * .82, t[(j + 1) % 8][1] * .82, H + 1.6), .035, BLANC)
    k.box(-.6, .6, -.6, .6, H, H + 1.1, (.6, .62, .63)); k.beam((0, 0, H + 1), (0, 0, H + 4), .05, ALU)
    k.shrubs(-1.1, 1.1, -1.1, 1.1, H, 14, .2)
    return k


@modele("affaires", "tour_ronde", 26)
def tour_ronde(name, etages):
    k = Kit(name, 7); H = etages * .5; n = 20
    k.prism(ngon(2.9, n), 0, .9, VERRE, (1, 1, 1)); k.prism(ngon(3.1, n), .9, 1, UNI, BETON)
    k.prism(ngon(2.35, n), 1, H, VERRE, (1.05, 1.1, 1.1))
    for i in range(int(etages / 2)):
        z = 1 + i * (H - 1) / (etages / 2 - .0); dx = math.sin(i * .55) * .22; dy = math.cos(i * .55) * .22
        c = [(x + dx, y + dy) for x, y in ngon(2.72, n)]
        k.prism(c, z, z + .09, UNI, BLANC, top=UNI, tcol=BLANC, tint=.7)
        k.face([(*p, z) for p in reversed(c)], [(0, 0)] * n, UNI, (.5, .48, .45), .5)
        a = i * .55 + 1.57
        with k.anim(VERT, .15 + .6 * k.rng.random(), 0, (math.cos(a) * 2.6, math.sin(a) * 2.6, z)):
            for s in range(4): k.shrubs(math.cos(a + s * .16) * 2.66 - .05, math.cos(a + s * .16) * 2.66 + .05, math.sin(a + s * .16) * 2.66 - .05, math.sin(a + s * .16) * 2.66 + .05, z + .09, 1, .16)
    k.prism(ngon(2.5, n), H, H + .15, UNI, BLANC, top=TOIT, tcol=(1, 1, 1))
    k.prism(ngon(1.5, 12), H + .15, H + .9, SERRE, (1, 1, 1), tint=.1, top=None); k.dome(0, 0, H + .9, 1.5, .7, 12, 3, (1.5, 1.6, 1.6), VERRE, .1)
    k.shrubs(-2, 2, -2, 2, H + .15, 10, .16)
    return k


@modele("affaires", "bureaux")
def bureaux(name):
    k = Kit(name, 9)
    pied(k, 3.45, 2.85, .5)
    k.box(-3.6, -1.2, -3, 3, .5, 5.5, (1, 1, 1), CERAM, TOIT); k.box(1.2, 3.6, -3, 3, .5, 4.5, (1, 1, 1), VERRE, TOIT)
    k.box(-1.2, 1.2, -2.6, 2.6, .5, 4.2, (1.2, 1.2, 1.2), VERRE, TOIT)
    for i in range(6):
        y = -2.6 + i * .87
        with k.anim(PETALE, i * .05, .7, (-1.2, 0, 4.9)):
            k.quad((1.2, y, 4.25), (1.2, y + .85, 4.25), (-1.2, y + .85, 4.9), (-1.2, y, 4.9), VERRE, (1.6, 1.7, 1.7), .1)
    k.roof(-3.6, -1.2, -3, 3, 5.5); k.roof(1.2, 3.6, -3, 3, 4.5)
    for i in range(9):
        y = -2.7 + i * .67
        with k.anim(VOLET, k.rng.random(), 1, (-3.7, y, 0)): k.box(-3.72, -3.69, y - .2, y + .2, .7, 5.3, (.8, .42, .28))
    return k


@modele("affaires", "lame", 24)
def lame(name, etages):
    k = Kit(name, 12); H = etages * .5
    pied(k, 3.9, 1.8, 1)
    k.box(-4.2, 1.2, -1.5, .3, 1, H, (1, 1, 1), VERRE, TOIT); k.box(-1.2, 4.2, -.3, 1.5, 1, H - 2.5, (1, 1, 1), LOGGIA, TOIT)
    k.roof(-4.2, 1.2, -1.5, .3, H, clutter=0); k.roof(-1.2, 4.2, .3, 1.5, H - 2.5, clutter=0)
    for x in (-4.2, 1.2): k.box(x - .06, x + .06, -1.6, .35, 1, H + .5, BLANC)
    for i in range(4): k.box(-4.25, 1.25, -1.62, -1.5, 1 + i * (H - 1) / 4, 1.12 + i * (H - 1) / 4, BLANC)
    with k.anim(ASCENSEUR, .3, H - 5): k.box(4.2, 4.55, .2, .7, 1.1, 1.75, (1.9, 1.7, 1.2), VERRE, UNI, BLANC, 0, True)
    k.beam((4.28, .45, 0), (4.28, .45, H - 2.5), .03, NOIR)
    return k


@modele("residentiel", "terrasses")
def terrasses(name):
    """Ilot en U dont les ailes descendent en gradins plantes."""
    k = Kit(name, 21)
    def gradin(x0, x1, y0, y1, z0, z1):
        k.box(x0, x1, y0, y1, z0, z1, (1, 1, 1), BOIS, TOIT)
        t = .1
        for a, b, c, d in ((x0 - .05, x1 + .05, y0 - .05, y0 + t), (x0 - .05, x0 + t, y0, y1), (x1 - t, x1 + .05, y0, y1), (x0, x1, y1 - t, y1 + .05)):
            k.box(a, b, c, d, z1 - .04, z1 + .13, BOISC, tint=1)
    gradin(-4.8, 4.8, 1.2, 3.6, 0, 5)
    for s in (-1, 1):
        for i, (y, h) in enumerate(((1.2, 4), (-.6, 3), (-2.1, 2))):
            y1 = y; y0 = (-.6, -2.1, -3.9)[i]
            a, b = (-4.8, -2.4) if s < 0 else (2.4, 4.8)
            gradin(a, b, y0, y1, 0, h + (0 if s < 0 else -.5 if i else 0))
            z = h + (0 if s < 0 else -.5 if i else 0)
            k.shrubs(a + .1, b - .1, y0 + .1, y0 + .3, z + .05, 6, .15); k.shrubs(a + .1, a + .3, y0 + .1, y1 - .1, z + .05, 4, .15)
            k.top(a + .4, b - .3, y0 + .4, y1 - .1, z + .03, PLANCHE)
            if i != 1:
                for x in (a + .6, b - .5): k.beam((x, y1 - .2, z), (x, y1 - .2, z + .5), .025, BOISC); k.beam((x, y1 - 1, z), (x, y1 - 1, z + .5), .025, BOISC)
                for q in range(6): k.beam((a + .5, y1 - .15 - q * .17, z + .52), (b - .4, y1 - .15 - q * .17, z + .52), .018, BOISC)
    # balcons du corps central
    for f in range(1, 9):
        for i in range(4):
            x = -2.1 + i * 1.2 + (.3 if f % 2 else 0)
            if x > 1.9: continue
            z = f * .5
            k.box(x, x + .75, .82, 1.2, z, z + .05, BLANC, bottom=True); k.box(x, x + .75, .8, .83, z, z + .2, BOISC)
            if (f + i) % 3 == 0: k.shrubs(x + .1, x + .65, .88, .95, z + .1, 2, .09)
    k.roof(-4.8, 4.8, 1.2, 3.6, 5, pcol=BOISC)
    # jardin de coeur d'ilot
    k.top(-2.4, 2.4, -3.9, 1.2, .03, FEUILLE, (.9, 1, .7), 0); k.top(-.35, .35, -3.9, 1.2, .045, PLANCHE)
    for x, y, r in ((-1.5, -.6, .55), (1.4, -1.9, .6), (1.5, .2, .42), (-1.3, -2.9, .5)):
        k.beam((x, y, 0), (x, y, .7), .05, (.3, .22, .16)); k.blob(x, y, .7 + r * .8, r, r * .95)
    return k


@modele("residentiel", "plot", 14)
@modele("residentiel", "plot_h", 22)
def plot(name, etages):
    k = Kit(name, etages + 30); H = etages * .5; r = 1.8
    pied(k, r - .1, r - .1, .5)
    k.box(-r, r, -r, r, .5, H, (1, 1, 1), BOIS if etages < 20 else LOGGIA, TOIT)
    for f in range(1, etages):
        z = f * .5; s = f % 2
        for q in range(4):
            with k.at(rot=q * math.pi / 2):
                x0 = -r - .3 if (q + s) % 2 else .2
                k.box(x0, x0 + 1.9, -r - .34, -r, z, z + .05, BLANC, tint=.7, bottom=True)
                k.box(x0, x0 + 1.9, -r - .35, -r - .32, z + .05, z + .19, BLANC if etages >= 20 else BOISC, tint=.7)
                if k.rng.random() < .4: k.shrubs(x0 + .15, x0 + 1.7, -r - .28, -r - .2, z + .08, 3, .09)
    k.roof(-r, r, -r, r, H)
    k.box(-1, 1, -.9, .9, H, H + .5, (1, 1, 1), BOIS, TOIT)
    return k


@modele("residentiel", "barre")
def barre(name):
    k = Kit(name, 44)
    k.box(-4.8, 4.8, -1.2, 1.5, 0, 4.5, (1, 1, 1), BOIS, TOIT)
    for f in range(1, 10):
        z = f * .5
        k.box(-4.8, 4.8, -1.7, -1.2, z - .03, z + .03, BLANC, tint=.6, bottom=True)
        if f < 9: k.box(-4.8, 4.8, -1.71, -1.68, z + .15, z + .19, BOISC)
        for i in range(3):
            x = k.rng.uniform(-4.6, 4)
            if f < 9: k.shrubs(x, x + .7, -1.62, -1.55, z + .05, 3, .09)
    for i in range(9): x = -4.8 + i * 1.2; k.box(x - .04, x + .04, -1.72, -1.64, 0, 4.5, BOISC)
    for x in (-5.05, 5.05):
        k.box(x - .28, x + .28, -.9, .5, 0, 5, (1.2, 1.2, 1.2), VERRE, UNI, GRIS)
        with k.anim(ASCENSEUR, .5 + x * .05, 3.6): k.box(x - .2, x + .2, -1.1, -.88, .1, .65, (1.9, 1.7, 1.2), VERRE, UNI, BLANC, 0)
    k.roof(-4.8, 4.8, -1.2, 1.5, 4.5, pcol=BOISC)
    return k


@modele("residentiel", "bande")
def bande(name):
    k = Kit(name, 50); g = k.rng
    cols = [(1, 1, 1), (.8, .75, .72), (1.15, 1.05, .95), (.95, .85, .8), (.7, .72, .75), (1.1, 1.08, 1.02)]
    for i in range(6):
        x = -4.32 + i * 1.44; h = 1.5 if i % 3 else 2; c = cols[i]
        lay = MAISON if i % 2 else BOIS
        k.box(x, x + 1.44, -.6, 1.2, 0, h, c, lay, TOIT); k.gable(x, x + 1.44, -.6, 1.2, h, .75, lay, c, TUILE, (.8 + .1 * (i % 3),) * 3, .06)
        k.box(x + 1.28, x + 1.44, .2, .45, h + .3, h + 1.05, (.55, .3, .22))
        k.box(x + .45, x + .95, -.55, .1, h + .18, h + .55, BLANC, tint=.4); k.box(x + .5, x + .9, -.56, -.55, h + .22, h + .5, (1, 1, 1), VERRE)
        with k.anim(SOLEIL, g.uniform(.3, .9), 0, (x + .7, .8, h + .4)):
            k.quad((x + 1.2, 1.12, h + .16), (x + .2, 1.12, h + .16), (x + .2, .45, h + .72), (x + 1.2, .45, h + .72), SOLAIRE, (1, 1, 1), 0)
        k.top(x + .04, x + 1.4, 1.2, 2.7, .03, FEUILLE, (.9, 1, .7), 0); k.box(x - .02, x + .02, 1.2, 2.7, 0, .16, BOISC)
        if g.random() < .7: r = g.uniform(.25, .42); k.beam((x + .7, 2.1, 0), (x + .7, 2.1, .4), .04, (.3, .22, .16)); k.blob(x + .7, 2.1, .4 + r * .8, r, r * .95, n=6, m=3)
        k.box(x + .1, x + .5, -.68, -.6, 0, .35, NOIR); k.shrubs(x + .7, x + 1.3, -.85, -.75, 0, 2, .1)
    return k


@modele("historique", "ilot")
def ilot(name):
    """Ilot ferme en brique, toits en pente vers la cour plantee."""
    k = Kit(name, 60); W, D, e = 4.2, 3.9, 1.8; H = [3.5, 3, 3.5, 2.5]
    ailes = [(-W, W, -D, -D + e, H[0], "x"), (-W, W, D - e, D, H[1], "x"), (-W, -W + e, -D + e, D - e, H[2], "y"), (W - e, W, -D + e, D - e, H[3], "y")]
    for i, (a, b, c, d, h, ax) in enumerate(ailes):
        lay = BRIQUE if i in (0, 3) else MAISON; col = [(1, 1, 1), (.85, .82, .8), (1.05, 1, .92), (.9, .85, .8)][i]
        k.box(a, b, c, d, 0, h, col, lay, TOIT); k.gable(a, b, c, d, h, .85, lay, col, TUILE, (.75 + .12 * i,) * 3, .08, ax)
        k.box(a - .06, b + .06, c - .06, d + .06, h - .1, h - .02, PIERRE)
        n = int((b - a if ax == "x" else d - c) / 1.2)
        for q in range(n):
            if ax == "x":
                x = a + .6 + q * 1.2; y = c if i == 0 else d; s = 1 if i == 0 else -1
                y0, y1 = sorted((y + s * .1, y + s * .7)); k.box(x - .2, x + .2, y0, y1, h + .08, h + .48, BLANC, tint=.4, top=UNI, tcol=ZINC)
                yy = y0 - .005 if s > 0 else y1 + .005; k.box(x - .14, x + .14, min(yy, yy + .004), max(yy, yy + .004), h + .13, h + .43, (1, 1, 1), VERRE)
            if q % 2 == 0:
                x, y = (a + 1.2 + q * 1.2, (c + d) / 2) if ax == "x" else ((a + b) / 2, c + .6 + q * 1.2)
                k.box(x - .1, x + .1, y - .16, y + .16, h + .55, h + 1.12, (.55, .3, .22))
    k.top(-W + e, W - e, -D + e, D - e, .03, FEUILLE, (.9, 1, .7), 0)
    for x, y, r in ((-1.2, -.7, .6), (.9, .8, .7), (1.2, -1.1, .45)): k.beam((x, y, 0), (x, y, .9), .06, (.3, .22, .16)); k.blob(x, y, .9 + r * .8, r, r)
    return k


@modele("historique", "entrepot")
def entrepot(name):
    """Entrepot de brique coiffe d'une serre dont les voutes s'ouvrent."""
    k = Kit(name, 61); W, D, H = 4.8, 2.7, 4.0
    k.box(-W, W, -D, D, 0, H, (1, 1, 1), BRIQUE, TOIT)
    for i in range(9):
        x = -W + i * 1.2
        for y in (-D, D): k.box(x - .09, x + .09, y - .07, y + .07, 0, H + .3, (.52, .27, .19))
    for z, o, c in ((0, .1, PIERRE), (2, .05, PIERRE), (H - .1, .12, (.52, .27, .19)), (H + .12, .16, PIERRE)): k.box(-W - o, W + o, -D - o, D + o, z, z + (.22 if z == 0 else .1), c, top=TOIT, tcol=(1, 1, 1))
    for x in (-3, 0, 3):
        for f in range(1, 7): k.box(x - .2, x + .2, -D - .02, -D, f * .5 + .08, f * .5 + .42, (.2, .24, .22))
        k.beam((x, -D - .5, H - .25), (x, -D, H - .25), .04, NOIR); k.box(x - .3, x + .3, -D - .3, -D, .52, .56, NOIR)
    z0 = H + .22
    k.top(-W + .3, W - .3, -D + .3, D - .3, z0 + .02, FEUILLE, (.8, .95, .6), 0)
    k.railing(-W + .05, W - .05, -D + .05, D - .05, z0, .2)
    # trois travees ; chaque voute = deux coques articulees a la base
    for b, (cx, w, h) in enumerate(((-2.75, 1.25, 1.5), (0, 1.5, 2.3), (2.75, 1.25, 1.5))):
        k.shrubs(cx - w * .7, cx + w * .7, -1.6, 1.6, z0, 14, .3)
        k.beam((cx - .3, .3, z0), (cx - .2, .4, z0 + h * .55), .04, (.4, .3, .2)); k.blob(cx - .2, .4, z0 + h * .6, .45, .3)
        with k.anim(FIXE): k.box(cx - w * .8, cx + w * .8, -1.7, 1.7, z0, z0 + .05, (1.5, 1.4, .8), SERRE, tint=0)
        for s in (-1, 1):
            with k.anim(PETALE, b * .12, -s * .62, (cx + s * w, 0, z0)):
                n = 6; P = []
                for i in range(n + 1):
                    t = i / n * math.pi / 2; P.append((cx + s * w * math.cos(t) ** .8 if i < n else cx, z0 + h * math.sin(t)))
                for i in range(n):
                    (xa, za), (xb, zb) = P[i], P[i + 1]
                    for j in range(3):
                        ya, yb = -2 + j * 4 / 3, -2 + (j + 1) * 4 / 3
                        q = [(xa, ya, za), (xa, yb, za), (xb, yb, zb), (xb, ya, zb)]
                        if s < 0: q = [q[1], q[0], q[3], q[2]]
                        k.quad(*q, VERRE, (1.7, 1.85, 1.8), .05, u0=j * 1.2)
                    for j in range(4): y = -2 + j * 4 / 3; k.beam((xa, y, za), (xb, y, zb), .03, BLANC)
                    if i % 2 == 0: k.beam((xa, -2, za), (xa, 2, za), .02, BLANC)
    return k


@modele("historique", "canal")
def canal(name):
    """Rangee de maisons a pignons varies."""
    k = Kit(name, 62); g = k.rng; x = -4.5
    cols = [(1, 1, 1), (.72, .66, .62), (1.2, 1.12, 1), (.9, .8, .72), (.62, .62, .64), (1.1, .95, .8), (.85, .85, .8)]
    for i, w in enumerate((1.2, 1.5, 1.2, 1.2, 1.5, 1.2, 1.2)):
        h = (2.5, 3, 2, 2.5, 3.5, 2.5, 3)[i]; D = 1.5; c = cols[i]; lay = MAISON if i % 3 else BRIQUE
        k.box(x, x + w, -D, D, 0, h, c, lay, TOIT)
        k.gable(x, x + w, -D + .08, D, h, .95, lay, c, TUILE, (g.uniform(.65, 1),) * 3, .02, "y")
        m = x + w / 2; t = i % 3
        if t == 0:
            for q in range(4): o = w / 2 - q * w / 9; k.box(m - o, m + o, -D - .03, -D + .12, h + q * .27, h + (q + 1) * .27, c, lay); k.box(m - o - .02, m + o + .02, -D - .05, -D + .14, h + (q + 1) * .27 - .03, h + (q + 1) * .27, PIERRE)
        elif t == 1:
            pts = [(m - w / 2, h), (m + w / 2, h), (m + w / 3, h + .45), (m + w / 5, h + .8), (m + w / 7, h + 1.1), (m - w / 7, h + 1.1), (m - w / 5, h + .8), (m - w / 3, h + .45)]
            k.face([(p[0], -D - .03, p[1]) for p in pts], [(p[0] / TW, p[1] / TH) for p in pts], lay, c)
            k.box(m - w / 7 - .05, m + w / 7 + .05, -D - .06, -D + .1, h + 1.08, h + 1.15, PIERRE)
        else: k.box(x - .03, x + w + .03, -D - .1, -D + .05, h, h + .22, PIERRE)
        k.box(m - .13, m + .13, -D - .05, -D - .03, h + .25, h + .6, (.25, .3, .32)); k.beam((m, -D - .35, h + .85), (m, -D, h + .85), .025, NOIR)
        k.box(m - .3, m - .02, -D - .02, -D, 0, .4, (.14, .26, .22)); k.box(x + w - .16, x + w - .02, .5, .8, h + .2, h + 1.05, (.55, .3, .22))
        k.box(x + .05, x + w - .05, D, D + 1, 0, 1, c, lay, TOIT)
        with k.anim(VERT, g.uniform(.2, .7), 0, (m, D + .5, 1)): k.top(x + .08, x + w - .08, D + .03, D + .97, 1.03, FEUILLE, (.95, 1.05, .7), 0); k.shrubs(x + .2, x + w - .2, D + .2, D + .8, 1.03, 3, .12)
        x += w
    return k


@modele("historique", "beffroi")
def beffroi(name):
    k = Kit(name, 63)
    k.box(-3.6, 2.4, -1.2, 1.2, 0, 2.4, (1.1, 1.05, .95), BRIQUE, TOIT); k.gable(-3.6, 2.4, -1.2, 1.2, 2.4, 1.9, BRIQUE, (1.1, 1.05, .95), TUILE, (.6, .66, .7), .08)
    for s in (-1, 1):
        a, b = sorted((s * 1.2, s * 2.1)); k.box(-3.3, 2.1, a, b, 0, 1.3, (1.1, 1.05, .95), BRIQUE, UNI, ZINC)
        for i in range(5): x = -3 + i * 1.2; a, b = sorted((s * 1.2, s * 2.3)); k.box(x - .1, x + .1, a, b, 0, 1.5, PIERRE); k.beam((x, s * 2.2, 1.4), (x, s * 1.2, 2.2), .07, PIERRE)
    k.cyl(-3.6, 0, 1.15, 0, 2.2, 10, (1.1, 1.05, .95), BRIQUE, tint=1); k.cyl(-3.6, 0, 1.25, 2.2, 3.3, 10, (.6, .66, .7), TUILE, .05, tint=1)
    x0, x1 = 2.4, 4.2
    k.box(x0, x1, -.9, .9, 0, 7, (1.1, 1.05, .95), BRIQUE, TOIT)
    for x in (x0, x1):
        for y in (-.9, .9): k.box(x - .13, x + .13, y - .13, y + .13, 0, 7.1, PIERRE)
    for z in (2.4, 4.6, 6.95): k.box(x0 - .1, x1 + .1, -1, 1, z, z + .13, PIERRE)
    m = (x0 + x1) / 2
    for q in range(4):
        with k.at(m, 0, 0, q * math.pi / 2):
            k.face([(math.cos(a) * .45, -.93, 6 + math.sin(a) * .45) for a in [i * math.pi / 8 for i in range(16)]], [(.55 + .02 * math.cos(i), .3 + .02 * math.sin(i)) for i in range(16)], SERRE, (2, 1.8, 1.2), 0)
            for a, l in ((.4, .36), (2, .26)): k.beam((0, -.95, 6), (math.cos(a) * l, -.95, 6 + math.sin(a) * l), .02, NOIR)
    for x in (x0 + .25, x1 - .25):
        for y in (-.65, .65): k.beam((x, y, 7.05), (x, y, 7.9), .07, PIERRE)
    k.box(x0 + .05, x1 - .05, -.85, .85, 7.9, 8.02, PIERRE)
    s = [(x0 + .1, -.8), (x1 - .1, -.8), (x1 - .1, .8), (x0 + .1, .8)]; c = [(m + (p[0] - m) * f, p[1] * f) for f in (.32,) for p in s]; e = [(m + (p[0] - m) * .02, p[1] * .02) for p in s]
    k.prism(s, 8.02, 8.8, UNI, CUIVRE, c, None, tint=.3); k.prism(c, 8.8, 11, UNI, CUIVRE, e, None, tint=.3)
    return k


@modele("historique", "marche")
def marche(name):
    k = Kit(name, 64)
    k.box(-3.6, 3.6, -2.4, 2.4, 0, 1.5, (1, .95, .9), BRIQUE, UNI, ZINC)
    k.gable(-3.7, 3.7, -2.4, 2.4, 1.5, .9, SERRE, (1, 1, 1), UNI, ZINC, .1)
    k.box(-3, 3, -.9, .9, 1.9, 2.75, (1.2, 1.2, 1.1), SERRE, UNI, ZINC); k.gable(-3.05, 3.05, -.95, .95, 2.75, .5, SERRE, (1, 1, 1), VERRE, (1.5, 1.6, 1.6), .08)
    for s in (-1, 1):
        for i in range(6):
            x = -2.6 + i * 1.05
            with k.anim(PETALE, i * .03, 0, (x, 0, 0)): k.quad(*([(x - .4, s * 2.1, 1.66), (x + .4, s * 2.1, 1.66), (x + .4, s * 1.2, 2), (x - .4, s * 1.2, 2)][::s]), VERRE, (1.5, 1.6, 1.6), .1)
            k.box(x - .3, x + .3, *sorted((s * 2.4, s * 2.95)), .62, .67, ((.8, .3, .2) if i % 2 else BLANC), bottom=True, tint=0)
            k.box(x - .28, x + .28, *sorted((s * 2.55, s * 2.85)), 0, .22, BOISC)
    return k


@modele("mixte", "tour_decalee")
def tour_decalee(name):
    """Cinq volumes pivotes, jardins dans les entre-deux."""
    k = Kit(name, 70); z = 0
    pied(k, 2.4, 2.4, .5, TERRE); z = .5
    for i, (h, w, d, a, ox, lay) in enumerate(((2.5, 2.7, 2.7, 0, 0, CERAM), (3, 2.4, 2.4, .12, .1, LOGGIA), (2, 2.55, 2.4, -.1, -.15, SERRE), (3, 2.7, 2.4, .1, .25, CERAM), (3, 2.4, 2.4, -.14, -.1, LOGGIA))):
        with k.at(ox, 0, 0, a):
            k.box(-w, w, -d, d, z, z + h, (1, 1, 1), lay, TOIT, bottom=True, tint=1 if lay != SERRE else .1)
            k.box(-w - .06, w + .06, -d - .06, d + .06, z + h - .08, z + h + .05, BETON if lay == LOGGIA else TERRE, top=TOIT, tcol=(1, 1, 1))
            k.shrubs(-w + .05, w - .05, -d + .05, -d + .4, z + h + .02, 9, .19); k.shrubs(-w + .05, w - .05, d - .4, d - .05, z + h + .02, 9, .19)
            k.shrubs(-w + .05, -w + .4, -d, d, z + h + .02, 6, .19); k.shrubs(w - .4, w - .05, -d, d, z + h + .02, 6, .19)
            if lay == CERAM:
                for q in range(8):
                    y = -d + .4 + q * .57
                    for x in (-w - .09, w + .09):
                        with k.anim(VOLET, k.rng.random(), 1, (x, y, 0)): k.box(x - .015, x + .015, y - .2, y + .2, z + .1, z + h - .12, (.78, .4, .27))
        z += h
        if i < 4: k.box(-1.6, 1.6, -1.6, 1.6, z, z + .5, (1, 1, 1), VERRE, TOIT); z += .5
    with k.at(rot=-.14): k.roof(-2, 2, -2, 2, z)
    k.beam((2.9, 0, 0), (2.9, 0, z - 4), .03, NOIR)
    with k.anim(ASCENSEUR, .2, z - 6): k.box(2.75, 3.1, -.25, .25, .6, 1.2, (1.9, 1.7, 1.2), VERRE, UNI, BLANC, 0, True)
    return k


@modele("mixte", "gradins")
def gradins(name):
    k = Kit(name, 71)
    k.box(-4.2, 4.2, -3, 3, 0, 1, (1.05, 1, .95), VERRE, TOIT); k.box(-4.35, 4.35, -3.15, 3.15, .95, 1.05, BLANC, top=TOIT, tcol=(1, 1, 1))
    for x0, x1, y0, y1, z0, z1, l in ((-4.2, 0, .3, 3, 1, 7, LOGGIA), (0, 4.2, .3, 3, 1, 5, LOGGIA), (-4.2, -1.8, -3, .3, 1, 4, CERAM), (2.4, 4.2, -3, .3, 1, 3, CERAM)):
        k.box(x0, x1, y0, y1, z0, z1, (1, 1, 1), l, TOIT); k.roof(x0, x1, y0, y1, z1, pcol=BETON if l == LOGGIA else TERRE)
    k.top(-1.7, 2.3, -2.9, .2, 1.07, FEUILLE, (.9, 1, .7), 0); k.top(-1.7, 2.3, -1.6, -1.2, 1.08, PLANCHE)
    for x, y, r in ((-.9, -.6, .45), (1.5, -2.2, .4), (.7, -.4, .5)): k.beam((x, y, 1), (x, y, 1.6), .04, (.3, .22, .16)); k.blob(x, y, 1.6 + r * .8, r, r)
    return k


@modele("mixte", "ferme")
def ferme(name):
    """Ferme verticale : rayonnages eclaires, citerne en toiture."""
    k = Kit(name, 72)
    pied(k, 2.9, 1.7, .5)
    k.box(-3, 3, -1.8, 1.8, .5, 5.5, (1, 1, 1), SERRE, TOIT, tint=.1)
    for x in (-3, -1, 1, 3):
        for y in (-1.8, 1.8): k.box(x - .06, x + .06, y - .1, y + .1, 0, 5.6, BLANC)
    for z in (.5, 2, 3.5, 5.5): k.box(-3.06, 3.06, -1.86, 1.86, z - .05, z + .05, BLANC, top=TOIT, tcol=(1, 1, 1))
    serre_dents(k, -2.9, .9, -1.7, 1.7, 5.55, .5, 4)
    k.cyl(2, 0, .75, 6.2, 7.2, 12, BOISC); k.cyl(2, 0, .82, 7.2, 7.6, 12, ZINC, r1=.05)
    for a in range(4): x, y = 2 + math.cos(a * 1.571 + .78) * .6, math.sin(a * 1.571 + .78) * .6; k.beam((x, y, 5.5), (x, y, 6.2), .04, NOIR)
    for i, x in enumerate((-3.25, 3.25)):
        k.beam((x, 0, 0), (x, 0, 5.8), .03, NOIR)
        with k.anim(ASCENSEUR, .4 * i, 4.4): k.box(x - .2, x + .2, -.5, .5, .2, .6, (.75, .9, .55), SERRE, UNI, BLANC, 0, True)
    return k


@modele("portuaire", "halle")
def halle(name):
    """Halle a sheds et rayonnages automatises en pignon."""
    k = Kit(name, 80); W, D, H = 4.8, 3.6, 2.0
    k.box(-W, W, -D, D, 0, H, (1.2, 1.2, 1.2), ACIER, TOIT)
    n = 8; dx = 2 * W / n
    for i in range(n):
        a = -W + i * dx; b = a + dx
        k.quad((b, D, H + .05), (b, -D, H + .05), (a, -D, H + .75), (a, D, H + .75), UNI, ZINC, 1)
        k.quad((a, D, H), (a, -D, H), (a, -D, H + .75), (a, D, H + .75), VERRE, (1.4, 1.5, 1.5), .3)
        for y, s in ((-D, 1), (D, -1)): k.face([(a, y, H), (b, y, H), (a, y, H + .75)][::s], [(0, .1), (.4, .1), (0, .4)], ACIER, (1.2, 1.2, 1.2))
        with k.anim(SOLEIL, k.rng.uniform(.3, .9), 0, (a + dx / 2, 0, H + .4)):
            k.quad((b - .12, D - .3, H + .16), (b - .12, -D + .3, H + .16), (a + .12, -D + .3, H + .7), (a + .12, D - .3, H + .7), SOLAIRE, (1, 1, 1), 0)
    for i in range(5): x = -3.9 + i * 1.95; k.box(x - .45, x + .45, -D - .03, -D, 0, .85, (.75, .72, .66)); k.box(x - .5, x + .5, -D - .45, -D, .9, .95, NOIR)
    cols = [(.6, .2, .13), (.16, .3, .42), (.75, .72, .66), (.7, .45, .14), (.22, .38, .32)]
    for i in range(7):
        y = -D + .35 + i * 1.05
        for x in (W + .15, W + 1.35): k.beam((x, y, 0), (x, y, 3), .04, ALU)
        for z in (.75, 1.5, 2.25, 3): k.beam((W + .15, y, z), (W + 1.35, y, z), .025, ALU)
        if i < 6:
            for z in (1.5, 3): k.beam((W + 1.35, y, z), (W + 1.35, y + 1.05, z), .025, ALU)
            for s in range(4):
                if k.rng.random() < .72: k.box(W + .25, W + 1.25, y + .22, y + .83, s * .75 + .05, s * .75 + .6, k.rng.choice(cols), tint=0)
            if i % 2: 
                with k.anim(ASCENSEUR, i * .17, 2.2): k.box(W + 1.4, W + 1.75, y + .2, y + .85, .1, .55, JAUNE, tint=0, bottom=True)
    return k


@modele("portuaire", "hangar")
def hangar(name):
    k = Kit(name, 81); W, D = 4.2, 2.4; n = 8
    k.box(-W, W, -D, D, 0, 1, (1.2, 1.2, 1.2), ACIER, UNI, ZINC)
    P = [(math.cos(math.pi * i / n) * -D, 1 + math.sin(math.pi * i / n) * 1.25) for i in range(n + 1)]
    for i in range(n):
        (ya, za), (yb, zb) = P[i], P[i + 1]
        k.quad((-W, ya, za), (W, ya, za), (W, yb, zb), (-W, yb, zb), UNI, ZINC if i not in (3, 4) else (1.1, 1.15, 1.1), 1)
        for j in range(6): x = -W + j * 2 * W / 5; k.beam((x, ya, za + .02), (x, yb, zb + .02), .035, GRIS)
    for x, s in ((-W, -1), (W, 1)): k.face([(x, p[0], p[1]) for p in (P if s < 0 else P[::-1])][::-1 if s < 0 else -1][::1 if s < 0 else 1], [(p[0] / TW, p[1] / TH) for p in P], ACIER, (1.2, 1.2, 1.2))
    k.box(W, W + .04, -1.2, 1.2, 0, 1.5, (.75, .45, .15)); k.box(-W - 1.2, -W, -1, 1.2, 0, .9, (1, 1, 1), MAISON, TOIT)
    k.roof(-W - 1.2, -W, -1, 1.2, .9, clutter=0)
    return k


@modele("portuaire", "cuves")
def cuves(name):
    k = Kit(name, 82)
    k.box(-2.7, 2.7, -2.2, 2.2, 0, .12, BETON, top=UNI, tcol=(.6, .58, .54))
    for x, y, r, h in ((-1.4, -.9, .85, 2.4), (.6, -.9, .85, 2.4), (-1.4, 1.1, .7, 1.8)):
        k.cyl(x, y, r, .12, h, 16, BLANC); k.dome(x, y, h, r, .3, 16, 2); k.cyl(x, y, r + .03, h - .12, h - .05, 16, ALU); k.cyl(x, y, r + .02, 1, 1.08, 16, (.3, .5, .55))
        k.beam((x + r + .08, y, 0), (x + r + .08, y, h + .1), .03, NOIR)
        k.beam((x, y - r, .35), (x, -2.05, .35), .05, ALU)
    k.beam((-2.4, -2.05, .35), (2.4, -2.05, .35), .06, ALU); k.beam((-2.4, -1.95, .55), (2.4, -1.95, .55), .04, (.8, .6, .2))
    for i in range(4): a = i * 1.571 + .4; k.beam((1.6 + math.cos(a) * .7, 1.1 + math.sin(a) * .7, 0), (1.6 + math.cos(a) * .6, 1.1 + math.sin(a) * .6, .9), .05, ALU)
    k.dome(1.6, 1.1, 1.05, .8, .8, 14, 4); 
    with k.at(1.6, 1.1, 1.05): 
        for j in range(3):
            a, b = math.pi / 2 * j / 3, math.pi / 2 * (j + 1) / 3
            k.cyl(0, 0, max(.01, .8 * math.cos(b)), -.8 * math.sin(b), -.8 * math.sin(a), 14, BLANC, r1=.8 * math.cos(a))
    return k


@modele("portuaire", "conteneurs")
def conteneurs(name):
    """Parc a conteneurs sous portique roulant."""
    k = Kit(name, 83); g = k.rng
    cols = [(.6, .2, .13), (.16, .3, .42), (.75, .72, .66), (.7, .45, .14), (.22, .38, .32), (.42, .16, .14)]
    k.top(-3.6, 3.6, -2.4, 2.4, .02, UNI, (.42, .41, .39))
    for i in range(5):
        for j in range(5):
            for z in range(g.choice((1, 2, 3, 3, 4))):
                x, y = -3.3 + i * 1.34, -1.75 + j * .72; k.box(x, x + 1.24, y, y + .6, .02 + z * .5, .5 + z * .5, tuple(c * g.uniform(.8, 1.2) for c in g.choice(cols)), tint=0)
                for q in range(3): k.box(x + .2 + q * .4, x + .24 + q * .4, y - .012, y, .05 + z * .5, .47 + z * .5, (.2, .2, .2), tint=0)
    with k.anim(CHARIOT, .3, 1.7):
        for x in (-1.9, 1.9):
            for y in (-2.25, 2.25): k.beam((x * .5, y, 0), (x * .35, y, 2.9), .08, BLANC)
        for x in (-.7, .7): k.box(x - .1, x + .1, -2.4, 2.4, 2.8, 3.05, BLANC, bottom=True)
        k.box(-.5, .5, -.4, .5, 3.05, 3.3, (.2, .4, .55)); k.beam((0, 0, 2.2), (0, 0, 2.9), .03, NOIR); k.box(-.6, .6, -.3, .3, 2.1, 2.2, JAUNE)
    return k


@modele("portuaire", "silos")
def silos(name):
    k = Kit(name, 84)
    for i in range(3):
        for j in range(2):
            x, y = -1.7 + i * 1.7, -.85 + j * 1.7; k.cyl(x, y, .82, 0, 4.2, 14, BETON, tint=.6); k.cyl(x, y, .84, 2, 2.06, 14, GRIS)
    k.box(-2.5, 2.5, -1.7, 1.7, 4.2, 4.45, BETON, top=TOIT, tcol=(1, 1, 1)); k.box(-2.3, 1.8, -.4, .4, 4.45, 5, (1.2, 1.2, 1.2), ACIER, UNI, ZINC)
    k.box(2.6, 3.5, -.7, .7, 0, 5.8, (1.2, 1.2, 1.2), ACIER, TOIT); k.beam((3.5, 0, 5.2), (5, 0, 0), .12, ROUILLE)
    return k


def maison_flottante(k, col, ph):
    with k.anim(FLOTTE, ph, 1):
        k.box(-1.35, 1.35, -1.1, 1.1, .12, .24, (1, 1, 1), PLANCHE, bottom=True, tint=.2)
        k.box(-1, .85, -.7, .7, .24, 1, col, BOIS, TOIT)
        n = 6; P = [(-.92 + 1.84 * i / n, 1 + math.sin(math.pi * (i / n) ** .8) * .5) for i in range(n + 1)]
        for i in range(n): (a, za), (b, zb) = P[i], P[i + 1]; k.quad((-1.15, a, za), (1.05, a, za), (1.05, b, zb), (-1.15, b, zb), TUILE, (1.1, 1.05, 1)); 
        for x, s in ((-1, 1), (.85, -1)): k.face([(x, p[0], p[1]) for p in P][::-s], [(p[0] / TW, p[1] / TH) for p in P], BOIS, col)
        k.cyl(-.6, .3, .05, 1.2, 1.75, 6, ALU)
        k.beam((.3, -.6, 1.2), (.3, -.75, 1.95), .025, BOISC); k.beam((.9, .5, 1.1), (.9, .5, 1.75), .025, BOISC)
        with k.anim(FLOTTE, ph, 1): k.quad((-.2, -.95, 1.75), (1.2, -.95, 1.75), (1.2, .2, 2.15), (-.2, .2, 2.15), SOLAIRE, (1, 1, 1), 0); k.quad((1.2, -.95, 1.74), (-.2, -.95, 1.74), (-.2, .2, 2.14), (1.2, .2, 2.14), UNI, GRIS, 0)
        k.shrubs(-1.2, 1.2, -1, -.9, .24, 4, .1)
    for x in (-1.45, 1.45):
        for y in (-1.15, 1.15): k.cyl(x, y, .07, -.8, 2.3, 7, ROUILLE)


def ponton(k, x0, y0, x1, y1):
    d = math.dist((x0, y0), (x1, y1)); a = math.atan2(y1 - y0, x1 - x0)
    with k.at(x0, y0, 0, a):
        k.box(0, d, -.16, .16, .2, .25, (1, 1, 1), PLANCHE, bottom=True, tint=.2)
        for i in range(int(d / .6) + 1):
            for y in (-.16, .16): k.beam((i * .6, y, -.5), (i * .6, y, .45), .025, BOISC)
        for y in (-.16, .16): k.beam((0, y, .42), (d, y, .42), .012, BOISC)


@modele("humide", "amphibie")
def amphibie(name):
    k = Kit(name, 90); maison_flottante(k, (1, 1, 1), .2); ponton(k, 1.35, -.6, 3.2, -1.2)
    with k.anim(FLOTTE, .7, 1): k.box(-1.9, -1.55, -.6, .5, .1, .22, (.7, .4, .18))
    return k


@modele("humide", "hameau")
def hameau(name):
    k = Kit(name, 91)
    for x, y, r, c in ((-3, 1, .3, (1, 1, 1)), (.4, 2, -.2, (.7, .68, .66)), (3.2, .6, .5, (1.1, 1, .85))):
        with k.at(x, y, 0, r): maison_flottante(k, c, (x + 4) / 9)
    ponton(k, -4.6, -1.2, 4.6, -1.2); ponton(k, -2.6, -1.2, -2.6, -.1); ponton(k, .4, -1.2, .4, .9); ponton(k, 3.4, -1.2, 3.4, -.4)
    return k


@modele("humide", "bassins")
def bassins(name):
    """Station aquacole : bassins ronds et serre sur pilotis."""
    k = Kit(name, 92)
    for x, y, r in ((-1.8, -1, 1.05), (.5, -1.3, .9), (-.9, 1.2, .95)):
        k.cyl(x, y, r, 0, .4, 16, BETON, top=UNI); k.cyl(x, y, r * .88, .4, .41, 16, (.12, .22, .22), tint=0); k.beam((x - r, y, .55), (x + r, y, .55), .03, ALU)
        k.cyl(x, y, .1, .4, .7, 6, JAUNE)
    k.box(.9, 3.3, .2, 2.2, .35, 1.2, (1, 1, 1), SERRE, tint=.1); k.gable(.9, 3.3, .2, 2.2, 1.2, .6, SERRE, (1, 1, 1), VERRE, (1.6, 1.7, 1.7), .05)
    for x in (1.1, 3.1):
        for y in (.4, 2): k.beam((x, y, -.4), (x, y, .4), .05, BOISC)
    ponton(k, -3, 0, 3.4, -.1)
    return k


# ------------------------------------------------------------ mobilier et engins
@modele("engins", "portique")
def portique(name):
    """Grue de quai ; la fleche porte vers -Y, chariot anime le long du bras."""
    k = Kit(name, 100); c = (.86, .88, .88)
    with k.at(rot=math.pi / 2):
        for y in (-1, 1):
            for x in (-1.1, 1.1): k.beam((x, y, 0), (x * .8, y, 4.6), .12, c); k.box(x - .2, x + .2, y - .3, y + .3, 0, .2, NOIR)
            k.beam((-1.1, y, 1.2), (1.1, y, 1.2), .08, c); k.beam((-1, y, 1.3), (.95, y, 4.4), .05, c)
        for x in (-.95, .95): k.beam((x, -1, 4.6), (x, 1, 4.6), .1, c)
        for y in (-.3, .3): k.box(-5.4, 2.8, y - .07, y + .07, 4.65, 4.9, c, bottom=True)
        for i in range(10): x = -5.3 + i * .88; k.beam((x, -.3, 4.88), (x + .4, .3, 4.88), .025, c)
        k.beam((.7, 0, 4.8), (.2, 0, 7), .1, c); k.beam((.2, 0, 7), (-5, 0, 4.9), .04, c); k.beam((.2, 0, 7), (-2.6, 0, 4.9), .04, c); k.beam((.2, 0, 7), (2.7, 0, 4.9), .05, c)
        k.box(1.3, 2.7, -.5, .5, 4.9, 5.5, (.2, .4, .55))
        with k.anim(CHARIOT, .1, -2.1):
            k.box(-3, -2.3, -.38, .38, 4.45, 4.65, JAUNE); k.beam((-2.65, .2, 2.6), (-2.65, .2, 4.5), .015, NOIR); k.beam((-2.65, -.2, 2.6), (-2.65, -.2, 4.5), .015, NOIR); k.box(-3.2, -2.1, -.3, .3, 2.1, 2.6, (.6, .2, .13), tint=0, bottom=True)
    return k


def coque(k, L, B, h, col, bow=.28):
    z0 = -.25
    b = [(-L, -B), (L * (1 - bow), -B), (L * (1 - bow * .4), -B * .62), (L, 0), (L * (1 - bow * .4), B * .62), (L * (1 - bow), B), (-L, B), (-L * 1.04, 0)]
    k.prism([(p[0] * .95, p[1] * .8) for p in b], z0, h, UNI, col, b, UNI, (.45, .3, .22), 0)
    n = len(b)
    for i in range(n): k.beam((*b[i], h + .03), (*b[(i + 1) % n], h + .03), .03, BLANC, 0)


@modele("engins", "barge")
def barge(name):
    k = Kit(name, 101); g = k.rng; cols = [(.6, .2, .13), (.16, .3, .42), (.75, .72, .66), (.7, .45, .14), (.22, .38, .32)]
    with k.anim(FLOTTE, .3, .6):
        coque(k, 3.6, .72, .28, (.1, .13, .17), .2)
        for i in range(4):
            for j in range(2):
                for z in range(g.choice((1, 1, 2))): x = -2 + i * 1.12; y = -.58 + j * .6; k.box(x, x + 1.04, y, y + .55, .28 + z * .42, .68 + z * .42, g.choice(cols), tint=0)
        k.box(-3.3, -2.3, -.5, .5, .28, .75, BLANC, tint=0); k.box(-3.1, -2.45, -.42, .42, .75, 1.15, (1.3, 1.2, 1), VERRE, UNI, BLANC, 0); k.beam((-3, 0, 1.15), (-3, 0, 1.7), .02, NOIR, 0)
    return k


@modele("engins", "navette")
def navette(name):
    k = Kit(name, 102)
    with k.anim(FLOTTE, .6, .8):
        coque(k, 1.5, .42, .14, BLANC, .35); k.box(-1.2, .7, -.33, .33, .14, .42, (1.6, 1.4, 1), VERRE, UNI, BLANC, 0); k.box(-1.25, .75, -.36, .36, .42, .46, BLANC, tint=0)
        k.quad((-1, -.3, .48), (.4, -.3, .48), (.4, .3, .48), (-1, .3, .48), SOLAIRE, (1, 1, 1), 0)
    return k


@modele("engins", "pont")
def pont(name):
    """Pont a arc, longueur 20 (mis a l'echelle de la traversee)."""
    k = Kit(name, 103); L = 10; w = 1.0
    k.box(-L, L, -w, w, .55, .72, BETON, top=UNI, tcol=(.3, .3, .3), bottom=True, tint=.1)
    for y in (-w, w):
        k.box(-L, L, y - .05, y + .05, .72, .82, BLANC); k.beam((-L, y, .95), (L, y, .95), .02, ALU)
        n = 14; P = [(-L * .82 + 1.64 * L * i / n, .6 + math.sin(math.pi * i / n) * 2.7) for i in range(n + 1)]
        for i in range(n):
            k.beam((P[i][0], y, P[i][1]), (P[i + 1][0], y, P[i + 1][1]), .09, BLANC)
            if i: k.beam((P[i][0], y, .7), (P[i][0], y, P[i][1]), .018, ALU)
    for i in range(4, 11, 2): k.beam((P[i][0], -w, P[i][1]), (P[i][0], w, P[i][1]), .04, BLANC)
    for x in (-L * .84, L * .84): k.box(x - .3, x + .3, -w - .2, w + .2, -1, .56, PIERRE)
    for x in (-L, L): k.box(x - .5, x + .5, -w - .1, w + .1, -.2, .7, PIERRE, top=UNI, tcol=(.3, .3, .3))
    k.box(-L, L, -.02, .02, .72, .725, (.9, .88, .8), tint=0)
    return k


@modele("engins", "vanne")
def vanne(name):
    """Travee de barrage anti-maree : le tablier d'acier monte avec la mer."""
    k = Kit(name, 104)
    for y in (-1.5, 1.5):
        k.box(-.55, .55, y - .28, y + .28, -1, 2.6, BETON, tint=.1); k.box(-.65, .65, y - .33, y + .33, 2.6, 3.1, (1, 1, 1), VERRE, UNI, ZINC, .1)
    k.box(-.4, .4, -1.8, 1.8, 2.15, 2.3, BETON, top=PLANCHE, bottom=True, tint=.1); k.railing(-.4, .4, -1.25, 1.25, 2.3, .16)
    with k.anim(VANNE, 0, 1.3):
        k.box(-.12, .12, -1.22, 1.22, -1.35, .3, (.32, .5, .52), tint=0)
        for i in range(5): k.box(-.17, -.12, -1.15 + i * .56, -1.05 + i * .56, -1.35, .3, (.22, .36, .38), tint=0)
    return k


def arbre(name, seed, masses, tronc, cell, n, s, sides=5):
    """Tronc, charpentieres et touffes reparties sur l'enveloppe du houppier."""
    k = Kit(name, seed); g = k.rng
    top = max(z + h for _, _, z, _, h in masses); low = min(z - h for _, _, z, _, h in masses)
    ecorce = (.42, .36, .30)
    with k.anim(VENT, .3, 1):
        k.cyl(0, 0, tronc[0], 0, tronc[1], sides, ecorce, r1=tronc[0] * .55, tint=0)
        for x, y, z, r, h in masses:
            k.beam((0, 0, tronc[1] * .8), (x * .8, y * .8, z), tronc[0] * .3, ecorce, 0)
        vol = sum(r * r for _, _, _, r, _ in masses)
        for x, y, z, r, h in masses:
            q = max(6, round(n * r * r / vol))
            for i in range(q):
                a = 1 - 2 * (i + .5) / q; b = i * 2.399963 + g.uniform(-.35, .35); c = math.sqrt(max(0, 1 - a * a))
                d = Vector((math.cos(b) * c, math.sin(b) * c, a)); f = g.uniform(.62, 1.0)
                p = (x + d.x * r * f, y + d.y * r * f, z + d.z * h * f)
                out = Vector((d.x / r, d.y / r, d.z / h)).normalized()
                face = out + Vector((g.uniform(-.7, .7), g.uniform(-.7, .7), g.uniform(-.2, .8)))
                haut = (p[2] - low) / (top - low)
                k.leaf(p, face, s * g.uniform(.8, 1.2), cell, (.50 + .42 * haut) * (.55 + .45 * f) * g.uniform(.9, 1.1), g.uniform(0, 6.28), out * .8 + Vector((0, 0, .45)))
    return k


ROND = ((0, 0, 1.12, .5, .46), (.3, .15, .92, .34, .3), (-.28, -.14, .98, .36, .32), (.02, -.3, .86, .28, .25))
HAUT = ((0, 0, .8, .26, .42), (.04, .03, 1.3, .27, .5), (-.02, 0, 1.85, .19, .42))
LARGE = ((0, 0, 1.05, .52, .4), (.46, 0, .84, .4, .3), (-.42, .24, .88, .42, .3), (.05, -.44, .86, .4, .28), (.1, .42, .95, .36, .28))
LOIN = ((0, 0, .98, .6, .52),)


@modele("engins", "arbre_rond")
def a1(name): return arbre(name, 110, ROND, (.034, .85), 1, 74, .20)


@modele("engins", "arbre_haut")
def a2(name): return arbre(name, 111, HAUT, (.045, .9), 2, 62, .155)


@modele("engins", "arbre_large")
def a3(name): return arbre(name, 112, LARGE, (.075, .75), 0, 88, .205)


@modele("engins", "arbre_loin")
def a4(name): return arbre(name, 118, LOIN, (.06, .6), 3, 16, .4, 3)


@modele("engins", "arbre_rond_p")
def a5(name): return arbre(name, 110, ROND, (.055, .85), 1, 210, .125, 9)


@modele("engins", "arbre_haut_p")
def a6(name): return arbre(name, 111, HAUT, (.045, .9), 2, 190, .10, 9)


@modele("engins", "arbre_large_p")
def a7(name): return arbre(name, 112, LARGE, (.075, .75), 0, 260, .13, 9)


@modele("engins", "roseaux")
def roseaux(name):
    k = Kit(name, 113); g = k.rng
    with k.anim(VENT, .6, 1.2):
        for i in range(56):
            x, y = g.gauss(0, .42), g.gauss(0, .42); a = g.uniform(0, 3.14); h = g.uniform(.12, .26); w = .013; dx, dy = math.cos(a) * w, math.sin(a) * w; lx, ly = g.uniform(-.1, .1), g.uniform(-.1, .1)
            c = g.uniform(.8, 1.3); k.face([(x - dx, y - dy, 0), (x + dx, y + dy, 0), (x + lx, y + ly, h)], [(0, 0), (.04, 0), (.02, .2)], UNI, (.42 * c, .4 * c, .2 * c), 0)
            k.face([(x + dx, y + dy, 0), (x - dx, y - dy, 0), (x + lx, y + ly, h)], [(0, 0), (.04, 0), (.02, .2)], UNI, (.42 * c, .4 * c, .2 * c), 0)
    return k


@modele("engins", "lampadaire")
def lampadaire(name):
    k = Kit(name, 114); k.beam((0, 0, 0), (0, 0, 1), .02, NOIR, 0); k.beam((0, 0, 1), (.3, 0, 1.05), .016, NOIR, 0); k.box(.18, .36, -.035, .035, 1.03, 1.06, (2, 1.8, 1.3), SERRE, tint=0, bottom=True)
    return k


@modele("engins", "tram")
def tram(name):
    k = Kit(name, 115)
    for i in range(3):
        x = -2.05 + i * 1.4; k.box(x, x + 1.32, -.26, .26, .1, .3, BLANC, tint=0); k.box(x, x + 1.32, -.25, .25, .3, .56, (2, 1.8, 1.4), VERRE, UNI, BLANC, 0); k.box(x + .1, x + 1.2, -.2, .2, .56, .64, (.6, .62, .62), tint=0)
    return k


# Zones recolorees par instance dans le shader : la valeur passe par la teinte du sommet.
TEINTE_A, TEINTE_B, PEAU, VITRE = 1.0, .7, .4, .2


@modele("engins", "voiture")
def voiture(name):
    """Caisse lofee sur huit couples : x, demi-largeur, bas, ceinture, demi-pavillon, haut."""
    k = Kit(name, 119)
    S = ((-.24, .084, .045, .085, .078, .088), (-.222, .098, .03, .092, .084, .102), (-.165, .1, .028, .095, .072, .136), (-.11, .1, .028, .095, .07, .147),
         (.02, .1, .028, .095, .07, .146), (.115, .1, .028, .09, .082, .1), (.212, .096, .03, .078, .08, .086), (.24, .08, .045, .062, .066, .068))
    ring = lambda s: [(s[0], -s[1], s[2]), (s[0], -s[1], s[3]), (s[0], -s[4], s[5]), (s[0], s[4], s[5]), (s[0], s[1], s[3]), (s[0], s[1], s[2])]
    uv = [(0, 0), (.05, 0), (.05, .05), (0, .05)]; W = (1, 1, 1)
    for i in range(len(S) - 1):
        A, B = ring(S[i]), ring(S[i + 1])
        for j in range(5):
            vit = (j in (1, 3) and 2 <= i <= 4) or (j == 2 and i in (1, 4))
            k.face([A[j + 1], A[j], B[j], B[j + 1]], uv, UNI, W, VITRE if vit else TEINTE_A)
    for s, d in ((S[0], 1), (S[-1], -1)):
        r = ring(s); k.face(r if d > 0 else r[::-1], [(0, 0)] * 6, UNI, W, TEINTE_A)
    for x in (-.15, .15):
        for d in (-1, 1):
            w = [(x + math.cos(t * math.pi / 5) * .034, d * .101, .034 + math.sin(t * math.pi / 5) * .034) for t in range(10)]
            k.face(w if d < 0 else w[::-1], [(0, 0)] * 10, UNI, (.12, .12, .13), 0)
            h = [(q[0] * .55 + x * .45, d * .1025, q[2] * .55 + .034 * .45) for q in w]
            k.face(h if d < 0 else h[::-1], [(0, 0)] * 10, UNI, (.62, .63, .65), 0)
    for y in (-.066, .066):
        k.box(.232, .242, y - .02, y + .02, .06, .074, (1.2, 1.15, 1), SERRE, tint=0); k.box(-.244, -.236, y - .02, y + .02, .07, .084, (1.2, .1, .06), SERRE, tint=0)
    return k


@modele("engins", "passant")
def passant(name):
    """Marcheur de 1,75 m tourne vers +X ; bras et jambes balancent autour de la hanche et de l'epaule."""
    k = Kit(name, 120); W = (1, 1, 1)
    def tube(x, y, z0, z1, r0, r1, t, n=6, sy=1):
        c = lambda r: [(x + math.cos(2 * math.pi * i / n) * r, y + math.sin(2 * math.pi * i / n) * r * sy) for i in range(n)]
        k.prism(c(r0), z0, z1, UNI, W, c(r1), UNI, W, t)
    for y, ph in ((-.0095, 0), (.0095, .5)):
        with k.anim(MARCHE, ph, .5, (0, y, .088)):
            tube(0, y, .006, .09, .0068, .0098, TEINTE_B); k.box(-.007, .016, y - .006, y + .006, 0, .008, (.15, .14, .14), tint=0)
        with k.anim(MARCHE, 1 - ph if ph else .5, .38, (0, y * 2.7, .142)):
            tube(0, y * 2.7, .082, .144, .0048, .0066, TEINTE_A, 5)
    tube(0, 0, .082, .118, .0135, .0135, TEINTE_A, 8, 1.35); tube(0, 0, .118, .148, .0135, .0115, TEINTE_A, 8, 1.6)
    tube(0, 0, .148, .156, .005, .005, PEAU); k.dome(0, 0, .166, .0098, .0115, 8, 3, W, UNI, PEAU); k.dome(-.001, 0, .168, .0108, .012, 8, 3, (.24, .17, .12), UNI, 0)
    tube(0, 0, .155, .166, .0065, .0098, PEAU, 8)
    return k


@modele("engins", "eolienne")
def eolienne(name):
    k = Kit(name, 117); k.cyl(0, 0, .75, -1.5, .5, 12, JAUNE, tint=0); k.cyl(0, 0, .34, .5, 15, 12, BLANC, r1=.18, tint=0); k.box(-.3, .3, -.5, .9, 14.85, 15.45, BLANC, tint=0)
    with k.anim(ROTOR, 0, 1, (0, -.7, 15.15)):
        k.cyl(0, -.7, .01, 15.1, 15.2, 6, BLANC, tint=0)
        for b in range(3):
            a = b * 2 * math.pi / 3; c, s = math.cos(a), math.sin(a); prev = None
            for i in range(7):
                t = i / 6; r = t * 7.6; w = (.2 + .28 * math.sin(math.pi * min(1, t * 1.7 + .12))) * (1 - t * .75); tw = .6 * (1 - t)
                L = [(r, -w * .35, -math.sin(tw) * w * .4), (r, w * .65, math.sin(tw) * w * .6)]
                P = [(u * c - v * s, -.72 + d, 15.15 + u * s + v * c) for u, v, d in L]
                if prev: k.face([prev[0], P[0], P[1], prev[1]], [(0, 0)] * 4, UNI, BLANC, 0); k.face([prev[1], P[1], P[0], prev[0]], [(0, 0)] * 4, UNI, BLANC, 0)
                prev = P
    return k


@modele("engins", "grue")
@modele("engins", "grue_seule", carcasse=False)
def grue(name, carcasse=True):
    k = Kit(name, 118); H = 11
    for x in (-.22, .22):
        for y in (-.22, .22): k.beam((x, y, 0), (x, y, H), .035, JAUNE, 0)
    for i in range(22): z = i * .5; s = 1 if i % 2 else -1; k.beam((-.22 * s, -.22, z), (.22 * s, -.22, z + .5), .02, JAUNE, 0); k.beam((-.22, .22 * s, z), (-.22, -.22 * s, z + .5), .02, JAUNE, 0)
    for y in (-.16, .16): k.beam((-2.4, y, H), (6.5, y, H), .035, JAUNE, 0)
    k.beam((0, 0, H + .5), (6.5, 0, H + .3), .03, JAUNE, 0)
    for i in range(14): x = i * .46; k.beam((x, -.16, H), (x + .23, 0, H + .5), .018, JAUNE, 0); k.beam((x + .23, 0, H + .5), (x + .46, .16, H), .018, JAUNE, 0)
    k.beam((0, 0, H), (0, 0, H + 1.6), .06, JAUNE, 0); k.beam((0, 0, H + 1.6), (5, 0, H + .4), .015, NOIR, 0); k.beam((0, 0, H + 1.6), (-2.3, 0, H), .015, NOIR, 0)
    k.box(-2.5, -1.6, -.25, .25, H - .6, H + .1, BETON, tint=0); k.box(.25, .6, -.2, .2, H - .5, H, (1.6, 1.5, 1.3), VERRE, tint=0)
    with k.anim(CHARIOT, .5, 1.8): k.box(3, 3.3, -.15, .15, H - .12, H, NOIR, tint=0); k.beam((3.15, 0, H - 4), (3.15, 0, H), .012, NOIR, 0); k.box(2.8, 3.5, -.2, .2, H - 4.2, H - 4, BOISC, tint=0)
    if not carcasse: return k
    # carcasse en cours
    for z in range(4): k.box(1.2, 3.9, 1, 3.2, z * .5, z * .5 + .06, BETON, tint=0, bottom=True)
    for x in (1.3, 2.5, 3.8):
        for y in (1.1, 3.1): k.box(x - .05, x + .05, y - .05, y + .05, 0, 2.1, BETON, tint=0)
    return k


@modele("engins", "fond_rang")
def f1(name):
    k = Kit(name, 120)
    for i in range(4): x = -4.8 + i * 2.4; h = (1.5, 2, 1.5, 2.5)[i]; c = [(1, 1, 1), (.8, .75, .7), (1.1, 1.05, 1), (.9, .85, .8)][i]; k.box(x, x + 2.4, -1.2, 1.2, 0, h, c, MAISON, TOIT); k.gable(x, x + 2.4, -1.2, 1.2, h, .7, MAISON, c, TUILE, (.8 + i * .07,) * 3, .05)
    return k


@modele("engins", "fond_ilot")
def f2(name):
    k = Kit(name, 121)
    k.box(-3.6, 3.6, -3, -1.2, 0, 3, (1, 1, 1), BRIQUE, TOIT); k.box(-3.6, 3.6, 1.2, 3, 0, 2.5, (.9, .85, .8), MAISON, TOIT); k.box(-3.6, -1.8, -1.2, 1.2, 0, 2.5, (1.05, 1, .95), LOGGIA, TOIT); k.box(1.8, 3.6, -1.2, 1.2, 0, 3.5, (1, 1, 1), BOIS, TOIT)
    k.top(-1.8, 1.8, -1.2, 1.2, .03, FEUILLE, (.9, 1, .7), 0); k.blob(0, 0, .7, .7, .6, n=6, m=3)
    k.box(-2, -1, -2.4, -1.7, 3, 3.4, ALU); k.box(1.4, 2, 1.8, 2.4, 2.5, 2.9, ALU)
    return k


@modele("engins", "fond_tour")
def f3(name):
    k = Kit(name, 122); k.box(-1.5, 1.5, -1.5, 1.5, 0, 8, (1, 1, 1), LOGGIA, TOIT); k.box(-.7, .7, -.6, .6, 8, 8.5, GRIS); k.box(-3.3, -1.5, -1.2, 1.2, 0, 2.5, (1, 1, 1), CERAM, TOIT)
    return k


if __name__ == "__main__":
    out, fam = sys.argv[sys.argv.index("--") + 1:][:2]
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kits = [fn(*a, **kw) for fn, a, kw in K[fam]]
    export(kits, os.path.join(out, fam))
