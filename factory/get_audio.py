"""Download openly licensed field recordings made in Chennai, Puducherry and Mahabalipuram (archive.org, radio aporee)."""
import json, subprocess, urllib.request as u, urllib.parse as p
from region import RAW
D = RAW / "audio"; D.mkdir(exist_ok=True); cr = []
for i in "WalkingUpMontiethRd aporee_60186_69126 aporee_59978_68884 aporee_56009_64034 aporee_62197_71586 aporee_59972_68876 aporee_62128_71513 aporee_60201_69144 aporee_55915_68883 aporee_59971_71639".split():
    try:
        d = json.load(u.urlopen(f"https://archive.org/metadata/{i}", timeout=30)); m = d["metadata"]; f = min((x for x in d["files"] if x["name"].lower().endswith((".mp3", ".ogg"))), key=lambda x: int(x["size"]))
        o = D / f"{i}.mp3"; cr.append(dict(id=i, title=m.get("title"), by=m.get("creator"), license=m.get("licenseurl"), length=f.get("length"), url=f"https://archive.org/details/{i}", about=str(m.get("description"))[:300]))
        t = o.with_suffix(".part")
        if not o.exists(): subprocess.run(["curl", "-fsSL", "--retry", "8", "--retry-all-errors", "-C", "-", "-o", t, f"https://archive.org/download/{i}/{p.quote(f['name'])}"], check=True); t.rename(o)
        print(i, o.stat().st_size, f.get("length"), m.get("title")[:60], flush=True)
    except Exception as e: print(i, "FAILED", e, flush=True)
(D / "credits.json").write_text(json.dumps(cr, indent=1, ensure_ascii=False)); print("DONE")
