"""Download the open-licence art: 3D models (Objaverse, Poly Haven), photographed surfaces and skies (Poly Haven, CC0).
usage: get_art.py models|surfaces|satellite|canopy"""
import json, gzip, subprocess, sys, urllib.request as u
from concurrent.futures import ThreadPoolExecutor as Pool
import numpy as np
from region import *
from get import GDAL
UA = {"User-Agent": "explorer-map-game"}
def fetch(url, out):
    if out.exists(): return
    p = out.with_suffix(out.suffix + ".part"); p.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(["curl", "-fsSL", "-A", UA["User-Agent"], "--retry", "12", "--retry-all-errors", "--retry-max-time", "900", "-C", "-", "-o", p, url], capture_output=True, text=True)
    if r.returncode: print("FAILED", out.name, r.stderr.strip()[-160:], flush=True)
    else: p.rename(out); print(out.name, f"{out.stat().st_size/1e6:.1f} MB", flush=True)

SKETCHFAB = dict(auto_a="bb66fedb7b4a4abfa81033342febf6a8", auto_b="8ffe8bae79d645aaaf83e46ce7791e49", auto_c="4b80bd49115e40f39c6b597be9d750c1", pulsar="36d04d99171e4d59b540c25d8650dbd5",
    enfield="dff6166954bd4db398d4af956195a431", scooter="91b031e0cc1b438b8c94bcb6e87aa381", scooter_b="5431bb42de5743088c849ba080e7ac33", ambassador="a84ef7126b2b43adb7b4b28a4d42e5fb", omni="a5d4f141ecec45b3a7e4f3a632e9cdc4", zen="52d9638214c74b358ce6857279670030",
    cars="20f9af9b8a404d5cb022ac6fe87f21f5", bus="14fe03d792914d51b6c6250b393c44fd", tata="be4e08a68a0441f8a41619c3abd73a3a", minitruck="71e499219de548a7a1be74c237b6a2fb", bicycle="1795f6e907634afda88fdaf45f67b279",
    palm_a="26e787f2ff2e4c0fb004c3b0210805a3", palm_b="afe3221922ef4bdbb0cb25a2656e1afb", palm_c="2b959f888db340259e0679839cd224e1", banana="85695b82c7ba4b3497a663616cc3bf25", neem="03edef8009d942d3a3db6fa64cecbe56", banyan="2a0dbcdf8f5d48f5ad79987c7a8170ce", tree_free="0af0540fdcd54961bdd3d75a22b3fa44",
    zebu="edcd0d2bd8ba4294b49cb9092c21a30e", cow="99d333e3b4e4470a8d7d38436489c001", man_a="a311adcb82a3457db16a548a8d261114", man_b="1c20d4f362d84953904428aa1696d69d", man_c="d27943d32b264dc39daa9ac0ed22acab", woman_a="895a6682c82245058f408da36a80cb75",
    foodcart="c2106d6c043f486c8f17275c315326d8", shop="b8449c559da9434fbcdfcfcc92a5a082", pole_a="19be5e32d7a44fcf8c6eb4f83e17bd25", pole_b="a76b68b838424a89b7db8a38f4c3d546", tank="a221c6525dc24dd89cf86a2967d65148", boat="f4b38ccf5ffb46018aa7931c0e106654",
    temple_kit="25f0176668004faa98ec351e04e58920", temples="12b72dbe488f4800a080d352c724247f", house="293123c9f923450d9e015a43bbe4d75e", loco="ed30919c961142c1a77c931dc13ad5bd", coach="1e5e4bd92b3b4da092af1ee3c802d3d8")
PROPS = ["exterior_aircon_unit", "modular_electricity_poles", "street_lamp_01", "covered_car", "plastic_monobloc_chair_01", "metal_trash_can", "pachira_aquatica_01", "jacaranda_tree", "island_tree_02"]
SURFACE = sys.argv[2:]

def models():
    f = RAW / "models/object-paths.json.gz"; fetch("https://huggingface.co/datasets/allenai/objaverse/resolve/main/object-paths.json.gz", f); P = json.load(gzip.open(f))
    jobs = [(f"https://huggingface.co/datasets/allenai/objaverse/resolve/main/{P[i]}", RAW / f"models/{n}.glb") for n, i in SKETCHFAB.items()]
    for p in PROPS:
        g = json.load(u.urlopen(u.Request(f"https://api.polyhaven.com/files/{p}", headers=UA), timeout=30))["gltf"]["1k"]["gltf"]
        jobs.append((g["url"], RAW / f"models/{p}/{p}.gltf")); jobs += [(x["url"], RAW / f"models/{p}/{k}") for k, x in g["include"].items()]
    with Pool(8) as ex: list(ex.map(lambda j: fetch(*j), jobs))
    cr = []
    for n, i in SKETCHFAB.items():
        try: d = json.load(u.urlopen(u.Request(f"https://api.sketchfab.com/v3/models/{i}", headers={"User-Agent": "Mozilla/5.0"}), timeout=20)); cr.append(dict(key=n, name=d["name"], by=d["user"]["displayName"], url=d["viewerUrl"], license=d["license"]["label"], license_url=d["license"]["url"]))
        except Exception as e: cr.append(dict(key=n, uid=i, error=str(e)))
    (RAW / "models/credits.json").write_text(json.dumps(cr, indent=1, ensure_ascii=False)); print("credits", len(cr), [c["key"] for c in cr if "error" in c])

def surfaces():
    jobs = []
    for a in SURFACE:
        n, res = (a.split(":") + ["1k"])[:2]; d = json.load(u.urlopen(u.Request(f"https://api.polyhaven.com/files/{n}", headers=UA), timeout=30))
        if "hdri" in d: jobs.append((d["hdri"][res]["hdr"]["url"], RAW / f"tex/{n}.hdr")); continue
        for k, s in (("Diffuse", "col"), ("nor_gl", "nor"), ("arm", "arm"), ("AO", "ao"), ("Rough", "rough")):
            if k in d and res in d[k]: jobs.append((d[k][res]["jpg"]["url"], RAW / f"tex/{n}_{s}.jpg"))
    with Pool(8) as ex: list(ex.map(lambda j: fetch(*j), jobs))

def satellite():
    """Sentinel-2 true colour from one cloud-free day for the whole region, read at its 20 m copy onto a 16 m grid."""
    import rasterio
    from rasterio.windows import from_bounds
    G = 16; H, W_ = (PY1 - PY0) * PACK // G, (PX1 - PX0) * PACK // G; S = 256; out = np.zeros((3, H, W_), "u1")
    def one(j):
        t, r = j; o = RAW / f"sat/s2_{t}_{r}.npy"
        if o.exists(): return r, np.load(o)
        top = PY1 * PACK - r * G; b = (PX0 * PACK, top - S * G, PX1 * PACK, top)
        for k in range(8):
            try:
                with rasterio.Env(**GDAL), rasterio.open(f"/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/44/P/{t}/2024/10/S2B_44P{t}_20241026_0_L2A/TCI.tif", overview_level=0) as d:
                    if d.bounds.bottom > b[3] or d.bounds.top < b[1]: a = np.zeros((3, S, W_), "u1")
                    else: a = d.read(window=from_bounds(*b, d.transform), out_shape=(3, S, W_), boundless=True, fill_value=0, resampling=rasterio.enums.Resampling.bilinear)
                np.save(o, a); print(t, r, (a.sum(0) > 0).mean().round(2), flush=True); return r, a
            except Exception as e: err = e; print(t, r, "retry", str(e)[:90], flush=True)
        raise err
    with Pool(3) as ex:
        for r, a in ex.map(one, [(t, r) for r in range(0, H, S) for t in ("LV", "MV", "LU", "MU")]):
            n = min(S, H - r); v = out[:, r:r + n]; v[:] = np.where(v == 0, a[:, :n], v)
    np.save(RAW / "sat/s2.npy", out[:, ::-1]); print("satellite", out.shape, "covered", (out.sum(0) > 0).mean().round(3))

def canopy():
    """Meta/WRI 1 m canopy height, read at about 2 m, on our grid."""
    import rasterio
    from rasterio.vrt import WarpedVRT
    from rasterio.transform import from_origin
    G = 4; tr = from_origin(PX0 * PACK, PY1 * PACK, G, G); H, W_ = (PY1 - PY0) * PACK // G, (PX1 - PX0) * PACK // G
    def one(q):
        o = RAW / f"sat/chm_{q}.npy"
        if o.exists(): return
        f = RAW / f"sat/{q}.tif"; fetch(f"https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{q}.tif", f)
        for k in range(1):
            try:
                with rasterio.open(f) as d:
                    if k == 0: print(q, d.shape, d.dtypes, d.res, d.overviews(1), flush=True)
                    with WarpedVRT(d, crs=CRS, transform=tr, width=W_, height=H, resampling=rasterio.enums.Resampling.max, nodata=255) as v: a = v.read(1)
                a = np.where(np.isfinite(a) & (a < 60), a, 0).astype("u1"); np.save(o, a); print(q, "max", a.max(), "trees", (a > 3).mean().round(3), flush=True); return
            except Exception as e: print(q, "retry", str(e)[:200], flush=True)
    with Pool(4) as ex: list(ex.map(one, "123312201 123312203 123312210 123312212 123312221 123312223 123312230".split()))
    a = np.maximum.reduce([np.load(f) for f in (RAW / "sat").glob("chm_*.npy")]); np.save(RAW / "sat/canopy.npy", a[::-1]); print("canopy", a.shape, "tree cover", (a > 3).mean().round(3))

if __name__ == "__main__": globals()[sys.argv[1]](); print(sys.argv[1], "DONE", flush=True)
