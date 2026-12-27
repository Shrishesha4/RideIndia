"""How close is the picture? Compares light and colour of game shots with street photographs taken in daylight. usage: match.py shot.png ..."""
import sys, numpy as np
from PIL import Image
from region import RAW
def stat(f):
    im = Image.open(f).convert("RGB"); im.thumbnail((640, 640)); a = np.asarray(im, float) / 255; l = a @ (.2126, .7152, .0722); mx, mn = a.max(2), a.min(2); s = np.where(mx > .05, (mx - mn) / np.maximum(mx, .05), 0); h = len(l) // 4
    return [*np.percentile(l, (2, 25, 50, 75, 98)), l.std(), s.mean(), (a[..., 0] - a[..., 2]).mean(), l[:h].mean(), l[-h:].mean()]
names = "dark p25 mid p75 light contrast colour warmth sky street".split(); P = np.array([stat(RAW / f"photos/{n}.jpg") for n in ("024", "026", "037", "047", "082", "083", "112", "114", "138", "133")]); G = np.array([stat(f) for f in sys.argv[1:]])
print(" " * 8, *(f"{n:>8}" for n in names)); print("photos  ", *(f"{v:8.2f}" for v in P.mean(0))); print("  spread", *(f"{v:8.2f}" for v in P.std(0))); print("game    ", *(f"{v:8.2f}" for v in G.mean(0)))
