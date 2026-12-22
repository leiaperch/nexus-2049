"""Rassemble les tuiles et les modeles pour le site : python emballer.py <scratch> <public/ville>.

ville.dat : gzip de [u32 taille d'entete][entete JSON][tampons], lu par src/ville/kit.ts.
*.webp : bandes de 14 couches (couleur 1024 px, relief 512, vitres 256), lignes inversees (la premiere ligne est v = 0).
"""
import gzip, json, os, struct, sys, glob
from PIL import Image

src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
for kind, q, t in (("alb", 80, 1024), ("nr", 88, 512), ("win", 80, 256)):
    files = sorted(glob.glob(f"{src}/tiles/[0-9][0-9]-*-{kind}.png"))
    assert len(files) == 14, files
    strip = Image.new("RGB", (t, t * 14))
    for i, f in enumerate(files):
        strip.paste(Image.open(f).convert("RGB").resize((t, t), Image.LANCZOS).transpose(Image.FLIP_TOP_BOTTOM), (0, i * t))
    strip.save(f"{out}/{kind}.webp", quality=q, method=6)
man, blob = [], bytearray()
for f in ("affaires", "residentiel", "portuaire", "historique", "mixte", "humide", "engins"):
    base = len(blob); blob += open(f"{src}/kit/{f}.bin", "rb").read()
    for m in json.load(open(f"{src}/kit/{f}.json")):
        m["vOff"] += base; m["iOff"] += base; m["famille"] = f; man.append(m)
h = json.dumps(man, separators=(",", ":")).encode(); h += b" " * (-len(h) % 4)
open(f"{out}/ville.dat", "wb").write(gzip.compress(struct.pack("<I", len(h)) + h + bytes(blob), 9))
for f in sorted(os.listdir(out)): print(f, os.path.getsize(f"{out}/{f}") // 1024, "Ko")
