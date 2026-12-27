"""Folds, collars and faces: the avatars' own normal maps, laid out like their colour sheets (body left, head right, cloth below). Out: public/art/people/<name>_n.webp"""
import json, numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageFilter
from region import RAW
D, OUT, T = RAW / "people", RAW.parent.parent / "public/art/people", 1024
BASE = dict(shirt="Male_Adult_08", veshti="Male_Adult_08", lungi="Male_Adult_14", office="Male_Adult_14", youth="Male_Adult_11", jubba="Male_Adult_15", tee="Male_Adult_09", kurti="Female_Adult_11", saree="Sports_Female_02", chudidar="Female_Adult_06", abaya="Female_Adult_10")
yy, xx = np.mgrid[0:T, 0:T] / T
fold = np.sin(xx * 95 + 2.5 * np.sin(yy * 7)) * (.25 + .5 * yy); gx = np.gradient(fold, axis=1) * 26 # a wrapped cloth hangs in upright folds
cloth = Image.fromarray(np.dstack([np.clip(128 + gx * 60, 0, 255), np.full((T, T), 128), np.full((T, T), 255)]).astype("u1"))
def comb(c2, s2, m):
    """Draws single hairs: random dots smeared along the way the hair runs, then spread evenly from 0 to 255."""
    a = np.arctan2(s2, c2) / 2; dx, dy = np.cos(a), np.sin(a); rnd = np.random.default_rng(3).random((T, T)); out = rnd.copy()
    for way in (1, -1):
        y, x = np.mgrid[0:T, 0:T].astype(float); px, py = way * dx, way * dy
        for _ in range(26):
            x += px; y += py; i, j = np.clip(y, 0, T - 1).astype(int), np.clip(x, 0, T - 1).astype(int); out += rnd[i, j]; qx, qy = dx[i, j], dy[i, j]; f = np.sign(qx * px + qy * py + 1e-9); px, py = qx * f, qy * f
    r = np.zeros((T, T)); v = out[m]; r[m] = np.argsort(np.argsort(v)) / max(len(v) - 1, 1) * 255; return r
for n, b in BASE.items():
    W = Image.new("RGB", (T * 2, T * 2), (128, 128, 255))
    for k, part in enumerate(("body", "head")): f = next((D / b).glob(f"*_{part}_normal.tga"), None); f and W.paste(Image.open(f).convert("RGB").resize((T, T), Image.LANCZOS), (k * T, 0))
    if n in ("veshti", "lungi"): W.paste(cloth, (T, T))
    A = np.asarray(W).copy(); mask = np.asarray(Image.open(OUT / f"{n}.webp").convert("RGBA"))[..., 3] # hair: which way the strands run, as the double angle, and the strands themselves in blue
    for part, x0, y0 in (("head", T, 0), ("opacity", 0, T)):
        f = next((D / b).glob(f"*_{part}_color.tga"), None)
        if not f: continue
        L = gaussian_filter(np.asarray(Image.open(f).convert("RGB").resize((T, T), Image.LANCZOS)).mean(2).astype(float), 1); gy, gx = np.gradient(L); w = 1 / (gx * gx + gy * gy + 1) ** .5; xx, yy, xy = (gaussian_filter(q * w, 7) for q in (gx * gx, gy * gy, gx * gy)); l = np.hypot(xx - yy, 2 * xy) + 1e-6
        m = mask[y0:y0 + T, x0:x0 + T]; m = (m > 215) & (m < 233) if part == "head" else m > 8; c2, s2 = -(xx - yy) / l, -2 * xy / l; c = np.dstack([128 + 127 * c2, 128 + 127 * s2, comb(c2, s2, m)]).astype("u1"); A[y0:y0 + T, x0:x0 + T][m] = c[m]
    if n == "saree": A[int(T * 1.494):int(T * 1.512), T:] = np.dstack([np.zeros((int(T * 1.512) - int(T * 1.494), T)), np.full((int(T * 1.512) - int(T * 1.494), T), 128), np.tile(np.random.default_rng(5).integers(0, 256, T), (int(T * 1.512) - int(T * 1.494), 1))]) # the plait
    W = Image.fromarray(A)
    W.save(OUT / f"{n}_n.webp", quality=84, method=5); print(n, (OUT / f"{n}_n.webp").stat().st_size // 1024, "KB")
