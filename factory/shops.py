"""Back walls for the shops: shelves cut out of openly licensed photographs, squared up. Out: public/art/shops.webp, 4 x 4 pictures."""
from PIL import Image
from region import RAW
P, OUT, S = RAW / "photos", RAW.parent.parent / "public/art", 512
# photo: corners of the shelf (top left, bottom left, bottom right, top right) as parts of the picture. No people in any of them.
USED = {"118": [(0, .02), (0, .62), (1, .67), (1, 0)], "122": [(0, .02), (0, .98), (1, .98), (1, .02)], "283": [(.0, .0), (.0, .98), (.92, .98), (.92, .0)], "198": [(.46, .22), (.46, .9), (1, .9), (1, .22)],
        "152a": [(.10, .31), (.10, .73), (.445, .73), (.445, .31)], "152b": [(.525, .33), (.525, .72), (.85, .72), (.85, .33)], "168": [(0, .15), (0, .99), (1, .99), (1, .15)], "191": [(.02, 0), (.02, .93), (.98, .93), (.98, 0)],
        "192": [(.40, .24), (.40, .84), (1, 1), (1, .0)], "104": [(.615, .06), (.615, .53), (.88, .55), (.88, .12)],
        "196": [(0, .01), (0, .99), (.99, .99), (.99, .01)], "232": [(0, .02), (0, 1), (.98, 1), (.98, .02)], "213": [(.02, .02), (.02, .98), (.94, .98), (.94, .02)], "205": [(0, .1), (0, .97), (1, .97), (1, .1)],
        "282": [(0, .17), (0, .96), (1, .96), (1, .17)], "258": [(0, 0), (0, .7), (1, .7), (1, 0)]}
def photo(key):
    im = Image.open(P / f"{key[:3]}.jpg").convert("RGB"); w, h = im.size
    return im.transform((S, S), Image.QUAD, [v for x, y in USED[key] for v in (x * w, y * h)], Image.BICUBIC)
if __name__ == "__main__":
    a = [photo(k) for k in USED]; W = Image.new("RGB", (S * 4, S * 4))
    for i, im in enumerate(a): W.paste(im, (i % 4 * S, i // 4 * S))
    W.save(OUT / "shops.webp", quality=82, method=6); W.resize((S * 2, S * 2), Image.LANCZOS).save(OUT / "shops_s.webp", quality=80, method=6); print(len(a), (OUT / "shops.webp").stat().st_size // 1024, "KB")
