"""Build what the trip planner needs, from OpenStreetMap and the GTFS:

  web/walk.bin     every path and street you can walk on, near the stops (a small binary graph; read by src/walk.ts)
  web/plan.json    minutes between stops for every trip, which platforms belong together, where each stop meets a path,
                   and the walks between stops that are close enough to change buses
  web/places.json  names to search for: malls, stations, hospitals, offices, streets...

Usage: uv run --with osmium build_trip.py            (needs osm_raw/java.osm.pbf, ~900 MB, from Geofabrik:
       https://download.geofabrik.de/asia/indonesia/java-latest.osm.pbf)
       uv run --with osmium build_trip.py --offline  (from the small copy the first run leaves in osm_raw/)
"""
import csv
import heapq
import json
import math
import pickle
import sys
from collections import defaultdict
from pathlib import Path

GTFS, RAW, WEB = Path("gtfs_raw/extracted"), Path("osm_raw"), Path("web")
PBF, CACHE = RAW / "java.osm.pbf", RAW / "near_stops.pickle"
NEAR_M = 1300            # keep paths within about this far of a stop
LINK_M = 500             # change buses on foot: at most this far
KX, KY = 111_320 * math.cos(math.radians(-6.25)), 110_570      # metres per degree around Jakarta


def rows(name):
    with open(GTFS / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


stops = {s["stop_id"]: s for s in rows("stops.txt")}
st_by_trip = defaultdict(list)
for r in rows("stop_times.txt"):
    if r["stop_id"] in stops:
        st_by_trip[r["trip_id"]].append(r)
for v in st_by_trip.values():
    v.sort(key=lambda r: int(r["stop_sequence"]))
used = sorted({r["stop_id"] for v in st_by_trip.values() for r in v})
pos = {s: (float(stops[s]["stop_lon"]) * KX, float(stops[s]["stop_lat"]) * KY) for s in used}
CELL = 500
near = set()
for x, y in pos.values():
    i, j, k = int(x // CELL), int(y // CELL), math.ceil(NEAR_M / CELL)
    near |= {(i + a, j + b) for a in range(-k, k + 1) for b in range(-k, k + 1) if math.hypot(a, b) * CELL <= NEAR_M + CELL * .7}

# ============================== what we take from OpenStreetMap ==============================
FOOT = {"footway", "path", "pedestrian", "steps", "corridor", "platform", "crossing"}
ROAD = {"residential", "living_street", "service", "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link", "primary", "primary_link",
        "trunk", "trunk_link", "track", "cycleway", "road"}
# (tag, value) -> kind of place. The order of KINDS is how they rank when a search finds several.
KINDS = ["station", "mall", "area", "hospital", "campus", "sight", "stadium", "hotel", "office", "market", "school", "worship", "park", "home", "street", "other"]
TAGS = {("railway", "station"): "station", ("railway", "halt"): "station", ("aeroway", "aerodrome"): "station", ("aeroway", "terminal"): "station",
        ("amenity", "ferry_terminal"): "station", ("amenity", "bus_station"): "station",
        ("shop", "mall"): "mall", ("shop", "department_store"): "mall", ("shop", "supermarket"): "market", ("amenity", "marketplace"): "market",
        ("amenity", "hospital"): "hospital", ("amenity", "clinic"): "hospital", ("amenity", "university"): "campus", ("amenity", "college"): "campus",
        ("amenity", "school"): "school", ("amenity", "place_of_worship"): "worship", ("amenity", "townhall"): "office", ("amenity", "courthouse"): "office",
        ("amenity", "embassy"): "office", ("office", "diplomatic"): "office", ("amenity", "library"): "sight", ("amenity", "theatre"): "sight", ("amenity", "cinema"): "sight",
        ("amenity", "arts_centre"): "sight", ("amenity", "conference_centre"): "sight", ("amenity", "events_venue"): "sight", ("amenity", "exhibition_centre"): "sight",
        ("tourism", "hotel"): "hotel", ("tourism", "museum"): "sight", ("tourism", "attraction"): "sight", ("tourism", "zoo"): "sight", ("tourism", "theme_park"): "sight",
        ("tourism", "gallery"): "sight", ("historic", "monument"): "sight", ("leisure", "park"): "park", ("leisure", "stadium"): "stadium",
        ("leisure", "sports_centre"): "stadium", ("leisure", "water_park"): "sight",
        ("building", "office"): "office", ("building", "commercial"): "office", ("building", "retail"): "mall", ("building", "apartments"): "home",
        ("building", "government"): "office", ("building", "hotel"): "hotel", ("landuse", "residential"): "home", ("landuse", "commercial"): "office",
        ("place", "suburb"): "area", ("place", "quarter"): "area", ("place", "neighbourhood"): "area", ("place", "village"): "area", ("place", "town"): "area"}
ANY = {"office": "office"}                                             # any value of this tag


def kind_of(t):
    got = {TAGS[k, t[k]] for k in ("railway", "aeroway", "shop", "amenity", "tourism", "historic", "leisure", "place", "office", "building", "landuse") if k in t and (k, t[k]) in TAGS}
    got |= {v for k, v in ANY.items() if k in t}
    return min(got, key=KINDS.index) if got else None


def walkable(t):
    """2: made for walking, 1: a street, 0: not for you (toll roads, busways, private)."""
    h, foot = t.get("highway"), t.get("foot")
    if foot in ("no", "private") or h not in FOOT | ROAD or t.get("area") == "yes" and h not in FOOT:
        return 0
    if t.get("access") in ("no", "private") and foot not in ("yes", "designated", "permissive"):
        return 0
    if t.get("motorroad") == "yes" or t.get("toll") == "yes":
        return 0
    return 2 if h in FOOT else 1


def read_osm():
    import osmium
    ways, places, streets = [], [], []
    inside = lambda lon, lat: (int(lon * KX // CELL), int(lat * KY // CELL)) in near
    fp = osmium.FileProcessor(str(PBF)).with_locations().with_filter(osmium.filter.KeyFilter("highway", "name"))
    for o in fp:
        t = dict(o.tags)
        name = (t.get("name") or "").strip()
        if o.is_node():
            k = name and kind_of(t)
            if k and inside(o.location.lon, o.location.lat):
                places.append((name, k, o.location.lon, o.location.lat, 0))
        elif o.is_way():
            pts = [(n.ref, n.location.lon, n.location.lat) for n in o.nodes if n.location.valid()]
            if len(pts) < 2 or not any(inside(p[1], p[2]) for p in pts):
                continue
            w = walkable(t) if "highway" in t else 0
            if w:
                ways.append((w, pts))
            if name and t.get("highway") in ROAD | {"motorway", "pedestrian"}:
                streets.append((name, [(p[1], p[2]) for p in pts]))
            elif name and "highway" not in t and (k := kind_of(t)):
                xs, ys = [p[1] for p in pts], [p[2] for p in pts]
                places.append((name, k, (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(xs) - min(xs)) * (max(ys) - min(ys)) * KX * KY))
        elif o.is_relation() and name and (k := kind_of(t)):
            places.append((name, k, [m.ref for m in o.members if m.type == "w" and m.role in ("outer", "")][:40], None, 0))
    # relations (big malls, campuses): the middle of their outer ways
    want = {r for p in places if p[3] is None for r in p[2]}
    boxes = {}
    if want:
        for o in osmium.FileProcessor(str(PBF), osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(
                osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.IdFilter(want)):
            p = [(n.location.lon, n.location.lat) for n in o.nodes if n.location.valid()]
            if p:
                boxes[o.id] = (min(a for a, _ in p), min(b for _, b in p), max(a for a, _ in p), max(b for _, b in p))
    out = []
    for name, k, lon, lat, size in places:
        if lat is None:
            b = [boxes[r] for r in lon if r in boxes]
            if not b:
                continue
            x0, y0, x1, y1 = min(q[0] for q in b), min(q[1] for q in b), max(q[2] for q in b), max(q[3] for q in b)
            lon, lat, size = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * (y1 - y0) * KX * KY
        if inside(lon, lat):
            out.append((name, k, lon, lat, size))
    return ways, out, streets


if "--offline" in sys.argv:
    ways, places, streets = pickle.loads(CACHE.read_bytes())
else:
    ways, places, streets = read_osm()
    CACHE.write_bytes(pickle.dumps((ways, places, streets)))
print(f"from OpenStreetMap: {len(ways)} walkable ways, {len(places)} places, {len(streets)} street pieces", flush=True)

# ============================== the walking graph ==============================
xy, adj = {}, defaultdict(dict)                                       # node -> metres; node -> {neighbour: class}
for w, pts in ways:
    for ref, lon, lat in pts:
        xy[ref] = (lon * KX, lat * KY)
    for (a, *_), (b, *_) in zip(pts, pts[1:]):
        if a != b:
            adj[a][b] = adj[b][a] = max(w, adj[a].get(b, 0))
dist = lambda a, b: math.hypot(xy[a][0] - xy[b][0], xy[a][1] - xy[b][1])

# Loose bits (a footpath inside a mall that touches nothing) lead nowhere: keep only parts of 20 km or more
part, keep = {}, set()
for s in list(adj):
    if s in part:
        continue
    group, todo = [s], [s]
    part[s] = s
    while todo:
        for b in adj[todo.pop()]:
            if b not in part:
                part[b] = s
                group.append(b)
                todo.append(b)
    if sum(dist(a, b) for a in group for b in adj[a]) / 2 >= 20_000:
        keep |= set(group)
adj = {a: n for a, n in adj.items() if a in keep}


def simplify(p, tol=3.0):
    """Fewer points, never more than `tol` metres off (Douglas-Peucker)."""
    if len(p) < 3:
        return p
    (ax, ay), (bx, by) = p[0], p[-1]
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    worst, at = 0, 0
    for i in range(1, len(p) - 1):
        u = max(0, min(1, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / l2)) if l2 else 0
        d = math.hypot(p[i][0] - ax - u * dx, p[i][1] - ay - u * dy)
        if d > worst:
            worst, at = d, i
    return [p[0], p[-1]] if worst <= tol else simplify(p[:at + 1], tol)[:-1] + simplify(p[at:], tol)


# Junctions are the nodes; the points between two junctions become the shape of one edge
hub = {a for a, n in adj.items() if len(n) != 2 or len(set(n.values())) > 1}
edges, seen = [], set()


def follow(a, b):
    line, cls = [a, b], adj[a][b]
    seen.add((a, b)), seen.add((b, a))
    while b not in hub:
        c = next(n for n in adj[b] if n != line[-2])
        if (b, c) in seen:
            break
        seen.add((b, c)), seen.add((c, b))
        line.append(c)
        b = c
    hub.add(line[-1])
    m = sum(dist(p, q) for p, q in zip(line, line[1:]))
    edges.append((line[0], line[-1], cls, m, [xy[n] for n in line]))


for a in sorted(hub):
    for b in adj[a]:
        if (a, b) not in seen:
            follow(a, b)
for a in sorted(adj):                                                  # rings without a junction
    for b in adj[a]:
        if (a, b) not in seen:
            hub.add(a)
            follow(a, b)


def morton(p):
    x, y = int((p[0] - X0) / 20), int((p[1] - Y0) / 20)
    return sum(((x >> i & 1) << 2 * i) | ((y >> i & 1) << 2 * i + 1) for i in range(17))


ends = {n for e in edges for n in e[:2]}
X0, Y0 = min(xy[n][0] for n in ends), min(xy[n][1] for n in ends)
order = sorted(ends, key=lambda n: morton(xy[n]))                      # neighbours get close numbers: small differences, a small file
num = {n: i for i, n in enumerate(order)}
E = sorted(((num[a], num[b], c, m, p) if num[a] <= num[b] else (num[b], num[a], c, m, p[::-1]) for a, b, c, m, p in edges), key=lambda e: (e[0], e[1], e[3]))

out = bytearray()


def put(v):                                                            # a whole number in as few bytes as it needs; negative ones interleaved
    v = v * 2 if v >= 0 else -v * 2 - 1
    while v > 127:
        out.append(v & 127 | 128)
        v >>= 7
    out.append(v)


q = lambda p: (round(p[0] / KX * 1e5), round(p[1] / KY * 1e5))         # 1e-5 degree: about a metre
put(len(order)), put(len(E))
lx = ly = 0
for n in order:
    x, y = q(xy[n])
    put(x - lx), put(y - ly)
    lx, ly = x, y
last, npts = 0, 0
E = [(a, b, c, max(m, 1), simplify(p)) for a, b, c, m, p in E]
for a, b, c, m, p in E:
    put(a - last), put(b - a), put(round(m) * 2 + (c == 2)), put(len(p) - 2)
    last = a
    lx, ly = q(p[0])
    for r in p[1:-1]:
        x, y = q(r)
        put(x - lx), put(y - ly)
        lx, ly = x, y
        npts += 1
(WEB / "walk.bin").write_bytes(out)
print(f"walk.bin: {len(order)} junctions, {len(E)} paths ({sum(e[3] for e in E) / 1000:.0f} km), {npts} shape points, {len(out) / 1e6:.1f} MB", flush=True)

# ============================== where each stop meets a path ==============================
grid = defaultdict(set)
G = 60
for i, (_, _, _, _, p) in enumerate(E):
    for (ax, ay), (bx, by) in zip(p, p[1:]):
        k = max(1, int(math.hypot(bx - ax, by - ay) // (G / 2)))
        for j in range(k + 1):
            grid[int((ax + (bx - ax) * j / k) // G), int((ay + (by - ay) * j / k) // G)].add(i)


def snap(x, y, station):
    """-> (edge, metres along it, metres from the stop to it). A BRT station stands in the middle of the road, but you get in over its
    footbridge or crossing, so a footway a little further away beats the road beside it."""
    best = None
    for r in (1, 3, 8):
        near_edges = {e for a in range(-r, r + 1) for b in range(-r, r + 1) for e in grid.get((int(x // G) + a, int(y // G) + b), ())}
        for e in near_edges:
            _, _, c, m, p = E[e]
            along, total = 0, sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(p, p[1:])) or 1
            for (ax, ay), (bx, by) in zip(p, p[1:]):
                dx, dy = bx - ax, by - ay
                l = math.hypot(dx, dy)
                u = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (l * l))) if l else 0
                d = math.hypot(x - ax - u * dx, y - ay - u * dy)
                cost = d + (45 if station and c != 2 else 0)
                if best is None or cost < best[0]:
                    best = (cost, e, (along + u * l) / total * m, d)
                along += l
        if best and best[0] <= r * G:
            break
    return best[1:] if best else None


at = {s: snap(*pos[s], s[0] in "GH") for s in used}
far = [s for s in used if not at[s] or at[s][2] > 150]
print(f"stops further than 150 m from any path: {len(far)}", far[:8])

# ============================== walks between stops ==============================
nb = defaultdict(list)
on_edge = defaultdict(list)
for i, (a, b, _, m, _) in enumerate(E):
    nb[a].append((b, m, i)), nb[b].append((a, m, i))
for s in used:
    if at[s]:
        on_edge[at[s][0]].append(s)
routes_at = defaultdict(set)                                           # stop -> (trip, next stop): what you can take there
trips = {t["trip_id"]: t for t in rows("trips.txt")}
for t, v in st_by_trip.items():
    for r in v[:-1]:
        routes_at[r["stop_id"]].add(t)
parent = {s: stops[s]["parent_station"] or None for s in used}


def reach(s, far_m):
    e, off, gap = at[s]
    a, b, _, m, _ = E[e]
    d, todo, got = {}, [(gap + off, a), (gap + m - off, b)], {}
    for o in on_edge[e]:
        got[o] = gap + abs(at[o][1] - off) + at[o][2]
    while todo:
        c, n = heapq.heappop(todo)
        if n in d or c > far_m:
            continue
        d[n] = c
        for o, m, i in nb[n]:
            if o not in d:
                heapq.heappush(todo, (c + m, o))
            for z in on_edge.get(i, ()):
                v = c + (at[z][1] if E[i][0] == n else E[i][3] - at[z][1]) + at[z][2]
                if v < got.get(z, 1e9):
                    got[z] = v
    return {z: v for z, v in got.items() if v <= far_m and z != s}


links = defaultdict(dict)
groups = defaultdict(list)
for s in used:
    if parent[s]:
        groups[parent[s]].append(s)
for s in used:
    here = {o: 60 for o in groups.get(parent[s], ()) if o != s}         # another platform of the same station: about a minute
    if at[s]:
        have = set(routes_at[s])
        for o in here:
            have |= routes_at[o]
        for o, v in sorted(reach(s, LINK_M).items(), key=lambda x: x[1]):
            if o not in here and not routes_at[o] <= have:              # only if it adds a trip that no nearer stop has
                here[o] = round(v)
                have |= routes_at[o]
    links[s] = here
for r in rows("transfers.txt"):                                        # stations joined by a bridge you don't pay again on
    for a in groups.get(r["from_stop_id"], ()):
        for b in groups.get(r["to_stop_id"], ()):
            v = round(math.hypot(pos[a][0] - pos[b][0], pos[a][1] - pos[b][1]) * 1.2) + 30
            for x, y in ((a, b), (b, a)):
                links[x][y] = min(v, links[x].get(y, 1e9))

sec = lambda t: (lambda h, m, s: h * 3600 + m * 60 + s)(*map(int, t.split(":")))
idx = {s: i for i, s in enumerate(used)}
price = {f["fare_id"]: int(float(f["price"])) for f in rows("fare_attributes.txt")}
own = {r["route_id"] for r in rows("routes.txt") if r["route_desc"] == "Royaltrans" or r["route_id"] == "SH2"}      # outside the usual fares (src/fare.ts)
NO_GTFS_PRICE = {"S12R": 20000, "S14R": 35000, "S31R": 20000}      # the GTFS gives none; from JakLingko's simulator, 29 Dec 2026
plan = {
    "stops": used,
    "at": [[at[s][0], round(at[s][1]), round(at[s][2])] if at[s] else None for s in used],
    "station": [parent[s] or 0 for s in used],
    "links": [[x for o, v in links[s].items() for x in (idx[o], v)] for s in used],
    "dear": {**{k: v for k, v in NO_GTFS_PRICE.items() if k in own}, **{r["route_id"]: price[r["fare_id"]] for r in rows("fare_rules.txt") if r["route_id"] in own and price.get(r["fare_id"])}},
    "times": {t: [sec(r["arrival_time"]) - sec(v[0]["arrival_time"]) for r in v] for t, v in st_by_trip.items()},
}
(WEB / "plan.json").write_text(json.dumps(plan, separators=(",", ":")), encoding="utf-8")
print(f"plan.json: {len(used)} stops, {sum(len(v) for v in links.values())} walks between stops, {(WEB / 'plan.json').stat().st_size / 1e6:.1f} MB")

# ============================== places to search for ==============================
clean = lambda n: " ".join(n.split())
found = {}
for name, k, lon, lat, size in places:
    name = clean(name)
    if len(name) < 3 or len(name) > 70:
        continue
    key = name.lower()
    same = next((p for p in found.get(key, []) if math.hypot((p[2] - lon) * KX, (p[3] - lat) * KY) < 500), None)
    if same:                                                           # drawn twice (a point and an outline): the better kind, the bigger one's place
        if KINDS.index(k) < KINDS.index(same[1]):
            same[1] = k
        if size > same[4]:
            same[2:5] = lon, lat, size
    else:
        found.setdefault(key, []).append([name, k, lon, lat, size])
big = defaultdict(list)                                                # streets: one entry per name and part of town, at the middle of its longest piece
for name, p in streets:
    name = clean(name)
    if 4 <= len(name) <= 60:
        big[name].append((sum(math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY) for a, b in zip(p, p[1:])), p[len(p) // 2]))
for name, l in big.items():
    kept = []
    for m, (lon, lat) in sorted(l, reverse=True):
        if all(math.hypot((lon - x) * KX, (lat - y) * KY) > 2500 for x, y in kept) and (int(lon * KX // CELL), int(lat * KY // CELL)) in near:
            kept.append((lon, lat))
            found.setdefault(name.lower(), []).append([name, "street", lon, lat, m])
all_places = sorted((p for l in found.values() for p in l), key=lambda p: (KINDS.index(p[1]), -p[4], p[0]))
body = {"kinds": KINDS, "n": [p[0] for p in all_places], "k": [KINDS.index(p[1]) for p in all_places],
        "p": [v for p in all_places for v in (round(p[3] * 1e5), round(p[2] * 1e5))]}
(WEB / "places.json").write_text(json.dumps(body, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
count = defaultdict(int)
for p in all_places:
    count[p[1]] += 1
print(f"places.json: {len(all_places)} names, {(WEB / 'places.json').stat().st_size / 1e6:.1f} MB", dict(count))
