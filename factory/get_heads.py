"""Fetches the heads whose faces the game borrows (Microsoft Rocketbox, MIT), one file at a time per worker."""
import json, os, re, subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
D = Path(__file__).resolve().parent.parent / "data/raw/people"; os.chdir(D)
N = "Male_Adult_04 Male_Adult_12 Male_Adult_15 Male_Adult_17 Male_Adult_18 Male_Adult_21 Male_Adult_10 Male_Adult_19 Business_Male_05 Police_Male_01 Business_Female_01 Female_Adult_11 Sports_Female_02 Female_Adult_05 Female_Adult_07 Business_Female_04 Female_Adult_02 Female_Adult_10".split()
t = json.load(open(D / "tree.json")); P = [x["path"] for x in t.get("tree", t)]; J = []
for n in N:
    os.makedirs(n, exist_ok=True)
    J += [(p, f"{n}/{p.split('/')[-1]}") for p in P if re.match(rf"Assets/Avatars/\w+/{n}/(Export/{n}\.fbx|Textures/\w+_head_(color|normal)\.tga)$", p)]
def get(j):
    p, f = j
    if os.path.exists(f): return
    subprocess.run(["curl", "-sfL", "--retry", "4", "-A", "explorer-map-game", "-o", f + ".part", "https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/" + p], check=True); os.rename(f + ".part", f)
with ThreadPoolExecutor(2) as X: list(X.map(get, J))
print(len(J), "files", [n for n in N if len([1 for j in J if j[1].startswith(n + "/") and os.path.exists(j[1])]) != 3])
