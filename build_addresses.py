"""Build web/addresses.json: house numbers and where they are, from the addresses of shops and offices in Overture Maps' places.

Overture has no address list for Indonesia, but its places (mostly from Meta and Foursquare) say "Jl. Surabaya No.66". Many are wrong,
so an address only counts when it lies within 150 m of a street with that name in OpenStreetMap; and when places with the same number
don't agree, the spot that most of them and their neighbours' numbers point to wins, or none if that isn't clear.

Usage: uv run --with duckdb --with numpy build_addresses.py          (from the saved copy in overture_raw/, after build_trip.py)
       uv run --with duckdb --with numpy build_addresses.py --fetch  (downloads the newest release first, ~2 min)
"""
import json
import math
import pickle
import re
import sys
import unicodedata
import urllib.request
from collections import defaultdict
from pathlib import Path

import duckdb
import numpy as np

RAW, WEB, OSM = Path("overture_raw"), Path("web"), Path("osm_raw/near_stops.pickle")
BUCKET = "overturemaps-us-west-2"
BOX = (106.4, 107.25, -6.75, -5.95)                                    # Greater Jakarta
OFF_M = 150                                                            # an address is at most this far from its street
SAME_M = 250                                                           # places this close together are one spot
TOWN_M = 3000                                                          # further apart: another street with the same name
SURE = .5                                                              # the winning spot has at least this share of the votes
KX, KY = 111_320 * math.cos(math.radians(-6.25)), 110_570              # metres per degree around Jakarta


def fetch():
    url = f"https://{BUCKET}.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/"
    newest = sorted(set(re.findall(r"release/(20[\d.-]+)/", urllib.request.urlopen(url, timeout=30).read().decode())))[-1]
    RAW.mkdir(exist_ok=True)
    out = RAW / f"places-{newest}.parquet"
    db = duckdb.connect()
    db.sql("install httpfs; load httpfs; set s3_region='us-west-2'")
    db.sql(f"""copy (select names.primary as name, confidence, addresses[1].freeform as a, sources[1].dataset as src, operating_status as st, bbox.xmin as lon, bbox.ymin as lat
        from read_parquet('s3://{BUCKET}/release/{newest}/theme=places/type=place/*')
        where bbox.xmin between {BOX[0]} and {BOX[1]} and bbox.ymin between {BOX[2]} and {BOX[3]}) to '{out}' (format parquet)""")


if "--fetch" in sys.argv:
    fetch()
copies = sorted(RAW.glob("places-*.parquet"))
if not copies:
    sys.exit("No copy of Overture's places in overture_raw/. Run again with --fetch.")
release = copies[-1].stem.removeprefix("places-")

# ============================== the same name for a street, however it is written ==============================
# The page looks streets up with streetKey() in src/find.ts. This is the same thing in Python, with the word lists read from there.
code = Path("src/find.ts").read_text(encoding="utf-8")
SHORT = dict(re.findall(r'(\w+): "([^"]+)"', code[code.index("const SHORT"):code.index("export const plain")]))
SKIP = set(re.search(r'const SKIP = new Set\("([^"]+)"', code)[1].split())
ROMAN = {r: str(i + 1) for i, r in enumerate(re.search(r'const ROMAN = "([^"]+)"', code)[1].split())}


def plain(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s.lower()) if not "\u0300" <= c <= "\u036f")
    s = re.sub(r"\b([a-z])\.\s?(?=[a-z](?:\.|\s|$))", r"\1", s, flags=re.A)
    s = " ".join(SHORT.get(w, w) for w in re.sub(r"[^a-z0-9]+", " ", s).split())
    return re.sub(r"\bhajjah r rasuna", "hr rasuna", re.sub(r"\bm(?:[ou]hamm?ad)? husni thamrin", "mh thamrin", s, count=1), count=1)


def street_key(s):
    return "".join(ROMAN.get(w, w) for w in plain(s).split() if w not in SKIP)


segments = defaultdict(list)                                           # street -> its pieces, in metres
for name, p in pickle.loads(OSM.read_bytes())[2]:
    k = street_key(name)
    if len(k) > 2:
        segments[k] += [(a[0] * KX, a[1] * KY, b[0] * KX, b[1] * KY) for a, b in zip(p, p[1:])]

# ============================== reading an address ==============================
NO = re.compile(r"^(.*?)[\s,.]*\b(?:no|nomor|nomer)\b[.:\s]*(\d{1,4})(?!\d)\s?(?:([a-z])\b)?", re.I)      # "Jl. Kemang Raya No.14B, RT.11/RW.1"
END = re.compile(r"^(.*\D)\s(\d{1,4})\s?([a-z])?$", re.I)                                                  # "Jalan Kemang Raya 14"
OTHER = re.compile(r"\b(?:blok|kav|kavling|km|rt|rw|lt|lantai|unit)\.?$", re.I)                            # a number of something else


def read(a):
    """(street, number, letter, how much it counts), or None."""
    m, worth = NO.search(a), 1.0
    if not m:
        first = a.split(",")[0].strip()
        m, worth = END.match(first), .5
        if not m or street_key(first) in segments or OTHER.search(m[1].strip()):      # "Jalan Benda Timur 9" is a street
            return None
    street = next((q for q in reversed(m[1].split(",")) if q.strip()), "")
    at = [j.start() for j in re.finditer(r"\b(?:jl|jln|jalan)\b", street, re.I)]
    if at and street_key(street[at[-1]:]) in segments:                 # "Ruko Anggrek Jl. Kemang Raya"
        street = street[at[-1]:]
    k, n = street_key(street), int(m[2])
    return (k, n, (m[3] or "").lower(), worth) if 0 < n < 2000 and k in segments else None


by_street, total = defaultdict(list), 0
for a, conf, lon, lat in duckdb.sql(f"""select a, confidence, lon, lat from '{copies[-1]}'
        where a is not null and coalesce(st, 'open') <> 'permanently_closed' order by lon, lat, a, confidence""").fetchall():
    total += 1
    if q := read(a):
        by_street[q[0]].append((lon * KX, lat * KY, q[1], q[2], q[3] * (.3 + .7 * conf)))


# ============================== which spot is right ==============================
def off_street(at, segs):
    d = np.full(len(at), 1e9)
    for i in range(0, len(segs), 2000):
        s = segs[i:i + 2000]
        v = s[:, 2:] - s[:, :2]
        l2 = (v ** 2).sum(1)
        l2[l2 == 0] = 1
        u = np.clip(((at[:, None] - s[None, :, :2]) * v).sum(2) / l2, 0, 1)
        d = np.minimum(d, np.sqrt(((s[None, :, :2] + u[..., None] * v - at[:, None]) ** 2).sum(2)).min(1))
    return d


def spots(ids, D, worth, support):
    """The best place of each part of town where this number exists, as (share of the votes, place)."""
    left, groups = sorted(ids), []
    while left:
        g = [left.pop(0)]
        for a in g:
            more = [b for b in left if D[a, b] < SAME_M]
            left = [b for b in left if D[a, b] >= SAME_M]
            g += more
        best = max(g, key=lambda i: support[i])
        groups.append((worth[g].sum() / 2 + support[best], best))
    groups.sort(reverse=True)
    out = []
    for s, i in groups:
        if all(D[i, j] >= TOWN_M for _, j in out):
            out.append((s / sum(t for t, j in groups if D[i, j] < TOWN_M), i))
    return [i for share, i in out if share >= SURE]


found, count, on_street = {}, 0, 0
for k, l in sorted(by_street.items()):
    d = off_street(np.array([e[:2] for e in l]), np.array(segments[k]))
    l = [e for e, m in zip(l, d) if m <= OFF_M]
    if not l:
        continue
    on_street += len(l)
    at, number, worth = np.array([e[:2] for e in l]), np.array([e[2] for e in l]), np.array([e[4] for e in l])
    D = np.sqrt(((at[:, None] - at[None]) ** 2).sum(2))
    support = (worth * np.exp(-np.abs(number[:, None] - number) / 4) * np.exp(-D / 150)).sum(1)      # places close by, with a number close to this one
    res, groups, letters = [], defaultdict(list), defaultdict(list)
    for i, e in enumerate(l):
        groups[e[2]].append(i)
        if e[3]:
            letters[e[2], e[3]].append(i)
    main = {n: spots(ids, D, worth, support) for n, ids in groups.items()}
    res = [(n, "", i) for n, ids in main.items() for i in ids]
    res += [(n, c, i) for (n, c), ids in letters.items() for i in spots(ids, D, worth, support) if all(D[i, j] >= 60 for j in main[n])]      # 14B, when it isn't at 14
    if res:
        found[k] = [v for n, c, i in sorted(res, key=lambda r: (r[0], r[1], r[2])) for v in (f"{n}{c}" if c else n, round(at[i][1] / KY * 1e5), round(at[i][0] / KX * 1e5))]
        count += len(res)
out = WEB / "addresses.json"
out.write_text(json.dumps({"release": release, "a": found}, separators=(",", ":")), encoding="utf-8")
print(f"Overture {release}: {total} places with an address, {on_street} on their own street -> {count} house numbers on {len(found)} streets, {out.stat().st_size / 1e6:.1f} MB")
