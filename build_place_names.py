"""Build place_names.tsv.gz: the names of places around Jakarta and where they are, for links that only say a name (place_lookup.py).

From Overture Maps' places (the copy that build_addresses.py --fetch saves in overture_raw/) and the OpenStreetMap names in web/places.json.
One place per line: name, address, latitude and longitude in 1/100,000 degree, how sure its source is (0-100).

Usage: uv run --with duckdb build_place_names.py
"""
import gzip
import json
import re
import sys
from pathlib import Path

import duckdb

LEAST = .3                                                             # less sure than this is mostly made up or long gone
OUT = Path("place_names.tsv.gz")

copies = sorted(Path("overture_raw").glob("places-*.parquet"))
if not copies:
    sys.exit("No copy of Overture's places in overture_raw/. Run build_addresses.py with --fetch first.")
clean = lambda s: re.sub(r"\s+", " ", s or "").strip()
rows = {(clean(n), clean(a)[:80], round(y * 1e5), round(x * 1e5), round(c * 100)) for n, a, y, x, c in duckdb.sql(
    f"""select name, a, lat, lon, confidence from '{copies[-1]}'
    where name is not null and confidence >= {LEAST} and coalesce(st, 'open') <> 'permanently_closed'""").fetchall()}
theirs = len(rows)
osm = json.loads(Path("web/places.json").read_text(encoding="utf-8"))
for i, name in enumerate(osm["n"]):
    if osm["kinds"][osm["k"][i]] not in ("area", "street"):
        rows.add((clean(name), "", osm["p"][2 * i], osm["p"][2 * i + 1], 95))
text = "\n".join("\t".join(map(str, r)) for r in sorted(rows) if r[0])
OUT.write_bytes(gzip.compress(text.encode(), 9, mtime=0))
print(f"{copies[-1].stem}: {theirs} places, {len(rows) - theirs} from OpenStreetMap -> {OUT} {OUT.stat().st_size / 1e6:.1f} MB")
