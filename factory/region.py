"""Shared geography: one metric grid (UTM 44N) for Chennai to Pondicherry."""
W, S, E, N = 79.65, 11.85, 80.40, 13.45
CRS = "EPSG:32644"
PACK = 1024  # metres per map square
X0, X1, Y0, Y1 = 353600, 435200, 1310000, 1488000
OX, OY = 412 * PACK, 1409 * PACK  # world origin, beside Marina Beach
RAW = __import__("pathlib").Path(__file__).parent.parent / "data/raw"
PX0, PX1, PY0, PY1 = 345, 425, 1279, 1453  # pack index range (east, north)
CH = 8  # packs per side of one processing chunk
CELL = 32  # terrain grid spacing, metres
