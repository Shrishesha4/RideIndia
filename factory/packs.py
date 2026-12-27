"""Write public/world: one compact file per 1 km square, plus manifest, city and skyline files.
Pack file (gzipped): u32 header length, JSON header, then columns. Lengths in decimetres from the square's south-west corner."""
import os, gzip, hashlib, json, pickle, shutil, sys, time
from multiprocessing import Pool
import numpy as np, shapely, shapely.ops
from scipy.ndimage import maximum_filter, binary_opening
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin, Affine
from region import *

OUT = RAW.parent.parent / "public" / os.environ.get("WORLD", "world")  # WORLD=world_new builds beside the live map
G = {}

def column(a, delta):
    """Signed columns become small unsigned numbers, then low bytes and high bytes are stored apart: gzip likes both."""
    a = np.asarray(a, "i4")
    if delta: a = np.diff(a, prepend=0)
    z = ((a << 1) ^ (a >> 31)).astype("u4")
    w = 1 if not len(z) or z.max() < 256 else 2 if z.max() < 65536 else 4
    return z.astype(f"<u{w}").view("u1").reshape(-1, w).T.tobytes(), w

def encode(meta, cols):
    body, idx = b"", {}
    for k, (a, delta) in cols.items():
        b, w = column(a, delta); idx[k] = [len(body), len(a), w, int(delta)]; body += b
    h = json.dumps({**meta, "cols": idx}, ensure_ascii=False, separators=(",", ":")).encode()
    return gzip.compress(len(h).to_bytes(4, "little") + h + body, 9, mtime=0)

opt = lambda f: np.load(RAW / f, mmap_mode="r") if (RAW / f).exists() else None

MISSING = [("Thirumangalam", "திருமங்கலம்", -8419, 3889), ("Anna Nagar Tower", "அண்ணா நகர் கோபுரம்", -7671, 3832), ("Anna Nagar East", "அண்ணா நகர் கிழக்கு", -6511, 3839), ("Shenoy Nagar", "செனாய் நகர்", -5884, 3140)] # open stations the map has no point for

def base():
    """The map data, with the two directions of a metro viaduct brought to one height: the source guesses each from its own tags."""
    from scipy.spatial import cKDTree
    d = pickle.load(open(RAW / "base.pkl", "rb")); d["metro"] = [*d["metro"], *((n, ta, x + OX, y + OY, True) for n, ta, x, y in MISSING)]
    B = [r for r in d["roads"] if r["c"] == 31 and r["bridge"] and "xyz" in r]; fine, own = [], []
    for i, r in enumerate(B): q = r["xyz"]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))]; g = np.arange(0, s[-1] + 3, 3.); fine.append(np.column_stack([np.interp(g, s, q[:, k]) for k in range(3)])); own += [i] * len(g)
    F, own = np.concatenate(fine), np.array(own); tree = cKDTree(F[:, :2]); z = F[:, 2].copy(); green = np.array(["2" in (r["name"] or "") for r in B])[own]
    for _ in range(2): # the higher of the two wins; the two lines at Alandur stay on their own floors
        z = np.array([max((z[j] for j in n if abs(z[j] - z[i]) < 7 and green[j] == green[i]), default=z[i]) for i, n in enumerate(tree.query_ball_point(F[:, :2], 9.))])
    for _ in range(3): # no step where the pairing begins or ends: a 3.5 % slope leads up to it
        z = np.array([max(z[i], (z[n] - .035 * np.hypot(*(F[n, :2] - F[i, :2]).T))[(np.abs(z[n] - z[i]) < 9) & (green[n] == green[i])].max(initial=-9)) for i, n in enumerate(tree.query_ball_point(F[:, :2], 90.))])
    z = np.array([z[n].mean() if (n := [j for j in near if abs(z[j] - z[i]) < 4 and green[j] == green[i]]) else z[i] for i, near in enumerate(tree.query_ball_point(F[:, :2], 45.))]); at = 0
    for r, f in zip(B, fine): r["xyz"][:, 2] = z[at + cKDTree(f[:, :2]).query(r["xyz"][:, :2])[1]]; at += len(f)
    return d

def init():
    d = base()
    R = [r for r in d["roads"] if not r["tunnel"]]
    line = shapely.linestrings; geo = np.array([line(r["xyz"]) if r["bridge"] else line(np.column_stack([r["xy"], np.zeros(len(r["xy"]))])) for r in R])
    cut = [i for i, r in enumerate(R) if not r["bridge"] and (r["c"] <= 8 or r["c"] >= 30)]
    free = corridor(d); G.update(free=free, freetree=shapely.STRtree(free), R=R, geo=geo, tree=shapely.STRtree(geo), cut=np.array(cut), cuttree=shapely.STRtree(geo[cut]), lines=d["lines"],
             ltree=shapely.STRtree([line(l[0]) for l in d["lines"]]), areas=d["areas"], atree=shapely.STRtree([a[1] for a in d["areas"]]),
             pts=d["points"], pxy=np.array([p[1:3] for p in d["points"]]), sea=d["sea"],
             ter=np.load(RAW / "terrain.npy", mmap_mode="r"), sat=opt("sat/s2.npy"), chm=opt("sat/canopy.npy"), hm=np.load(RAW / "hmosaic.npy", mmap_mode="r"))

def corridor(d):
    """Ground the suburban trains and their platforms need: satellite outlines take station roofs for houses."""
    up = np.array([shapely.linestrings(r["xy"]) for r in d["roads"] if r["c"] in (31, 32) and r["bridge"]]); tree = shapely.STRtree(up); out = list(shapely.buffer(up, 3.2, cap_style="flat"))
    for _, _, x, y, _ in d["metro"]: # elevated metro stations: 120 m of platforms on either side
        p = shapely.points(x, y); near = tree.query(p.buffer(80)); near = near[shapely.distance(up[near], p) < 40]
        if len(near): out += [shapely.buffer(g, 9.5, cap_style="flat") for g in shapely.get_parts(shapely.intersection(shapely.union_all(up[tree.query(p.buffer(64))]), p.buffer(64))) if g.length > 5]
    for l in json.loads(gzip.decompress((OUT / "rail.bin").read_bytes())):
        Q = np.array(l["pts"]).reshape(-1, 4); P = Q[:, :2] + [OX, OY]; t = np.gradient(P, axis=0); back = P + np.column_stack([t[:, 1], -t[:, 0]]) / np.hypot(*t.T)[:, None] * Q[:, 3:]
        for line in map(shapely.linestrings, (P, back)): # there on the left track, back on the right one
            out += [shapely.buffer(shapely.ops.substring(line, a, a + 300), 2.5, cap_style="flat") for a in range(0, int(line.length), 300)]
            out += [shapely.buffer(shapely.ops.substring(line, max(0, m - 135), m + 135), 7.6, cap_style="flat") for m in (line.project(shapely.points(x + OX, y + OY)) for _, _, x, y in l["stops"])]
    return np.array(out, object)

def parts(g, dim):
    return [p for p in shapely.get_parts(shapely.get_parts(g)) if shapely.get_dimensions(p) == dim and not p.is_empty]

def load(cx, cy):
    fs = sorted((RAW / f"chunks/{cx}_{cy}").glob("*.pkl")); L = [pickle.load(open(f, "rb")) for f in fs]
    if not L: return None
    wkb, h, kind, names, osm = (np.concatenate([l[i] for l in L]) for i in range(5))
    return shapely.simplify(shapely.make_valid(shapely.from_wkb(wkb)), .35), h, kind, names, osm

def heights(geo, x0, y0):
    """75th-percentile satellite height under each footprint; 0 where nothing was measured."""
    M = 32; W2 = (PACK + 2 * M) // 2
    ids = rasterize(zip(geo, range(1, len(geo) + 1)), (W2, W2), transform=from_origin(x0 - M, y0 + PACK + M, 2, 2), dtype="i4")[::-1]
    r0, c0 = (y0 - M - PY0 * PACK) // 4, (x0 - M - PX0 * PACK) // 4; n = W2 // 2
    a = np.zeros((n, n), "u2"); s = G["hm"][max(r0, 0):r0 + n, max(c0, 0):c0 + n]; a[max(-r0, 0):max(-r0, 0) + s.shape[0], max(-c0, 0):max(-c0, 0) + s.shape[1]] = s
    a = a.repeat(2, 0).repeat(2, 1); m = (ids > 0) & (a > 0); i, v = ids[m], a[m]
    out = np.zeros(len(geo)); o = np.lexsort((v, i)); i, v = i[o], v[o]
    u, st, c = np.unique(i, return_index=True, return_counts=True); out[u - 1] = v[st + (c * 3) // 4] / 10
    miss = np.flatnonzero(out == 0); p = shapely.get_coordinates(shapely.point_on_surface(geo[miss])) if len(miss) else np.zeros((0, 2))
    q = ((p - [x0 - M, y0 - M]) // 2).astype(int).clip(0, W2 - 1); out[miss] = a[q[:, 1], q[:, 0]] / 10
    return out

def clear_roads(geo):
    """Satellite outlines spill onto streets: trim them back so every street stays rideable."""
    hit = shapely.STRtree(geo).query(G["buf"], predicate="intersects") if len(geo) else np.zeros((2, 0), int)
    if not hit.shape[1]: return geo
    o = np.argsort(hit[1]); b, st = np.unique(hit[1][o], return_index=True)
    road = np.array([shapely.union_all(G["buf"][x]) for x in np.split(hit[0][o], st[1:])])
    cut = shapely.difference(geo[b], road); was = shapely.area(geo[b])
    for k, i in enumerate(b):
        g = max(parts(cut[k], 2), key=lambda p: p.area, default=None)
        geo[i] = g if g is not None and g.area > max(8, .3 * was[k]) else None
    return geo

def infill(geo, x0, y0, px, py):
    """Houses the outline data missed: wherever the satellite saw a building and no outline exists, cut that block into plots along its street."""
    a = np.asarray(G["hm"][(py - PY0) * 256:(py - PY0) * 256 + 256, (px - PX0) * 256:(px - PX0) * 256 + 256]).repeat(2, 0).repeat(2, 1); T = Affine(2, 0, x0, 0, 2, y0)
    if not (a > 25).any(): return geo[:0]
    box = shapely.box(x0, y0, x0 + PACK, y0 + PACK); near = G["tree"].query(box.buffer(30)); R = [G["R"][i] for i in near]
    road = shapely.buffer(shapely.force_2d(G["geo"][near]), [r["w"] / 2 + (3 if r["bridge"] or r["c"] >= 30 else .4) for r in R], quad_segs=2); taken = np.concatenate([geo, road, G["free"][G["freetree"].query(box)]])
    m = (a > 25) & (rasterize(((g, 1) for g in taken if not g.is_empty), a.shape, transform=T, dtype="u1") == 0) if len(taken) else a > 25
    m = binary_opening(m, np.ones((3, 3))).astype("u1")
    if not m.any(): return geo[:0]
    P = shapely.from_geojson([json.dumps(g) for g, v in shapes(m, m.astype(bool), transform=T)]); P = shapely.simplify(shapely.buffer(shapely.buffer(P, 2, join_style="mitre"), -1.6, join_style="mitre"), 1.4); P = P[shapely.area(P) > 20]
    tree, out, rng = shapely.STRtree(taken), [], np.random.default_rng(px * 4096 + py); lines = shapely.force_2d(G["geo"][near]); ways = [i for i, r in enumerate(R) if r["c"] <= 8]; ltree = shapely.STRtree(lines[ways]) if ways else None
    for p in P:
        hit = tree.query(p, predicate="intersects"); p = shapely.difference(p, shapely.buffer(shapely.union_all(taken[hit]), .12)) if len(hit) else p
        for q in parts(p, 2):
            if q.area < 20: continue
            t = 0.
            if ltree is not None: l = lines[ways[ltree.nearest(q)]]; s = l.project(q.centroid); u, v = l.interpolate(max(0, s - 6)), l.interpolate(s + 6); t = np.arctan2(v.y - u.y, v.x - u.x)
            c, C, D = np.array(q.centroid.coords[0]), np.cos(t), np.sin(t); w = shapely.transform(q, lambda a: np.column_stack([(a[:, 0] - c[0]) * C + (a[:, 1] - c[1]) * D, (a[:, 1] - c[1]) * C - (a[:, 0] - c[0]) * D])); ax, ay, bx, by = w.bounds
            X = np.r_[ax, ax + np.cumsum(rng.uniform(6.5, 11, int((bx - ax) / 6.5) + 1))]; Y = np.r_[ay, ay + np.cumsum(rng.uniform(9, 15, int((by - ay) / 9) + 1))]; X[-1] = max(X[-1], bx + 1); Y[-1] = max(Y[-1], by + 1); i, j = np.meshgrid(range(len(X) - 1), range(len(Y) - 1))
            cells = shapely.intersection(w, shapely.box(X[i], Y[j], X[i + 1], Y[j + 1]).ravel()); out += [shapely.transform(g, lambda a: np.column_stack([a[:, 0] * C - a[:, 1] * D + c[0], a[:, 0] * D + a[:, 1] * C + c[1]])) for g in parts(shapely.simplify(cells, .5), 2) if g.area > 16]
    return np.array(out, object)

def ring_cols(polys):
    nr = [1 + len(p.interiors) for p in polys]; rings = [np.asarray(r.coords)[:-1, :2] for p in polys for r in (p.exterior, *p.interiors)]
    return nr, [len(r) for r in rings], np.concatenate(rings) if rings else np.zeros((0, 2))

def morton(x, y):
    k = np.zeros(len(x), "i8")
    for b in range(7): k |= ((x >> b) & 1) << (2 * b) | ((y >> b) & 1) << (2 * b + 1)
    return k

def pack(px, py, B):
    x0, y0 = px * PACK, py * PACK; box = shapely.box(x0, y0, x0 + PACK, y0 + PACK); O = np.array([x0, y0])
    r, c = (py - PY0) * PACK // CELL, (px - PX0) * PACK // CELL; n = PACK // CELL + 1; ter = np.asarray(G["ter"][r:r + n, c:c + n])
    dm = lambda a: np.round((a - O) * 10).astype("i4")
    names, nidx = [], {}
    def nm(s):
        if not s: return 0
        if s not in nidx: names.append(s); nidx[s] = len(names)
        return nidx[s]
    cols = {"ter": (np.round(ter * 10).ravel(), True)}; tall = []; stat = np.zeros(4, int)
    if G["sat"] is not None: # real ground colour, one sample every 16 m
        r, c = (py - PY0) * 64, (px - PX0) * 64; a = np.pad(np.asarray(G["sat"][:, max(r - 1, 0):r + 65, max(c - 1, 0):c + 65]).astype(float), ((0, 0), (int(r == 0), 1), (int(c == 0), 1)), mode="edge")[:, :66, :66]
        for k, n_ in enumerate(("sr", "sg", "sb")): q = a[k]; cols[n_] = (((q[:-1, :-1] + q[1:, :-1] + q[:-1, 1:] + q[1:, 1:]) / 16).astype("i4").ravel(), True)
    if G["chm"] is not None: # trees where the canopy map sees crowns
        r, c = (py - PY0) * 256, (px - PX0) * 256; a = np.asarray(G["chm"][r:r + 256, c:c + 256]).astype("f4"); rng = np.random.default_rng(px * 4096 + py); b = a + rng.random(a.shape) * .5; ys, xs = np.nonzero((b == maximum_filter(b, 3)) & (a >= 3)); 
        if len(ys) > 2600: k = np.sort(rng.choice(len(ys), 2600, False)); ys, xs = ys[k], xs[k]
        if len(ys): cols |= {"tx": (xs * 40 + rng.integers(4, 36, len(xs)), False), "ty": (ys * 40 + rng.integers(4, 36, len(ys)), True), "th": (np.minimum(a[ys, xs], 25) * 10, False)}
    # buildings
    geo = np.zeros(0, object)
    if B is not None and len(B[0]):
        geo, h, kind, bn, osm = B; new = infill(geo, x0, y0, px, py); n = len(new); stat[3] = n
        if n: geo, h, kind, bn, osm = np.concatenate([geo, new]), np.r_[h, np.full(n, np.nan)], np.r_[kind, np.zeros(n, "u1")], np.r_[bn, np.full(n, "", object)], np.r_[osm, np.zeros(n, bool)]
    if len(geo):
        hh = heights(geo, x0, y0); est = np.isnan(h) | (h < 2)
        med = np.median(hh[hh > 2]) if (hh > 2).any() else 3.5
        area = shapely.area(geo); guess = np.where(hh > 1.5, hh, np.where(area < 25, 2.8, min(med, 6)))
        guess = np.minimum(guess, 6 + np.sqrt(area) * 3); h = np.clip(np.where(est, np.maximum(guess, 2.6), h), 2, 320)
        j = G["cuttree"].query(box.buffer(60)); G["buf"] = shapely.buffer(shapely.force_2d(G["geo"][G["cut"][j]]), [G["R"][i]["w"] / 2 + .3 for i in G["cut"][j]], quad_segs=2); G["buf"] = np.concatenate([G["buf"], G["free"][G["freetree"].query(box.buffer(60))]])
        geo = clear_roads(geo.copy()); ok = np.array([g is not None and g.geom_type == "Polygon" and g.area > 6 for g in geo], bool)
        stat[:3] = len(geo), ok.sum(), (~est & ok).sum()
        geo, h, kind, bn, est = geo[ok], h[ok], kind[ok], bn[ok], est[ok]
        q = shapely.get_coordinates(shapely.centroid(geo)) - O; o = np.argsort(morton(*(q // 8).astype(int).clip(0, 127).T), kind="stable")
        geo, h, kind, bn, est = geo[o], h[o], kind[o], bn[o], est[o]
        for g, a in zip(geo[h > 18], h[h > 18]):
            c4 = np.asarray(shapely.minimum_rotated_rectangle(g).exterior.coords); e1, e2 = c4[1] - c4[0], c4[2] - c4[1]
            tall.append([*c4[:4].mean(0), np.hypot(*e1), np.hypot(*e2), np.arctan2(e1[1], e1[0]), a])
        nr, nv, xy = ring_cols(geo); xy = dm(xy)
        cols |= {"bn": (nr, 0), "br": (nv, 0), "bx": (xy[:, 0], 1), "by": (xy[:, 1], 1), "bh": (np.round(h * 10), 0), "bk": (kind + 32 * est, 0)}
    # roads, rails, waterways, runways
    rows, xyz = [], []
    j = np.sort(G["tree"].query(box, predicate="intersects"))
    for i in j:
        R = G["R"][i]; g = G["geo"][i]
        for p in [g] if box.contains(g) else parts(shapely.line_merge(shapely.intersection(g, box)), 1):
            c3 = shapely.get_coordinates(p, include_z=True)
            if len(c3) < 2: continue
            rows.append((len(c3), R["c"], round(R["w"] * 5), R["bridge"] + 2 * R["one"] + 4 * R["unpaved"], nm(R["name"] or R["ref"]))); xyz.append(c3)
    for i in G["ltree"].query(box, predicate="intersects"):
        L, k, w = G["lines"][i]
        for p in parts(shapely.line_merge(shapely.intersection(shapely.LineString(L), box)), 1):
            c3 = np.column_stack([shapely.get_coordinates(p), np.zeros(shapely.get_num_coordinates(p))]); rows.append((len(c3), k, min(round(w * 5), 2000), 0, 0)); xyz.append(c3)
    if rows:
        q = np.vstack(xyz); a = np.array(rows); xy = dm(q[:, :2])
        cols |= {"rn": (a[:, 0], 0), "rc": (a[:, 1], 0), "rw": (a[:, 2], 0), "rf": (a[:, 3], 0), "ri": (a[:, 4], 0), "rx": (xy[:, 0], 1), "ry": (xy[:, 1], 1), "rz": (np.round(q[:, 2] * 10), 1)}
    # ground areas, biggest first so small ones paint on top; 0 = sea
    A = [(0, p) for p in parts(shapely.intersection(G["sea"], box), 2)]
    for i in G["atree"].query(box, predicate="intersects"):
        A += [(G["areas"][i][0], p) for p in parts(shapely.simplify(shapely.intersection(G["areas"][i][1], box), .5), 2) if p.area > 15]
    if A:
        A.sort(key=lambda a: (a[0] == 0, a[0] in (1, 3), -a[1].area)); nr, nv, xy = ring_cols([a[1] for a in A]); xy = dm(xy)
        cols |= {"ak": ([a[0] for a in A], 0), "an": (nr, 0), "ar": (nv, 0), "ax": (xy[:, 0], 1), "ay": (xy[:, 1], 1)}
    s = np.flatnonzero((G["pxy"][:, 0] >= x0) & (G["pxy"][:, 0] < x0 + PACK) & (G["pxy"][:, 1] >= y0) & (G["pxy"][:, 1] < y0 + PACK))
    if len(s): xy = dm(G["pxy"][s]); cols |= {"pk": ([G["pts"][i][0] for i in s], 0), "px": (xy[:, 0], 1), "py": (xy[:, 1], 1), "pi": ([nm(G["pts"][i][3]) for i in s], 0)}
    label = [[i, x] for i, x in enumerate(bn) if x] if len(geo) else []
    b = encode({"names": names, "bnames": label}, cols); f = f"{px}_{py}.bin"; (OUT / f).write_bytes(b)
    return f"{px}_{py}", len(b), hashlib.md5(b).hexdigest()[:6], tall, stat

def chunk(k):
    if not G: init()
    B = load(*k); res = []
    if B is not None: pc = shapely.get_coordinates(shapely.centroid(B[0])) // PACK
    for px in range(k[0] * CH, k[0] * CH + CH):
        for py in range(k[1] * CH, k[1] * CH + CH):
            if not (PX0 <= px < PX1 and PY0 <= py < PY1): continue
            box = shapely.box(px * PACK, py * PACK, px * PACK + PACK, py * PACK + PACK)
            if G["sea"].contains(box): continue
            s = None if B is None else (pc[:, 0] == px) & (pc[:, 1] == py)
            res.append(pack(px, py, None if s is None else tuple(b[s] for b in B)))
    return res

def metro(d):
    """Each metro route as one path with true heights, the lines still being built, and the stations."""
    gz = lambda n, o: (OUT / n).write_bytes(gzip.compress(json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))
    ter_ = np.load(RAW / "terrain.npy", mmap_mode="r"); hgt = lambda xy: np.asarray(ter_)[((xy[:, 1] - PY0 * PACK) / CELL).astype(int).clip(0, ter_.shape[0] - 1), ((xy[:, 0] - PX0 * PACK) / CELL).astype(int).clip(0, ter_.shape[1] - 1)]
    out = []
    for name, colour, ws in d["routes"]:
        path = []; under = []
        for i in ws:
            R = d["roads"][i]; q = R["xyz"] if "xyz" in R else np.column_stack([R["xy"], np.zeros(len(R["xy"]))])
            if path and np.hypot(*(q[-1, :2] - path[-1][:2])) < np.hypot(*(q[0, :2] - path[-1][:2])): q = q[::-1]
            if path and np.hypot(*(q[0, :2] - path[-1][:2])) > 400: continue
            path += list(q); under += [R["tunnel"]] * len(q)
        if len(path) < 20: continue
        P = np.array(path); keep = np.r_[True, np.hypot(*np.diff(P[:, :2], axis=0).T) > .5]; P, U = P[keep], np.array(under)[keep]; s_ = np.r_[0, np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T))]
        g = np.arange(0, s_[-1], 20.); X, Y, Z, Q = (np.interp(g, s_, v) for v in (P[:, 0], P[:, 1], P[:, 2], U.astype(float))); Q = Q > .5; D = np.full(len(g), 1e9)
        for r_ in (range(len(g)), range(len(g) - 1, -1, -1)):
            run = 1e9
            for k in r_: run = 0 if not Q[k] else run + 20; D[k] = min(D[k], run)
        Z = np.where(Q, -np.minimum(14, .035 * D), Z); xy = np.column_stack([X, Y]); out.append(dict(name=name, colour=colour, pts=np.round(np.column_stack([X - OX, Y - OY, np.where(Q, hgt(xy) + Z, hgt(xy) + Z)]), 1).ravel().tolist()))
    print("metro routes", [(o["name"][:40], len(o["pts"]) // 3 * 20) for o in out])
    works = [np.round(np.column_stack([R["xyz"][:, :2] - [OX, OY], R["xyz"][:, 2] + hgt(R["xyz"])]), 1).ravel().tolist() for R in d["roads"] if R["c"] == 32 and "xyz" in R]
    gz("metro.bin", dict(routes=out, works=works, stations=[[n, ta, round(x - OX), round(y - OY), o] for n, ta, x, y, o in d["metro"]]))

SUBURBAN = { # stops in order; the names are those on the map, "Name@x,y" gives a place for the four stations the map lacks (from bus stops and suburbs of the same name)
    "South Line": "Chennai Beach@423291,1447677|Chennai Fort@422270,1446440|Chennai Park|Chennai Egmore|Chetpet|Nungambakkam|Kodambakkam|Mambalam|Saidapet|Guindy|Saint Thomas Mount|Palavanthangal|Meenambakkam|Tirusulam|Pallavaram|Chromepet|Tambaram Sanatorium|Tambaram|Perungalattur|Vandalur|Kilambakkam|Urappakkam|Guduvancheri|Potheri|Kattangulathur|Maraimalai Nagar Kamarajar|Singaperumal Koil|Paranur|Chengalpatttu Junction",
    "MRTS": "Chennai Beach@423291,1447677|Chennai Fort@422270,1446440|Chennai Park Town|Chintadaripet|Chepauk|Thiruvallikeni|Light House|Mundakakanni Amman Koil|Thirumayilai|Mandaveli|Greenways Road|Kotturpuram|Kasturiba Nagar|Indira Nagar|Tiruvanmiyur|Taramani|Perungudi|Velachery|Puzhudivakkam|Adambakkam|St. Thomas Mount MRTS",
    "West Line": "Puratchi Thalaivar Dr. M. G. Ramachandran Central|Basin Bridge@420941,1448563|Vyasarpadi Jeeva|Perambur|Perambur Carriage Works|Perambur Loco Works|Villivakkam@414261,1448990|Korattur|Pattaravakkam|Ambattur|Thirumullaivoyal|Annanur|Avadi|Hindu College|Pattabiram|Nemilicherry|Tiruninravur|Veppampattu|Sevvapet Road|Putlur|Tiruvallur",
    "North Line": "Puratchi Thalaivar Dr. M. G. Ramachandran Central|Basin Bridge@420941,1448563|Korukkupet|Tondiarpet|V.O.C. Nagar|Tiruvottiyur|Wimco Nagar|Kathivakkam|Ennore|Attippattu|Nandiambakkam|Minjur|Anuppambattu|Ponneri|Kavaraippettai|Gummidipundi"}
TA = {"Chennai Beach": "சென்னை கடற்கரை", "Chennai Fort": "சென்னை கோட்டை", "Basin Bridge": "பேசின் பிரிட்ஜ்", "Villivakkam": "வில்லிவாக்கம்"}

def rail(d):
    """The suburban lines: the shortest way along the mapped tracks from each station to the next, with heights."""
    import heapq
    ter_ = np.load(RAW / "terrain.npy", mmap_mode="r"); hgt = lambda xy: np.asarray(ter_)[((xy[:, 1] - PY0 * PACK) / CELL).astype(int).clip(0, ter_.shape[0] - 1), ((xy[:, 0] - PX0 * PACK) / CELL).astype(int).clip(0, ter_.shape[1] - 1)]
    pos, to = {}, {}
    for R in d["roads"]:
        if R["c"] != 30 or R["tunnel"]: continue
        run = lambda q: np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))]; z = np.interp(run(np.asarray(R["xy"])), run(R["xyz"]), R["xyz"][:, 2]) if "xyz" in R else np.zeros(len(R["xy"])); assert len(R["n"]) == len(R["xy"])
        for i, n in enumerate(R["n"]): pos.setdefault(n, (*R["xy"][i], z[i]))
        side = 2.5 if any(k in (R["name"] or "") for k in ("Siding", "Port", "ICF", "EID")) else 1.
        for a, b in zip(R["n"], R["n"][1:]): w = np.hypot(pos[a][0] - pos[b][0], pos[a][1] - pos[b][1]) * side; to.setdefault(a, []).append((b, w)); to.setdefault(b, []).append((a, w))
    ids = list(pos); XY = np.array([pos[i][:2] for i in ids]); at = {}
    from scipy.spatial import cKDTree
    for i, j in cKDTree(XY).query_pairs(26.): # crossing to a neighbouring track where the map has no switch
        a, b = ids[i], ids[j]; w = 120 + 9 * np.hypot(*(XY[i] - XY[j]))
        if abs(pos[a][2] - pos[b][2]) < 1.5: to[a].append((b, w)); to[b].append((a, w))
    for k, x, y, name, ta in ((p[0], p[1], p[2], p[3], p[4]) for p in d["points"] if p[0] == 3): at[name] = (x, y, ta)
    T = [R for R in d["roads"] if R["c"] == 30 and not R["tunnel"]]; tr = np.array([shapely.linestrings(R["xyz"] if "xyz" in R else np.column_stack([R["xy"], np.zeros(len(R["xy"]))])) for R in T]); tt = shapely.STRtree(tr)
    def pair(P, Z):
        """Move the way out onto the left of the two real tracks; returns it and the distance to the right one, where the way back runs."""
        d_ = np.gradient(P, axis=0); n = np.column_stack([d_[:, 1], -d_[:, 0]]) / np.hypot(*d_.T)[:, None]; L, Rr = np.full(len(P), np.nan), np.full(len(P), np.nan)
        for i, (p, m) in enumerate(zip(P, n)):
            ray = shapely.linestrings([p - 13 * m, p + 13 * m]); o = []
            for j in tt.query(ray, predicate="intersects"):
                for q in shapely.get_parts(shapely.intersection(tr[j], ray)):
                    if q.geom_type == "Point" and abs((q.z if q.has_z else 0) - Z[i]) < 1.5: o.append((np.array([q.x, q.y]) - p) @ m)
            R_ = [v for v in o if v > 3]; L_ = [v for v in o if v < -3]; Rr[i] = min(R_, default=np.nan); L[i] = max(L_, default=np.nan)
        from scipy.ndimage import median_filter, uniform_filter1d
        right = median_filter((~np.isnan(Rr) | np.isnan(L)).astype(float), 41, mode="nearest") > .5; base = np.where(right, 0, np.where(np.isnan(L), 0, L)); g = np.where(right, Rr, -L)
        ok = ~np.isnan(g); g = np.interp(np.arange(len(g)), np.flatnonzero(ok), g[ok]) if ok.any() else np.full(len(g), 4.3)
        f = lambda v: uniform_filter1d(uniform_filter1d(median_filter(v, 25, mode="nearest"), 9, mode="nearest"), 5, mode="nearest")
        return P + n * f(base)[:, None], np.clip(f(g), 3.9, 12)
    def way(a, b, last):
        best, back, heap = {a: 0.}, {}, [(0., a)]
        while heap:
            c, u = heapq.heappop(heap)
            if u == b: break
            if c > best[u]: continue
            for v, w in to[u]:
                p = back.get(u, last)
                if p is not None: # trains do not turn on the spot
                    A, B, C = pos[p], pos[u], pos[v]; f = (B[0] - A[0]) * (C[0] - B[0]) + (B[1] - A[1]) * (C[1] - B[1])
                    if f < 0: continue
                if c + w < best.get(v, 1e18): best[v] = c + w; back[v] = u; heapq.heappush(heap, (c + w, v))
        if b not in back: return None
        out = [b]
        while out[-1] != a: out.append(back[out[-1]])
        return out[::-1]
    lines = []
    for name, stops in SUBURBAN.items():
        path, S = [], []
        for s in stops.split("|"):
            n, _, q = s.partition("@"); x, y = map(float, q.split(",")) if q else at[n][:2]; D = np.hypot(XY[:, 0] - x, XY[:, 1] - y); near = [ids[i] for i in np.argsort(D)[:60] if D[i] < max(170, D.min() + 40)]; ta = TA.get(n) or (at[n][2] if n in at else "")
            if not path: path = [near[0]]
            else:
                go = [w for w in (way(path[-1], c, path[-2] if len(path) > 1 else None) for c in near[:14]) if w]
                if not go: print(name, "no way to", n); continue
                w = min(go, key=lambda w: sum(np.hypot(pos[a][0] - pos[b][0], pos[a][1] - pos[b][1]) for a, b in zip(w, w[1:])) + 3 * np.hypot(pos[w[-1]][0] - x, pos[w[-1]][1] - y)); path += w[1:]
            S.append([n.replace("Puratchi Thalaivar Dr. M. G. Ramachandran Central", "Chennai Central").replace("Chengalpatttu", "Chengalpattu").replace(" MRTS", ""), ta if "ராமச்சந்திரன்" not in ta else "சென்னை சென்ட்ரல்", round(x - OX), round(y - OY)])
        P = np.array([pos[i] for i in path]); keep = np.r_[True, np.hypot(*np.diff(P[:, :2], axis=0).T) > .5]; P = P[keep]; s_ = np.r_[0, np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T))]; g = np.arange(0, s_[-1], 20.); X, Y, Z = (np.convolve(np.pad(np.interp(g, s_, P[:, k]), 2, 'edge'), [.1, .22, .36, .22, .1], 'valid') for k in range(3)); xy, gap = pair(np.column_stack([X, Y]), Z); X, Y = xy.T
        t = np.arctan2(np.diff(Y), np.diff(X)); turn = np.abs(np.angle(np.exp(1j * np.diff(t)))); z = hgt(xy) + Z; z = np.convolve(np.pad(z, 4, "edge"), np.ones(9) / 9, "valid")
        print(name, len(S), "stops", round(s_[-1] / 1000, 1), "km, sharpest turn", round(np.degrees(turn.max())), "deg, steepest", round(np.abs(np.diff(z)).max() / 20 * 100, 1), "%"); lines.append(dict(name=name, stops=S, pts=np.round(np.column_stack([X - OX, Y - OY, z, gap]), 1).ravel().tolist()))
    (OUT / "rail.bin").write_bytes(gzip.compress(json.dumps(lines, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))

def city(manifest, tall):
    """Files for the whole region: the map screen, fast travel and the distant skyline."""
    d = base(); gz = lambda n, o: (OUT / n).write_bytes(gzip.compress(json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode(), 9, mtime=0))
    rel = lambda a: np.round(np.asarray(a)[:, :2] - [OX, OY]).astype(int).ravel().tolist()
    inside = lambda x, y: f"{int(x//PACK)}_{int(y//PACK)}" in manifest
    roads = [[r["c"], rel(shapely.get_coordinates(shapely.simplify(shapely.LineString(r["xy"]), 12)))] for r in d["roads"] if r["c"] <= 4 or r["c"] >= 30 and r["c"] != 32]
    water = [rel(p.exterior.coords) for k, g, _ in d["areas"] if k == 1 for p in parts(shapely.simplify(g, 15), 2) if p.area > 60000]
    box = shapely.box(PX0 * PACK, PY0 * PACK, PX1 * PACK, PY1 * PACK); land = [rel(p.exterior.coords) for p in parts(shapely.simplify(shapely.difference(box, d["sea"]), 10), 2) if p.area > 20000]
    seen, stops = set(), []
    for p in d["points"]:
        if p[0] in (2, 3) and p[3] and inside(p[1], p[2]):
            k = (p[0], p[3].lower(), int(p[1] // 400), int(p[2] // 400))
            if k not in seen: seen.add(k); stops.append([p[0], p[3], round(p[1] - OX), round(p[2] - OY)])
    places = [[t, n or ta, ta, round(x - OX), round(y - OY)] for t, n, ta, x, y, _ in d["places"] if (n or ta) and inside(x, y)]
    gz("city.bin", dict(roads=roads, water=water, land=land, places=places, stops=stops))
    metro(d)
    if opt("sat/s2.npy") is not None:
        from PIL import Image
        a = opt("sat/s2.npy")[:, ::4, ::4]; Image.fromarray(np.moveaxis(np.asarray(a), 0, 2)[::-1]).save(OUT.parent / "art/region.webp", quality=82)
    t = np.array(tall).reshape(-1, 6); t[:, 0] -= OX; t[:, 1] -= OY
    ter = np.load(RAW / "terrain.npy", mmap_mode="r")[::16, ::16]
    (OUT / "far.bin").write_bytes(gzip.compress(np.array([len(t), *ter.shape[::-1]], "<f4").tobytes() + ter.astype("<f4").tobytes() + t.astype("<f4").tobytes(), 9, mtime=0))
    print("places", len(places), "stops", len(stops), "tall buildings", len(t))

if __name__ == "__main__":
    if sys.argv[1:] in (["metro"], ["rail"]): globals()[sys.argv[1]](base()); sys.exit()
    t = time.time(); only = [tuple(map(int, a.split("_"))) for a in sys.argv[1:]]; OUT.mkdir(parents=True, exist_ok=True)
    ks = only or [(x, y) for x in range(PX0 // CH, (PX1 - 1) // CH + 1) for y in range(PY0 // CH, (PY1 - 1) // CH + 1)]
    if not only: [f.unlink() for f in OUT.glob("*.bin")]; rail(base()) # first: houses make way for it
    res = []
    with Pool(3 if len(ks) > 1 else 1, init) as p:
        for i, r in enumerate(p.imap_unordered(chunk, ks)):
            res += r
            if i % 20 == 0: print(f"{i+1}/{len(ks)} chunks, {len(res)} squares, {time.time()-t:.0f}s", flush=True)
    M = {k: [n, h] for k, n, h, _, _ in res}; st = sum(r[4] for r in res)
    city(M, [x for r in res for x in r[3]])
    v = hashlib.md5(json.dumps(sorted(M.items())).encode()).hexdigest()[:8]
    (OUT / "manifest.json").write_text(json.dumps(dict(version=v, pack=PACK, origin=[OX, OY], far=[PX0, PY0, 512], edge=[PX0 * PACK - OX, OY - PY1 * PACK, (PX1 - PX0) * PACK, (PY1 - PY0) * PACK], packs={k: h for k, (_, h) in M.items()}), separators=(",", ":")))
    print(f"squares {len(M)}, {sum(n for n, _ in M.values())/1e6:.0f} MB, biggest {max(n for n, _ in M.values())/1e3:.0f} KB; buildings {st[0]} found, {st[1]} kept, {st[2]} with recorded height, {st[3]} recovered from the height map; {time.time()-t:.0f}s")
