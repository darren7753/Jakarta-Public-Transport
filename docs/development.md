# Development

How the app works, how to run it from a terminal and how to rebuild its data. For what it does, see the [README](../README.md).

## Run it from a terminal

You need [uv](https://docs.astral.sh/uv/) and a modern browser with WebGL 2.

```bash
git clone https://github.com/darren7753/kelilingjakarta.git
cd kelilingjakarta
uv sync
uv run live_server.py          # then open http://127.0.0.1:8765/index.html
```

**Live buses need one local file.** The feed isn't published for public use, so its address isn't in this repository. The server reads it from `live_feed.json` in the project folder (gitignored), with the keys `base`, `login` and `buses` described in `load_feed()` in `live_server.py`. Without that file the map, routes, diagrams, cameras and weather still work, but no live buses show.

With it, buses near where you look appear within seconds and the rest of the city fills in over about a minute; the weather forecast fills in over the first few minutes. `uv run live_server.py --demo-warning` adds two example thunderstorm warnings, so you can see how a warning looks on a clear day.

Optional, for most of the cameras: sign in to Molecool once (`uv run --with qrcode --with pillow molecool_login.py`, then scan the QR with the Molecool app). The Bali Tower cameras then play straight from Molecool; without it they stay dark. The session is saved in your user folder, never in the project. Molecool ends a session after 24 hours without use, so on a Mac the sign-in also sets up a small background job that opens one Molecool page every 4 hours; `uv run molecool_login.py --remove-check` removes it. If your computer is off for more than a day, sign in again.

On a public server, put a web server with https in front (the app itself only answers its own computer) and limit the cameras that pass through it: `uv run live_server.py --max-cameras=8 --keep-warm`. One Bali Tower video takes about 4 Mbit/s on average. `--keep-warm` goes on asking for the whole city about every two minutes while nobody is looking, so the first visitor after a quiet time sees every bus at once.

## Rebuild the data and the page

To rebuild the generated files:

```bash
uv run build_route_colours.py  # refresh the route colours from transjakarta.co.id/rute
uv run build_web_data.py       # after putting a fresh GTFS feed in gtfs_raw/extracted/
uv run build_cctv.py           # refresh the camera list
uv run build_weather.py        # refresh the weather places (rarely needed)

# refresh the footpaths and places for the trip planner (also after a new GTFS); downloads ~900 MB
mkdir -p osm_raw && curl -L -o osm_raw/java.osm.pbf https://download.geofabrik.de/asia/indonesia/java-latest.osm.pbf
uv run --with osmium build_trip.py

# the house numbers, after build_trip.py; --fetch downloads the newest Overture Maps release (~2 min)
uv run --with duckdb --with numpy build_addresses.py --fetch
```

To change the page's code (you need [Node.js](https://nodejs.org); running the map doesn't):

```bash
npm install                    # once: the TypeScript compiler and the libraries' types
npm run build                  # checks the types in src/ and writes web/js/ (npm run watch: after every save)
```

The page runs the files in `web/js/`, which are committed so the map starts without Node.js. Edit `src/`, never `web/js/`, and commit both.

The official route-map pictures are not in this repository, so the **Original** tab of the route panel stays off. The live diagram works without them.

## The pipeline

There are two kinds of data. **Streaming:** bus positions, polled from the TiJe app's API in small circles. **Batch:** the schedule, cameras and weather places are built into static files by Python scripts. A small Python server joins the two, and the browser does the rest.

```mermaid
flowchart LR
    subgraph sources["Sources"]
        MQ["TiJe app API (REST)<br/>~3,800 buses,<br/>polled in 2 km circles"]
        GT["Transjakarta GTFS<br/>routes, stops, trips, shapes"]
        RC["transjakarta.co.id/rute<br/>route colours"]
        CC["Camera lists<br/>Pemprov DKI, Bina Marga, BPJT"]
        OSM["OpenStreetMap<br/>street names, footpaths, places"]
        BM["BMKG open data<br/>forecasts + warnings"]
        WL["Region codes<br/>kelurahan, kecamatan"]
        OV["Overture Maps<br/>addresses of places"]
    end

    subgraph batch["Batch build, Python"]
        B0["build_route_colours.py"]
        B1["build_web_data.py"]
        B2["build_cctv.py"]
        B3["build_weather.py"]
        B4["build_trip.py"]
        B5["build_addresses.py"]
    end

    subgraph files["Static files"]
        F1[("data.json, shapes.json<br/>241 routes · 694 trips")]
        F2[("cctv.json<br/>463 camera spots")]
        F3[("weather.json<br/>~600 places")]
        F4[("walk.bin, plan.json, places.json<br/>paths, walks between stops,<br/>~77,000 names")]
        F5[("addresses.json<br/>~66,000 house numbers")]
    end

    subgraph server["live_server.py"]
        SUB["REST poller threads<br/>selected bus every 3 s,<br/>screen area every 5-10 s,<br/>whole city every 30-60 s"]
        FW["Forecast worker thread<br/>BMKG, rate-limited"]
        API["HTTP API<br/>/api/live, /api/look<br/>/api/arrivals<br/>/api/maplink<br/>/api/weather/*"]
    end

    subgraph browser["Browser, plain ES modules"]
        APP["Map, panels, diagram<br/>MapLibre GL + WebGL 2"]
    end

    MQ --> SUB --> API
    BM --> FW --> API
    RC --> B0 --> B1
    GT --> B1 --> F1
    CC --> B2
    OSM --> B2 --> F2
    WL --> B3
    BM --> B3 --> F3
    F1 --> APP
    F2 --> APP
    F3 --> APP
    OSM --> B4 --> F4 --> APP
    B4 --> B5
    OV --> B5 --> F5 --> APP
    GT --> B4
    API -- "poll every 2 s<br/>only what changed" --> APP
    CC -. "live video (HLS)" .-> APP

    classDef src fill:#f1f1f1,stroke:#777,color:#222
    classDef job fill:#fff4e0,stroke:#e08a00,color:#222
    classDef data fill:#e6f0ff,stroke:#0060af,color:#222
    classDef live fill:#e3f6e8,stroke:#2e9d4f,color:#222
    class MQ,GT,CC,OSM,BM,WL,OV src
    class B0,B1,B2,B3,B4,B5 job
    class F1,F2,F3,F4,F5 data
    class SUB,FW,API,APP live
```

### Streaming: from the TiJe API to a moving bus

The map used to subscribe to Transjakarta's MQTT broker. On 17 December 2026 that broker's address was removed from DNS, so the server now polls the API behind Transjakarta's TiJe app instead. One request returns every bus in a circle with its position, route, trip, next stops and an ETA in minutes for each. Each bus carries its whole list of upcoming stops, so the whole city in one go is ~29 MB and slow. The server asks small circles instead: the bus you have open every 3 s (the API has a new position for a bus about every 3 s), the area on screen every 5–10 s when zoomed in, and the whole network in a steady pass of 121 circles of 2 km, laid out as a honeycomb, at most eight at a time, every 30 to 60 seconds, depending on how fast the API answers. The first pass after opening takes up to a minute, and the page says so meanwhile. When many requests fail, the passes slow down by themselves. It asks nothing while no page is open, unless it was started with `--keep-warm`, as the public server is. The MQTT subscriber still runs in case the broker comes back.

```mermaid
sequenceDiagram
    participant TJ as TiJe API
    participant S as live_server.py
    participant B as Browser
    participant G as GPU

    S->>TJ: log in
    loop the open bus every 3 s, the screen every 5-10 s, the whole city every 30-60 s
        S->>TJ: ask for the buses in a 2 km circle
        TJ-->>S: JSON: bus, route, trip, lat/lon, next stops + ETAs
        S->>S: keep only the latest report per bus (in memory)
    end
    loop every 2 s (every 10 s while the tab is hidden)
        B->>S: GET /api/live?since=last poll
        S-->>B: only the buses that changed since then, one answer for every visitor
        B->>B: place each bus on its trip's road
    end
    loop 4 times a second
        B->>G: upload the next 0.3 s of movement for every bus
    end
    loop every frame (60 fps)
        G->>G: shaders blend positions and draw ~3,800 buses
    end
```

### Batch: schedule, cameras, weather places and footpaths

| Script | Input | What it does | Output |
|---|---|---|---|
| `build_route_colours.py` | transjakarta.co.id/rute | Reads the colour Transjakarta gives each route on its own route page. The GTFS colours are partly wrong (corridor 7 brown instead of pink, Mikrotrans dark blue instead of cyan) | `route_colours.json` |
| `build_web_data.py` | Transjakarta GTFS, `route_colours.json` | Joins routes, trips, stops, shapes and frequencies; thins shapes to ~12 m spacing; colours each route as on Transjakarta's site (GTFS colour if it isn't there) | `web/data.json`, `web/shapes.json` |
| `build_cctv.py` | Camera lists, OpenStreetMap, `cctv_places.json`, `cctv_review.json` | Keeps outdoor cameras within 30 m of a route **and** on the route's own street, groups views into spots, attaches the city's and the toll operators' streams | `web/cctv.json` |
| `build_weather.py` | Region codes, BMKG | Finds every kelurahan in a kecamatan near a stop, in Jakarta and the 8 cities around it, with BMKG's position for each | `web/weather.json` |
| `build_trip.py` | OpenStreetMap (all of Java, from Geofabrik), GTFS | Turns every walkable street and path near a stop into a small graph (3 MB), finds where each stop meets it and which stops are close enough to change between, and lists ~77,000 names to search for | `web/walk.bin`, `web/plan.json`, `web/places.json` |
| `build_addresses.py` | Overture Maps places, the streets from `build_trip.py` | Reads the house number out of each place's address, drops those not within 150 m of a street with that name, and where places disagree takes the spot most of them and their neighbours' numbers point to, or none | `web/addresses.json` |

The GTFS feed is **headway-based**: every trip is "every 8 minutes, 05:00 to 22:00", not a timetable. So the live arrival times come from the feed's own ETAs, and the diagram is rebuilt from the trips themselves: every trip is cut into one-way legs, and each direction draws the leg that covers the most service.

### Weather: respecting the source's limits

```mermaid
flowchart LR
    BM["BMKG open data<br/>60 requests/min per IP"]
    subgraph server["live_server.py"]
        W1["Warnings<br/>RSS + CAP polygons<br/>cached 60 s"]
        W2["Forecast worker<br/>checks every 30 min,<br/>1 place every 2 s,<br/>max 45 requests/min"]
        C[("Forecast cache<br/>on disk")]
    end
    APP["Map<br/>warning areas + banner,<br/>forecast chips + time bar"]
    BM --> W1 --> APP
    BM --> W2 --> C --> APP

    classDef ext fill:#f1f1f1,stroke:#777,color:#222
    classDef job fill:#fff4e0,stroke:#e08a00,color:#222
    classDef app fill:#e3f6e8,stroke:#2e9d4f,color:#222
    class BM ext
    class W1,W2,C job
    class APP app
```

BMKG's forecast updates twice a day, so the worker only fetches a place again after BMKG has published a newer run. Warnings are drawn as areas coloured by severity, and the page names the **routes** inside a warning instead of place names, because the area list in BMKG's warning files doesn't follow the same order as their polygons.

## Project layout

```text
Start Mac.command     double-click to run the map on a Mac
Start Windows.bat     the same on Windows
live_server.py        TiJe API poller (MQTT as a backup), BMKG worker, Molecool camera tokens and HTTP API (Python standard library + paho-mqtt + certifi)
net.py                Web requests that skip an address that does not answer (used by the server and the Molecool sign-in)
molecool_login.py     Molecool QR sign-in, so camera streams play direct, and the background job that keeps it signed in (Mac)
build_route_colours.py  transjakarta.co.id/rute → route_colours.json
build_web_data.py     GTFS + route colours → web/data.json, web/shapes.json
build_cctv.py         camera lists + OpenStreetMap + cctv_places.json + cctv_review.json → web/cctv.json
cctv_places.json      names and positions of the Molecool and city cameras, whose own pages give none
cctv_review.json      what each camera really shows, found by looking at its picture
build_weather.py      region codes + BMKG → web/weather.json
build_trip.py         OpenStreetMap + GTFS → web/walk.bin, web/plan.json, web/places.json
build_addresses.py    Overture Maps + OpenStreetMap streets → web/addresses.json
bus_models/           three.js bus models and the script that bakes them into sprite sheets, close-up pictures and light meshes
readme_shots.py       takes the pictures and animations in this README, always at the same places and size
src/                  the page's code in TypeScript
  types.d.ts          the shapes of the data: schedule, bus reports, cameras, weather
  app.ts              state, panels, search, follow, polling
  map.ts              MapLibre map, own basemap style, routes, stops, camera
  buses.ts            WebGL shaders that draw and move the buses
  road.ts             snapping buses onto their trip's road
  line.ts             the live route diagram
  cctv.ts             camera spots along the road, the video players (mpegts.js for Molecool, hls.js for the rest)
  weather.ts          warnings, forecast chips, time bar
  lang.ts             English or Indonesian, and the switch
  loading.ts          what shows while something loads
  labels.ts           what each round button does, beside it under the mouse
  sheet.ts            the panel you drag up and down on a phone
  guide.ts            the first-visit question and the guide to every feature
  trip.ts             plan a trip: the boxes, the ways to go, the steps
  find.ts             finding a place by name, address or Google Maps link
  plan.ts             finds the ways to go and works out their times
  fare.ts             what a trip costs
  stop.ts             what comes next at a stop
  spot.ts             choosing a spot on the map for the planner
  near.ts             the stops around you, and what you can still catch
  walk.ts             the shortest way on foot
  vehicles.ts         hull number → bus model
web/                  what the server sends to the browser
  index.html          page structure
  styles.css          all styles, light and dark tokens
  js/                 src/ compiled by `npm run build`; don't edit
  buses/              baked bus pictures and meshes
  fonts/              Plus Jakarta Sans, served locally
  vendor/             MapLibre GL JS, hls.js and mpegts.js, served locally
```
