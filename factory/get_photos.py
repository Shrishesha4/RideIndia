"""Find openly licensed street photos of Chennai and Pondicherry on Wikimedia Commons, with their credits."""
import json, re, subprocess, sys, time, urllib.request as u, urllib.parse as p
from concurrent.futures import ThreadPoolExecutor as T
from region import RAW
D = RAW / "photos"; UA = {"User-Agent": "explorer-map-game/1.0 (non-commercial)"}
def api(**k): return json.load(u.urlopen(u.Request("https://commons.wikimedia.org/w/api.php?" + p.urlencode({"action": "query", "format": "json", **k}), headers=UA), timeout=25))
def search(q, n=14):
    d = api(generator="search", gsrsearch=q + " filetype:bitmap", gsrnamespace=6, gsrlimit=n, prop="imageinfo", iiprop="url|extmetadata|size", iiurlwidth=1280)
    out = []
    for g in sorted(d.get("query", {}).get("pages", {}).values(), key=lambda g: g["index"]):
        i = g["imageinfo"][0]; m = i["extmetadata"]; out.append(dict(title=g["title"][5:], thumb=i["thumburl"], w=i["width"], h=i["height"], page=i["descriptionurl"], license=m.get("LicenseShortName", {}).get("value"), by=re.sub("<[^>]+>", "", m.get("Artist", {}).get("value", "")).strip()[:80], q=q))
    return out
if __name__ == "__main__":
    qs = sys.argv[1:]; R = []
    for q in qs:
        for k in range(6):
            try: R += [x for x in search(q) if x["w"] >= 900]; break
            except Exception as e: print(q, e, flush=True); time.sleep(15 * (k + 1))
        time.sleep(1.5)
    old = json.loads((D / "index.json").read_text()) if (D / "index.json").exists() else []; have = {x["title"] for x in old}; n = len(old)
    for x in R:
        if x["title"] not in have: have.add(x["title"]); x["file"] = f"{n:03d}.jpg"; old.append(x); n += 1
    def get(x): f = D / x["file"]; f.exists() or subprocess.run(["curl", "-fsSL", "--retry", "4", "--retry-delay", "2", "-A", UA["User-Agent"], "-o", f, x["thumb"]], capture_output=True)
    (D / "index.json").write_text(json.dumps(old, indent=1, ensure_ascii=False))
    for x in old:
        if not (D / x["file"]).exists(): get(x); time.sleep(1)
    (D / "index.json").write_text(json.dumps(old, indent=1, ensure_ascii=False))
    for x in old: print(x["file"], (D / x["file"]).exists(), x["q"][:22], "|", x["title"][:60], "|", x["license"])
