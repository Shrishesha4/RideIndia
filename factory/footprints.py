"""Sort building footprints into processing chunks. Output: data/raw/chunks/<cx>_<cy>/*.pkl"""
import pickle, shutil, sys, time
from multiprocessing import Pool
import numpy as np, pyarrow.parquet as pq, shapely
from osm import utm
from region import *

KIND = dict(residential=1, house=1, detached=1, bungalow=1, terrace=1, semidetached_house=1, apartments=2, dormitory=2, commercial=3, retail=3, office=3,
            supermarket=3, hotel=3, kiosk=3, industrial=4, warehouse=4, factory=4, manufacture=4, religious=5, temple=5, church=5, mosque=5, chapel=5, shrine=5,
            cathedral=5, education=6, school=6, college=6, university=6, kindergarten=6, medical=7, hospital=7, clinic=7, civic=8, government=8, public=8,
            transportation=9, train_station=9, agricultural=10, hut=10, shed=10, barn=10, greenhouse=10, farm=10, outbuilding=10, entertainment=11, stadium=11, military=12)
COLS = ["geometry", "bbox", "height", "num_floors", "class", "subtype", "names.primary", "sources.list.element.dataset"]

def one(job):
    f, g = job; t = pq.ParquetFile(f).read_row_group(g, columns=COLS)
    b = t["bbox"].combine_chunks(); m = (np.asarray(b.field("xmin")) < E) & (np.asarray(b.field("xmax")) > W) & (np.asarray(b.field("ymin")) < N) & (np.asarray(b.field("ymax")) > S)
    t = t.filter(m); n = t.num_rows
    if not n: return 0
    geo = shapely.transform(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)), utm)
    c = shapely.get_coordinates(shapely.centroid(geo)); cx, cy = ((c // PACK) // CH).astype(int).T
    h = t["height"].to_numpy(zero_copy_only=False).astype(float); fl = t["num_floors"].to_numpy(zero_copy_only=False).astype(float)
    h = np.where(np.isnan(h), fl * 3.1, h); kind = np.array([KIND.get(a) or KIND.get(b) or 0 for a, b in zip(t["class"].to_pylist(), t["subtype"].to_pylist())], "u1")
    names = np.array([(x or {}).get("primary") or "" for x in t["names"].to_pylist()], object)
    osm = np.array([bool(s) and s[0]["dataset"] == "OpenStreetMap" for s in t["sources"].to_pylist()])
    for k in np.unique(np.column_stack([cx, cy]), axis=0):
        s = (cx == k[0]) & (cy == k[1]); d = RAW / f"chunks/{k[0]}_{k[1]}"; d.mkdir(parents=True, exist_ok=True)
        pickle.dump((shapely.to_wkb(geo[s]), h[s], kind[s], names[s], osm[s]), open(d / f"{f.stem}_{g}.pkl", "wb"), 5)
    return n

if __name__ == "__main__":
    t = time.time(); shutil.rmtree(RAW / "chunks", ignore_errors=True); jobs = []
    for i in (0, 1):
        f = RAW / f"buildings{i}.parquet"; md = pq.read_metadata(f)
        for g in range(md.num_row_groups):
            s = {md.row_group(g).column(c).path_in_schema: md.row_group(g).column(c).statistics for c in range(md.num_columns)}
            if not (s["bbox.xmin"].min > E or s["bbox.xmax"].max < W or s["bbox.ymin"].min > N or s["bbox.ymax"].max < S): jobs.append((f, g))
    with Pool(6) as p: print("buildings", sum(p.imap_unordered(one, jobs)), f"{time.time()-t:.0f}s")
