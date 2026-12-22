"""Prepare les matieres photo de la ville (python tools/matieres.py <refs> <sortie>).

sols.webp     : six sols raccordables empiles (couleur), 512 px chacun
sols-h.webp   : leur relief, deduit de la clarte
matieres.webp : murs, toits et structures (ordre de MATIERES), meme format que les sols
matieres-h.webp : leur relief
photos/       : chaque matiere en PNG, lue par tools/blender/facades.py
feuilles.webp : quatre touffes de feuillage detourees, grille 2 x 2 de 512 px
"""
import os
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd

REFS, OUT = sys.argv[1:3]
S = 512


def tile(img, m):
    """Fond les bords opposes l'un dans l'autre sur `m` pixels."""
    for ax in (0, 1):
        img = np.moveaxis(img, ax, 0)
        n = img.shape[0] - m
        k = np.linspace(0, 1, m).reshape(-1, 1, 1)
        out = img[:n].copy()
        out[:m] = img[:m] * k + img[n:] * (1 - k)
        img = np.moveaxis(out, 0, ax)
    return img


def fit(img, m, lo=.72):
    """Coupe l'image la ou son bord retombe le mieux sur son debut : les joints restent alignes."""
    for ax in (0, 1):
        img = np.moveaxis(img, ax, 0)
        g = img.mean(2)[:, ::4]
        n = min(range(int(len(g) * lo), len(g) - m), key=lambda k: ((g[:m] - g[k:k + m]) ** 2).mean())
        img = np.moveaxis(img[:n + m], 0, ax)
    return img


def finish(c, amp, blur=60):
    """Aplat des basses frequences, mise a 512 px, relief tire de la clarte."""
    c = np.asarray(Image.fromarray((c * 255).astype("uint8")).resize((S, S), Image.LANCZOS)).astype(float) / 255
    low = nd.gaussian_filter(c[::4, ::4], (blur / 6, blur / 6, 0), mode="wrap").repeat(4, 0).repeat(4, 1)
    low = nd.uniform_filter(low, (9, 9, 0), mode="wrap")
    c = np.clip(c / low * low.mean((0, 1)), 0, 1)
    lum = c.mean(2)
    h = nd.gaussian_filter(lum, .8, mode="wrap") - nd.gaussian_filter(lum, 24, mode="wrap")
    return c, np.clip(.5 + h * amp * 1.6, 0, 1)


def stack(parts, name):
    Image.fromarray((np.concatenate(parts) * 255).astype("uint8")).save(f"{OUT}/{name}.webp", quality=82, method=6)


sheet = np.asarray(Image.open(f"{REFS}/matieres-sols.png").convert("RGB")).astype(float) / 255
cw, ch = sheet.shape[1] // 3, sheet.shape[0] // 2
cols, reliefs = [], []
# ordre : asphalte, paves, dalles, herbe, terre, bois ; marge de fondu, contraste du relief
for i, (m, amp) in enumerate(((90, .7), (26, 1.3), (6, 1.0), (110, 1.0), (90, 1.0), (10, 1.0))):
    x, y = (i % 3) * cw, (i // 3) * ch
    c = sheet[y + 8:y + ch - 8, x + 8:x + cw - 8]
    c = tile(c, m)
    c, h = finish(c, amp)
    cols.append(c)
    reliefs.append(h)
stack(cols, "sols")
stack(reliefs, "sols-h")

# nom : planche, colonnes, case, bord a retirer, fondu, contraste du relief, portee de l'aplat
MATIERES = {
    "brique": ("murs", 3, 0, 8, 24, 1.3, 60), "brique-claire": ("murs", 3, 1, 8, 24, 1.3, 60),
    "beton": ("murs", 3, 2, 8, 60, 1.0, 130), "enduit": ("murs", 3, 3, 8, 110, .8, 110),
    "bardage": ("murs", 3, 4, 8, 14, 1.2, 90), "zinc": ("murs", 3, 5, 8, 20, 1.0, 70),
    "tuile": ("pieces", 3, 0, 8, 22, 1.4, 60), "ardoise": ("pieces", 3, 1, 8, 18, 1.4, 60),
    "tole": ("pieces", 3, 2, 4, 4, 1.0, 200), "granit": ("pieces", 3, 3, 8, 16, 1.4, 90),
    "acier": ("pieces", 3, 2, 110, 90, 1.0, 90), "ceramique": ("pieces", 3, 5, 8, 6, 1.0, 90),
    "bitume": ("toits", 2, 0, 24, 40, .8, 160), "gravier": ("toits", 2, 1, 12, 60, 1.2, 160),
    "sedum": ("toits", 2, 2, 12, 110, 1.3, 90), "dalles": ("toits", 2, 3, 12, 20, 1.0, 160),
}
SITE = ("beton", "tole", "bitume", "gravier", "sedum", "dalles", "ardoise", "tuile", "granit", "enduit", "zinc")
os.makedirs(f"{REFS}/photos", exist_ok=True)
done = {}
for name, (src, n, k, trim, m, amp, blur) in MATIERES.items():
    sh = np.asarray(Image.open(f"{REFS}/matieres-{src}.png").convert("RGB")).astype(float) / 255
    w, h = sh.shape[1] // n, sh.shape[0] // 2
    x, y = (k % n) * w, (k // n) * h
    c = sh[y + trim:y + h - trim, x + trim:x + w - trim]
    done[name] = finish(tile(c if name in ("tole", "sedum", "enduit") else fit(c, m), m), amp, blur)
    Image.fromarray((done[name][0] * 255).astype("uint8")).save(f"{REFS}/photos/{name}.png")
stack([done[n][0] for n in SITE], "matieres")
stack([done[n][1] for n in SITE], "matieres-h")

# Detourage du magenta : alpha par exces de rouge et bleu sur le vert.
leaf = np.asarray(Image.open(f"{REFS}/matieres-feuilles.png").convert("RGB")).astype(float) / 255
key = np.minimum(leaf[..., 0], leaf[..., 2]) - leaf[..., 1]
a = np.clip(1 - (key - .02) / .25, 0, 1)
rgb = leaf.copy()
lim = np.maximum(leaf[..., 1] * .92, .04)
rgb[..., 0] = np.minimum(rgb[..., 0], lim * 1.02)
rgb[..., 2] = np.minimum(rgb[..., 2], lim * .7)
twigs = Image.fromarray((np.dstack([rgb, a]) * 255).astype("uint8"), "RGBA")
rng = np.random.default_rng(5)
atlas = Image.new("RGBA", (S * 2, S * 2))
for q in range(4):
    x, y = (q % 2) * 1024, (q // 2) * 1024
    t = twigs.crop((x + 60, y + 60, x + 964, y + 964))
    t = t.crop(t.getbbox())
    cell = Image.new("RGBA", (S, S))
    n = 11
    for k in range(n):
        z = k / (n - 1)
        s = int(S * rng.uniform(.42, .56))
        r = t.resize((s, int(s * t.height / t.width)), Image.LANCZOS)
        ang = 360 * k * .381966 + rng.uniform(-20, 20)
        r = r.rotate(ang, expand=True, resample=Image.BICUBIC)
        arr = np.asarray(r).astype(float)
        arr[..., :3] *= .5 + .55 * z
        r = Image.fromarray(np.clip(arr, 0, 255).astype("uint8"), "RGBA")
        d = (S * .27) * np.sqrt(1 - z * .85)
        px = S / 2 + np.cos(k * 2.4) * d - r.width / 2
        py = S / 2 + np.sin(k * 2.4) * d - r.height / 2
        layer = Image.new("RGBA", (S, S))
        layer.paste(r, (int(px), int(py)))
        cell = Image.alpha_composite(cell, layer)
    atlas.paste(cell, ((q % 2) * S, (q // 2) * S))
arr = np.asarray(atlas).astype(float)
al = arr[..., 3] / 255
# Couleur etalee sous le detourage, contre les liseres dans les mipmaps.
idx = nd.distance_transform_edt(al < .6, return_distances=False, return_indices=True)
arr[..., :3] = arr[..., :3][tuple(idx)]
yy, xx = np.mgrid[0:S * 2, 0:S * 2] % S
edge = np.minimum(np.minimum(xx, S - 1 - xx), np.minimum(yy, S - 1 - yy))
arr[..., 3] *= np.clip((edge - 3) / 6, 0, 1)
Image.fromarray(arr.astype("uint8"), "RGBA").save(f"{OUT}/feuilles.webp", quality=86, method=6, exact=True)
bg = Image.new("RGBA", atlas.size, (150, 170, 190, 255))
Image.alpha_composite(bg, Image.fromarray(arr.astype("uint8"), "RGBA")).convert("RGB").save(sys.argv[3]) if len(sys.argv) > 3 else None
