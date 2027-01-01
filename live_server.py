"""Serves web/ and a live bus feed.

Bus positions come from the TiJe app's REST API (polled in small circles: the whole city every 30-60 s, more
often where a page is looking, nothing while no page is open, unless started with --keep-warm). The MQTT broker the map used before disappeared on 2026-12-17; the MQTT
subscriber still runs in case it returns. The addresses of both are not in the code: they are read from live_feed.json,
a local file that is never committed. Without it everything else works, but no live buses show. The latest report per bus is kept in memory only. Every page
gets the same copy from /api/live, so more visitors don't mean more requests to Transjakarta; it also carries the stop names the
buses report where they differ from the timetable (renamed stops). /api/look says what one page is looking at, and returns its opened bus.
For the trip planner, /api/arrivals?stops=... says which buses are on their way to those stops and when they get there.
/api/maplink?u=... opens a shared (short) Google Maps link, to read the place from it.
/api/place?q=<name, address>&id=<0x...> finds a place by name, for links that say no more than that (place_lookup.py).
Weather from BMKG's open data: /api/weather/warnings (active warnings around Jakarta, with their areas, fetched when
asked) and /api/weather/forecasts (every kelurahan in web/weather.json at the next few time steps, fetched in the background).

Molecool/Bali Tower cameras play directly from Molecool at low latency (~1-2 s), through this server.
That needs a Molecool sign-in (run molecool_login.py; it saves the session in your user folder and keeps it alive). With that session a
background thread fetches the per-camera stream tokens (they last ~1 h), and /api/cctv-token hands the page a ready stream url.
No session file -> nothing happens and those cameras stay dark.

Usage: uv run live_server.py [port]      (default 8765, bound to 127.0.0.1 only)
       uv run live_server.py --demo-warning   (adds an example weather warning over central Jakarta, to see how one looks)
       uv run live_server.py --max-cameras=40 (for a public server: at most 40 Molecool videos at once, see `watching`)
       uv run live_server.py --keep-warm      (for a public server: keeps every bus at hand while nobody is looking, see WARM_S)
       uv run live_server.py --open           (opens the map in the browser; what the double-click launchers run)
"""
import gzip
import http.client
import http.cookiejar
import io
import json
import math
import random
import re
import string
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import formatdate
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote
from urllib.request import Request, urlopen

import paho.mqtt.client as mqtt

import net
import place_lookup
from molecool_login import SESSION as MOL_SESSION, save_session

WEB = Path(__file__).parent / "web"
IMG_DIR = Path(__file__).parent / "route_images"       # route map images, served at /route-images/<file>
IMG_TYPES = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(ARGS[0]) if ARGS else 8765
DEMO_WARNING = "--demo-warning" in sys.argv                            # add an example weather warning, to see how one looks
MAX_CAMERAS = next((int(a.partition("=")[2]) for a in sys.argv if a.startswith("--max-cameras=")), 0)      # 0: no limit
KEEP_WARM = "--keep-warm" in sys.argv                                  # go on asking the whole city, slowly, while no page is open
OPEN = "--open" in sys.argv                                            # started by a double-click launcher: open the browser, keep the window quiet
buses = {}  # bus_body_no -> slim dict, the latest message per bus (in memory only; the page decides who is "live")
full = {}   # bus_body_no -> every upcoming stop [stop_id, name, eta], sent only for the bus being looked at
# Stop names: the timetable (GTFS, in web/data.json) lags behind renames, the live feed doesn't ("Grogol" became
# "Grogol Grab" in Dec 2026). Every stop id the buses report with a different name goes to the page, which uses it.
_timetable = json.loads((WEB / "data.json").read_text(encoding="utf-8"))
TIMETABLE_NAMES = {k: v[0] for k, v in _timetable["stops"].items()}
TIMETABLE_TRIPS = {t["id"] for r in _timetable["routes"] for t in r["trips"]}
STOP_AT = {i: (s[1], s[2]) for i, s in _timetable["stops"].items()}
ROUTE_STOPS = {r["id"]: {i for t in r["trips"] for i in t["stops"] if i in STOP_AT} for r in _timetable["routes"]}
del _timetable
renamed = {}  # stop_id -> live name, only where it differs from the timetable
lock = threading.Lock()
ZIPPED = {".html", ".css", ".js", ".json", ".bin"}      # the page's files that are sent compressed
zipped, zip_lock = {}, threading.Lock()                # file -> (when it was changed, its compressed bytes)
stats = {"mqtt": False, "rest_at": 0.0, "rest_error": "", "msgs": 0, "last_msg": 0.0, "since": time.time()}


def store(p, from_rest=False):
    """Keep one bus report (the same JSON shape from MQTT and from the REST API). Each bus keeps `recv`, the time of the
    report itself, and `seen`, when this server stored it (what /api/live?since= filters on: a REST sweep can store a
    report some seconds after it was made)."""
    try:
        bid = p["bus_body_no"]
        lat, lon = float(p["latitude"]), float(p["longitude"])
    except Exception:
        return
    now = time.time()
    try:
        gps = int(p.get("timestamp") or 0) / 1000
    except (TypeError, ValueError):
        gps = 0
    if from_rest:
        old = buses.get(bid)
        if old and gps and old["gps"] == gps:                  # nothing new from this bus since we last asked
            return
    nxt = (p.get("next_stops") or "")
    name_of = lambda s: (s or "").split("-", 1)[-1]          # "H00082P-Jatinegara" -> "Jatinegara"
    stops = [s for s in (p.get("stops") or []) if isinstance(s, dict)]
    allups = [[s.get("stop_id"), s.get("name"), s.get("eta")] for s in stops]   # every upcoming stop with its ETA in minutes
    ups = allups[:6]                                          # the first few go to every client; the rest only for the bus being looked at (/api/look)
    eta = p.get("next_gate_eta")
    if eta is None:                                           # REST: the next stop's own ETA, else its estimate (often 0)
        first = stops[0] if stops else {}
        eta = first.get("eta") if first and nxt.startswith(str(first.get("stop_id")) + "-") else p.get("estimated_time_next_stops")
    slim = {
        "cur": name_of(p.get("curr_stops")), "prev": name_of(p.get("prev_stops")), "ups": ups,
        "pax": p.get("passengers_status") or "",
        "id": bid, "route": p.get("route_code"), "trip": p.get("trip_id"), "type": p.get("type"),
        "head": p.get("trip_headsign"), "lat": round(lat, 6), "lon": round(lon, 6),
        "brg": p.get("bearing"), "eta": eta,
        "next": nxt.split("-", 1)[-1] if nxt else "", "dir": p.get("direction"),
        "gps": gps, "recv": min(now, gps) if from_rest and gps else now, "seen": now,
    }
    names = {s[0]: s[1].strip() for s in allups if s[0] in TIMETABLE_NAMES and isinstance(s[1], str) and s[1].strip()}
    for k in ("curr_stops", "prev_stops", "next_stops"):     # "H00082P-Jatinegara"
        sid, _, n = (p.get(k) or "").partition("-")
        if sid in TIMETABLE_NAMES and n.strip():
            names[sid] = n.strip()
    with lock:
        for sid, n in names.items():
            if n != TIMETABLE_NAMES[sid]:
                renamed[sid] = n
            else:
                renamed.pop(sid, None)                          # renamed back
        old = buses.get(bid)
        if old and old["recv"] > slim["recv"]:                  # MQTT and REST both running: keep the newer report
            return
        buses[bid] = slim
        full[bid] = allups
        stats["msgs"] += 1
        stats["last_msg"] = now


SHARE_S = 2                                                            # one answer to /api/live serves every page for this long
shared, share_lock, look_lock = {}, threading.Lock(), threading.Lock()      # shared: (since, which SHARE_S, routes) -> (the answer, the same compressed)


def live_answer(since, routes, filling):
    """The answer to /api/live: every bus (or only those of `routes`) stored after `since`. Stop names the page already knows are sent as 0."""
    now = time.time()
    with lock:
        out, names = [b for b in buses.values() if b["seen"] > since and (routes is None or b["route"] in routes)], dict(renamed)
    known = {**TIMETABLE_NAMES, **names}
    lean = [{**b, "ups": [[i, 0 if n and known.get(i) == n else n, eta] for i, n, eta in b["ups"]]} for b in out]
    data = json.dumps({"ts": now, "connected": stats["mqtt"] or now - stats["rest_at"] < 60, "msgs": stats["msgs"],
                       "last_msg_age": round(now - stats["last_msg"], 1) if stats["last_msg"] else None,
                       "total": len(buses), "buses": lean, "names": names, "filling": filling}, separators=(",", ":")).encode()
    return data, gzip.compress(data, 6)


def number(query, key):
    """A number from the address's ?key=..., 0 if it isn't there or isn't one."""
    try:
        n = float(next((kv[len(key) + 1:] for kv in query.split("&") if kv.startswith(key + "=")), 0))
        return n if math.isfinite(n) else 0.0
    except ValueError:
        return 0.0


def listed(query, key):
    """The ids in the address's ?key=a,b,c; None if it isn't there."""
    v = next((kv[len(key) + 1:] for kv in query.split("&") if kv.startswith(key + "=")), None)
    return None if v is None else [x for x in unquote(v).split(",") if x]


FRESH_S = 240                                                          # a bus quiet for longer isn't live any more (the page's LIVE_AGE)


def arrivals(stops, routes=None):
    """For the trip planner: which buses are on their way to these stops, and when they get there (epoch seconds, from
    the feed's own minutes, the same as Transjakarta's app). A bus still standing at its first stop is left out: its times count
    from now, but nobody knows when it leaves. A bus on a trip newer than our timetable (most of route 1, Dec 2026) also gets its
    route and the stops after this one, so the page can still tell whether it goes your way.
    routes: None for a page that shows every bus. Otherwise the routes the trip could use: only their buses are looked for, from end
    to end, and only they are listed under "routes"."""
    filling = need(None if routes is None else tiles_for(routes))
    now, at, on = time.time(), {s: [] for s in stops}, set()
    with lock:
        live = [(b, full.get(k) or []) for k, b in buses.items() if now - b["recv"] <= FRESH_S]
    for b, ups in live:
        if not ups or not b["trip"]:
            continue
        on.add(b["route"])
        if not b["prev"] and (ups[0][2] or 0) == 0:                    # hasn't left yet
            continue
        for k, (sid, _, eta) in enumerate(ups):
            if sid in at:
                at[sid].append([b["id"], b["trip"], int(b["recv"] + (eta or 0) * 60), k]
                               + ([] if b["trip"] in TIMETABLE_TRIPS else [[b["route"], *(u[0] for u in ups[k + 1:])]]))
    return {"ts": now, "filling": filling, "routes": sorted(r for r in on if r and (routes is None or r in routes)), "at": at}


# ============================== live feed, primary: the TiJe app's REST API ==============================
# Transjakarta's MQTT broker vanished from DNS on 2026-12-17. The TiJe app's own API still serves live positions: a guest
# login, then one request returns every bus in a circle with its upcoming stops. The addresses come from live_feed.json. The stops make it heavy (~29 MB for the whole city
# at once, slow), so we ask small circles: the bus being looked at and the area on screen often (see BUS_S below), and the
# rest of the network in a steady sweep of TILE_KM circles (one pass ~CITY_S s). A page that only plans a
# trip or shows one route needs only the circles along it. Nothing is asked while no page is open (with --keep-warm: a slow pass every WARM_S,
# so the first visitor after a quiet time sees every bus at once). The API's `speed` field is always 0, so the page works out speeds itself.
FEED_FILE = Path(__file__).parent / "live_feed.json"                    # addresses of the live feed; local only, gitignored


def load_feed():
    """The live feed's addresses: base, login, buses (with {lat}, {lon}, {km}), and optionally mqtt_host, mqtt_port, mqtt_path,
    mqtt_topic. {} if the file is missing or incomplete (then there are no live buses)."""
    try:
        f = json.loads(FEED_FILE.read_text(encoding="utf-8"))
        f["buses"].format(lat=0, lon=0, km=1)
        return f if f["base"] and f["login"] else {}
    except FileNotFoundError:
        print("live feed: no live_feed.json, so no live buses (see the README)", flush=True)
    except Exception as e:
        print("live feed: live_feed.json can't be used, so no live buses:", repr(e), flush=True)
    return {}


FEED = load_feed()
TIJE_UA = "tj-live-map/1.0 (personal, non-commercial)"
# How much is asked doesn't depend on how many people are looking. Everyone gets the same whole-city pass, and on top of that at most
# one opened bus a second and one screen area every few seconds, shared between all open pages.
CITY_S, SLOWEST_S, IDLE_S = 30, 120, 60                                # one pass over the city; when the API can't keep up, the passes get slower, up to SLOWEST_S
# --keep-warm: one pass while nobody is looking. Short enough that the page can still drive every bus on from there (SILENT in src/buses.ts, 150 s).
WARM_S = 120
# The API has a new position for a bus every ~3 s, already ~4 s old when we fetch it (measured 2026-12-17). The bus being
# looked at is a 1 km circle (~0.1-0.2 MB), so it is asked every BUS_S. The area on screen costs more the wider it is:
# every VIEW_NEAR_S when zoomed in (a circle of 2 km or less), every VIEW_S when wider.
BUS_S, VIEW_NEAR_S, VIEW_S = 3, 5, 10
# The server answers small circles much faster per bus (2 km: ~1-3 s; 3 km: 2-10 s), so: 2 km circles in a honeycomb (the fewest that
# leave no gaps; REACH_KM a little less than 2 for the rounding), at most SWEEPERS requests at a time. 12 were no faster than 8 (2026-12-28).
TILE_KM, REACH_KM, SWEEPERS = 2, 1.95, 8
tije = {"did": "", "token": "", "until": 0.0}
tije_lock = threading.Lock()
BUS_WAIT, VIEW_WAIT, SWEEP_WAIT = 6, 20, 20                                            # seconds before such a request is given up (one hung answer would stop the bus)
want = {"views": {}, "buses": {}}                                      # what the open pages look at: views {page: (lat, lon, km, when)}, buses {id of an opened bus: when}
# The pass over the city, circle by circle. Pages that show every bus need all of them ("all": when one last asked); a page that only
# plans a trip or shows one route needs those around it ("tiles": circle -> when it was last needed).
# pace: seconds between two visits to a circle; last: the latest request; tried, bad: the last few and how many of them failed
sweep = {"all": 0.0, "tiles": {}, "pace": CITY_S, "tried": 0, "bad": 0, "last": 0.0}
visits, reached, quiet = {}, {}, {}                                     # per circle: when it was last asked, when it last answered, whether it had no buses (then asked every third time only)
sweep_lock = threading.Lock()


def tije_login():
    import uuid
    tije["did"] = tije["did"] or str(uuid.uuid4())
    body = json.dumps({"device_id": tije["did"]}).encode()
    req = Request(FEED["base"] + FEED["login"], data=body, method="POST",
                  headers={"Content-Type": "application/json", "X-Device-ID": tije["did"], "User-Agent": TIJE_UA})
    j = json.load(urlopen(req, timeout=20))
    tije["token"], tije["until"] = j["token"], float(j.get("token_valid_until") or time.time() + 3600)


def tije_buses(lat, lon, km, wait=60):
    with tije_lock:
        if not tije["token"] or time.time() > tije["until"] - 300:
            tije_login()
    req = Request(FEED["base"] + FEED["buses"].format(lat=f"{lat:.5f}", lon=f"{lon:.5f}", km=km),
                  headers={"Authorization": "Bearer " + tije["token"], "X-Device-ID": tije["did"], "User-Agent": TIJE_UA})
    try:
        j = json.load(urlopen(req, timeout=wait))
    except urllib.error.HTTPError as e:
        if e.code == 401:
            tije["token"] = ""                                         # log in again next time
        raise
    data = j.get("data")
    return data if isinstance(data, list) else []


def sweep_tiles():
    """Circle centres covering every stop in the schedule, row by row, in a honeycomb."""
    pts = list(STOP_AT.values())
    lat0, lon0 = min(p[0] for p in pts), min(p[1] for p in pts)
    dx, dy, cells = math.sqrt(3) * REACH_KM, 1.5 * REACH_KM, set()
    at = lambda i, j: ((i + j % 2 / 2) * dx + 1.5, j * dy + 1)         # km from the corner; 1.5 and 1: the shift that needs the fewest circles for our stops
    for la, lo in pts:
        x, y = (lo - lon0) * 110.6, (la - lat0) * 110.9
        near = round((y - 1) / dy)
        cells.add(min(((round((x - 1.5) / dx - j % 2 / 2), j) for j in (near - 1, near, near + 1)), key=lambda c: math.dist(at(*c), (x, y))))
    return [(lat0 + y / 110.9, lon0 + x / 110.6) for x, y in (at(i, j) for i, j in sorted(cells, key=lambda c: (c[1], c[0])))]


def km_apart(a, b):
    return math.hypot((a[0] - b[0]) * 110.9, (a[1] - b[1]) * 110.6)


TILES = sweep_tiles()
STOP_TILE = {i: min(range(len(TILES)), key=lambda k: km_apart(TILES[k], p)) for i, p in STOP_AT.items()}
ROUTE_TILES = {r: {STOP_TILE[i] for i in stops} for r, stops in ROUTE_STOPS.items()}

def tiles_for(routes):
    """The circles with the buses of these routes."""
    return set().union(*(ROUTE_TILES.get(r, ()) for r in routes))


def need(tiles=None, spare=0):
    """A page needs these circles now (None: the whole city). Returns whether more than `spare` of them haven't answered yet."""
    now = time.time()
    with sweep_lock:
        if tiles is None:
            sweep["all"] = now
        else:
            sweep["tiles"].update(dict.fromkeys(tiles, now))
        return sum(k not in reached for k in (range(len(TILES)) if tiles is None else tiles)) > spare


rest_err = {"at": 0.0}


def rest_ask(lat, lon, km, wait=60):
    """Ask one circle and keep its buses. How many there were, or None if it failed."""
    try:
        got = tije_buses(lat, lon, km, wait)
        for b in got:
            store(b, from_rest=True)
        stats["rest_at"], stats["rest_error"] = time.time(), ""
        return len(got)
    except Exception as e:
        stats["rest_error"] = str(e)
        if time.time() - rest_err["at"] > 60:
            print("live feed: REST error:", e, flush=True)
            rest_err["at"] = time.time()
        return None


def next_tile():
    """The circle to ask now: of those that are needed, the one asked longest ago, once its time has come. None: nothing to do yet."""
    now = time.time()
    with sweep_lock:
        sweep["tiles"] = {k: t for k, t in sweep["tiles"].items() if now - t < IDLE_S}
        everyone = range(len(TILES))
        soon = everyone if now - sweep["all"] < IDLE_S else sweep["tiles"]      # what the open pages need
        wanted = everyone if KEEP_WARM else soon
        for k in [k for k in reached if now - reached[k] > FRESH_S]:   # nobody needed it for a while (or it keeps failing): its buses are out of date
            del reached[k]
        if not wanted:
            sweep.update(pace=CITY_S, tried=0, bad=0)
            return None
        pace, warm = sweep["pace"], max(WARM_S, sweep["pace"])
        every = lambda k: (pace * (3 if quiet.get(k) else 1)) if k in soon else warm
        k = min(wanted, key=lambda k: visits.get(k, 0) + every(k))
        if now - visits.get(k, 0) < every(k):
            return None
        if k in reached and now - sweep["last"] < 1 / (len(soon) / pace + (len(wanted) - len(soon)) / warm):      # evenly spread, not all at once; circles we know nothing of go first
            return None
        visits[k] = sweep["last"] = now
        return k


def sweep_worker():
    """One of SWEEPERS threads asking the circles in turn."""
    while True:
        k = next_tile()
        if k is None:
            time.sleep(.2)
            continue
        got = rest_ask(*TILES[k], TILE_KM, SWEEP_WAIT)
        with sweep_lock:
            sweep["tried"] += 1
            if got is None:
                sweep["bad"] += 1
            else:
                quiet[k], reached[k] = got == 0, time.time()
            if sweep["tried"] >= 40:
                # Many failures: the API is struggling, so ask half as often. All well again: back to CITY_S, step by step.
                sweep["pace"] = min(SLOWEST_S, sweep["pace"] * 2) if sweep["bad"] > 4 else max(CITY_S, sweep["pace"] / 1.5)
                sweep["tried"] = sweep["bad"] = 0
        if got is None:
            time.sleep(5)


def bus_worker():
    """The opened buses, each every BUS_S, but never more than one request a second: with more than BUS_S of them open they take turns.
    On its own thread: the area on screen can take 2-10 s to answer, and the opened bus must not wait for that, or the map has to
    guess where it is."""
    last, asked = {}, 0.0
    while True:
        now = time.time()
        open_now = [i for i, at in list(want["buses"].items()) if now - at <= 12 and i in buses]      # 12: a window in the background asks every 10 s
        last = {i: last.get(i, 0) for i in open_now}
        bid = min(open_now, key=last.get, default=None)
        if bid and now - asked >= 1 and now - last[bid] >= max(BUS_S, len(open_now)):
            last[bid] = asked = now
            rest_ask(buses[bid]["lat"], buses[bid]["lon"], 1, BUS_WAIT)
        time.sleep(.25)


def view_worker():
    """The areas on screen (when zoomed in to 3 km centre-to-corner or less) every VIEW_NEAR_S or VIEW_S; pages looking at different
    places take turns. With so many that it would be no faster than the pass over the city, that pass is all there is."""
    last = {}
    while True:
        now = time.time()
        views = {p: v for p, v in list(want["views"].items()) if now - v[3] <= 12 and v[2] <= 3}      # a 3 km circle covers the whole screen
        last = {p: last.get(p, 0) for p in views}
        page = min(views, key=last.get, default=None)
        if page is not None:
            lat, lon, corner, _ = views[page]
            km = max(1, math.ceil(corner))
            every = (VIEW_NEAR_S if km <= 2 else VIEW_S) * len(views)
            if every < sweep["pace"] and now - last[page] >= every:
                last[page] = now
                rest_ask(lat, lon, km, VIEW_WAIT)
        time.sleep(.5)


def rest_worker():
    if not FEED:
        return
    print(f"live feed: TiJe REST, {len(TILES)} circles of {TILE_KM} km (at most {SWEEPERS} at a time), a pass every ~{CITY_S} s "
          f"while a page is open{f', every ~{WARM_S} s otherwise' if KEEP_WARM else ''}; the opened bus every ~3 s, the area on screen every 5-10 s", flush=True)
    for _ in range(SWEEPERS):
        threading.Thread(target=sweep_worker, daemon=True).start()
    threading.Thread(target=view_worker, daemon=True).start()
    bus_worker()


# ============================== live feed, secondary: MQTT (if the broker comes back) ==============================
def on_connect(c, ud, flags, rc, props=None):
    print("mqtt connect:", rc, flush=True)
    stats["mqtt"] = not rc.is_failure
    if not rc.is_failure:
        c.subscribe(FEED["mqtt_topic"], qos=0)


def on_disconnect(c, ud, flags, rc, props=None):
    if stats["mqtt"]:
        print("mqtt disconnect:", rc, "(auto-reconnecting)", flush=True)
    stats["mqtt"] = False


def on_message(c, ud, msg):
    try:
        store(json.loads(msg.payload))
    except Exception:
        pass


def start_mqtt():
    if not all(FEED.get(k) for k in ("mqtt_host", "mqtt_port", "mqtt_path", "mqtt_topic")):
        return
    cid = "mqttjs_" + "".join(random.choices(string.hexdigits.lower(), k=8))
    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=cid, transport="websockets")
    c.ws_set_options(path=FEED["mqtt_path"])
    c.tls_set()
    c.on_connect, c.on_disconnect, c.on_message = on_connect, on_disconnect, on_message
    c.reconnect_delay_set(min_delay=2, max_delay=30)
    c.connect_async(FEED["mqtt_host"], FEED["mqtt_port"], keepalive=30)
    c.loop_start()


# ============================== Molecool / Bali Tower camera streams ==============================
# Molecool runs most of our on-route cameras. Logged in (molecool_login.py saves the session), molecool.id/live-cctv?page=N
# lists every camera with a short-lived (~1 h) stream token. We fetch all pages on a timer and keep {stream name: token}; the
# page asks /api/cctv-token?cam=<view id> and gets a ready mpegts url. The camera's stream name is its name with spaces as
# hyphens (our view ids "balitower-m-<N>" carry Molecool's camera number; web/cctv.json has each view's stream name in "m").
MOL_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
MOL_CACHE = Path(__file__).parent / "cctv_raw" / "molecool_tokens.json"
MOL_REFRESH = 40 * 60                                                  # seconds between refreshes (tokens last ~1 h)
MOL_FRESH = 55 * 60                                                    # older than this, a token is not handed out
MOL_RETRY = 2 * 60                                                     # after a failed refresh, try again this soon
mol_names = {}                                                         # view id "balitower-m-N" -> Molecool stream name
mol = {"tokens": {}, "note": "no Molecool login (run molecool_login.py)"}      # tokens: stream name -> (token, when we got it)


def mol_load_names():
    try:
        for spot in json.loads((WEB / "cctv.json").read_text(encoding="utf-8"))["spots"]:
            mol_names.update({v: m for v, m in zip(spot["v"], spot.get("m") or []) if m})
    except Exception as e:
        print("molecool: could not read camera names:", e, flush=True)


def mol_saved_at():
    return MOL_SESSION.stat().st_mtime_ns if MOL_SESSION.exists() else 0


MOL_TOKEN_RE = re.compile(r'cctv\.molecool\.id/([^/"]+)/preview\.jpg\?token=([a-f0-9-]+)')


def mol_harvest():
    """All current {stream name: token} from Molecool, each also put to use at once (the whole walk takes a minute or two). None if
    the saved session is not logged in (we get only a small rotating teaser then, not the full paginated list). Logged in, ?page=N
    walks the whole list alphabetically; we page until a page is empty or repeats. The login markers in the HTML are inconsistent,
    so we judge by the yield. A page that fails three times ends it with an error; the tokens we had stay in use."""
    saved_at = mol_saved_at()
    jar = http.cookiejar.MozillaCookieJar()
    jar.load(str(MOL_SESSION), ignore_discard=True)
    op = net.opener(urllib.request.HTTPCookieProcessor(jar))
    def page(n):
        req = Request(f"https://molecool.id/live-cctv?page={n}", headers={"User-Agent": MOL_UA})
        return op.open(req, timeout=25).read().decode("utf-8", "replace")
    toks, seen_pages = {}, set()
    for n in range(1, 160):                                            # the list is ~110 pages; cap well above it
        for go in range(3):
            try:
                found = MOL_TOKEN_RE.findall(page(n))
                break
            except (OSError, http.client.HTTPException):
                if go == 2:
                    raise
                time.sleep(2)
        names = frozenset(name for name, _ in found)
        if not names or names in seen_pages:                          # past the last page, or it started repeating
            break
        seen_pages.add(names)
        for name, tok in found:
            toks[name] = tok
            mol["tokens"][name] = (tok, time.time())
        time.sleep(0.25)
    if len(toks) < 100:                                                # a handful means we were only shown the teaser
        return None
    # Every answer renews the cookies for 24 h: keep them. Not if the file changed meanwhile (a new sign-in, or the background job).
    if mol_saved_at() == saved_at:
        try:
            save_session(jar)
        except OSError as e:
            print("molecool: could not save the renewed session:", e, flush=True)
    return toks


def mol_worker():
    if not MOL_SESSION.exists():
        print("molecool: no session file; most cameras stay dark. Run molecool_login.py to turn them on.", flush=True)
        while not MOL_SESSION.exists():                                # a sign-in while the map runs is picked up, no restart needed
            time.sleep(15)
    mol_load_names()
    slept = 0.0                                                        # when the computer last woke up
    try:                                                               # a restart starts with the last tokens (still valid for a while)
        cached = json.loads(MOL_CACHE.read_text(encoding="utf-8"))
        mol["tokens"] = {k: tuple(t) if isinstance(t, list) else (t, cached.get("at", 0.0)) for k, t in cached["tokens"].items()}
    except Exception:
        pass
    # Tokens that still have a while to go need no new walk (a quick restart)
    left = MOL_REFRESH - (time.time() - min((t for _, t in mol["tokens"].values()), default=0)) if len(mol["tokens"]) > 100 else 0
    while True:
        wait = MOL_RETRY
        try:
            toks = {} if left > 60 else mol_harvest()
            if left > 60:
                wait, left = left, 0
            elif toks is None:
                mol["note"] = "Molecool session expired (or the list didn't load) - run molecool_login.py again if this repeats"
                print("molecool:", mol["note"], flush=True)
            else:
                # counted from the first token of this walk: if the computer slept halfway, that one is old already, and it walks again at once
                wait, mol["note"] = max(0, MOL_REFRESH - (time.time() - min(mol["tokens"][n][1] for n in toks))), ""
                mol["tokens"] = {k: t for k, t in mol["tokens"].items() if time.time() - t[1] < MOL_FRESH}
                try:
                    MOL_CACHE.parent.mkdir(exist_ok=True)
                    MOL_CACHE.write_text(json.dumps({"tokens": mol["tokens"]}), encoding="utf-8")
                except Exception:
                    pass
                print(f"molecool: {len(toks)} camera tokens refreshed", flush=True)
        except Exception as e:
            wait = 15 if time.time() - slept < 60 else MOL_RETRY       # the Wi-Fi is often not back yet just after waking up
            print("molecool: refresh error:", e, flush=True)
        # By the clock on the wall: time.sleep stands still while the computer sleeps, and the tokens would be long dead after waking up
        due = time.time() + wait
        while (now := time.time()) < due:
            time.sleep(5)
            if time.time() - now > 30:
                slept = time.time()


def mol_stream_url(view_id):
    """A ready mpegts url for a Molecool camera view id, or None if we have no token for it."""
    name = mol_names.get(view_id)
    if not name and view_id.startswith("balitower-m-"):
        name = view_id                                                # fall back to raw id (shouldn't happen once names load)
    tok, at = mol["tokens"].get(name, ("", 0.0)) if name else ("", 0.0)
    if not tok or time.time() - at > MOL_FRESH:                        # none, or expired: the page says it isn't sending
        return None
    return f"https://cctv.molecool.id/{name}/mpegts?token={tok}"


# Every Molecool video passes through this server, ~0.85 Mbit/s each. On a public one, too many would leave no room for the buses,
# so only MAX_CAMERAS play at once. The page is told when it is full, and says so. (The other cameras play straight from their owners.)
watching = {"n": 0}
watch_lock = threading.Lock()


def cameras_full():
    return 0 < MAX_CAMERAS <= watching["n"]


def take_camera():
    """A place for one more video, if there is one. Whoever gets it gives it back (watching["n"] -= 1)."""
    with watch_lock:
        if cameras_full():
            return False
        watching["n"] += 1
        return True


mol_told = {"at": 0.0}


def mol_trouble(e):
    """Say in the log why a camera gave nothing, at most once a minute."""
    if time.time() - mol_told["at"] > 60:
        mol_told["at"] = time.time()
        print("molecool: a camera gave no picture:", e, flush=True)


# ============================== weather (BMKG open data) ==============================
# Warnings are asked only when the page asks, and kept for a minute. Forecasts for every place in web/weather.json are
# fetched in the background, one every 2 s, only after BMKG publishes a new run (twice a day), and saved to
# weather_raw/forecasts.json so a restart doesn't ask again. BMKG's limit is 60 requests a minute per IP; this server
# never sends more than 45. Their terms ask that BMKG is shown as the source; the page does that.
BMKG_UA = {"User-Agent": "tj-live-map/1.0 (personal, non-commercial)"}
NOWCAST = "https://www.bmkg.go.id/alerts/nowcast/en"                   # RSS: one item per province with a warning now
CAP_LINK = re.compile(r"^https://www\.bmkg\.go\.id/alerts/nowcast/en/(C(?:JK|BT|JB)\d+)_alert\.xml$")   # Jakarta, Banten, Jawa Barat only
FORECAST = "https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4="
NEAR = .02                                                             # degrees (~2 km): a warning area this close to one of our stops is shown
_stops = []


def near_stops(ring):
    """Is one of our stops inside this polygon's box, or within ~2 km of it?"""
    if not _stops:
        try:
            _stops.extend((s[2], s[1]) for s in json.loads((WEB / "data.json").read_text())["stops"].values())
        except Exception:
            return True
    xs, ys = [q[0] for q in ring], [q[1] for q in ring]
    w, e, s_, n = min(xs) - NEAR, max(xs) + NEAR, min(ys) - NEAR, max(ys) + NEAR
    return any(w <= x <= e and s_ <= y <= n for x, y in _stops)


WARN_TTL, CAP_TTL = 60, 600                                            # seconds: the warnings list, one warning's details
wx_lock, call_lock = threading.Lock(), threading.Lock()
wx = {"at": 0.0, "ok": False, "list": [], "caps": {}, "calls": []}


def bmkg(url):
    """One request to BMKG, at most 45 a minute from this server (their limit is 60), whatever the page does."""
    with call_lock:
        now = time.time()
        wx["calls"] = [t for t in wx["calls"] if now - t < 60]
        if len(wx["calls"]) >= 45:
            raise RuntimeError("too many BMKG requests this minute")
        wx["calls"].append(now)
    with urlopen(Request(url, headers=BMKG_UA), timeout=10) as r:
        return r.read()


def when(s):
    try:
        return datetime.fromisoformat(s.strip()).timestamp()
    except Exception:
        return None


def read_cap(xml):
    """A BMKG warning (Common Alerting Protocol) -> what the page draws, or None if it is over or outside our area."""
    root = ET.fromstring(xml)
    if (root.findtext("{*}msgType") or "").strip() == "Cancel":
        return None
    info = root.find("{*}info")
    if info is None:
        return None
    t = lambda k: (info.findtext("{*}" + k) or "").strip()
    expires = when(t("expires"))
    if expires is not None and expires < time.time():
        return None
    polys = []
    for area in info.findall("{*}area"):
        for p in area.findall("{*}polygon"):
            try:
                ring = [[round(float(b), 5), round(float(a), 5)] for a, b in (xy.split(",") for xy in p.text.split())]
            except Exception:
                continue
            if len(ring) < 3 or not near_stops(ring):
                continue
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            polys.append(ring)
    if not polys:
        return None
    # The description lists the kecamatan ("... especially in: BALARAJA, CIKUPA, ..."), but not which polygon is which (the order
    # differs), so the page names the routes under the area instead.
    return {"id": (root.findtext("{*}identifier") or "").strip(), "event": t("event"), "severity": t("severity"), "urgency": t("urgency"),
            "certainty": t("certainty"), "headline": t("headline"), "description": t("description"), "sender": t("senderName"),
            "web": t("web"), "effective": when(t("effective")), "expires": expires, "polys": polys}


def warnings():
    with wx_lock:
        now = time.time()
        if now - wx["at"] > WARN_TTL:
            wx["at"] = now
            try:
                rss = ET.fromstring(bmkg(NOWCAST))
                links = [(i.findtext("link") or "").strip() for i in rss.iter("item")]
                links = [l for l in links if CAP_LINK.match(l)]
                found = []
                for l in links:
                    c = wx["caps"].get(l)
                    if not c or now - c[0] > CAP_TTL:
                        try:
                            c = (now, read_cap(bmkg(l)))
                        except Exception as e:
                            print("bmkg warning:", l, e, flush=True)
                            c = c or (now, None)
                        wx["caps"][l] = c
                    if c[1]:
                        found.append(c[1])
                wx["caps"] = {l: c for l, c in wx["caps"].items() if l in links}
                wx["list"], wx["good"] = found, now
            except Exception as e:
                print("bmkg warnings:", e, flush=True)
            wx["ok"] = now - wx.get("good", 0) < 900                       # after a failed refresh, keep what we had for up to 15 min
        live_ = [w for w in wx["list"] if w["expires"] is None or w["expires"] > now]
        if DEMO_WARNING:
            live_ += [DEMO, DEMO2]
        return {"ok": wx["ok"] or DEMO_WARNING, "at": wx.get("good", 0), "warnings": live_}


# --demo-warning: a made-up Moderate warning over Tanah Abang and Setiabudi (routes 1, 6A, 6B, 9, 10H, 13E… pass through it), named "Example"
# everywhere it shows, lasting 3 hours from when the server starts. BMKG's real warnings show next to it as usual.
_t0 = time.time()
DEMO = {"id": f"example-{int(_t0)}", "event": "Example thunderstorm", "severity": "Moderate", "urgency": "Immediate", "certainty": "Observed",
        "headline": "Example warning made up by live_server.py --demo-warning, not from BMKG", "description": "", "sender": "example", "web": "",
        "effective": _t0 - 900, "expires": _t0 + 3 * 3600,
        "polys": [[[106.795, -6.178], [106.808, -6.172], [106.822, -6.176], [106.830, -6.186], [106.828, -6.197], [106.836, -6.205], [106.842, -6.214],
                   [106.840, -6.226], [106.832, -6.236], [106.818, -6.240], [106.806, -6.233], [106.801, -6.221], [106.794, -6.210], [106.789, -6.196],
                   [106.795, -6.178]]]}
# A second, made-up Severe one to the east (Senen, Johar Baru, Cempaka Putih), to see two warnings and their colours
DEMO2 = dict(DEMO, id=f"example-{int(_t0)}-2", severity="Severe", expires=_t0 + 2 * 3600,
             polys=[[[106.838, -6.166], [106.852, -6.160], [106.868, -6.163], [106.880, -6.172], [106.884, -6.186], [106.878, -6.200],
                     [106.864, -6.208], [106.849, -6.205], [106.840, -6.195], [106.836, -6.180], [106.838, -6.166]]])


FC_CACHE = Path(__file__).parent / "weather_raw" / "forecasts.json"
FC_GAP, FC_CHECK, STEPS = 2.0, 1800, 4     # seconds between forecast requests; between looks for a new BMKG run; time steps sent to the page
fc_lock = threading.Lock()
fc = {"made": None, "data": {}, "desc": {}, "body": None, "body_at": 0.0}     # data: adm4 -> {"made", "slots": [[local time, temp, code, rain mm]]}


def fetch_forecast(code):
    try:
        cuaca = json.loads(bmkg(FORECAST + code))["data"][0]["cuaca"]
    except Exception as e:
        if "404" not in str(e):
            raise
        cuaca = []                                                     # BMKG has no forecast for this code: don't ask again until the next run
    slots = [[s["local_datetime"][:16], s.get("t"), s.get("weather"), s.get("tp")] for day in cuaca for s in day]
    made = next((s.get("analysis_date") for day in cuaca for s in day), fc["made"])
    with fc_lock:
        for day in cuaca:
            for s in day:
                if s.get("weather") is not None and s.get("weather_desc_en"):
                    fc["desc"][s["weather"]] = s["weather_desc_en"]
        fc["data"][code] = {"made": made, "slots": slots}
    return made


def save_forecasts():
    with fc_lock:
        body = json.dumps({"made": fc["made"], "desc": fc["desc"], "data": fc["data"]}, separators=(",", ":"))
    try:
        FC_CACHE.parent.mkdir(exist_ok=True)
        tmp = FC_CACHE.with_suffix(".tmp")
        tmp.write_text(body)
        tmp.replace(FC_CACHE)
    except Exception as e:
        print("bmkg forecast: could not save", e, flush=True)


def forecast_worker():
    try:
        places = [p[0] for p in json.loads((WEB / "weather.json").read_text()).get("places", [])]
    except Exception as e:
        print("bmkg forecast: no web/weather.json, so no forecasts (run build_weather.py):", e, flush=True)
        return
    firsts = {}
    for c in places:
        firsts.setdefault(c[:8], c)
    order = list(firsts.values()) + [c for c in places if c not in set(firsts.values())]   # one per kecamatan first: every chip has something soon
    try:
        saved = json.loads(FC_CACHE.read_text())
        known = set(places)
        with fc_lock:
            fc["data"] = {k: v for k, v in saved.get("data", {}).items() if k in known}
            fc["desc"] = {int(k): v for k, v in saved.get("desc", {}).items()}
            fc["made"] = saved.get("made")
    except Exception:
        pass
    while True:
        try:
            made = fetch_forecast(order[0])                            # which BMKG run is the latest
            fc["made"] = made
            stale = [c for c in order[1:] if fc["data"].get(c, {}).get("made") != made]
            if stale:
                print(f"bmkg forecast: run {made}, fetching {len(stale)} places (~{round(len(stale) * FC_GAP / 60)} min)", flush=True)
            for i, c in enumerate(stale):
                time.sleep(FC_GAP)
                pause = 60
                while True:
                    try:
                        fetch_forecast(c)
                    except urllib.error.HTTPError as e:
                        if e.code == 429:                              # over BMKG's limit, e.g. a second copy of this server runs: wait, then go on from the same place
                            print(f"bmkg forecast: BMKG asks us to slow down, waiting {pause // 60} min ({len(stale) - i} places left)", flush=True)
                            time.sleep(pause)
                            pause = min(pause * 2, 600)
                            continue
                        print("bmkg forecast:", c, e, flush=True)
                    except Exception as e:
                        print("bmkg forecast:", c, e, flush=True)
                    break
                if i % 50 == 49:
                    save_forecasts()
            save_forecasts()
        except Exception as e:
            print("bmkg forecast check:", e, flush=True)
        time.sleep(FC_CHECK)


def forecasts():
    """Every place's forecast at the next few time steps: "now" (the step nearest the current time) and the three after it.
    BMKG's steps are an hour apart in some regions (Kota Tangerang reports 17:00 when Jakarta reports 16:00), so each place
    gets its own step nearest to Jakarta's."""
    now = time.time()
    with fc_lock:
        if fc["body"] and now - fc["body_at"] < 60:
            return fc["body"]
        data, desc, made = dict(fc["data"]), dict(fc["desc"]), fc["made"]
    ts = lambda s: datetime.fromisoformat(s + ":00+07:00").timestamp()
    ref = next((v["slots"] for k, v in sorted(data.items()) if k.startswith("31.") and v["slots"]), None)
    if not ref:
        return {"ok": False, "error": "no forecasts yet"}
    times = [ts(s[0]) for s in ref]
    i0 = min(range(len(times)), key=lambda i: abs(times[i] - now))
    steps = times[i0:i0 + STEPS]
    out = {}
    for k, v in data.items():
        st = [(ts(s[0]), s) for s in v["slots"]]
        row = []
        for t in steps:
            q = min(st, key=lambda q: abs(q[0] - t), default=None)
            row.append(q[1][1:] if q and abs(q[0] - t) <= 5400 else None)
        if any(row):
            out[k] = row
    body = {"ok": True, "made": made, "steps": [int(t) for t in steps], "desc": desc, "data": out}
    with fc_lock:
        fc["body"], fc["body_at"] = body, now
    return body


place_lock = threading.Lock()


def map_link(url):
    """Where a shared Google Maps link leads: the long address, which has the place in it. "" if it isn't such a link or leads
    nowhere. Only Google's two short-link hosts are ever asked, and the long address itself is not opened."""
    for _ in range(4):
        m = re.fullmatch(r"https?://(maps\.app\.goo\.gl|goo\.gl)(/[\w/-]+)(?:\?[^\s#]*)?", url)
        if not m or (m[1] == "goo.gl" and not m[2].startswith("/maps/")):
            return url if re.match(r"https://(www\.|maps\.)?google\.[a-z.]{2,6}[/?]", url) else ""      # an iPhone's has no slash: https://maps.google.com?q=...
        c = http.client.HTTPSConnection(m[1], timeout=8)
        try:
            c.request("GET", m[2], headers={"User-Agent": "curl/8"})
            url = c.getresponse().getheader("Location") or ""
        finally:
            c.close()
    return ""


class Handler(SimpleHTTPRequestHandler):
    # Said here because on Windows Python takes these from the registry, where .js is often text/plain, and then the browser
    # refuses to run the page's modules.
    extensions_map = SimpleHTTPRequestHandler.extensions_map | {
        ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp"}
    timeout = 30                                                       # seconds a connection may say nothing (or not take its answer) before it is closed
    path = ""                                                          # until a request has been read: a broken one never gets a path

    def log_message(self, fmt, *args):
        if not OPEN and not self.path.startswith("/api/"):
            super().log_message(fmt, *args)

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/api/live":                                        # ?since=<epoch seconds>: only buses stored after that moment (all if omitted)
            self.send_live(number(query, "since"), listed(query, "routes"))      # &routes=<id>,<id>: only these routes' buses (none if empty)
            return
        if path == "/api/look":
            # What this page looks at, so it is refreshed more often: &page=<any id the page keeps>&view=<lat>,<lon>,<km from the
            # centre to a corner>&bus=<id of the opened bus>. Returns that bus's latest report, and all its upcoming stops as "full".
            q = {k: unquote(v) for k, _, v in (kv.partition("=") for kv in query.split("&"))}
            now, bus_id = time.time(), q.get("bus", "")
            try:
                view = tuple(float(x) for x in q.get("view", "").split(","))
            except ValueError:
                view = ()
            with look_lock:
                want["views"] = {p: v for p, v in want["views"].items() if now - v[3] < IDLE_S}
                want["buses"] = {k: t for k, t in want["buses"].items() if now - t < IDLE_S}
                if len(view) == 3 and all(math.isfinite(x) for x in view) and view[2] > 0:
                    want["views"][q.get("page", "")[:40]] = (*view, now)
                if bus_id in buses:
                    want["buses"][bus_id] = now
            body = {"ts": now}
            with lock:
                if bus_id in buses:
                    body["bus"] = buses[bus_id]
                    body["full"] = {"id": bus_id, "recv": buses[bus_id]["recv"], "ups": full.get(bus_id, [])}
            self.send_json(body)
            return
        if path == "/api/arrivals":                                    # ?stops=<id>,<id>,...  &routes=<id>,...: from a page that doesn't show every bus
            self.send_json(arrivals((listed(query, "stops") or [])[:400], listed(query, "routes")))
            return
        if path == "/api/maplink":                                     # ?u=<a short Google Maps link>
            try:
                self.send_json({"to": map_link(unquote(query.partition("u=")[2].partition("&")[0]))})
            except (OSError, http.client.HTTPException) as e:
                print("map link:", repr(e), flush=True)
                self.send_error(502)
            return
        if path == "/api/place":                                       # ?q=<name, address>&id=<first half of Google's place id, if known>
            q = {k: unquote(v) for k, _, v in (kv.partition("=") for kv in query.split("&"))}
            cell = q.get("id", "")
            with place_lock:                                           # one at a time: it reads through the whole list
                sure, found = place_lookup.find_place(q.get("q", "")[:300], int(cell, 16) if re.fullmatch(r"0x[0-9a-f]{15,16}", cell) else 0)
            self.send_json({"sure": sure, "found": found})
            return
        if path == "/api/cctv-token":
            # Does this Molecool camera have a token right now? If so the page plays it through /api/cctv-stream (below),
            # which is same-origin, so the browser's CORS rules don't block the video (Molecool's mpegts has no CORS headers).
            cam = ""
            for kv in query.split("&"):
                if kv.startswith("cam="):
                    cam = unquote(kv[4:])
            if cam and mol_stream_url(cam):
                # still: the camera's current picture, shown before the video is asked for. Through this server too: loaded straight
                # from Molecool in the browser it was sometimes refused (403) when the same token worked from here.
                self.send_json({"url": "/api/cctv-stream?cam=" + quote(cam, safe=""), "still": "/api/cctv-still?cam=" + quote(cam, safe=""),
                                "full": cameras_full()})
            else:
                self.send_error(404)
            return
        if path == "/api/cctv-still":
            cam = ""
            for kv in query.split("&"):
                if kv.startswith("cam="):
                    cam = unquote(kv[4:])
            url = mol_stream_url(cam) if cam else None
            if not url:
                self.send_error(404)
                return
            try:
                with urlopen(Request(url.replace("/mpegts?", "/preview.jpg?"), headers={"User-Agent": MOL_UA}), timeout=15) as r:
                    data = r.read()
            except Exception as e:
                mol_trouble(e)
                self.send_error(502)
                return
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
            return
        if path == "/api/cctv-stream":
            cam = ""
            for kv in query.split("&"):
                if kv.startswith("cam="):
                    cam = unquote(kv[4:])
            url = mol_stream_url(cam) if cam else None
            if not url:
                self.send_error(404)
                return
            if not take_camera():
                self.send_error(503)
                return
            try:
                self.stream_molecool(url)
            finally:
                with watch_lock:
                    watching["n"] -= 1
            return
        if path == "/api/weather/warnings":
            self.send_json(warnings())
            return
        if path == "/api/weather/forecasts":
            self.send_json(forecasts())
            return
        if path.startswith("/route-images/"):
            self.send_route_image(unquote(path[len("/route-images/"):]))
            return
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)                                           # a folder isn't a page: don't show what is in it

    def stream_molecool(self, url):
        # Pass Molecool's live MPEG-TS straight through to the browser (byte for byte, no re-chunking), so the page can
        # play it same-origin at Molecool's own ~1-2 s latency. The page plays one camera at a time; the connection ends
        # when it switches away (the browser closes it, which shows up here as a write error).
        try:
            up = urlopen(Request(url, headers={"User-Agent": MOL_UA}), timeout=15)
        except Exception as e:
            mol_trouble(e)
            self.send_error(502)
            return
        try:
            self.send_response(200)
            self.send_header("Content-Type", "video/mp2t")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            while True:
                chunk = up.read1(65536)                    # whatever has arrived, not a full 64 KB
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()                         # stream it out now, don't sit in the buffer
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            up.close()

    def send_json(self, body):
        data = json.dumps(body, separators=(",", ":")).encode()
        small = len(data) > 4096 and self.takes_gzip()                 # most answers are only a few buses: not worth it
        if small:
            data = gzip.compress(data, 1)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        if small:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_live(self, since, routes):
        """The buses stored after `since`, of these routes (None: all). Every page asks with the same few moments (it rounds them), so an answer is made once every
        SHARE_S and the same bytes go to everyone."""
        # the whole city counts as found at 90%: on a slow connection a few circles are always out of date, and the page would never stop "finding"
        filling = need(None, len(TILES) // 10) if routes is None else need(tiles_for(routes))
        since = since // SHARE_S * SHARE_S if 0 < time.time() - since < FRESH_S else 0 if since < time.time() else since      # few different moments, so few answers to make; after a long pause: everything
        key = (since, int(time.time() / SHARE_S), None if routes is None else tuple(sorted(routes)))
        with share_lock:
            if key not in shared:
                for old in [k for k in shared if k[1] != key[1]]:
                    del shared[old]
                shared[key] = live_answer(since, routes, filling)
            plain, small = shared[key]
        zip_it = self.takes_gzip()
        data = small if zip_it else plain
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        if zip_it:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Now", f"{time.time():.3f}")               # the answer itself can be up to SHARE_S old
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def takes_gzip(self):
        return "gzip" in self.headers.get("Accept-Encoding", "")

    def send_head(self):
        """The page's own files. Text and data go out compressed (less than half the size); pictures already are, and take the usual way."""
        f = Path(self.translate_path(self.path))
        if "\0" in str(f):                                             # no file has such a name, and Python stops at it
            self.send_error(404)
            return None
        if f.suffix not in ZIPPED or not f.is_file() or not self.takes_gzip():
            return super().send_head()
        st = f.stat()
        changed = formatdate(st.st_mtime, usegmt=True)
        if self.headers.get("If-Modified-Since") == changed:           # the browser has this one already
            self.send_response(304)
            self.end_headers()
            return None
        with zip_lock:                                                 # each file is compressed once, and again only after it changed
            was = zipped.get(f)
            if not was or was[0] != st.st_mtime_ns:
                was = zipped[f] = (st.st_mtime_ns, gzip.compress(f.read_bytes(), 6))
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(str(f)))
        self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(was[1])))
        self.send_header("Last-Modified", changed)
        self.end_headers()
        return io.BytesIO(was[1])

    def send_route_image(self, name):
        # Only a plain image file name directly inside route_images/ (no sub-folders, no "..", no other file types)
        f = IMG_DIR / name
        if not name or name != Path(name).name or "\\" in name or f.suffix.lower() not in IMG_TYPES or not f.is_file():
            self.send_error(404)
            return
        data = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", IMG_TYPES[f.suffix.lower()])
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=86400")      # the images rarely change
        self.end_headers()
        self.wfile.write(data)

    def end_headers(self):
        if not self.path.startswith(("/api/", "/route-images/")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class Server(ThreadingHTTPServer):
    # The page asks for ~30 files at once on load (modules, data, bus pictures). Python's default queue of 5 waiting connections
    # made macOS reset the rest now and then, and the page came up empty ("route data could not be loaded").
    request_queue_size = 128
    daemon_threads = True

    def handle_error(self, request, client_address):
        # The browser hanging up mid-answer (a still picture or a stream it no longer wants) is normal, not worth a traceback
        if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
            return
        super().handle_error(request, client_address)


def who_is_on(port):
    """What answers on this port of this computer: "map" (this app, already running), "other" or "" (nothing)."""
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
    try:
        c.connect()
    except OSError:
        return ""
    try:
        c.request("GET", "/index.html")
        return "map" if b"<title>Keliling Jakarta</title>" in c.getresponse().read(2000) else "other"
    except (OSError, http.client.HTTPException):
        return "other"
    finally:
        c.close()


def make_server():
    """The server on PORT. With --open: if the map already runs, show that one and return None; if another program has the
    port, take the next free one."""
    make = lambda port: Server(("127.0.0.1", port), partial(Handler, directory=str(WEB)))
    if not OPEN:
        return make(PORT)
    for port in range(PORT, PORT + 10):
        there = who_is_on(port)
        if there == "map":
            print("The map is already running, opening it in your browser.", flush=True)
            webbrowser.open(f"http://127.0.0.1:{port}/index.html")
            return None
        if not there:
            try:
                return make(port)
            except OSError:
                pass
    sys.exit(f"Ports {PORT} to {PORT + 9} are all in use by other programs.")


if __name__ == "__main__":
    srv = make_server()
    if srv is None:
        sys.exit()
    url = f"http://127.0.0.1:{srv.server_port}"
    start_mqtt()
    threading.Thread(target=rest_worker, daemon=True).start()
    threading.Thread(target=forecast_worker, daemon=True).start()
    threading.Thread(target=mol_worker, daemon=True).start()
    if OPEN:
        print(f"\nThe map is running at {url}/index.html\nKeep this window open while you use it. Close it to stop the map.", flush=True)
        webbrowser.open(url + "/index.html")                            # the port already accepts connections, so the page can't come too early
    else:
        print(f"serving {WEB} on {url}  (live feed at /api/live)" + ("  [example weather warning on]" if DEMO_WARNING else ""), flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
