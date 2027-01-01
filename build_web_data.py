"""Turn the GTFS CSVs into web/data.json and web/shapes.json for the map app. The roads are most of the data, so they are a
file of their own: the page opens with the first and loads the second after it.

Usage: uv run build_web_data.py
"""
import csv
import json
import math
from collections import defaultdict
from pathlib import Path

SRC = Path("gtfs_raw/extracted")
OUT, SHAPES = Path("web/data.json"), Path("web/shapes.json")


def rows(name):
    with open(SRC / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


routes = rows("routes.txt")
trips = rows("trips.txt")
stops = {s["stop_id"]: s for s in rows("stops.txt")}
calendar = {c["service_id"]: c for c in rows("calendar.txt")}

# stop_times grouped by trip, ordered
st_by_trip = defaultdict(list)
for r in rows("stop_times.txt"):
    st_by_trip[r["trip_id"]].append(r)
for v in st_by_trip.values():
    v.sort(key=lambda r: int(r["stop_sequence"]))

freq_by_trip = defaultdict(list)
for r in rows("frequencies.txt"):
    freq_by_trip[r["trip_id"]].append([r["start_time"][:5], r["end_time"][:5], int(r["headway_secs"]) // 60])

# shapes, thinned: drop points closer than ~12 m to the previous kept one
shape_pts = defaultdict(list)
for r in rows("shapes.txt"):
    if r["shape_pt_lon"] is None:                              # the file of 1 January 2027 ends in a cut-off row
        print("shapes.txt: skipped a broken row:", r["shape_id"])
        continue
    shape_pts[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lat"]), float(r["shape_pt_lon"])))


def thin(pts, min_m=12):
    pts.sort()
    out = []
    for _, lat, lon in pts:
        if out:
            dy = (lat - out[-1][0]) * 111_000
            dx = (lon - out[-1][1]) * 111_000 * math.cos(math.radians(lat))
            if dx * dx + dy * dy < min_m * min_m:
                continue
        out.append((lat, lon))
    return [[round(a, 5), round(b, 5)] for a, b in out]


DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
LABEL = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
services = {
    sid: " ".join(l for d, l in zip(DAYS, LABEL) if c[d] == "1") for sid, c in calendar.items()
}

trips_by_route = defaultdict(list)
used_shapes, used_stops = set(), set()
for t in trips:
    sts = st_by_trip.get(t["trip_id"], [])
    sids = [s["stop_id"] for s in sts if s["stop_id"] in stops]
    used_stops.update(sids)
    if t["shape_id"] in shape_pts:
        used_shapes.add(t["shape_id"])
    trips_by_route[t["route_id"]].append({
        "id": t["trip_id"],
        "head": t["trip_headsign"],
        "dir": t["direction_id"],
        "svc": t["service_id"],
        "shape": t["shape_id"],
        "stops": sids,
        "first": sts[0]["departure_time"][:5] if sts else "",
        "last": sts[-1]["arrival_time"][:5] if sts else "",
        "freq": freq_by_trip.get(t["trip_id"], []),
    })

# ---- route colours: the GTFS's own pair (owner, 2 January 2027; the live feed has the same ones) ----
import re


def colours(r):
    """(fill, text) as in the GTFS. Its black is written "000000" or just "0"; the page's own near-black stands in for it."""
    return "#" + (r["route_color"] or "888888").upper().zfill(6), "#FFFFFF" if r["route_text_color"].upper() == "FFFFFF" else "#1D1D1F"


shapes = {sid: thin(shape_pts[sid]) for sid in used_shapes}
lats, lons = zip(*(p for pts in shapes.values() for p in pts))
out = {
    "services": services,
    "routes": [
        {
            "id": r["route_id"], "short": r["route_short_name"], "long": r["route_long_name"],
            "type": r["route_desc"] or "Other", "color": colours(r)[0], "text": colours(r)[1],
            "trips": trips_by_route.get(r["route_id"], []),
        }
        for r in routes
    ],
    "stops": {
        sid: [stops[sid]["stop_name"], round(float(stops[sid]["stop_lat"]), 5), round(float(stops[sid]["stop_lon"]), 5)]
        for sid in used_stops
    },
    "box": [min(lons), min(lats), max(lons), max(lats)],      # the whole network: west, south, east, north
}

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
SHAPES.write_text(json.dumps(shapes, separators=(",", ":")), encoding="utf-8")
print(f"routes={len(out['routes'])} trips={len(trips)} stops={len(out['stops'])} shapes={len(shapes)} "
      f"-> {OUT} ({OUT.stat().st_size/1e6:.2f} MB), {SHAPES} ({SHAPES.stat().st_size/1e6:.2f} MB)")

# ---- route map images: route_images/manifest.csv -> web/route_images.json  { route_id: [ {file, label}, ... ] } ----

IMG_DIR = Path("route_images")
# Routes with a new code whose picture still has the old one: shown with a note, until the route page has a picture under the new code.
# The stops are the same (all 12 trips compared, 2 January 2027).
OLD_CODE = {"8P": "D21", "1X": "S21", "7X": "S22"}
if (IMG_DIR / "manifest.csv").exists():
    norm = lambda c: re.sub(r"[^A-Z0-9]", "", c.upper())      # the manifest says JAK01, the GTFS feed says JAK.01
    gtfs_ids = {norm(r["id"]): r["id"] for r in out["routes"]}
    images, unmatched, old = {}, [], {norm(o): n for n, o in OLD_CODE.items()}
    with open(IMG_DIR / "manifest.csv", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if row["status"] != "ok" or not (IMG_DIR / row["file"]).exists():
                continue
            code = norm(row["route_code"])
            if code in old and code not in gtfs_ids:
                images.setdefault(old[code], []).append({"file": row["file"], "label": row["group"], "old": row["route_code"]})
                continue
            rid = gtfs_ids.get(code)
            if rid is None:
                unmatched.append(row["route_code"])
                continue
            images.setdefault(rid, []).append({"file": row["file"], "label": row["group"]})
    for rid, lst in images.items():                            # a picture with the new code replaces the old one
        images[rid] = [i for i in lst if "old" not in i] or lst
    for lst in images.values():                                # same label twice on one route: number them
        if len({i["label"] for i in lst}) < len(lst):
            for n, i in enumerate(lst, 1):
                i["label"] = f"{i['label']} {n}"
    Path("web/route_images.json").write_text(json.dumps(images, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    no_image = [r["id"] for r in out["routes"] if r["id"] not in images]
    print(f"route images: {len(images)} routes have an image ({sum(len(v) for v in images.values())} files) -> web/route_images.json"
          f" | images matching no route: {unmatched} | routes with no image: {no_image}")
