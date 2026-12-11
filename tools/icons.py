# Génère les icônes de la PWA (lune rouge sur ciel de nuit). Usage : python3 tools/icons.py
from PIL import Image, ImageChops, ImageDraw, ImageFilter
import os
out = os.path.join(os.path.dirname(__file__), '..', 'client', 'public', 'icons'); os.makedirs(out, exist_ok=True)
def icon(size, pad):
    S = size * 4; im = Image.new('RGB', (S, S), (11, 18, 38)); d = ImageDraw.Draw(im)
    for i in range(S):                                     # dégradé du ciel
        t = i / S; d.line([(0, i), (S, i)], fill=(int(11 + 30 * t), int(18 + 8 * t), int(38 + 22 * t)))
    r = S * (0.30 - pad); cx, cy = S * 0.5, S * 0.44
    glow = Image.new('RGB', (S, S), (0, 0, 0)); gd = ImageDraw.Draw(glow); gd.ellipse([cx - r * 1.35, cy - r * 1.35, cx + r * 1.35, cy + r * 1.35], fill=(120, 20, 24))
    blur = glow.filter(ImageFilter.GaussianBlur(S * 0.05)); im = ImageChops.add(im, blur)        # halo rouge autour de la lune
    d = ImageDraw.Draw(im)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(214, 48, 49))
    for (ox, oy, rr) in [(-0.35, -0.25, 0.2), (0.3, 0.1, 0.27), (-0.1, 0.45, 0.15), (0.38, -0.42, 0.11)]:
        d.ellipse([cx + ox * r - rr * r, cy + oy * r - rr * r, cx + ox * r + rr * r, cy + oy * r + rr * r], fill=(178, 34, 40))
    base = S * (0.86 - pad * 0.6)                           # collines et sapins
    d.polygon([(0, S), (0, base), (S * 0.3, base - S * 0.07), (S * 0.62, base + S * 0.02), (S, base - S * 0.05), (S, S)], fill=(6, 10, 22))
    for x, h in [(0.2, 0.2), (0.3, 0.14), (0.74, 0.22), (0.84, 0.15)]:
        px = S * x; top = base - S * h - S * 0.03
        d.polygon([(px, top), (px - S * 0.055, base), (px + S * 0.055, base)], fill=(6, 10, 22))
    return im.resize((size, size), Image.LANCZOS)
icon(192, 0).save(os.path.join(out, 'icon-192.png')); icon(512, 0).save(os.path.join(out, 'icon-512.png')); icon(512, 0.06).save(os.path.join(out, 'icon-maskable-512.png'))
open(os.path.join(out, 'icon.svg'), 'w').write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0b1226"/><circle cx="50" cy="44" r="30" fill="#d63031"/><circle cx="40" cy="36" r="6" fill="#b22228"/><circle cx="59" cy="47" r="8" fill="#b22228"/><path d="M0 100V86l30-7 32 9 38-7v19z" fill="#060a16"/><path d="M20 86l-5.500 0 5.500-23 5.500 23zM74 88l-5.500 0 5.500-25 5.500 25z" fill="#060a16"/></svg>')
print('icônes écrites dans', out)
