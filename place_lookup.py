"""Where a place is, from its name and address. Google Maps on a phone shares links that say nothing else ("Warung Melati,
Jl. Cikini Raya No.5, ..."). Looked up in place_names.tsv.gz (build_place_names.py); nothing is asked from anybody.
"""
import gzip
import json
import math
import re
import unicodedata
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).parent
NAMES = HERE / "place_names.tsv.gz"
KX, KY = 111_320 * math.cos(math.radians(-6.25)), 110_570              # metres per degree around Jakarta
SPOT_M = 200                                                           # places this close together are one spot
# The same word, however it is written. Google names places in the phone's language: "Gambir Station" is "Stasiun Gambir".
SAME = {k: v for v, ks in {
    "jalan": "jl jln street", "stasiun": "station st sta", "rumahsakit": "hospital rs rsu rsud rsup rsia", "masjid": "mosque mesjid", "gereja": "church", "pasar": "market ps psr",
    "gedung": "building gd", "menara": "tower", "taman": "park", "universitas": "university univ", "sekolah": "school", "bandara": "airport", "museum": "musium", "perpustakaan": "library",
    "terminal": "term", "mal": "mall", "kedutaan": "embassy", "apartemen": "apartment apartments", "kebonbinatang": "zoo", "kebayoran": "kby", "kebon": "kb", "tanjung": "tj tjg", "jakarta": "jkt", "plaza": "plasa", "hotel": "hotels",
    "kantor": "office", "selatan": "south", "utara": "north", "barat": "west", "timur": "east", "pusat": "central", "nasional": "national", "monumen": "monument"}.items() for k in ks.split()}
FORMS = defaultdict(set)
for k, v in SAME.items():
    FORMS[v] |= {k, v}
FORMS["rumahsakit"] |= {"rumah sakit"}
FORMS["kebonbinatang"] |= {"kebun binatang"}
ROMAN = {r: str(i + 1) for i, r in enumerate("i ii iii iv v vi vii viii ix x xi xii".split())}
EMPTY = {"the", "dan", "and", "of", "di", "pt", "tbk", "cv"}


def words(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s.lower()) if not "\u0300" <= c <= "\u036f")
    s = re.sub(r"\b([a-z])\.\s?(?=[a-z](?:\.|\s|$))", r"\1", s).replace("rumah sakit", "rumahsakit").replace("kebun binatang", "kebonbinatang")
    return [SAME.get(w, w) for w in re.sub(r"[^a-z0-9]+", " ", s).split() if w not in EMPTY]


def cell_spot(cell):
    """The middle of an S2 cell. The first half of a Google place id (0x2e69...) is one: often right at the place, but sometimes
    kilometres away. So it can confirm a place found by name, never stand on its own."""
    face, i, j, turn = cell >> 61, 0, 0, (cell >> 61) & 1
    if face > 5:
        return None
    for k in range(29, -1, -1):
        p = cell >> (2 * k + 1) & 3
        ij = ((0, 1, 3, 2), (0, 2, 3, 1), (3, 2, 0, 1), (3, 1, 0, 2))[turn][p]
        i, j, turn = i * 2 + (ij >> 1), j * 2 + (ij & 1), turn ^ (1, 0, 0, 3)[p]
    u, v = ((4 * s * s - 1) / 3 if s >= .5 else (1 - 4 * (1 - s) ** 2) / 3 for s in ((i + .5) / 2 ** 30, (j + .5) / 2 ** 30))
    x, y, z = ((1, u, v), (-u, 1, v), (-u, -v, 1), (-1, -v, -u), (v, -1, -u), (v, u, -1))[face]
    return math.degrees(math.atan2(z, math.hypot(x, y))), math.degrees(math.atan2(y, x))


def numbers(have):
    """"SDN Semanan 04" isn't "SDN Semanan 06"."""
    return {ROMAN.get(w, w.lstrip("0")) for w in have if w.isdigit() or w in ROMAN}


def metres(a, b):
    return math.hypot((a[0] - b[0]) * KY, (a[1] - b[1]) * KX)


def bare(s):
    """The name of an area, the same however it is written: "Kby. Baru", "Kec. Kebayoran Baru", "South Jakarta City"."""
    return "".join(sorted(w for w in words(s) if w not in ("kota", "city", "kabupaten", "regency", "kec", "kecamatan", "kel", "kelurahan", "desa")))


@lru_cache(1)
def areas():
    """Every kelurahan, kecamatan and city by name: its middle and about how far it reaches, in metres."""
    w, out, groups = json.loads((HERE / "web" / "weather.json").read_text(encoding="utf-8")), defaultdict(list), defaultdict(list)
    for code, name, lat, lon in w["places"]:
        out[bare(name)].append((lat, lon, 1500))
        groups[w["kec"][code[:8]], code[:8]].append((lat, lon))
        groups[w["cities"][code[:5]], code[:5]].append((lat, lon))
    for (name, _), l in groups.items():
        at = sum(p[0] for p in l) / len(l), sum(p[1] for p in l) / len(l)
        out[bare(name)].append((*at, 1000 + max(metres(at, p) for p in l)))
    return out


@lru_cache(500)
def find_place(text, cell=0):
    """(sure, [(name, lat, lon), ...]): the place called this, best first. Not sure: these only look like it."""
    if not NAMES.exists():
        return False, []
    title, _, address = text.partition(",")
    asked = set(words(title))
    if not asked:
        return False, []
    raw = gzip.decompress(NAMES.read_bytes())                          # 0.1 s; kept in memory it would take 30 MB all the time
    data, total = raw.lower(), raw.count(b"\n") + 1
    count = {w: sum(data.count(f.encode()) for f in FORMS.get(w, (w,))) for w in asked}
    weight = lambda w: math.log(total / max(1, count.get(w, 30)))
    known = sorted((w for w in asked if count[w] and (len(w) > 2 or len(asked) == 1)), key=count.get)
    lines = set()
    for w in known[:2]:
        if lines and count[w] > 20_000:
            break
        for f in FORMS.get(w, (w,)):
            f, i = f.encode(), 0
            while len(lines) < 30_000 and (i := data.find(f, i)) >= 0:
                start = data.rfind(b"\n", 0, i) + 1
                end = data.find(b"\n", i)
                end = len(data) if end < 0 else end
                if data.find(b"\t", start, end) > i:                   # in the name, not in the address
                    lines.add((start, end))
                i = end
    near = [l for p in address.split(",") if (l := areas().get(bare(re.sub(r"\d{5}", "", p))))]
    street = next((set(words(re.sub(r"\b(?:no|nomor)\b.*", "", p, flags=re.I))) - {"jalan", "raya"} for p in address.split(",") if re.match(r"\s*(?:jl|jln|jalan)\b", p, re.I)), set())
    pin = cell_spot(cell) if cell else None
    full, found = sum(map(weight, asked)), []
    for start, end in lines:
        name, a, lat, lon, conf = raw[start:end].decode().split("\t")
        have = set(words(name))
        like = sum(weight(w) for w in asked & have) / (full + .5 * sum(weight(w) for w in have - asked))
        if like < .3:
            continue
        at = int(lat) / 1e5, int(lon) / 1e5
        off = max((min(metres(at, a) / a[2] for a in l) for l in near), default=0)      # over 1: outside an area that the address names
        v = like ** 2 * (.5 + int(conf) / 200) * math.exp(-1.5 * max(0, off - 1))
        if street and street <= set(words(a)):
            v *= 1.5
        if pin and metres(at, pin) < 500:
            v *= 2
        found.append((v, like if off < 1 and numbers(have) == numbers(asked) else like * .6, name, at))
    found.sort(reverse=True)
    found = found[:60]
    spots, left = [], found                                            # the same place is often there several times, and its shops carry its name too
    while left:
        votes = [(sum(o[0] * math.exp(-(metres(f[3], o[3]) / 100) ** 2) for o in found), f) for f in left]
        best = max(votes, key=lambda x: x[0])
        group = [f for f in left if metres(f[3], best[1][3]) < SPOT_M]
        left = [f for f in left if metres(f[3], best[1][3]) >= SPOT_M]
        named = max(group, key=lambda f: (f[1], f[0]))
        spots.append((best[0], named[1], named[2], best[1][3]))
    spots.sort(key=lambda s: -s[0])
    if not spots:
        return False, []
    s, like, _, at = spots[0]
    agrees = bool(pin) and metres(at, pin) < 500
    sure = like >= (.5 if agrees else .75) and (agrees or s >= 2 * max((x[0] for x in spots[1:]), default=0))
    return sure, [(n, *p) for _, _, n, p in spots[:4]]
