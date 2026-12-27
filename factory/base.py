"""Region-wide layers: sea, terrain, flyover heights. Output: data/raw/base.pkl, terrain.npy, hmosaic.npy"""
import pickle, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapely
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from shapely.ops import polygonize
from region import *

BX = (PX0 * PACK, PY0 * PACK, PX1 * PACK, PY1 * PACK)

def sea_polygon(coast):
    box = shapely.box(*BX)
    lines = shapely.intersection(shapely.unary_union([shapely.LineString(c) for c in coast]), box)
    polys = list(polygonize(shapely.unary_union([box.boundary, lines])))
    sea = next(p for p in polys if p.contains(shapely.Point(BX[2] - 50, 1_380_000)))
    print(f"sea {sea.area/1e6:.0f} km2, land {(box.area-sea.area)/1e6:.0f} km2, islands {len(sea.interiors)}")
    return sea

def terrain(sea):
    xs, ys = np.arange(BX[0], BX[2] + 1, CELL), np.arange(BX[1], BX[3] + 1, CELL)
    gx, gy = np.meshgrid(xs, ys)
    lon, lat = Transformer.from_crs(CRS, "EPSG:4326", always_xy=True).transform(gx, gy)
    dem = np.vstack([np.hstack([np.load(RAW / f"dem_{a}_{b}.npz")["h"] for b in (79, 80)]) for a in (13, 12, 11)])
    h = nd.map_coordinates(dem, [(14 - lat) * dem.shape[0] / 3 - .5, (lon - 79) * dem.shape[1] / 2 - .5], order=1, mode="nearest")
    low = nd.grey_opening(h, 9)  # the satellite sees rooftops: strip bumps under 12 m, keep real hills
    k = nd.gaussian_filter(np.clip((h - low - 9) / 6, 0, 1), 1)
    h = nd.gaussian_filter(low * (1 - k) + h * k, 1.5)
    shapely.prepare(sea); wet = shapely.contains_xy(sea, gx.ravel(), gy.ravel()).reshape(gx.shape)
    near = nd.binary_dilation(wet, iterations=5) & ~nd.binary_erosion(wet, iterations=5, border_value=1)
    segs = shapely.get_parts(shapely.intersection(sea.boundary, shapely.box(*BX).buffer(-1)))
    segs = np.concatenate([shapely.linestrings(np.stack([c[:-1], c[1:]], 1)) for c in map(shapely.get_coordinates, segs)])
    _, d = shapely.STRtree(segs).query_nearest(shapely.points(gx[near], gy[near]), return_distance=True, all_matches=False)
    dist = np.where(wet, -1e9, 1e9); dist[near] = np.where(wet[near], -d, d)
    h = np.where(wet, np.maximum(dist * .05, -4), np.minimum(np.maximum(h, 1.5), dist * .05))  # zero exactly on the shoreline
    np.save(RAW / "terrain.npy", h.astype("f4")); print("terrain", h.shape, "max", h.max())
    return wet

def bridges(roads):
    """Height above ground along bridges: ramps of limited slope between ground level and deck height."""
    for rail in (False, True):
        R = [r for r in roads if (r["c"] >= 30) == rail]
        B = [r for r in R if r["bridge"]]; slope = .03 if rail else .06
        tgt = lambda r: max(11, 6.5 * r["layer"]) if r["c"] in (31, 32) else 6.5 * r["layer"]
        ids, inv = np.unique(np.concatenate([r["n"] for r in B]), return_inverse=True)
        T = np.full(len(ids), 1e9); deg = np.zeros(len(ids)); k = 0; ii, jj, ww = [], [], []
        for r in B:
            i = inv[k:k + len(r["n"])]; k += len(i); r["_i"] = i
            T[i] = np.minimum(T[i], tgt(r)); deg[i] += 2; deg[i[[0, -1]]] -= 1
            ii.append(i[:-1]); jj.append(i[1:]); ww.append(np.maximum(np.hypot(*np.diff(r["xy"], axis=0).T), .01))
        ground = np.unique(np.concatenate([r["n"] for r in R if not r["bridge"] and not r["tunnel"]]))
        T[np.isin(ids, ground) | (deg < 2)] = 0
        n = len(ids); ii, jj, ww = map(np.concatenate, (ii, jj, ww))
        order = np.argsort(ww)[::-1]  # duplicate edges: keep one
        key = np.minimum(ii, jj)[order] * n + np.maximum(ii, jj)[order]; _, u = np.unique(key, return_index=True); o = order[u]
        g = coo_matrix((np.r_[ww[o], np.maximum(T / slope, 1e-6)], (np.r_[ii[o], np.full(n, n)], np.r_[jj[o], np.arange(n)])), shape=(n + 1, n + 1)).tocsr()
        H = dijkstra(g, directed=False, indices=n)[:n] * slope
        for r in B:
            xy, h, t = r["xy"], H[r["_i"]], tgt(r); out = []
            for a in range(len(xy) - 1):
                L = np.hypot(*(xy[a + 1] - xy[a])); m = max(1, int(np.ceil(L / 12))); s = np.arange(m) / m
                z = np.minimum(np.minimum(h[a] + slope * s * L, h[a + 1] + slope * (1 - s) * L), t)
                out.append(np.column_stack([xy[a] + (xy[a + 1] - xy[a]) * s[:, None], z]))
            out.append([[*xy[-1], h[-1]]]); r["xyz"] = np.vstack(out); del r["_i"]
        print("rail" if rail else "road", "bridges", len(B), "highest", max(r["xyz"][:, 2].max() for r in B))

def mosaic():
    """One 4 m grid of building heights (decimetres), row 0 = south."""
    m = np.lib.format.open_memmap(RAW / "hmosaic.npy", "w+", "u2", ((PY1 - PY0) * 256, (PX1 - PX0) * 256))
    fs = list((RAW / "heights").glob("*.npz"))
    for f in fs:
        z = np.load(f); a = z["h"][::-1]; x = round((float(z["left"]) - BX[0]) / 4); y = round((float(z["top"]) - BX[1]) / 4) - a.shape[0]
        x0, y0 = max(x, 0), max(y, 0); x1, y1 = min(x + a.shape[1], m.shape[1]), min(y + a.shape[0], m.shape[0])
        if x1 > x0 and y1 > y0: m[y0:y1, x0:x1] = np.maximum(m[y0:y1, x0:x1], a[y0 - y:y1 - y, x0 - x:x1 - x])
    m.flush(); print("height tiles", len(fs))

if __name__ == "__main__":
    t = time.time(); d = pickle.load(open(RAW / "osm.pkl", "rb"))
    with ThreadPoolExecutor(1) as ex:
        j = ex.submit(mosaic); sea = sea_polygon(d["coast"]); terrain(sea); bridges(d["roads"]); j.result()
    d["sea"] = sea; pickle.dump(d, open(RAW / "base.pkl", "wb"), 5); print(f"base {time.time()-t:.0f}s")
