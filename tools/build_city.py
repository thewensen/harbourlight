"""Turn the raw Overture/OpenStreetMap extract into data/city.json for the game.

Usage: python tools/build_city.py <cache_dir> data/city.json   (needs: pyarrow shapely numpy Pillow)
Run tools/build_ground.py first: the baked sky light uses the hills in data/ground.json.

Output coordinates are integer decimetres, x east and z south of ORIGIN.
Polygons are lists of flat rings [x0,z0,x1,z1,...]: the outline, then any holes.
"""
import base64
import heapq
import json
import math
import sys
from collections import defaultdict

import pyarrow.parquet as pq
import shapely
from shapely.affinity import rotate
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, substring, unary_union
from shapely.strtree import STRtree

ORIGIN = (151.2093, -33.8675)  # Martin Place
KX = 111320 * math.cos(math.radians(ORIGIN[1]))
KZ = 110920
CORE = (151.1983, -33.8858, 151.2165, -33.8535)  # west, south, east, north
WIDTH = {"motorway": 9, "trunk": 9, "primary": 13, "secondary": 13, "tertiary": 11, "residential": 8.5,
         "unclassified": 8.5, "living_street": 6, "service": 4.5, "pedestrian": 10}
DRIVE = set(WIDTH) - {"pedestrian"}
STOREY = 3.7
OPEN_AIR = ("roof", "carport", "shelter")  # a cover on posts, not a building
SMALL = ("service", "shed", "garage", "hut", "kiosk", "toilets", "guardhouse", "greenhouse")
# wall heights in metres; their roofs and towers are modelled in src/heritage.js
MODELLED = {"Queen Victoria Building": 22, "Sydney Town Hall": 17, "Sydney General Post Office": 23, "St Andrews Cathedral": 10}
# Buildings whose map tags miss what written sources say. Each entry is a point inside the outline, then
# "only": one plain block of this height; "base": height of the part around a mapped tower; "m": material; "c": wall colour; "p": no shops.
KNOWN = [
    ((-44, 56), {"base": 46, "m": "sandstone", "c": "#cdb28f"}),     # 5 Martin Place, 1916
    ((87, -21), {"only": 57, "m": "sandstone", "c": "#cbaa9d", "p": 1}),     # 48-50 Martin Place: pink terracotta
    ((30, -14), {"only": 49.3, "m": "sandstone", "c": "#d2b384"}),   # MLC Building: buff Wondabyne sandstone
    ((-135, -23), {"m": "sandstone"}), ((-173, -30), {"m": "arched", "c": "#bfa27c"}), ((-94, -39), {"m": "sandstone", "c": "#cbb08a"}),
    ((157, -40), {"m": "glass", "c": "#37454f"}), ((227, 6), {"only": 139, "m": "glass", "c": "#8fb0bf"}),
    ((220, 72), {"m": "concrete", "c": "#d9d8d4"}), ((-1, 125), {"m": "concrete", "c": "#dcd8cf"}), ((79, 61), {"m": "glass"}),
    ((144, -587), {"only": 22.8, "m": "sandstone", "c": "#cdb792", "p": 1}),  # Customs House
    ((125, -682), {"only": 12.4, "m": "station", "c": "#a08f84"}),    # Circular Quay station: polished granite, steel window bands
    ((-28, -822), {"base": 20, "m": "sandstone", "c": "#cba679", "p": 1}),    # Museum of Contemporary Art
    # Macquarie Street and Hyde Park; roofs, verandahs, towers and spires are in src/macquarie.js
    ((306, 0), {"only": 8.2, "m": "sandstone", "c": "#d8c49b", "p": 1}), ((289, 160), {"only": 8.2, "m": "sandstone", "c": "#dcc08c", "p": 1}),
    ((364, -121), {"only": 16.4, "m": "sandstone", "c": "#c9ac7c", "p": 1, "cut": (367.2, -151.3, 24, 8.4)}),  # its portico is open
    ((290, 100), {"only": 12.6, "m": "sandstone", "c": "#c0a881", "p": 1}), ((300, 44), {"only": 12.6, "m": "sandstone", "c": "#c0a881", "p": 1}), ((296, 76), {"only": 14, "m": "sandstone", "c": "#c6ae86", "p": 1}),
    ((345, 40), {"only": 10, "m": "brick", "c": "#b98a62", "p": 1}), ((324, 233), {"only": 10.5, "m": "brick", "c": "#a67e68", "p": 1}), ((370, 275), {"only": 17, "m": "sandstone", "c": "#c9aa76", "p": 1}),
    ((376, 409), {"only": 11, "m": "blocks", "c": "#c2a678"}), ((175, 216), {"only": 9, "m": "bricks", "c": "#94705f"}), ((366, 757), {"only": 16.8, "m": "sandstone", "c": "#ccb083", "p": 1}),
    ((285.8, 221.2), {"only": 3.2, "m": "bricks", "c": "#a67e68"}), ((285.5, 235), {"only": 3.2, "m": "bricks", "c": "#a67e68"}), ((290, 200), {"only": 3.2, "m": "bricks", "c": "#a67e68"}),  # the Barracks' walls and gate lodges
    ((124, 216), {"only": 9, "m": "sandstone", "c": "#cfc3a6", "p": 1}), ((158, 239), {"only": 9, "m": "sandstone", "c": "#cfc3a6", "p": 1}), ((327, -69), {"only": 12.6, "m": "sandstone", "c": "#c9b48c", "p": 1}),  # King Street Courts; the library's 1988 wing
    # Darling Harbour; the bridge, ships, sails and curved roofs are in src/darling.js
    ((-650, 486), {"m": "glass", "c": "#c9cfc9"}), ((-704, 27), {"m": "glass", "c": "#a9b7b8"}), ((-709, -28), {"m": "glass", "c": "#a9b7b8"}), ((-699, 84), {"m": "glass", "c": "#a9b7b8"}), ((-695, 126), {"m": "glass", "c": "#a9b7b8"}),
    ((-640, 230), {"only": 9, "m": "concrete", "c": "#dfe3e2", "p": 1}), ((-880, 171), {"only": 6, "m": "glass", "c": "#c9ced0", "p": 1}), ((-911, 203.5), {"only": 6, "m": "glass", "c": "#c9ced0", "p": 1}), ((-811, 680), {"only": 7, "m": "glass", "c": "#cfd6d3", "p": 1}),
    # The Rocks and Millers Point; roofs, domes and gables are in src/rocks.js
    ((-10, -1157), {"n": "Campbells Stores", "only": 6.4, "m": "sandstone", "c": "#b79f79", "p": 1, "upper": (9.6, "brick", "#94705f")}), ((15, -1067), {"only": 15.5, "m": "brick", "c": "#8d6a5a", "p": 1}),
    ((-328, -1004), {"only": 7.5, "m": "blocks", "c": "#bda47c"}), ((-552, -1036), {"only": 11.4, "m": "sandstone", "c": "#c4a97e", "p": 1}), ((-322, -1085), {"only": 10.6, "m": "sandstone", "c": "#bfa67c", "p": 1}),
    ((-435, -873), {"m": "sandstone", "c": "#c8ae80", "p": 1}), ((-10, -950), {"m": "sandstone", "c": "#cdb78f", "p": 1}),
    # Civic buildings, churches and older office blocks across the city; domes, towers and spires are in src/civic.js
    ((60, -398), {"only": 18.5, "m": "sandstone", "c": "#c8ad7d", "p": 1}), ((280, -434), {"m": "sandstone", "c": "#c8ad7d", "p": 1}), ((28, 561), {"only": 12.6, "m": "sandstone", "c": "#c4a878", "p": 1}),
    ((152, 915), {"m": "plain", "c": "#b7a194", "p": 1, "whole": 1}), ((530, -844), {"only": 8.4, "m": "sandstone", "c": "#c9b083", "p": 1}), ((467, -446), {"only": 9, "m": "sandstone", "c": "#ddd3b9", "p": 1}),
    ((249, -20), {"only": 13, "m": "blocks", "c": "#c6ab7c"}), ((-305.5, -492), {"only": 10, "m": "blocks", "c": "#bda47a"}), ((-388, -385.7), {"m": "blocks", "c": "#bfa57a", "whole": 1}), ((-81, 674), {"only": 12, "m": "sandstone", "c": "#d6c9a8", "p": 1}),
    ((-335, 165), {"m": "sandstone", "c": "#ddd2b6"}), ((-342, -63), {"m": "brick", "c": "#9c7a62"}), ((-193, 381), {"m": "brick", "c": "#9b6f58"}), ((-164, 389), {"m": "sandstone", "c": "#cdbb95"}), ((-181, 270), {"m": "sandstone", "c": "#d5cbb4"}),
    ((-357, -194), {"m": "sandstone", "c": "#8d9a80"}), ((94, -166), {"m": "sandstone", "c": "#ac968a"}), ((286, -352), {"m": "sandstone", "c": "#cbb39c"}), ((294, -407), {"m": "sandstone", "c": "#d9d0bd"}), ((52, 204), {"m": "sandstone", "c": "#cdb48a"}),
    ((53, 309), {"m": "sandstone", "c": "#cfb88d"}), ((262, -505), {"only": 14, "m": "sandstone", "c": "#c9ac7c", "p": 1}),  # the old Treasury, now the front of the InterContinental
    # Central, Chinatown and Ultimo; the clock tower, gates, spires and turrets are in src/central.js and src/chinatown.js
    ((-217, 1689), {"m": "blocks", "c": "#cbb083", "p": 1}), ((-203, 1759), {"only": 6, "m": "sandstone", "c": "#cbb083", "p": 1}), ((-165, 1924), {"only": 7, "m": "sandstone", "c": "#cbb083", "p": 1}), ((-195, 1718), {"only": 8, "m": "blocks", "c": "#cbb083"}),
    ((-534, 1381), {"base": 13, "m": "warehouse", "c": "#9c5f48"}), ((-679, 1394), {"base": 12, "m": "warehouse", "c": "#9c5f48"}), ((-616, 1464), {"only": 20, "m": "brick", "c": "#9c5f48", "p": 1}), ((-271, 1336), {"base": 17, "m": "warehouse", "c": "#a0705a", "p": 1}),
    ((-787, 1793), {"m": "concrete", "c": "#a3978a", "whole": 1}), ((-790, 1911), {"m": "glass"}), ((-25, 1102), {"m": "sandstone", "c": "#e9e5d6"}), ((-474, 1784), {"m": "brick", "c": "#a2705a"}), ((-406, 1614), {"only": 10, "m": "blocks", "c": "#bfa57a"}), ((-573, 1739), {"m": "brick", "c": "#a8755c"}), ((-237, 1348), {"m": "brick", "c": "#97634e"}),
    ((-901, 1188), {"only": 17, "m": "warehouse", "c": "#a87d63", "p": 1}), ((-693, 1798), {"m": "sandstone", "c": "#d9cdb0"}), ((-41, 1262), {"m": "concrete", "c": "#a9a59c"}), ((-655, 1110), {"only": 9, "m": "brick", "c": "#a5704f"}), ((-1018, 1895), {"only": 11, "m": "blocks", "c": "#bfa57a"}),
    ((213, -598), {"m": "glass", "c": "#7fa3ad"}), ((345, -827), {"m": "concrete", "c": "#dccfb6"}), ((359, -920), {"m": "concrete", "c": "#dccfb6"}),
]
# The best-known towers, whose map data is missing a height, out of date or silent about their looks. Each entry: a point inside the outline,
# height to the roof (None keeps the mapped one), facade (see KINDS in src/towers.js), colour of its frame or fins, and the shape src/towers.js gives it, if any.
# Heights: Wikipedia's list of tallest buildings in Sydney; those with a mast use their roof height.
KINDS = ["clear", "crown", "veil", "ochre", "silver", "perforated", "hoods", "steelgrid", "milk", "whitegrid", "granite", "bands", "balcony", "bronze", "blue", "green", "precast", "crystal", "champagne", "dark"]
TOWERS = [
    ((-762, -605), 271, "crown", "#dfe8ea", "crown"), ((-744, -579), 110, "crown", "#dfe8ea", "petal"), ((-771, -545), None, "veil", "#e9e6df", None),
    ((-697, -521), 247, "crystal", "#c9d6da", "crystal"), ((-678, -481), 230, "crystal", "#c9d6da", "crystal"),
    ((-663, -403), 217, "ochre", "#96493a", "pill"), ((-658, -329), 178, "silver", "#b9bdbd", "pill"), ((-651, -255), 169, "perforated", "#b59d6c", "pill"),
    ((-61, -569), 245, "champagne", "#cfc4b0", "braced"), ((-45, -540), 238, "clear", "#a9a49a", None), ((206, -503), 216, "hoods", "#e6e5e0", "stacked"),
    ((187, -385), 206, "steelgrid", "#a9a7a3", "crate"), ((192, -329), 145, "steelgrid", "#a9a7a3", None), ((243, -298), 162, "milk", "#e8ebe8", "sails"),
    ((229, -160), None, "granite", "#b7a08c", None), ((226, -202), None, "blue", "#a99a8c", "spire"),
    ((219, -74), 160, "clear", "#dfe2e2", "masts"), ((-156, 578), 196, "green", "#9fb0ad", "stepped"), ((-158, 801), 237, "balcony", "#dcdad4", "screen"),
    ((-1, 131), 228, "whitegrid", "#e2ded4", "columns"), ((-138, -285), 170, "whitegrid", "#e4e0d6", "round"), ((-203, -524), 180, "bronze", "#a58d7b", None),
    ((-65, 534), 195, "blue", "#c4ccd0", "screen"), ((31, -94), 173, "dark", "#50504e", "truss"), ((162, -95), 140, "clear", "#c8ccca", "red"), ((93, -86), 174, "champagne", "#c9c2b3", None),
    ((88, -299), 139, "clear", "#dfe4e4", None), ((-259, -386), 193, "bands", "#d9d2c2", None), ((-205, -419), 127, "bands", "#cfc7b6", None), ((39, -606), 164, "blue", "#7f97a3", None),
    ((-68, -630), 198, "balcony", "#d8d2c6", None), ((51, -320), 166, "granite", "#a78f80", "steps"), ((18, 701), 165, "bronze", "#6e5a4a", None), ((-207, 832), 162, "granite", "#b89f8a", None),
    ((-252, -689), None, "precast", "#d3c1a4", None), ((-314, 931), 170, "balcony", "#cfd3d3", None), ((-160, 883), None, "balcony", "#cdbfa9", "steps"), ((-126, -552), 155, "champagne", "#b98e4f", None),
    ((-124, -89), 152, "blue", "#8e9ba0", None), ((-229, -191), None, "clear", "#9da3a2", None), ((-221, -642), None, "precast", "#d8cdb9", None), ((-464, -588), None, "precast", "#d6c6a8", None),
    ((-701, 660), 94, "clear", "#d3d9da", "ribbon"), ((-984, 585), 133, "blue", "#b9cdd8", None), ((-990, 570), 16, "clear", "#c3cbcc", None), ((-956, 458), 20, "clear", "#ddd6c8", "harbourside"),
    ((-942, 660), 32, "crystal", "#c9d8dc", "facets"), ((-900, 740), 10, "clear", "#c3cbcc", None), ((-830, 960), 16, "champagne", "#c2b49c", None), ((-880, 850), 24, "champagne", "#c9bda8", None),
    ((-795, 1042), 27, "veil", "#b7a48c", None), ((-977, 201), 6, "clear", "#e6e9e8", "museum"), ((-648, 784), 34.8, "champagne", "#cbb795", None), ((-583, 867), 34.8, "champagne", "#cbb795", None),
    ((-626, 426), None, "clear", "#d9ddd8", None), ((-651, 429), None, "clear", "#d9ddd8", None), ((-646, 459), None, "clear", "#d9ddd8", None), ((-667, 560), None, "clear", "#d9ddd8", None), ((-650, 486), None, "clear", "#d9ddd8", None),
    ((-554, 223), None, "bands", "#d6d6d0", None), ((-554, 291), None, "bands", "#d6d6d0", None),
    # the southern end; "stack" towers are mapped as nested blocks with only their storeys counted, so the whole stack is scaled to the real height
    ((-238, 1030), 230, "clear", "#d3d9da", "stack"), ((-274, 1107), 222, "clear", "#c6cfd1", "stack"), ((-180, 1066), 156, "balcony", "#d8ccb6", "stack"), ((-567, 1404), 168, "balcony", "#d9cab0", "stack"),
    ((-787, 1793), 120, "precast", "#a3978a", None), ((-760, 1896), 117, "green", "#8fa07c", None), ((-429, 1813), 183, "steelgrid", "#c9cccb", None), ((-923, 1823), None, "perforated", "#b4b8b8", None), ((-743, 1484), 44, "ochre", "#b08a60", "folded"), ((-658, 1152), 27, "clear", "#c2a27c", "wound"),
    ((-89, 959), 32, None, "#b7aea0", None),  # Castlereagh Place: approved, 267 m, not built yet
]
MARTIN = LineString([(-198, -2.6), (262, 48)])
MALL = LineString([(-90, 155), (-99.5, 364)])
QUAY = box(20, -1000, 330, -690)
STONE_NAMES = ("Queen Victoria Building", "Sydney Town Hall", "General Post Office", "Museum", "Cathedral",
               "Church", "Mint", "Customs House", "State Library", "Lands", "Treasury")


# Drawn by hand in src/darling.js: ships, open pavilions, the carousel, the lighthouse
DARLING = {"HMAS Onslow", "HMAS Vampire", "HMAS Advance", "HMB Endeavour", "Pyrmont Bridge Control Tower", "Darling Harbour Carousel", "Seabin",
           "Pavilions Among Bamboo and Rock", "Reading Brook Pavilion", "Rinsing Jade Pavilion", "Twin Pavilion", "Water Pavilion"}


def to_xy(lon, lat, *_):
    return (lon - ORIGIN[0]) * KX, -(lat - ORIGIN[1]) * KZ


x0, z1 = to_xy(CORE[0], CORE[1])
x1, z0 = to_xy(CORE[2], CORE[3])
AREA = box(x0, z0, x1, z1)
FAR = box(-2600, -3300, 2600, 2500)


def load(cache, name):
    rows = pq.read_table(f"{cache}/{name}.pq").to_pylist()
    for r in rows:
        r["g"] = shapely.transform(shapely.from_wkb(r["geometry"]), to_xy, interleaved=False)
        r["name"] = (r.get("names") or {}).get("primary")
    return rows


def dm(v):
    return round(v * 10)


def flat(points):
    return [dm(v) for p in points for v in p[:2]]


def polys(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 1]


def rings(p):
    return [flat(list(p.exterior.coords)[:-1])] + [flat(list(h.coords)[:-1]) for h in p.interiors if Polygon(h).area > 2]


def mend(r):
    """Rounding to decimetres can make an outline cross itself, which the game would draw spilling over its neighbours. Split such a shape into sound ones."""
    p = Polygon(list(zip(r[0][::2], r[0][1::2])), [list(zip(h[::2], h[1::2])) for h in r[1:]])
    if p.is_valid:
        return [r]
    p = shapely.set_precision(shapely.make_valid(p, method="structure"), 1)
    ints = lambda ring: [round(v) for q in list(ring.coords)[:-1] for v in q]
    return [[ints(q.exterior)] + [ints(h) for h in q.interiors] for q in getattr(p, "geoms", [p]) if q.geom_type == "Polygon" and q.area > 100]


def cells(g, size=250):
    """Split a big geometry into grid cells so the game can cull it."""
    out = []
    bx0, bz0, bx1, bz1 = g.bounds
    for i in range(math.floor(bx0 / size), math.ceil(bx1 / size)):
        for j in range(math.floor(bz0 / size), math.ceil(bz1 / size)):
            c = g.intersection(box(i * size, j * size, (i + 1) * size, (j + 1) * size))
            out += [q for p in polys(c) for q in mend(rings(p))]
    return out


def slab(g):
    """Describe a long thin shape as [centre x, centre z, length, width, direction in degrees]."""
    c = list(g.minimum_rotated_rectangle.exterior.coords)
    (ax, az), (bx, bz), (cx, cz) = c[:3]
    l, w = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    a = math.degrees(math.atan2(bx - ax, bz - az)) if l > w else math.degrees(math.atan2(cx - bx, cz - bz))
    m = g.minimum_rotated_rectangle.centroid
    return [dm(m.x), dm(m.y), dm(max(l, w)), dm(min(l, w)), round(a % 180, 1)]


def is_area(r):
    return "Polygon" in r["g"].geom_type


def seeded(g, salt=0):
    """A repeatable 0..1 number from a shape's position."""
    c = g.representative_point()
    return (math.sin(c.x * 12.9898 + c.y * 78.233 + salt * 37.7) * 43758.5453) % 1


def height_of(r, fallback=None):
    # Machine-estimated heights are poor for towers, so mapped floor counts win over them.
    machine = any(s["dataset"].startswith("Microsoft") and "height" in (s["property"] or "") for s in r["sources"])
    if r["height"] and not machine:
        return r["height"]
    if r["num_floors"]:
        return r["num_floors"] * STOREY + 1.5
    return r["height"] or fallback


def facade(material, top, r):
    """0 glass curtain wall, 1 concrete grid, 2 sandstone, 3 brick, 4 arched sandstone, 5 long window strips."""
    known = {"sandstone": 2, "stone": 2, "brick": 3, "glass": 0, "concrete": 1, "arched": 4, "station": 5, "warehouse": 6, "blocks": 7, "bricks": 8, "plain": 9}
    if material in known:
        return known[material]
    if top > 45:
        return 0 if r < 0.58 else 1
    return 2 if r < 0.38 else 3 if r < 0.62 else 1 if r < 0.88 else 0


def buildings(cache):
    parts = defaultdict(list)
    for p in load(cache, "part"):
        if not p["is_underground"]:
            parts[p["building_id"]].append(p)
    out, marks, covers = [], {}, []

    def emit(g, base, top, name=None, material=None, colour=None, plain=0):
        for p in polys(g.buffer(0).simplify(0.25)):
            if p.area < 6 or top - base < 1:
                continue
            row = {"r": rings(p), "b": round(base, 1), "t": round(top, 1), "s": facade(material, top, seeded(p))}
            if name:
                row["n"] = name
            if colour:
                row["c"] = colour
            if plain:
                row["p"] = 1
            out.append(row)

    rows = load(cache, "building")
    station = unary_union([b["g"] for b in rows if b["class"] == "train_station" and b["g"].area > 2000]).buffer(1)
    for b in rows:
        g, name = b["g"], b["name"]
        if b["is_underground"] or not AREA.intersects(g):
            continue
        if name in ("Sydney Opera House", "Sydney Harbour Bridge - South Pylons"):
            marks[name] = g
            continue
        if name in DARLING or g.contains(Point(-926.8, 129.2)) and g.area < 100 or b["height"] == 65 and g.area < 100:  # the lighthouse; a building hoist beside The Ribbon
            continue
        if b["class"] in OPEN_AIR or (b["min_height"] or 0) > 2.5:
            if b["class"] in OPEN_AIR and 4 < g.area < 1800 and (not b["level"] or QUAY.contains(g.centroid)):
                covers.append(g)
            continue  # canopies would block footpaths as solid boxes
        if name in MODELLED and g.area > 1500:
            marks[name] = g
            emit(g, 0, MODELLED[name], name, "arched")
            continue
        if g.area < 2000 and station.contains(g.centroid) or b["class"] == "service" and MARTIN.distance(g) < 5:
            continue  # inside the main station; fountain walls
        known_as = next((k for p, k in KNOWN if g.contains(Point(p))), {})
        name = known_as.get("n") or name
        colour = known_as.get("c")
        material = known_as.get("m") or b["facade_material"]
        if name == "Museum of Contemporary Art":
            g = g.intersection(box(-60, -862, 20, -780))  # the newer wing is modelled in src/places.js
        if "cut" in known_as:  # (x, z, width, depth) of an open porch the map draws as solid
            x, z, w, d = known_as["cut"]
            g = g.difference(rotate(box(x - w / 2, z - d / 2, x + w / 2, z + d / 2), 6))
        if "only" in known_as:
            emit(g, 0, known_as["only"], None if "upper" in known_as else name, material, colour, known_as.get("p", 0))
            if "upper" in known_as:
                emit(g, known_as["only"], known_as["upper"][0], name, *known_as["upper"][1:], 1)
            continue
        if name == "Strand Arcade":
            material = "arched"
        elif name and any(k in name for k in STONE_NAMES):
            material = known_as.get("m") or "sandstone"
        guess = 3.2 if g.area < 40 else 3.8 if b["class"] in SMALL or g.area < 80 else 7 + seeded(g) * (9 if g.area < 900 else 16)
        top = height_of(b, guess)
        if QUAY.contains(g.centroid) and g.area < 250:
            top = min(top, 3.4)  # kiosks under the wharf roofs
        known = [(p, h) for p in parts.get(b["id"], []) if (h := height_of(p))]
        if not known:
            emit(g, 0, top, name, material, colour, known_as.get("p"))
            continue
        whole = unary_union([p["g"].buffer(0) for p, _ in known]).area > 0.8 * g.area
        if not whole or "base" in known_as:
            tallest = max(h for _, h in known)
            emit(g, 0, known_as.get("base") or (top if top < tallest * 0.7 else min(18, tallest * 0.4)), name, material, colour, known_as.get("p"))
        for p, h in known:
            if p["name"] == "Sydney Tower":
                marks["Sydney Tower"] = p["g"]
            if p["name"] in ("Sydney Tower", "Central Clocktower") or h > 280:
                continue  # modelled by hand in the game
            base = p["min_height"] or (p["min_floor"] or 0) * STOREY
            emit(p["g"], base if base < h else 0, h, name if whole else None, (material if known_as.get("whole") else p["facade_material"] or material), colour, known_as.get("p"))
    settle(out)
    passage(out)
    towers(out)
    return out, marks, covers


def towers(rows):
    bare = lambda row: row["t"] in (188, 218) and 2200 < row["r"][0][0] < 2500 and -3500 < row["r"][0][1] < -2700  # Aurora Place's sail and mast, drawn by hand
    rows[:] = [row for row in rows if not bare(row)]
    shapes = [Polygon(list(zip(row["r"][0][::2], row["r"][0][1::2]))).buffer(0) for row in rows]
    for (x, z), top, kind, colour, shape in TOWERS:
        here = [i for i, g in enumerate(shapes) if g.contains(Point(x * 10, z * 10))]
        if not here:
            print("no tower at", x, z)
            continue
        if shape == "stack":
            zone = max((shapes[i] for i in here), key=lambda g: g.area).buffer(3)
            dressed = [i for i, g in enumerate(shapes) if zone.contains(g.centroid) and rows[i]["t"] > 60]
            k = top / max(rows[i]["t"] for i in dressed)
            for i in dressed:
                rows[i]["t"] = round(rows[i]["t"] * k, 1)
        elif shape in ("spire", "steps"):  # mapped as a stack of blocks: dress them all
            zone = max((shapes[i] for i in here), key=lambda g: g.area).buffer(30)
            dressed = [i for i, g in enumerate(shapes) if rows[i]["t"] > 80 and zone.contains(g.centroid)]
        else:
            dressed = [max(here, key=lambda i: rows[i]["t"])]
        for i in dressed:
            rows[i].update({"c": colour} if kind is None else {"s": 10 + KINDS.index(kind), "c": colour})
        if top and shape not in ("spire", "steps", "stack"):
            rows[dressed[0]]["t"] = top
        if shape and shape != "stack":
            rows[max(dressed, key=lambda i: rows[i]["t"])]["h"] = shape
    seen = {id(rows[i]) for i in range(len(rows)) if rows[i]["s"] >= 10}
    usual = [("blue", "#8fa3ad"), ("granite", "#a89a8c"), ("clear", "#b9bdbb"), ("bands", "#cfc8b8"), ("bronze", "#7d6a58"), ("precast", "#cdbfa8"), ("green", "#8fa39d"), ("whitegrid", "#d5d0c5"), ("dark", "#55585a"), ("bands", "#b3aca0"), ("champagne", "#b9ae9c"), ("silver", "#aeb2b2")]
    for row, g in zip(rows, shapes):  # every other tall building gets one of the facades common in the city
        if row["t"] > 45 and row["b"] == 0 and row["s"] < 2 and id(row) not in seen and "c" not in row:
            kind, colour = usual[int(seeded(g.centroid.buffer(1), 7) * len(usual)) % len(usual)]
            row.update({"s": 10 + KINDS.index(kind), "c": colour})


def passage(rows):
    """A way through Central's front range, from the tram terrace to the concourse: the storey it cuts becomes two pieces, and the rest sits on them. y holds true heights."""
    from shapely.geometry import LineString, Polygon
    row = next(r for r in rows if r.get("n") == "Central" and r.get("p")); hole = LineString([(-2694, 16409), (-2817, 16599)]).buffer(33, cap_style=2)
    ring = row["r"][0]; low = Polygon(list(zip(ring[::2], ring[1::2]))).difference(hole); assert len(low.geoms) == 2
    for part in low.geoms:
        rows.append({**row, "r": [[round(v) for p in list(part.exterior.coords)[:-1] for v in p]], "y": [None, 26.05]})
    row["y"] = [26.05, None]


def settle(rows):
    """Upper storeys are sometimes mapped without what holds them up. Carry the block below up to meet them, or the storeys down to the ground."""
    shapes = [Polygon(pts[0], pts[1:]).buffer(0) for pts in ([[(r[i] / 10, r[i + 1] / 10) for i in range(0, len(r), 2)] for r in row["r"]] for row in rows)]
    tree = STRtree(shapes)
    for i, row in enumerate(rows):
        if row["b"] <= 0:
            continue
        near = [j for j in tree.query(shapes[i]) if j != i and rows[j]["b"] < row["b"]]
        held = unary_union([shapes[j] for j in near if rows[j]["t"] >= row["b"] - 1.5]).intersection(shapes[i]).area
        if held > 0.1 * shapes[i].area:
            continue  # resting on something; a real overhang or bridge keeps its gap
        below = [j for j in near if rows[j]["b"] == 0 and shapes[j].intersection(shapes[i]).area > 0.9 * shapes[i].area]
        print("unsupported:", row.get("n"), shapes[i].centroid.coords[0], row["b"], row["t"], "raised the block below" if below else "brought down to the ground")
        if below:
            rows[below[0]]["t"] = row["b"]
        else:
            row["b"] = 0


def spans(seg):
    """Yield (start, end, level, is_tunnel, is_bridge) for each uniform stretch of a road segment."""
    rules = (seg["level_rules"] or []) + (seg["road_flags"] or [])
    cuts = sorted({0.0, 1.0}.union(*(r["between"] or [] for r in rules)))
    for a, b in zip(cuts, cuts[1:]):
        def here(r):
            return not r["between"] or r["between"][0] <= (a + b) / 2 <= r["between"][1]
        level = next((r["value"] for r in seg["level_rules"] or [] if here(r)), 0)
        flags = {v for r in seg["road_flags"] or [] if here(r) for v in r["values"]}
        yield a, b, level, "is_tunnel" in flags or level < 0, "is_bridge" in flags


def roads(cache, pylon):
    """Ground roads as lines, raised roads as ribbons with a height at each point."""
    ways = []
    south = box(x0 - 200, pylon[1], x1 + 200, z1 + 200)  # the game models the bridge itself, north of here
    for s in load(cache, "seg"):
        if s["subtype"] != "road" or s["class"] not in WIDTH or "Tunnel" in (s["name"] or ""):
            continue
        if s["name"] in ("Railway Colonnade Drive", "Inner West Light Rail"):
            continue  # climbs to Central Station; drawn in src/central.js
        for a, b, level, tunnel, bridge in spans(s):
            line = substring(s["g"], a, b, normalized=True).intersection(south)
            tunnel = tunnel and s["name"] != "Hay Street"  # only passes under the railway
            if tunnel or line.geom_type != "LineString" or line.length < 2 or not line.intersects(AREA.buffer(150)):
                continue
            ways.append({"p": list(line.segmentize(12).coords), "c": s["class"], "n": s["name"] or "",
                         "lift": bridge and level > 0, "level": level})

    def key(p):
        return round(p[0], 1), round(p[1], 1)

    def ramps(w):
        return w["lift"] or w["c"] not in ("service", "living_street")

    graph, height = defaultdict(list), {}
    for w in filter(ramps, ways):
        for p, q in zip(w["p"], w["p"][1:]):
            d = math.dist(p, q)
            graph[key(p)].append((key(q), d))
            graph[key(q)].append((key(p), d))
        for p in w["p"]:
            h = 6.5 * min(w["level"], 2) if w["lift"] else 0
            if w["n"].startswith("Bradfield") and "ramp" not in w["n"]:
                h = max(0, 52 - 0.075 * math.dist(p, pylon))  # climb to the Harbour Bridge deck
            if h > height.get(key(p), 0):
                height[key(p)] = h
    queue = [(-h, k) for k, h in height.items()]
    heapq.heapify(queue)
    while queue:  # every raised road ramps down along the roads it joins
        h, k = heapq.heappop(queue)
        if -h < height[k]:
            continue
        for q, d in graph[k]:
            nh = -h - 0.085 * d
            if nh > height.get(q, 0):
                height[q] = nh
                heapq.heappush(queue, (-nh, q))

    ground, decks = [], []

    def flush(run, up, w):
        if len(run) < 2:
            return
        if up:
            decks.append({"p": [dm(v) for p, h in run for v in (*p[:2], h)], "w": WIDTH[w["c"]], "f": int(w["c"] == "pedestrian")})
            if w["n"] == "Pyrmont Bridge" and w["lift"]:
                decks[-1].update(w=17, k="pyrmont")  # drawn in src/darling.js
        else:
            ground.append((LineString([p[:2] for p, _ in run]), w["c"], w["n"]))

    for w in ways:
        pts = [(p, height.get(key(p), 0) if ramps(w) else 0) for p in w["p"]]
        run, was = [pts[0]], None
        for a, b in zip(pts, pts[1:]):
            up = a[1] > 0.3 or b[1] > 0.3
            if was is not None and up != was:
                flush(run, was, w)
                run = [a]
            run.append(b)
            was = up
        flush(run, was, w)
    return ground, decks


RAMP = [((-205, 1402), 0), ((-193, 1428), 0), ((-202, 1471), 0), ((-207, 1490), 0), ((-213, 1501), 10.7), ((-277, 1598), 17.9), ((-281, 1610), 18.3), ((-280, 1619), 18.4), ((-274, 1627), 18.4), ((-196, 1677), 18.4), ((-186, 1678), 18.3), ((-179, 1677), 18.2),
        ((-171, 1670), 18), ((-153, 1644), 17.5), ((-133, 1612), 16.3), ((-123, 1589), 15.4), ((-91, 1445), 8.4), ((-94, 1432), 0), ((-100, 1424), 0), ((-112, 1418), 0), ((-146, 1410), 0)]  # the tram loop up to the station's front door, with heights in metres; 0 follows the street


def through(lines):
    """Tram lines carried straight on through the points where tracks cross over, so that one line runs from end to end."""
    lines = [list(zip(l[::2], l[1::2])) for l in lines]
    way = lambda a, b: math.atan2(b[0] - a[0], b[1] - a[1])
    while True:
        best = None
        for i, a in enumerate(lines):
            for j, b in enumerate(lines):
                if i == j:
                    continue
                for f in (a, a[::-1]):
                    for g in (b, b[::-1]):
                        if math.dist(f[-1], g[0]) < 5:
                            turn = abs((way(f[-2], f[-1]) - way(g[0], g[1]) + math.pi) % (2 * math.pi) - math.pi)
                            if turn < 0.35 and (best is None or turn < best[0]):
                                best = turn, i, j, f + g[1:]
        if not best:
            return [[v for p in l for v in p] for l in lines if sum(math.dist(p, q) for p, q in zip(l, l[1:])) > 600]
        _, i, j, new = best
        lines = [l for k, l in enumerate(lines) if k not in (i, j)] + [new]


def railway(infra, segs, road, rail, solid, land):
    """Central's yard: tracks, platforms, and the banks and bridges that carry them over the streets."""
    lines = []
    for s in segs:
        if s["class"] == "standard_gauge":
            for a, b, level, tunnel, _ in spans({**s, "road_flags": s["rail_flags"]}):
                line = substring(s["g"], a, b, normalized=True).intersection(AREA)
                if level >= 0 and not tunnel:
                    lines += [g for g in getattr(line, "geoms", [line]) if g.geom_type == "LineString" and g.length > 1 and g.bounds[1] > 1300]
    platforms = [r for r in infra if r["class"] == "platform" and is_area(r) and (r["level"] or 0) >= 0 and "Platform" in (r["name"] or "")]
    decks = unary_union([r["g"].buffer(0) for r in platforms])
    bridges = [r for r in infra if r["class"] in ("bridge", "viaduct") and is_area(r) and AREA.contains(r["g"]) and r["g"].centroid.y > 1400]
    span = max((r["g"] for r in bridges if r["class"] == "bridge"), key=lambda g: g.area).buffer(0)
    drive = max((r["g"] for r in bridges if r["class"] == "viaduct"), key=lambda g: g.area).buffer(0)
    city = unary_union([g for g in lines if g.intersects(box(-215, 1330, 0, 1790))]).intersection(box(-215, 1330, 0, 1800))
    bank = unary_union([city.buffer(3.4, cap_style="flat"), span]).buffer(1.5).buffer(-1.5).intersection(box(-215, 1330, 0, 1790)).simplify(0.2)
    streets = unary_union([road.buffer(4.5), rail.buffer(4)])
    pieces = []

    def cut(shape, kind, bands):
        for open_, part in ((1, shape.intersection(streets)), (0, shape.difference(streets))):
            for p in polys(part):
                for band in bands:
                    for q in polys(p.intersection(band)):
                        for k in range(0, 60, 8) if open_ else (None,):  # small tiles over a street, because the ground rises to meet some of them
                            tile = q if k is None else q.intersection(box(math.floor(q.bounds[0] / 8) * 8 + k, -9999, math.floor(q.bounds[0] / 8) * 8 + k + 8, 9999))
                            pieces.extend({"r": rings(g)[0], "k": kind, "o": open_} for g in polys(tile) if g.area > 0.3)

    cut(bank, "rail", [box(-215, z, 0, z + 12) for z in range(1326, 1800, 12)])
    ax, az, bx, bz = -221, 1494, -290, 1612
    d = math.dist((ax, az), (bx, bz))
    ux, uz = (bx - ax) / d, (bz - az) / d
    cut(drive, "drive", [LineString([(ax + ux * t, az + uz * t), (ax + ux * (t + 5), az + uz * (t + 5))]).buffer(60, cap_style="flat") for t in range(-20, 160, 5)])
    for r in platforms:  # in short lengths, each level
        x, z, l, w, a = slab(r["g"])
        a, g = math.radians(a), r["g"].buffer(0).simplify(0.2)
        px, pz = math.sin(a), math.cos(a)
        at = lambda t: (x / 10 + px * t, z / 10 + pz * t)
        for p in polys(g):
            for t in range(-l // 20 - 12, l // 20 + 12, 12):
                pieces.extend({"r": rings(q)[0], "k": "platform", "o": 0} for q in polys(p.intersection(LineString([at(t), at(t + 12)]).buffer(80, cap_style="flat"))) if q.area > 0.3)
    yard = unary_union(lines).intersection(box(-1000, 1690, 200, 2100)).buffer(3.2, cap_style="flat").buffer(3).buffer(-3)
    ballast = yard.difference(unary_union([decks, solid.buffer(0.3), road.buffer(1), bank.intersection(streets)])).intersection(land).simplify(0.25)
    merged = linemerge(lines)
    return {"tracks": [flat(l.simplify(0.15).coords) for l in getattr(merged, "geoms", [merged]) if l.length > 4],
            "pieces": pieces, "ramp": [[dm(x), dm(z), dm(y)] for (x, z), y in RAMP]}, ballast


def street_lamps(ground, free):
    lamps, seen = [], set()
    for l, c, _ in ground:
        if c in ("service", "living_street") or l.length < 20:
            continue
        for k, d in enumerate(range(10, int(l.length), 34)):
            a, b = l.interpolate(d - 1), l.interpolate(d)
            side = (WIDTH[c] / 2 + 0.9) * (1 if k % 2 else -1)
            nx, nz = -(b.y - a.y) * side, (b.x - a.x) * side
            p = Point(b.x + nx, b.y + nz)
            cell = (p.x // 12, p.y // 12)
            if cell not in seen and free(p):
                seen.add(cell)
                lamps.append([dm(p.x), dm(p.y), round(math.degrees(math.atan2(-nx, -nz)))])
    return lamps


def street_kit(ground, segs, infra, road, free, solid, rail):
    """What stands and is painted on the streets: crossings, signals at the kerb, street name signs at the corners and bus stops."""
    ways = [(l, c, n) for l, c, n in ground if c in DRIVE and l.length > 3]
    tree = STRtree([l for l, _, _ in ways])
    one_way = {n for n in {s["name"] for s in segs if s["name"]} if (own := [s for s in segs if s["name"] == n and s["class"] in DRIVE]) and all(
        any(r["access_type"] == "denied" and (r["when"] or {}).get("heading") == "backward" for r in s["access_restrictions"] or []) for s in own)}
    shapely.prepare(road)

    def across(p, reach=3.5):
        """The street under a point: where its centre line passes, which way it runs, and the two kerbs."""
        near = [int(i) for i in tree.query(p.buffer(reach))]
        if not near:
            return None
        l, c, n = ways[min(near, key=lambda i: ways[i][0].distance(p))]
        if l.distance(p) > reach:
            return None
        d = min(max(l.project(p), 0.6), l.length - 0.6)
        a, b, m = l.interpolate(d - 0.5), l.interpolate(d + 0.5), l.interpolate(d)
        tx, tz = b.x - a.x, b.y - a.y
        k = math.hypot(tx, tz)
        tx, tz = tx / k, tz / k
        cut = LineString([(m.x + tz * 17, m.y - tx * 17), (m.x - tz * 17, m.y + tx * 17)]).intersection(road)  # from the left kerb to the right one
        part = next((g for g in getattr(cut, "geoms", [cut]) if g.geom_type == "LineString" and g.distance(m) < 0.3), None)
        if not part or not 3.5 < part.length < 27:
            return None
        return part.coords[0], part.coords[-1], (tx, tz), n, c

    crossings, signals, taken = [], [], []
    for r in infra:
        tags = dict(r["source_tags"] or [])
        kind = tags.get("crossing")
        striped = tags.get("crossing:markings") in ("zebra", "ladder:skewed") or kind == "zebra"
        if r["class"] != "crossing" or r["g"].geom_type != "Point" or not (striped or kind in ("traffic_signals", "uncontrolled", "marked")) or not AREA.contains(r["g"]) or r["g"].distance(rail) < 2:
            continue
        s = across(r["g"])
        if not s or any(math.dist(r["g"].coords[0], q) < 5 for q in taken):
            continue
        taken.append(r["g"].coords[0])
        (ax, az), (bx, bz), (tx, tz), name, _ = s
        lit = kind == "traffic_signals" and not striped
        crossings.append([dm(ax), dm(az), dm(bx), dm(bz), 0 if lit else 1, int(name in one_way)])
        if lit:
            for (x, z), side in (((ax, az), 1), ((bx, bz), -1)):  # each faces the traffic that keeps to its side
                q = Point(x + tz * side * 0.7 + tx * side * 2.6, z - tx * side * 0.7 + tz * side * 2.6)
                if not free(q):
                    q = Point(x + tz * side * 0.7, z - tx * side * 0.7)
                if free(q):
                    face = -side if name not in one_way else -1
                    signals.append([dm(q.x), dm(q.y), round(math.degrees(math.atan2(tx * face, tz * face)))])

    skip = ("Expressway", "Highway", "ramp", "Distributor", "Tunnel", "Cycleway", "Station", "Walk")
    named = defaultdict(list)
    for l, c, n in ground:
        if n and c != "service" and not any(k in n for k in skip):
            named[n].append(l)
    named = {n: unary_union(ls) for n, ls in named.items()}
    names, signs, order = [], [], sorted(named)

    def bearing(line, p):
        d = line.project(p) if line.geom_type == "LineString" else None
        part = line if d is not None else min(line.geoms, key=lambda g: g.distance(p))
        d = part.project(p)
        a, b = part.interpolate(max(0, d - 6)), part.interpolate(min(part.length, d + 6))
        k = math.dist((a.x, a.y), (b.x, b.y)) or 1
        return (b.x - a.x) / k, (b.y - a.y) / k

    for i, n in enumerate(order):
        for m in order[i + 1:]:
            meet = named[n].intersection(named[m].buffer(0.5))
            if meet.is_empty or not AREA.contains(meet.centroid):
                continue
            spots = []
            for g in getattr(meet, "geoms", [meet]):
                if all(g.distance(q) > 25 for q in spots):
                    spots.append(g.centroid)
            for p in spots:
                u, v = bearing(named[n], p), bearing(named[m], p)
                if abs(u[0] * v[1] - u[1] * v[0]) < 0.35:
                    continue  # one street running on as another
                put = 0
                for su, sv in ((1, 1), (-1, -1), (1, -1), (-1, 1)):
                    dx, dz = su * u[0] + sv * v[0], su * u[1] + sv * v[1]
                    k = math.hypot(dx, dz)
                    q = next((q for d in range(5, 24) if free(q := Point(p.x + dx / k * d, p.y + dz / k * d)) and q.distance(road) > 0.5 and q.distance(solid) > 0.7), None)
                    if q and put < 2 and all(math.dist(q.coords[0], (o[0] / 10, o[1] / 10)) > 3 for o in signs):
                        for w in (n, m):
                            if w not in names:
                                names.append(w)
                        signs.append([dm(q.x), dm(q.y), names.index(n), round(math.degrees(math.atan2(u[0], u[1]))), names.index(m), round(math.degrees(math.atan2(v[0], v[1])))])
                        put += 1

    buses = []
    for r in infra:
        if r["class"] != "bus_stop" or r["g"].geom_type != "Point" or not AREA.contains(r["g"]):
            continue
        s = across(r["g"], 14)
        if not s:
            continue
        a, b, (tx, tz), _, _ = s
        side = 1 if math.dist(r["g"].coords[0], a) < math.dist(r["g"].coords[0], b) else -1
        x, z = a if side == 1 else b
        ox, oz = tz * side, -tx * side  # away from the road
        q = Point(x + ox * 0.7, z + oz * 0.7)
        if not free(q) or any(math.dist(q.coords[0], (o[0] / 10, o[1] / 10)) < 8 for o in buses):
            continue
        roof = Point(x + ox * 2.6 - tx * side * 4, z + oz * 2.6 - tz * side * 4)
        room = roof.buffer(3).distance(solid) > 0.6 and free(roof) and roof.distance(road) > 1.8
        buses.append([dm(q.x), dm(q.y), round(math.degrees(math.atan2(-ox, -oz))), (r["name"] or "").split(",")[0], int(room)])
    print("crossings", len(crossings), "signals", len(signals), "signs", len(signs), "names", len(names), "buses", len(buses))
    return {"crossings": crossings, "signals": signals, "names": names, "signs": signs, "buses": buses}


HOUSES = box(-700, -1240, 30, -562)  # The Rocks and Millers Point
PAINTWORK = ["#d9cfb8", "#e3ddcc", "#cbb894", "#d6c3a3", "#c9c4b6", "#b9ab93", "#cfae92", "#e6e1d6"]
FACE_BRICK = ["#93705f", "#886555", "#9c7a68"]


def terraces(blds, streets, road):
    """Finds the old quarter's houses and gives each v = [front middle x, z, width, depth of the main roof, degrees, porch, look, group].
    porch: 2 room for a verandah with posts, 1 a balcony only, 0 neither. Look: 0 plain with a gabled roof, 1 parapet and iron lace, 2 gabled roof and iron lace."""
    lines = [(n, LineString([(x / 10, z / 10) for x, z in zip(l[::2], l[1::2])])) for n, ls in streets.items() for l in ls if len(l) > 3 and not any(k in n for k in ("Expressway", "Highway", "Walk", "Stairs", "Steps", "Hickson"))]
    lines = [(n, l) for n, l in lines if HOUSES.intersects(l)]
    found = []
    for b in blds:
        g = Polygon(zip([v / 10 for v in b["r"][0][::2]], [v / 10 for v in b["r"][0][1::2]])).buffer(0)
        name = b.get("n") or ""
        if b["b"] or b.get("h") or not 6 <= b["t"] <= 17 or not 35 < g.area < 265 or not HOUSES.contains(g.centroid) or b.get("c") or any(k in name for k in ("Sirius", "Church", "Cottage", "Toilet", "Observatory", "Dome", "Station")):
            continue
        ring = list(shapely.geometry.polygon.orient(g.simplify(0.5) if g.geom_type == "Polygon" else g.convex_hull).exterior.coords)
        best = None
        for (ax, az), (bx, bz) in zip(ring, ring[1:]):
            w = math.dist((ax, az), (bx, bz))
            if w < 3.4 or w > 19:
                continue
            nx, nz, mx, mz = (bz - az) / w, -(bx - ax) / w, (ax + bx) / 2, (az + bz) / 2
            for n, l in lines:
                q = l.interpolate(l.project(Point(mx, mz)))
                d = q.distance(Point(mx, mz))
                if d > 26 or d < 0.5 or ((q.x - mx) * nx + (q.y - mz) * nz) / d < 0.75:
                    continue
                cost = d + (14 if "Lane" in n or "Cambridge" in n else 0) - min(w, 6)
                if best is None or cost < best[0]:
                    best = (cost, n, w, nx, nz, mx, mz)
        if not best:
            continue
        _, street, w, nx, nz, mx, mz = best
        depth = 0
        for d in (4, 5, 6, 7, 8, 9, 10):  # how far back the house keeps its full width
            part = Polygon([(mx - nz * a - nx * c, mz + nx * a - nz * c) for a, c in ((-w / 2, 0), (w / 2, 0), (w / 2, d), (-w / 2, d))])
            if g.intersection(part).area > 0.93 * part.area:
                depth = d
        if depth:
            gap = road.distance(Point(mx, mz))
            found.append((b, g, street, [mx, mz, w, depth, math.degrees(math.atan2(-nz, nx)), 2 if gap > 2.9 else 1 if gap > 1.6 else 0]))
    group = list(range(len(found)))  # a row of matching houses shares its looks

    def top(i):
        while group[i] != i:
            i = group[i]
        return i

    for i, (b, g, street, v) in enumerate(found):
        for j in range(i):
            c, h, other, u = found[j]
            if other == street and abs(v[2] - u[2]) < 0.9 and abs(b["t"] - c["t"]) < 4 and g.distance(h) < 0.6:
                group[top(i)] = top(j)
    for i, (b, g, street, v) in enumerate(found):
        k = top(i)
        seed = seeded(found[k][1], 5)
        shops = street in ("George Street", "Playfair Street") or street == "Argyle Street" and g.centroid.x > -230
        brick = seed < 0.24 or "Gloucester" in street and seed < 0.7
        b["t"] = found[k][0]["t"]
        b["s"] = 3 if brick else 2
        b["c"] = FACE_BRICK[int(seed * 97) % 3] if brick else PAINTWORK[int(seed * 997) % 8]
        if not shops:
            b["p"] = 1
        look = 0 if seed * 7 % 1 < 0.3 else 1 if seed * 7 % 1 < 0.62 else 2
        b["v"] = [dm(v[0]), dm(v[1]), dm(v[2]), dm(v[3]), round(v[4], 1), min(v[5], 1) if shops else v[5], look, k]
    print("houses", len(found), "rows", len({top(i) for i in range(len(found))}))


WAREHOUSES = ("York Street", "Clarence Street", "Kent Street", "Sussex Street", "Barrack Street", "Erskine Street", "York Lane", "Clarence Lane", "Wynyard Lane", "Druitt Street", "Slip Street", "Market Row", "Council Place")
STUCCO = ["#d8cdb3", "#cdbd9c", "#c9b7a0", "#d9d4c4", "#b8a88c", "#c4a58a", "#bfc0b2", "#cfc4ae"]


def character(blds, streets):
    """Older low blocks take the look of their part of town: brick warehouses with tall arched bays west of George Street, painted stucco and face brick elsewhere."""
    lines = [(n, LineString([(x / 10, z / 10) for x, z in zip(l[::2], l[1::2])])) for n, ls in streets.items() for l in ls if len(l) > 3]
    tree = STRtree([l for _, l in lines])
    count = defaultdict(int)
    for b in blds:
        if b["b"] or b.get("c") or b.get("v") or b.get("h") or b["s"] > 3 or not 8 < b["t"] < 45:
            continue
        g = Polygon(zip([v / 10 for v in b["r"][0][::2]], [v / 10 for v in b["r"][0][1::2]])).buffer(0)
        seed = seeded(g, 11)
        street = lines[tree.nearest(g)][0]
        if street in WAREHOUSES and g.area < 1500 and b["t"] < 36 and seed < 0.62:
            b["s"], b["c"] = 6, FACE_BRICK[int(seed * 97) % 3]
            count["warehouse"] += 1
        elif b["s"] < 2 and g.area < 900 and b["t"] < 32 and seed < (0.9 if b["s"] == 0 else 0.55):
            brick = seed * 13 % 1 < 0.35
            b["s"], b["c"] = (3, FACE_BRICK[int(seed * 997) % 3]) if brick else (2, STUCCO[int(seed * 997) % 8])
            count["brick" if brick else "stucco"] += 1
    print("character", dict(count))


def shop_awnings(blds, solid, road, plaza):
    """Awnings along ground-floor edges that face a street: [ax,az,bx,bz,outward x,outward z]."""
    street = unary_union([road, plaza]).buffer(6)
    core = solid.buffer(-0.5)
    for g in (street, core, road):
        shapely.prepare(g)
    out = []
    for b in blds:
        shape = Polygon(zip(b["r"][0][::2], b["r"][0][1::2]))
        if b["b"] > 0 or b["t"] < 9 or b.get("p") or 6 < b["s"] < 10 or (b["s"] == 4 and b.get("n") not in ("Queen Victoria Building", "Strand Arcade")) or b.get("v") and b["v"][5] or seeded(shape, 3) < 0.35 and MALL.distance(shape) > 14:
            continue
        pts = [(x / 10, z / 10) for x, z in shape.exterior.coords]
        sign = 1 if shape.exterior.is_ccw else -1
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            d = math.dist((ax, az), (bx, bz))
            if d < 7:
                continue
            nx, nz = (bz - az) / d * sign, -(bx - ax) / d * sign
            strip = LineString([(ax + nx * 1.4, az + nz * 1.4), (bx + nx * 1.4, bz + nz * 1.4)]).buffer(1, cap_style="flat")
            if street.contains(strip.centroid) and not strip.intersects(road) and not strip.intersects(core):
                out.append([dm(v) for v in (ax, az, bx, bz, nx * 2.4, nz * 2.4)])
    return out


def skyline(cache):
    out = []
    for r in load(cache, "far"):
        g = r["g"]
        if AREA.intersects(g) or not FAR.contains(g) or g.area < 60:
            continue
        h = r["height"] or (r["num_floors"] or 0) * STOREY
        if h < 20:
            if seeded(g) > 0.22 or g.area < 150:
                continue  # a sample of low buildings is enough at this distance
            h = max(h, 7 + seeded(g, 1) * 5)
        out.append({"r": flat(list(g.minimum_rotated_rectangle.exterior.coords)[:-1]), "t": round(h)})
    return out


def sky_visibility(blds, ground, out, cell=2.0):
    """Bake how much open sky each spot sees, at 1, 25 and 80 m up (red, green, blue)."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter
    from scipy.ndimage import map_coordinates

    w, h = round((x1 - x0) / cell), round((z1 - z0) / cell)
    img = Image.new("F", (w, h), 0)
    draw = ImageDraw.Draw(img)
    for b in sorted(blds, key=lambda b: b["t"]):
        if b["b"] < 6:
            draw.polygon([((x / 10 - x0) / cell, (z / 10 - z0) / cell) for x, z in zip(b["r"][0][::2], b["r"][0][1::2])], fill=b["t"])
    g = json.load(open(ground))["core"]
    hills = np.frombuffer(base64.b64decode(g["d"]), "<i2").reshape(g["h"], g["w"]).astype(np.float32) / 100
    X, Z = np.meshgrid((x0 + (np.arange(w) + 0.5) * cell - g["x"]) / g["step"], (z0 + (np.arange(h) + 0.5) * cell - g["z"]) / g["step"])
    hills = map_coordinates(hills, [Z, X], order=1, mode="nearest")
    top = np.asarray(img)
    pad = 90
    big = np.pad(top + hills, pad, mode="edge")
    layers = []
    for eye in (1, 25, 80):
        seen = np.zeros_like(top)
        for k in range(20):
            a = 2 * math.pi * k / 20
            slope = np.zeros_like(top)
            d = 2.0
            while d < pad * cell - 4:
                i, j = round(math.sin(a) * d / cell), round(math.cos(a) * d / cell)
                slope = np.maximum(slope, (big[pad + i:pad + i + h, pad + j:pad + j + w] - hills - eye) / d)
                d *= 1.16
            seen += 1 / (1 + slope ** 2) / 20
        inside = top > eye  # spread street values under the walls so that facades can sample them
        val, wt = np.where(inside, 0, seen), (~inside).astype(np.float32)
        for _ in range(5):
            v, c = (sum(np.roll(m, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9 for m in (val, wt))
            grown = np.where(c > 0.01, v / np.maximum(c, 0.01), 0)
            val, wt = np.where(wt > 0.5, val, grown), np.where(wt > 0.5, 1, (c > 0.01).astype(np.float32))
        layers.append(np.asarray(Image.fromarray((np.clip(val, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))))
    Image.fromarray(np.dstack(layers)).save(out)


def main(cache, out):
    blds, marks, covers = buildings(cache)
    opera, pylons = marks["Sydney Opera House"], marks["Sydney Harbour Bridge - South Pylons"]
    ground, decks = roads(cache, (pylons.centroid.x, pylons.centroid.y))
    segs, uses, nature, infra = (load(cache, n) for n in ("seg", "landuse", "land", "infra"))

    # George Street's light-rail blocks are paved from wall to wall
    mall = box(-420, -425, 40, 985)
    ground = [(l, "pedestrian" if n == "George Street" and c == "service" and mall.contains(l) else c, n) for l, c, n in ground]
    george = unary_union([l for l, _, n in ground if n == "George Street"]).intersection(mall)

    near = AREA.buffer(60)
    coast = unary_union([r["g"].buffer(0) for r in load(cache, "farland") if r["subtype"] == "land" and is_area(r)]).intersection(FAR.buffer(100))
    coast = coast.difference(unary_union([r["g"].buffer(0) for r in load(cache, "farwater") if is_area(r) and r["g"].area > 20000]))
    piers = unary_union([r["g"].buffer(0 if is_area(r) else 2) for r in infra if r["class"] in ("pier", "breakwater", "quay")])
    piers = unary_union([piers] + [r["g"].buffer(0.3) for r in infra if r["class"] == "bridge" and is_area(r) and r["g"].area < 200 and QUAY.contains(r["g"].centroid)])  # and gangways
    land = unary_union([coast.intersection(near), piers.intersection(near), opera.buffer(4)]).buffer(0.4).buffer(-0.4).simplify(0.3)
    farland = coast.intersection(FAR).difference(near).simplify(4)
    solid = unary_union([Polygon([(x / 10, z / 10) for x, z in zip(b["r"][0][::2], b["r"][0][1::2])]).buffer(0) for b in blds])

    road = unary_union([l.buffer(WIDTH[c] / 2) for l, c, _ in ground if c in DRIVE])
    road = road.buffer(1.5).buffer(-1.5).intersection(land).difference(solid.buffer(1)).simplify(0.2)
    kerb = road.buffer(0.3).difference(road).intersection(land)
    plaza = unary_union([l.buffer(WIDTH[c] / 2, cap_style="flat") for l, c, _ in ground if c == "pedestrian"]
                        + [r["g"].buffer(0) for r in uses if r["subtype"] == "pedestrian" and is_area(r)])
    plaza = plaza.intersection(land).difference(road.buffer(0.3)).simplify(0.2)
    green = [r["g"].buffer(0) for r in uses if r["class"] in ("park", "grass", "garden", "flowerbed", "pitch") and is_area(r)]
    green += [r["g"].buffer(0) for r in nature if r["class"] in ("grass", "grassland", "wood", "forest", "scrub") and is_area(r)]
    paths = unary_union([s["g"].buffer(1.6) for s in segs if s["class"] in ("footway", "path", "steps", "cycleway") and not s["level_rules"]])
    # stops: raised platforms, with the shelters that stand on them
    rail = unary_union([s["g"] for s in segs if s["class"] == "light_rail"]).intersection(near)
    platforms = [r for r in infra if r["class"] == "platform" and is_area(r) and dict(r["source_tags"] or []).get("light_rail") == "yes"]
    platforms = [r for r in platforms if "Grand Concourse" not in (r["name"] or "")]  # up on the station's terrace: src/central.js
    stops = [{"n": (r["name"] or "").replace(" Light Rail", ""), "p": rings(r["g"])[0], "s": slab(r["g"])} for r in platforms]
    apron = unary_union([r["g"] for r in platforms])
    for s in stops:  # platforms tagged only with a number take the name of the nearest stop
        if s["n"].isdigit() or not s["n"]:
            s["n"] = min((o for o in stops if o["n"] and not o["n"].isdigit()), key=lambda o: math.dist(o["s"][:2], s["s"][:2]))["n"]
    wharves = [slab(g) for g in covers if g.area > 400 and QUAY.contains(g.centroid)]
    covers = [g for g in covers if g.area < 500 and not (g.area > 400 and QUAY.contains(g.centroid))]
    bronze = [slab(g) for g in covers if g.distance(rail) < 7]
    for s in sorted(stops, key=lambda s: -s["s"][3]):  # every stop has the same canopy, mapped or not
        if all(math.dist(s["s"][:2], b[:2]) > 60 for b in bronze):
            bronze.append([*s["s"][:2], 240, min(s["s"][3], 40), s["s"][4]])
    shelters = [slab(g) for g in covers if g.distance(rail) >= 7 and g.distance(solid) > 0.5 and AREA.contains(g)]
    bed = rail.buffer(1.45, cap_style="flat").intersection(land).difference(unary_union([road, apron]))
    granite = unary_union([george, rail.intersection(mall)]).buffer(17, cap_style="flat").intersection(land).difference(unary_union([road.buffer(0.3), bed, apron]))
    grass = unary_union(green).intersection(land).difference(unary_union([road.buffer(2.5), plaza, paths, granite, bed, apron])).simplify(0.4)
    martin = MARTIN.buffer(18.5, cap_style="flat").intersection(land).difference(unary_union([road.buffer(0.3), granite, grass]))
    mall_floor = MALL.buffer(11.5, cap_style="flat").intersection(land).difference(road.buffer(0.3))
    # one surface per spot, so that nothing overlaps on the slopes
    plaza = plaza.difference(unary_union([granite, bed, apron, martin, mall_floor]))
    central, ballast = railway(infra, segs, road, rail, solid, land)
    plaza, grass = plaza.difference(ballast), grass.difference(ballast)
    pave = land.difference(unary_union([ballast, road, kerb, plaza, grass, granite, bed, apron, martin, mall_floor]))
    pontoons = piers.intersection(QUAY).intersection(land).difference(coast.buffer(-0.5)).buffer(0.08)
    edge = land.buffer(-0.45).boundary.intersection(box(0, -900, 330, -690)).difference(unary_union([piers.buffer(1.2), solid.buffer(0.5)]))
    seawall = [flat(l.simplify(0.2).coords) for l in getattr(linemerge(edge), "geoms", [edge]) if l.length > 3]
    viaduct = []
    for s in segs:
        if s["class"] == "standard_gauge":
            for a, b, level, tunnel, _ in spans({**s, "road_flags": s["rail_flags"]}):
                line = substring(s["g"], a, b, normalized=True).intersection(box(-215, -760, 420, -600))
                if level == 1 and not tunnel:
                    viaduct += [flat(l.segmentize(6).coords) for l in getattr(line, "geoms", [line]) if l.geom_type == "LineString" and l.length > 5]
    farpark = unary_union([r["g"].buffer(0) for r in load(cache, "farpark") if r["class"] == "park" and is_area(r)])

    streets, lanes, by_name = defaultdict(list), [], defaultdict(list)
    for l, c, n in ground:
        if n:
            streets[n].append(flat(l.simplify(2).coords))
        if c in ("secondary", "tertiary", "primary") and l.length > 25:
            lanes.append(flat(l.simplify(0.5).coords))
        if n and c in ("secondary", "tertiary", "residential", "unclassified") and AREA.contains(l):
            by_name[n].append(l)

    def joined(lines, shortest):
        merged = linemerge(lines) if len(lines) > 1 else lines[0]
        return [flat(l.simplify(0.4).coords) for l in getattr(merged, "geoms", [merged]) if l.length > shortest]

    rails = [s["g"].intersection(AREA) for s in segs if s["class"] == "light_rail"]
    rails = [l for g in rails for l in getattr(g, "geoms", [g]) if l.geom_type == "LineString" and l.length > 0]

    blocked = unary_union([solid.buffer(0.6), road])
    for g in (blocked, land):
        shapely.prepare(g)

    def free(p):
        return AREA.contains(p) and land.contains(p) and not blocked.contains(p)

    def points(rows, cls, anywhere=False):
        return [flat([(r["g"].x, r["g"].y)]) for r in rows
                if r["class"] == cls and r["g"].geom_type == "Point" and (AREA.contains(r["g"]) if anywhere else free(r["g"]))]

    trees = [t for t in points(nature, "tree") if min(math.dist(t, g) for g in ((-4916, 11400), (-4770, 13070))) > 140]  # none in front of the Dixon Street gates
    fig = unary_union([g for g in green if g.contains(Point(-190, 1560)) or g.contains(Point(-170, 1530))])  # Belmore Park's big trees are missing from the map; set out by hand
    if not fig.is_empty:
        fx0, fz0, fx1, fz1 = fig.bounds
        for i in range(int(fx0), int(fx1), 15):
            for j in range(int(fz0), int(fz1), 15):
                p = Point(i + seeded(Point(i, j).buffer(1), 5) * 8, j + seeded(Point(i, j).buffer(1), 6) * 8)
                if grass.buffer(-2).contains(p) and fig.contains(p) and free(p) and seeded(p.buffer(1), 8) < 0.6 and all(math.dist((p.x * 10, p.y * 10), t) > 90 for t in trees):
                    trees.append([dm(p.x), dm(p.y)])
    # Zelkova serrata 'Green Vase' at regular intervals (City of Sydney, George Street concept design)
    zelkovas, taken = [], [Point(x / 10, z / 10) for x, z in trees]
    clear = unary_union([solid.buffer(3.4), apron.buffer(2.8), bed.buffer(1.8), road.buffer(1)])
    shapely.prepare(clear)
    spine = linemerge([l for l in rail.geoms if l.length > 5]) if rail.geom_type != "LineString" else rail
    for line in getattr(spine, "geoms", [spine]):
        for k in range(int(line.length // 13)):
            a, b = line.interpolate(k * 13), line.interpolate(k * 13 + 1)
            for off in (5.6, -5.6, 7.4, -7.4):
                p = Point(a.x - (b.y - a.y) * off, a.y + (b.x - a.x) * off)
                if granite.contains(p) and not clear.contains(p) and all(p.distance(t) > 9 for t in taken[-60:] + taken[:len(trees)]):
                    taken.append(p)
                    zelkovas.append([dm(p.x), dm(p.y)])

    terraces(blds, streets, road)
    character(blds, streets)
    kit = street_kit(ground, segs, infra, road, free, solid, rail)
    for x, z, a, _, room in kit["buses"]:  # a shelter beside each stop, where the footpath is wide enough
        a = math.radians(a)
        cx, cz = x - 19 * math.sin(a) - 38 * math.cos(a), z - 19 * math.cos(a) + 38 * math.sin(a)
        if room and all(math.dist((cx, cz), o[:2]) > 90 for o in shelters):
            shelters.append([round(cx), round(cz), 42, 15, round((math.degrees(a) + 90) % 180, 1)])
    stripes = unary_union([LineString([(a / 10, b / 10), (c / 10, d / 10)]).buffer(6.5, cap_style="flat") for a, b, c, d, *_ in kit["crossings"]])
    lanes = [flat(g.coords) for l in lanes for r in [LineString([(x / 10, z / 10) for x, z in zip(l[::2], l[1::2])]).difference(stripes)] for g in getattr(r, "geoms", [r]) if g.geom_type == "LineString" and g.length > 12]
    parts = [p for p in load(cache, "part")]
    hall, minster = marks["Queen Victoria Building"], marks["St Andrews Cathedral"]
    spot = lambda p: [dm(p["g"].centroid.x), dm(p["g"].centroid.y)]
    cupolas = [spot(p) for p in parts if p["roof_shape"] == "dome" and 25 < p["g"].area < 50 and hall.buffer(2).contains(p["g"].centroid)]
    spires = [spot(p) for p in parts if 29 < (p["height"] or 0) < 31 and minster.buffer(2).contains(p["g"].centroid)]
    clock = next(spot(p) for p in parts if p["roof_shape"] == "dome" and marks["Sydney Town Hall"].contains(p["g"].centroid))

    tower = marks["Sydney Tower"].centroid
    data = {
        "credit": "Map data (c) OpenStreetMap contributors (ODbL), via Overture Maps Foundation",
        "origin": ORIGIN, "bounds": [dm(v) for v in (x0, z0, x1, z1)],
        "buildings": blds, "decks": decks,
        "land": [rings(p) for p in polys(land)], "pave": cells(pave), "kerbLines": [flat(l.coords) for l in getattr(road.boundary, "geoms", [road.boundary])],
        "road": cells(road), "kerb": cells(kerb), "plaza": cells(plaza), "grass": cells(grass),
        "lanes": lanes, "streets": streets, "routes": [r for ls in by_name.values() for r in joined(ls, 140)],
        "trams": through(joined(rails, 4)), "trees": trees, "zelkovas": zelkovas, "stops": stops, "bronze": bronze, "shelters": shelters, "granite": cells(granite), "bed": cells(bed), "ballast": cells(ballast), "central": central, "martin": cells(martin), "mall": cells(mall_floor), "wharves": wharves, "pontoons": [rings(p) for p in polys(pontoons)], "seawall": seawall, "viaduct": viaduct, "lamps": street_lamps(ground, free),
        "benches": points(infra, "bench"), "bins": points(infra, "waste_basket"), **kit,
        "awnings": shop_awnings(blds, solid, road, unary_union([plaza, mall_floor, martin])), "far": skyline(cache),
        "farLand": [rings(p) for p in polys(farland)], "farPark": [rings(p) for p in polys(farpark.intersection(farland).simplify(5))],
        "marks": {"opera": [rings(p)[0] for p in polys(opera)], "tower": [dm(tower.x), dm(tower.y)],
                  "pylons": [[dm(p.centroid.x), dm(p.centroid.y)] for p in polys(pylons)]},
    }
    data["marks"] |= {"cupolas": cupolas, "spires": spires, "clockTower": clock}
    data["marks"]["halls"] = {n: slab(marks[n]) for n in MODELLED if n in marks}
    sky_visibility(blds, out.replace("city.json", "ground.json"), out.replace("data/city.json", "assets/tex/skyvis.png"))
    with open(out, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    for k, v in data.items():
        print(k, len(v), len(json.dumps(v)) // 1024, "KB")
    print("tallest", [(b["t"], b.get("n")) for b in sorted(blds, key=lambda b: -b["t"])[:24]])
    print("opera", opera.bounds, "marks", data["marks"]["pylons"], data["marks"]["tower"], "highest deck", max(max(d["p"][2::3]) for d in data["decks"]))


if __name__ == "__main__":
    main(*sys.argv[1:3])
