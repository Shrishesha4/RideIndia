"""Download the raw map data. Safe to re-run: finished parts are kept.
usage: get.py osm|buildings|heights|dem"""
import json, struct, subprocess, sys, time, urllib.request as u
from concurrent.futures import ThreadPoolExecutor as Pool, as_completed
import numpy as np
from region import *

RAW.mkdir(parents=True, exist_ok=True)

def rng(url, a, n):
    err = None
    for t in range(8):
        try:
            b = u.urlopen(u.Request(url, headers={"Range": f"bytes={a}-{a+n-1}"}), timeout=60).read()
            if len(b) == n: return b
            err = f"short read {len(b)}/{n}"
        except Exception as x: err = x
        time.sleep(1 + t)
    raise RuntimeError(f"{url} @{a}: {err}")

def osm():
    for s in ("puducherry", "tamil_nadu", "andhra_pradesh"):
        out = RAW / f"{s}.osm.pbf"
        if out.exists(): continue
        part = out.with_suffix(".part")
        subprocess.run(["curl", "-fsSL", "--retry", "20", "--retry-all-errors", "-C", "-", "-o", part,
                        f"https://download.openstreetmap.fr/extracts/asia/india/{s}-latest.osm.pbf"], check=True)
        part.rename(out); print(s, out.stat().st_size, flush=True)

def buildings():
    import pyarrow.parquet as pq
    B = "https://overturemapswestus2.blob.core.windows.net/release/2026-12-16.0/theme=buildings/type=building/"
    keep = ("geometry", "bbox", "height", "num_floors", "class", "subtype", "names.primary", "roof_shape", "sources.list.element.dataset")
    for i, f in enumerate(("part-00286-402a4744-281d-5dcc-ab42-cb129d66cf44-c000.zstd.parquet",
                           "part-00287-b836fa80-76ad-55ea-9ba6-d1d7831d487b-c000.zstd.parquet")):
        out, st = RAW / f"buildings{i}.parquet", RAW / f"buildings{i}.done.json"
        size = int(u.urlopen(u.Request(B + f, method="HEAD"), timeout=30).headers["Content-Length"])
        if not out.exists():
            n = struct.unpack("<I", rng(B + f, size - 8, 4))[0] + 8
            foot = rng(B + f, size - n, n)
            with open(out, "wb") as h: h.write(b"PAR1"); h.seek(size - n); h.write(foot)  # sparse: only needed parts are filled
        md, spans = pq.read_metadata(out), []
        for g in range(md.num_row_groups):
            rg = md.row_group(g); cols = {rg.column(c).path_in_schema: rg.column(c) for c in range(rg.num_columns)}
            s = {k: cols[f"bbox.{k}"].statistics for k in ("xmin", "xmax", "ymin", "ymax")}
            if s["xmin"].min > E or s["xmax"].max < W or s["ymin"].min > N or s["ymax"].max < S: continue
            for p, c in cols.items():
                if p.startswith(keep):
                    a = min(x for x in (c.dictionary_page_offset, c.data_page_offset) if x)
                    spans.append([a, a + c.total_compressed_size])
        spans.sort(); m = []
        for a, b in spans:
            if m and a - m[-1][1] < 100_000: m[-1][1] = max(b, m[-1][1])
            else: m.append([a, b])
        parts = [(a, min(2_000_000, b - a)) for s0, b in m for a in range(s0, b, 2_000_000)]
        done = set(json.loads(st.read_text())) if st.exists() else set()
        todo = [p for p in parts if p[0] not in done]
        print(f"buildings{i}: {sum(n for _, n in parts)/1e6:.0f} MB, {sum(n for _, n in todo)/1e6:.0f} MB left", flush=True)
        with open(out, "r+b") as h, Pool(6) as ex:
            js = {ex.submit(rng, B + f, a, n): a for a, n in todo}
            for k, j in enumerate(as_completed(js)):
                h.seek(js[j]); h.write(j.result()); h.flush(); done.add(js[j]); st.write_text(json.dumps(sorted(done)))
                if k % 20 == 0: print(f"  {len(done)}/{len(parts)}", flush=True)
        print(f"buildings{i} complete", flush=True)

GDAL = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="8", GDAL_HTTP_RETRY_DELAY="2",
            GDAL_HTTP_TIMEOUT="90", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif")

def heights():
    """Google Open Buildings 2.5D, 2023: only the height band of the built-in 4 m copy."""
    import rasterio
    out = RAW / "heights"; out.mkdir(exist_ok=True)
    A = "https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?fields=items(name)&maxResults=1000&prefix=v1/geotiffs/"
    names = [i["name"] for c in "3a524 3a52c 3a534 3a53c 3a54c 3a4d4".split()
             for i in json.load(u.urlopen(f"{A}{c}_2023_06_30/", timeout=30)).get("items", []) if i["name"].endswith("tif")]
    def one(n):
        o = out / (n.split("/")[2][:5] + "_" + n.split("/")[-1][5:-4] + ".npz")
        if o.exists(): return "have"
        for t in range(5):
            try:
                with rasterio.Env(**GDAL):
                    url = "/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/" + n
                    with rasterio.open(url) as d:
                        b = d.bounds
                        if d.crs.to_epsg() != 32644 or b.left > X1 or b.right < X0 or b.bottom > Y1 or b.top < Y0:
                            return "outside"
                        band, lv = d.descriptions.index("building_height") + 1, d.overviews(1).index(8)
                    with rasterio.open(url, overview_level=lv) as d: a = d.read(band)
                np.savez_compressed(o, h=(np.nan_to_num(a).clip(0, 300) * 10).astype("u2"), left=b.left, top=b.top)
                return "new"
            except Exception as x: err = x; time.sleep(2 + t)
        return f"FAILED {n} {err}"
    res = []
    with Pool(12) as ex:
        for r in ex.map(one, names):
            res.append(r)
            if r[0] == "F" or len(res) % 50 == 0: print(len(res), "/", len(names), r, flush=True)
    print({k: res.count(k) for k in set(res)}, flush=True)
    if any(r[0] == "F" for r in res): sys.exit(1)

def dem():
    """Copernicus 30 m elevation, read at its 60 m copy. A square that is all sea has no file."""
    import rasterio
    def one(k):
        la, lo = k; o = RAW / f"dem_{la}_{lo}.npz"; t = f"Copernicus_DSM_COG_10_N{la}_00_E0{lo}_00_DEM"; tif = RAW / f"{t}.tif"
        if o.exists(): return
        r = subprocess.run(["curl", "-sSL", "--retry", "20", "--retry-all-errors", "-C", "-", "-w", "%{http_code}", "-o", tif,
                            f"https://copernicus-dem-30m.s3.amazonaws.com/{t}/{t}.tif"], capture_output=True, text=True)
        if r.stdout == "404": h = np.zeros((1800, 1800), "f4")
        elif r.returncode: raise RuntimeError(r.stderr)
        else:
            with rasterio.open(tif, overview_level=0) as d: h = d.read(1).astype("f4")
        np.savez_compressed(o, h=h); tif.unlink(missing_ok=True); print(t, h.shape, h.max(), flush=True)
    with Pool(4) as ex: list(ex.map(one, [(a, b) for a in (11, 12, 13) for b in (79, 80)]))

if __name__ == "__main__": globals()[sys.argv[1]](); print(sys.argv[1], "DONE", flush=True)
