"""Turns the 3D bus models (models.js) into what the site uses, all in web/buses/:
    <model>.webp        the bus photographed from 48 directions (flat map, and the 3D view when zoomed out)
    <model>-front.webp  the bus from the front (the list of services)
    <model>-side.webp   the bus from its front corner (the tooltips)
    <model>-skin.webp   its livery, and
    models.bin          its shape (the 3D view up close): every corner of every model, then the triangles
    buses.json          sizes, and where each model starts in models.bin

Only needed after changing models.js or studio.js. Uses your installed Google Chrome, and loads three.js from unpkg:
    uv run --no-project --with playwright bus_models/bake.py                 everything, about 3 minutes
    uv run --no-project --with playwright bus_models/bake.py van single-red  only the pictures of these models (15 s each; can run side by side)
    uv run --no-project --with playwright bus_models/bake.py --shapes        only the shapes and liveries, of all models
    uv run --no-project --with playwright bus_models/bake.py --show out/     large pictures of every model, to look at; nothing in web/ changes
"""
import array
import base64
import json
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
OUT = HERE.parent / "web" / "buses"


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def save(path, url):
    raw = base64.b64decode(url.split(",", 1)[1])
    path.write_bytes(raw)
    return f"{path.name} {len(raw) / 1024:.0f} KB"


def pictures(page, mid):
    print("  ".join(save(OUT / f"{mid}{end}.webp", page.evaluate(f"id => window.{view}(id)", mid)) for view, end in (("above", ""), ("front", "-front"), ("side", "-side"))), flush=True)


def shapes(page, ids):
    corners, index, meta = b"", array.array("H"), {}
    for mid in ids:
        m = page.evaluate("id => window.mesh(id)", mid)
        first = len(corners) // 16
        meta[mid] = m["meta"] | {"first": len(index), "count": len(m["index"])}
        index.extend(first + i for i in m["index"])      # counted over all models together: at most 65,535 corners
        corners += base64.b64decode(m["corners"])
        print(save(OUT / f"{mid}-skin.webp", m["skin"]), f" {len(m['index']) // 3:,} triangles, {len(corners) // 16 - first:,} corners", flush=True)
    if sys.byteorder == "big":
        index.byteswap()
    (OUT / "models.bin").write_bytes(corners + index.tobytes())
    (OUT / "buses.json").write_text(json.dumps({"sheet": page.evaluate("window.sheet"), "corners": len(corners) // 16, "models": meta}, indent=1) + "\n")


srv = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(HERE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", args=["--use-angle=metal"] if sys.platform == "darwin" else [])
    page = browser.new_page()
    page.on("console", lambda m: print("console:", m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: print("page error:", e))
    page.goto(f"http://127.0.0.1:{srv.server_port}/bake.html")
    page.wait_for_function("window.ready", timeout=60000)
    ids, args = page.evaluate("window.modelIds"), sys.argv[1:]
    OUT.mkdir(parents=True, exist_ok=True)
    if "--show" in args:
        to = Path(args[args.index("--show") + 1])
        to.mkdir(parents=True, exist_ok=True)
        for mid in ids:
            print(save(to / f"{mid}-front.webp", page.evaluate("id => window.front(id, 480)", mid)), save(to / f"{mid}-side.webp", page.evaluate("id => window.side(id, 792)", mid)))
    else:
        unknown = [a for a in args if a != "--shapes" and a not in ids]
        if unknown:
            sys.exit(f"No such model: {', '.join(unknown)}. There are: {', '.join(ids)}")
        for mid in [] if "--shapes" in args else args or ids:
            pictures(page, mid)
        if not args or "--shapes" in args:
            shapes(page, ids)
    browser.close()
