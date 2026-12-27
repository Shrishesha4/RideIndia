"""The skin of the faces people wear, at full detail. Each picture is divided by the colour of its own cheek, so any skin tone can be laid under it. Run after heads.mjs. Out: public/art/people/face<i>.webp, face<i>_n.webp"""
import json, numpy as np
from PIL import Image
from region import RAW
D, OUT = RAW / "people", RAW.parent.parent / "public/art/people"; J = json.load(open(OUT / "faces.json")); lin = lambda a: (a / 255.) ** 2.2
for i, n in enumerate(J["names"]):
    get = lambda k: Image.open(next((D / n).glob(f"*_head_{k}.tga"))).convert("RGB").resize((2048, 2048), Image.LANCZOS).crop((512, 102, 1536, 1126)) # 0.25 to 0.75 across, 0.05 to 0.55 down
    a = lin(np.asarray(get("color")).astype(float)); y, x = np.mgrid[0:1024, 0:1024] / 2048 + np.array([.05, .25])[:, None, None]
    cheek = np.concatenate([a[(abs(x - c) < .014) & (abs(y - .375) < .015)] for c in (.434, .566)]).mean(0); q = a / cheek; L = q @ [.3, .55, .15]; print(i, n, (cheek ** (1 / 2.2) * 255).round())
    q = q / np.maximum(1, (L / (1.15 + .35 * (np.maximum(L, 1.15) - 1.15))))[..., None]; L = q @ [.3, .55, .15] # studio shine
    eyes = np.clip(1.4 - np.hypot((abs(x - .5) - .058) / .045, (y - .272) / .036), 0, 1)[..., None]; q = q * (1 - .75 * eyes) + .75 * eyes * L[..., None] * [1.0, .97, .94] # no eye shadow
    if i >= J["men"]:
        e = np.clip((1 - np.hypot((x - .5) / .056, (y - .409) / .021)) * 5, 0, 1) * np.clip((L - .3) * 6, 0, 1); lips = np.array([1.0, .68, .64]) * np.minimum(1, .62 + .4 * L)[..., None]; q = q * (1 - e[..., None]) + lips * e[..., None]
    Image.fromarray((np.clip(q * .35, 0, 1) ** (1 / 2.2) * 255).astype("u1")).save(OUT / f"face{i}.webp", quality=88, method=5); get("normal").resize((512, 512), Image.LANCZOS).save(OUT / f"face{i}_n.webp", quality=86, method=5)
