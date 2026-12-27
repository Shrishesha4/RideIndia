"""Joins screenshots into one picture. usage: grid.py dir out name name ..."""
import sys; from PIL import Image
d, out, *L = sys.argv[1:]; W = Image.new("RGB", (1600, 450 * ((len(L) + 1) // 2)))
for i, n in enumerate(L): W.paste(Image.open(f"{d}/{n}.png").convert("RGB").resize((800, 450)), ((i % 2) * 800, i // 2 * 450))
W.save(f"{d}/{out}.png")
