"""Read the OSM extracts once and keep what the world needs, in metres. Output: data/raw/osm.pkl"""
import pickle, sys, time
import numpy as np, osmium, shapely
from pyproj import Transformer
from region import *

T = Transformer.from_crs("EPSG:4326", CRS, always_xy=True)
def utm(a): return np.column_stack(T.transform(a[:, 0], a[:, 1]))

ROAD = {k: i for i, k in enumerate("motorway trunk primary secondary tertiary unclassified residential living_street service "
        "track pedestrian footway path steps cycleway construction".split()) if k != "construction"}
WIDTH = [11, 10, 9, 8, 7, 5.5, 5, 4, 3.8, 3, 4, 2, 1.6, 2, 2]
RAIL = {"works": 32, "rail": 30, "subway": 31, "light_rail": 31, "monorail": 31, "narrow_gauge": 30}
WATERWAY = {"river": (40, 30), "canal": (41, 12), "stream": (42, 4), "drain": (43, 3), "ditch": (43, 2)}
AREA = {("natural", "water"): 1, ("landuse", "reservoir"): 1, ("landuse", "basin"): 1, ("waterway", "riverbank"): 1,
        ("natural", "wetland"): 2, ("natural", "beach"): 3, ("natural", "sand"): 3, ("natural", "wood"): 4, ("landuse", "forest"): 4,
        ("natural", "scrub"): 5, ("natural", "grassland"): 6, ("landuse", "grass"): 6, ("landuse", "meadow"): 6, ("landuse", "recreation_ground"): 6,
        ("leisure", "park"): 7, ("leisure", "garden"): 7, ("leisure", "golf_course"): 7, ("landuse", "farmland"): 8, ("landuse", "farm"): 8,
        ("landuse", "orchard"): 9, ("landuse", "plantation"): 9, ("landuse", "salt_pond"): 10, ("landuse", "aquaculture"): 11,
        ("leisure", "pitch"): 12, ("leisure", "stadium"): 12, ("landuse", "industrial"): 13, ("landuse", "commercial"): 14, ("landuse", "retail"): 14,
        ("landuse", "residential"): 15, ("landuse", "cemetery"): 16, ("aeroway", "apron"): 17, ("landuse", "quarry"): 18, ("natural", "bare_rock"): 18,
        ("amenity", "parking"): 17, ("amenity", "school"): 19, ("amenity", "college"): 19, ("amenity", "university"): 19, ("amenity", "hospital"): 19,
        ("landuse", "military"): 20, ("leisure", "swimming_pool"): 21}
POINT = {("natural", "tree"): 1, ("highway", "bus_stop"): 2, ("railway", "station"): 3, ("railway", "halt"): 3, ("highway", "traffic_signals"): 4,
         ("highway", "street_lamp"): 5, ("power", "tower"): 6, ("power", "pole"): 7, ("amenity", "place_of_worship"): 8, ("natural", "peak"): 9,
         ("man_made", "lighthouse"): 10, ("tourism", "attraction"): 11, ("historic", "monument"): 11, ("man_made", "water_tower"): 12, ("barrier", "toll_booth"): 13}
PLACE = {"city", "town", "suburb", "village", "neighbourhood", "hamlet", "quarter", "island"}
KEYS = ["highway", "railway", "waterway", "natural", "landuse", "leisure", "aeroway", "amenity", "place", "power", "man_made", "tourism", "historic", "barrier", "route"]

METRO_OPEN = {"poonamallee bypass", "poonamallee bus stand", "poonamallee government hospital", "karayanchavadi", "kumananchavadi", "kattupakkam", "iyappanthangal", "thelliyaragaram", "porur bypass", "porur junction", "vadapalani (yellow line)"}
METRO_BLUE_GREEN = {n.lower() for n in """Wimco Nagar Depot|Wimco Nagar|Thiruvottriyur|Thiruvottiyur Theradi|Kaladipet|Tollgate|New Washermanpet|Tondiarpet|Sir Theagaraya College|Washermanpet|Mannadi|High Court|Central Metro|Government Estate|LIC|Thousand Lights|AG-DMS|Teynampet|Nandanam|Saidapet|Little Mount|Guindy|Alandur|Nanganallur Road|Meenambakkam|Chennai International Airport|Egmore|Nehru Park|Kilpauk|Pachaiyappa's College|Shenoy Nagar|Anna Nagar East|Anna Nagar Tower|Thirumangalam|Koyambedu|CMBT|Arumbakkam|Vadapalani (Green Line)|Ashok Nagar|Ekkattuthangal|St. Thomas Mount Metro""".split("|")}

def num(s, d=None):
    try: return float(s.split(";")[0].split()[0])
    except Exception: return d
def first(t, table): return next((v for (k, x), v in table.items() if t.get(k) == x), None)

def main():
    roads, lines, areas, coast, points, places, seen, metro, routes, mw = [], [], [], [], [], [], set(), [], [], {}
    wkb = osmium.geom.WKBFactory()
    near = lambda lon, lat: W - .05 < lon < E + .05 and S - .05 < lat < N + .05
    for f in sorted(RAW.glob("*.osm.pbf")):
        t0 = time.time()
        for o in osmium.FileProcessor(str(f)).with_areas().with_filter(osmium.filter.KeyFilter(*KEYS)):
            t = o.tags; name = t.get("name:en") or t.get("name") or ""
            if o.is_node():
                if not near(o.location.lon, o.location.lat) or ("n", o.id) in seen: continue
                seen.add(("n", o.id)); xy = T.transform(o.location.lon, o.location.lat)
                if t.get("place") in PLACE: places.append((t["place"], name, t.get("name:ta") or "", *xy, num(t.get("population", ""), 0) or 0))
                k = first(t, POINT)
                if k == 3 and "Chennai Metro" in t.get("network", ""): metro.append((name, t.get("name:ta") or "", *xy, name.lower() in METRO_BLUE_GREEN or name.lower() in METRO_OPEN)); k = 14
                if k: points.append((k, *xy, name, t.get("name:ta") or ""))
            elif o.is_way():
                h, r, w, a = t.get("highway"), t.get("railway"), t.get("waterway"), t.get("aeroway")
                works = r == "construction" and (t.get("construction") == "subway" or any(k in name for k in ("Line 3:", "Line 5:", "Yellow Line")))
                if works: r = "works"
                isc = t.get("natural") == "coastline"
                if not (h in ROAD or r in RAIL or w in WATERWAY or a in ("runway", "taxiway") or isc) or ("w", o.id) in seen: continue
                try: ll = np.array([(n.lon, n.lat) for n in o.nodes])
                except osmium.InvalidLocationError: continue
                if len(ll) < 2 or not any(near(*p) for p in ll[:: max(1, len(ll) // 8)]): continue
                seen.add(("w", o.id)); xy = utm(ll); layer = int(num(t.get("layer", ""), 0) or 0)
                bridge = t.get("bridge", "no") not in ("no", ""); tunnel = t.get("tunnel", "no") not in ("no", "") or layer < 0
                if isc: coast.append(xy)
                elif h in ROAD:
                    if t.get("area") == "yes": continue
                    c = ROAD[h]; one = t.get("oneway") in ("yes", "1", "-1") or h == "motorway"
                    lanes = num(t.get("lanes", "")); wd = num(t.get("width", ""))
                    width = wd if wd and 1.5 < wd < 40 else max(lanes * 3.2, 3) if lanes and lanes < 12 else WIDTH[c] * (1 if one or c > 4 else 1.25)
                    unpaved = t.get("surface") in ("unpaved", "dirt", "ground", "earth", "sand", "gravel", "mud", "compacted") or h in ("track", "path")
                    roads.append(dict(xy=xy, n=np.array([n.ref for n in o.nodes]), c=c, w=min(width, 40), name=name, ta=t.get("name:ta") or "", ref=t.get("ref") or "",
                                      bridge=bridge, tunnel=tunnel, layer=max(layer, 1) if bridge else 0, one=one, unpaved=unpaved))
                elif r in RAIL:
                    if r in ("subway", "works") and not tunnel and not t.get("service") and "Underground" not in name: bridge = True  # the open-air metro runs on viaducts
                    if "Underground" in name: tunnel = True
                    mw[o.id] = len(roads); roads.append(dict(xy=xy, n=np.array([n.ref for n in o.nodes]), c=RAIL[r], w=3.4, name=name, ta="", ref="", bridge=bridge, tunnel=tunnel,
                                                  layer=max(layer, 1) if bridge else 0, one=False, unpaved=False))
                elif w in WATERWAY:
                    if not tunnel: lines.append((xy, WATERWAY[w][0], num(t.get("width", ""), WATERWAY[w][1])))
                else: lines.append((xy, 50 if a == "runway" else 51, num(t.get("width", ""), 45 if a == "runway" else 18)))
            elif o.is_relation():
                if t.get("type") == "route" and t.get("route") in ("subway", "train") and ("Metro" in t.get("network", "") or "Metro" in name or t.get("route") == "subway") and ("r", o.id) not in seen: seen.add(("r", o.id)); routes.append((name, t.get("colour") or "", [m.ref for m in o.members if m.type == "w" and m.role in ("", "forward", "backward")]))
            elif o.is_area():
                k = first(t, AREA)
                if not k or ("a", o.id) in seen: continue
                try: g = shapely.from_wkb(bytes.fromhex(wkb.create_multipolygon(o)))
                except Exception: continue
                x0, y0, x1, y1 = g.bounds
                if x1 < W or x0 > E or y1 < S or y0 > N: continue
                seen.add(("a", o.id)); areas.append((k, shapely.make_valid(shapely.transform(g, utm)), name))
        print(f.name, f"metro {len(metro)} routes {[(r[0][:50], len(r[2])) for r in routes]} {time.time()-t0:.0f}s roads {len(roads)} areas {len(areas)} points {len(points)} places {len(places)} coast {len(coast)}", flush=True)
    pickle.dump(dict(roads=roads, lines=lines, areas=areas, coast=coast, points=points, places=places, metro=metro, routes=[(n, c, [mw[w] for w in ws if w in mw]) for n, c, ws in routes]), open(RAW / "osm.pkl", "wb"), 5)

if __name__ == "__main__": main()
