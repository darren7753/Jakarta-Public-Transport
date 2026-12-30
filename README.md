<div align="center">

# Jakarta Public Transport

**Where every Transjakarta bus really is, right now: about 3,800 buses at rush hour on one live map, moving on the real roads, in 2D and 3D.**

The positions come live from the buses' own GPS.<br>
Every bus in the city updates every 30 to 60 seconds, the ones on screen every 5 to 10 when you zoom in, and the one you open every 3.

![Status](https://img.shields.io/badge/status-in%20development-orange)
![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![REST](https://img.shields.io/badge/stream-REST%20polling-2e9d4f)
![MapLibre](https://img.shields.io/badge/map-MapLibre%20GL-396CB2?logo=maplibre&logoColor=white)
![WebGL](https://img.shields.io/badge/render-WebGL%202-990000?logo=webgl&logoColor=white)
![No build step](https://img.shields.io/badge/front%20end-no%20build%20step-555)

<img src="docs/media/glide.gif" alt="Live buses moving through central Jakarta on the 3D map" width="900">

</div>

> [!NOTE]
> **This project is still in development, so it keeps changing.** Right now it covers Transjakarta only. MRT, LRT and KRL are next (see [Roadmap](#roadmap)), and the screenshots here may already be a little behind the code.

## Why I built it

I ride Transjakarta almost every day, and I work in data. I wanted a personal project where I could build a real-time pipeline end to end, on data I actually care about: from a raw stream of messages to something you can look at and understand in one second.

Transjakarta already has an app, but I wanted to see the **whole network at once**: where every bus is right now, how they are spread along a route, when the next one reaches my stop, what the traffic looks like on the road ahead, and whether it is about to rain there.

So I built a dashboard that puts all of that on one map. The long-term goal is to add the rest of Jakarta's public transport (MRT, LRT and KRL) and to keep the history of the stream for analytics.

## What it does

<table>
  <tr>
    <td width="50%"><img src="docs/media/city.jpg" alt="Central Jakarta with thousands of live buses"></td>
    <td width="50%"><img src="docs/media/route.jpg" alt="Route 1 with the live route diagram"></td>
  </tr>
  <tr>
    <td><b>The whole network, live.</b> All 241 routes and every bus that is sending its position, drawn in its route's colour. Hover any bus, line or stop for details.</td>
    <td><b>Live route diagram.</b> Open a route and the right panel redraws the official route poster with every bus on it, the stop it just left, the next stop and arrival times such as "17:42 · 3 min".</td>
  </tr>
  <tr>
    <td><img src="docs/media/bus.jpg" alt="Route 6H bus DMR-250313 followed in 3D, its live camera card showing it drive past JPO Jati Padang, with its arrival times"></td>
    <td><img src="docs/media/3d.jpg" alt="3D view at Bundaran HI with real building heights and 3D buses"></td>
  </tr>
  <tr>
    <td><b>One bus.</b> Its arrival time at every stop ahead, its speed, its vehicle type, and a live traffic camera on the road it is about to drive, which moves on to the next camera after the bus passes.</td>
    <td><b>3D view.</b> Real building heights and every bus as a 3D model in its real livery and length: articulated, maxi, single, Minitrans, Royaltrans, double-decker and Mikrotrans vans.</td>
  </tr>
  <tr>
    <td><img src="docs/media/dark.jpg" alt="The same map in dark mode"></td>
    <td><img src="docs/media/hero.jpg" alt="Central Jakarta with weather chips, two example thunderstorm warning areas and the warning banner"></td>
  </tr>
  <tr>
    <td><b>Light and dark.</b> A calm, Apple-style map so the routes stand out, in both themes.</td>
    <td><b>Weather from BMKG.</b> Thunderstorm warnings drawn on the map by severity, the routes they cover, and forecast chips per city, kecamatan and kelurahan with a time bar (now, +3 h, +6 h, +9 h). The two warnings pictured are the built-in examples.</td>
  </tr>
</table>

### Every bus, or just your trip

The first visit asks one question: plan a trip, or see every bus? Planning a trip loads only the buses that could take you there, which used about a seventh of the data in my test (10 MB an hour instead of 67). **Buses** in Map options switches between the two at any time, and the choice is remembered.

Then comes a list of everything the map can do, 17 things on one page. Tap one and the map opens it for real, with a short tip pointing at it. Going back to the list puts everything back as you left it. **Show the guide** in Map options opens the list again.

On a phone the panel sits at the bottom. Drag it down to see the map, or up to read the list.

### From the whole network down to one bus

The panel works in four levels: all services → one service → one route → one bus. Back, Esc or a click on empty map goes up one level.

<div align="center">
<img src="docs/media/drill.gif" alt="Clicking from the network view to a service, a route and one bus, whose live camera then shows it passing" width="900">
</div>

### Next buses at a stop

Tap a stop, or search for its name, to see what comes next: one line per route and direction, with the next three buses. A green dot is a real bus on its way. When none is coming yet, the line shows how often the timetable says one runs. The platforms of a BRT station are shown together. Tap a line to see its next bus on the map, or start a trip from or to the stop.

### Stops near me

Open it to see the closest stops, however far they are, the walk to each and what you can still catch there. Late at night a closed stop says when its buses start again, and the list goes on to the closest stop that still has some. A bus that leaves before you arrive is crossed out. With a mouse, point at a stop in the list to light it up on the map, or the other way round. The walk follows real streets and gets shorter as you go. Each line shows only at its closest stop, so stations in a row don't repeat the same buses. Your location stays in the browser; the server is only asked about the stops around you. If you'd rather not share it, tap the map or type a place.

### English or Indonesian

The map starts in your browser's own language. Switch it on the first screen or with the **ID** / **EN** button on the map; what you have open stays open. The buttons next to it switch to dark mode and open this repository. On a phone all three are in Map options. Everything is translated, except the names of stops, routes and services.

### Plan a trip

<div align="center">
<img src="docs/media/trip.jpg" alt="A planned trip: the ways to go as time bars on the left, the walk and the bus rides on the map, and the steps with their times on the right" width="900">
</div>

Pick a start and a destination by typing a stop, a route number, a place or an address, by pasting a Google Maps link or coordinates, or by choosing a spot on the map. The panel shows which bus to take, how far you walk, how long you wait and when you arrive, for up to four ways to go. The longer the bar, the longer the trip. Point at a piece of the bar and its step lights up, and the other way round.

- **Start from your stop or your route.** Choose a stop and the trip starts exactly there, with no walk. Choose a route and you pick the stop on it. If walking a little or taking another bus is faster, that is shown separately. On a route's own page, **Plan with this route** asks for just two taps: where you get on and where you get off.
- **The first wait is live.** It is the real bus on its way to your stop, labelled on the map with its minutes, and it counts down. If you can no longer catch that bus, the trip moves to the next one. When no bus on the road can tell, the wait is half the time between buses in the timetable, and it says **Estimated**.
- **The walk is a real walk.** It follows OpenStreetMap's paths, streets and footbridges (23,700 km of them near the stops), not a straight line.
- **The ride times are measured.** The timetable has every bus at about 12 km/h, even on a toll road. I recorded the whole city (3,900 buses) for 35 minutes and compared: in the city a bus takes about two thirds of the timetable's time, and on long stretches only a third.
- **The live times are Transjakarta's own.** The planner, the route diagram and the bus panel all show the same arrival times, straight from the feed. They tend to be optimistic: in the same recording, a bus that was "10 minutes" away took about 14.
- **The fare is worked out for the whole trip.** It uses the fares of the day you travel. Until 1 January 2027 every tap in costs IDR 3,500 (IDR 2,000 from 05:00 to 07:00) and Mikrotrans is free; on 31 December and 1 January a tap in costs IDR 1. From 2 January 2027 one tap covers 3 hours, Mikrotrans costs IDR 2,000, other Transjakarta buses at most IDR 5,000 and Transjabodetabek IDR 10,000 (IDR 5,000 between two BRT stops), changes included. A small receipt shows what each bus adds. The 3 hours run from the first tap in to the last one, so getting off later costs nothing extra. The airport buses are paid separately (SH1 IDR 5,000, SH2 IDR 15,000), and so is Royaltrans (IDR 20,000 or 35,000). The new sums match [JakLingko's official simulator](https://jaklingkoindonesia.co.id/simulasi-tarif).
- **You don't have to type it exactly.** "Grand Indoensia" finds Grand Indonesia, and a full address with its floor, RT/RW and postcode finds the building or the street. The names come from OpenStreetMap.
- **It knows about 66,000 house numbers.** They come from the addresses of shops and offices in Overture Maps, kept only when they lie on the right street and agree with each other. On 1,317 addresses it wasn't tuned on, it found 43% of the numbers, typically 30 m from the right spot instead of 180 m; about 3% of those are more than 1 km off. If a number isn't there, you get the middle of the street. For the exact spot, paste a Google Maps link: a shared short link is opened once to see where it leads, and that link is the only thing sent to Google.
- **It runs in your browser.** The search is my own version of [RAPTOR](https://www.microsoft.com/en-us/research/publication/round-based-public-transit-routing/), which looks for everywhere you can get with one bus, then two, then three. It takes about 30 ms. I checked it against a slow method that tries everything, on 1,200 random trips: 99.6% came out the same. On top of that it avoids getting off a bus only to catch the same route again, which changes about 1 trip in 65.

It covers Transjakarta and walking only. MRT, LRT and KRL will join when they are on the map.

### Follow a bus

**Follow** keeps the camera on one bus. In **Turn with bus** mode the map turns so the bus always heads up, like navigation in Google Maps. **Fixed map** keeps north up. Below, route 2 bus DMR-727, an articulated one, passes the JPO Bermis camera: live on the card, and as its 3D model on the map.

<div align="center">
<img src="docs/media/follow.gif" alt="Following route 2 articulated bus DMR-727 in 3D while its camera card shows it driving past" width="900">
</div>

### Live traffic cameras

<div align="center">
<img src="docs/media/camera.jpg" alt="The camera at JPO Jati Padang showing route 6 bus BMP-240368 in the bus lane, a few seconds behind live" width="900">
</div>

About 750 traffic cameras at 463 spots sit right on the roads the routes use. A camera only counts for a route when it stands on that route's own street, checked against OpenStreetMap, not just near it. That still isn't enough: some of those cameras turned out to show leaves, a coil of cable or another street. So every available picture was looked at (`cctv_review.json`), and a bus's camera card only uses the spots that clearly show its road: 337 of them, on 218 routes. The card opens on the view that shows the bus's side of the road: overpasses have one camera for each direction, and a camera on a pole sees only its own side, so it is skipped for buses going the other way. Which side a view shows comes from 93 real bus passes, recorded by day and read picture by picture, and where no bus came by, from the road's shape.

**The video and the map show the same moment.** A bus's position reaches the page a few seconds late and the video almost at once, so left alone the bus would cross the picture before it got there on the map. The bus you open is therefore drawn exactly 12 seconds behind, between two positions that are already known, and the video is held back to the same 12 seconds. Waiting also repairs the GPS: a standing bus's position stays put for a few seconds after it has pulled away, and the report after that gives away when it really left. Compared with what the cameras saw, map and video are typically about 1 second apart. The next camera loads shortly before it is needed and fades in once it plays; a camera that sends nothing is skipped, and a stream that breaks off connects again by itself.

Most cameras come from Bali Tower via Molecool. With a Molecool account (a one-time QR sign-in, `molecool_login.py`), they play straight from Molecool's low-latency MPEG-TS, which arrives **under a second behind real time** — the server fetches each camera's short-lived token and passes the stream through on localhost. The cameras the Jakarta government (Pemprov DKI) publishes openly play straight from the city's own server, which could be about **5 seconds behind**. Cameras along the toll roads play straight from the toll operators, as on Bina Marga's own page, about **5–11 seconds behind**. All of them are then held to the map's 12. Without a Molecool login, the Bali Tower cameras stay dark. To keep it light, a camera first shows one still picture with a play button; video streams only after you tap it, then keeps playing as the card moves to the next cameras until you press stop. One stream runs at a time, two for a moment around a switch, and only while the card is on screen.

### Nine bus models, baked from 3D

<div align="center">
<img src="docs/media/fleet.gif" alt="The nine bus models turning round" width="900">
</div>

Each bus model is built in three.js, painted in its livery and "photographed" from 48 directions into a sprite sheet. Every photograph adds up 22 or more lamps, which gives soft shadows and a sky that mirrors in the windows. The same models make the pictures in the list of services and in the tooltips. The model is picked from the bus's hull number, not its route, because one route runs many kinds of bus. The map draws the pictures, or the real meshes up close in 3D, with my own WebGL shaders. No three.js runs in the browser.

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

The map used to subscribe to Transjakarta's MQTT broker. On 17 December 2026 that broker's address was removed from DNS, so the server now polls the API behind Transjakarta's TiJe app instead. One request returns every bus in a circle with its position, route, trip, next stops and an ETA in minutes for each. Each bus carries its whole list of upcoming stops, so the whole city in one go is ~29 MB and slow. The server asks small circles instead: the bus you have open every 3 s (the API has a new position for a bus about every 3 s), the area on screen every 5–10 s when zoomed in, and the whole network in a steady pass of 121 circles of 2 km, laid out as a honeycomb, at most eight at a time, every 30 to 60 seconds, depending on how fast the API answers. The first pass after opening takes up to a minute, and the page says so meanwhile. When many requests fail, the passes slow down by themselves. It asks nothing while no page is open. The MQTT subscriber still runs in case the broker comes back.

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

A few things I learned while building it:

- **A light first load.** The page's files are sent compressed, and the roads (`shapes.json`, most of the schedule data) load after the map, the list and the first buses. That cut a first visit from 9.6 MB to 4.1 MB, and on a 10 Mbps line the panel shows after 3 seconds instead of 8.
- **Incremental polling.** `/api/live?since=<time>` returns only the buses that reported since the last poll, so each answer stays small even with 3,800 buses.
- **More visitors, same load on the feed.** Everyone reads one shared copy of the city, and an answer is made and compressed once every 2 seconds, however many pages ask for it. What a single page looks at goes through `/api/look`, and those extra requests have a fixed limit that open pages share.
- **Only the buses you need.** With `routes=` in the request, `/api/live` and `/api/arrivals` answer for those routes alone, and the server asks the feed only for the circles those routes run through. In 16 test trips the planner's best way was the same as with every bus loaded.
- **No bus stands still between reports.** Each one glides to its newest position over about the time until its next report, so the whole city keeps moving. The price is that a bus outside the area on screen is shown a minute or two behind.
- **The GPS heading can't be trusted.** 18% of buses reported a heading more than 20° off their road, some pointing backwards. So every bus is snapped onto its trip's GTFS shape, glides *along the road* between reports, and points from the road under its back to the road under its front. Drawn direction now matches real movement within 5° for 95% of samples.
- **Messy shapes.** Some GTFS shapes fold back over themselves, and some buses drive their listed trip the other way round. Both are detected and handled.
- **The GTFS lags behind renamed stops.** In December 2026 the buses already called Grogol "Grogol Grab", while the official GTFS still said "Grogol". The server compares the stop names in every bus message with the schedule's (matched by stop id), and `/api/live` carries the ones that differ, so the page shows the new name everywhere. New stops and route changes still need a new GTFS file.
- **Speed is measured, not reported.** The API has a `speed` field, but it is always 0. So each bus's speed is how far it moved along its road over its last ~10 seconds of reports (shorter spans are mostly GPS jitter); jumps over 80 km/h are GPS noise and dropped. It shows in the bus's Details and in the hover card. A span over 45 seconds, when the feed is slow, is marked as an average ("~23 km/h, 2 min average").
- **Live means live.** The feed has no "in service" flag, so a bus that has been quiet for over 4 minutes is hidden rather than shown at a stale position. (4, because the feed itself is sometimes slow or away for a few minutes.)
- **Smooth at scale.** JavaScript computes all positions in about 1 ms, four times a second. The shaders only interpolate. That keeps a steady 60 fps on an M2 MacBook with ~3,900 buses, and buses stay on the lines while you zoom (checked to within 0.01 px of the map's own projection).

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

## By the numbers

| | |
|---|---|
| Live buses at rush hour | ~3,800 |
| Routes · trips · stops | 241 · 694 · 7,875 |
| Bus models | 9, chosen per hull number |
| Traffic cameras on routes | ~750 at 463 spots |
| Walkable paths for trip planning | 23,700 km |
| Weather places | ~600 kelurahan in Jakarta and the 8 cities around it |
| Frame rate | steady 60 fps with ~3,900 buses |
| Front end | TypeScript (strict), compiled to plain ES modules; no bundler |
| Python dependencies | 1 (`paho-mqtt`) |

## Run it yourself

**With a double-click.** Download this repository (**Code → Download ZIP**, then extract it) and open `Start Mac.command` or `Start Windows.bat`. The first start downloads [uv](https://docs.astral.sh/uv/), Python and two small libraries by itself, so it needs internet and takes a minute. Then the map opens in your browser. Close the launcher's window to stop it.

The first time, your system may block a downloaded launcher. On a Mac, go to **System Settings → Privacy & Security → Open Anyway**. On Windows, choose **More info → Run anyway**.

**From a terminal.** You need uv and a modern browser with WebGL 2.

```bash
git clone https://github.com/darren7753/Jakarta-Public-Transport.git
cd Jakarta-Public-Transport
uv sync
uv run live_server.py          # then open http://127.0.0.1:8765/index.html
```

**Live buses need one local file.** The feed isn't published for public use, so its address isn't in this repository. The server reads it from `live_feed.json` in the project folder (gitignored), with the keys `base`, `login` and `buses` described in `load_feed()` in `live_server.py`. Without that file the map, routes, diagrams, cameras and weather still work, but no live buses show.

With it, buses near where you look appear within seconds and the rest of the city fills in over about a minute; the weather forecast fills in over the first few minutes. `uv run live_server.py --demo-warning` adds two example thunderstorm warnings, so you can see how a warning looks on a clear day.

Optional, for most of the cameras: sign in to Molecool once (`uv run --with qrcode --with pillow molecool_login.py`, then scan the QR with the Molecool app). The Bali Tower cameras then play straight from Molecool; without it they stay dark. The session is saved in your user folder, never in the project. Molecool ends a session after 24 hours without use, so on a Mac the sign-in also sets up a small background job that opens one Molecool page every 4 hours; `uv run molecool_login.py --remove-check` removes it. If your computer is off for more than a day, sign in again.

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

## Roadmap

- [x] Live Transjakarta buses on a WebGL map, in 2D and 3D
- [x] Live route diagrams with arrival times
- [x] Follow a bus, in two camera modes
- [x] Live traffic cameras along the route
- [x] BMKG weather warnings and forecasts
- [x] Plan a trip from A to B, with live waiting times
- [x] Next buses at every stop
- [x] Stops near me
- [x] English and Indonesian
- [ ] **MRT Jakarta**, **LRT Jakarta**, **LRT Jabodebek** and **KRL Commuter Line** on the same map
- [ ] Store the stream (raw bus reports → Parquet / DuckDB or Postgres) instead of keeping it only in memory
- [ ] Model it with dbt: GTFS as dimensions, bus positions as a fact table
- [ ] Metrics: buses per route over time, real headways vs the schedule, report gaps, ETA accuracy
- [ ] Automate the GTFS download and rebuild
- [ ] Host it online

## Data sources

| Data | Source | Type |
|---|---|---|
| Live bus positions | Transjakarta TiJe app API | Unofficial |
| Routes, stops, schedule | [Transjakarta GTFS](https://gtfs.transjakarta.co.id), © 2026 PT Transportasi Jakarta ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) | Official |
| Fares | [Transjakarta](https://www.instagram.com/p/Dhe0-X0GsvU/) and [Dishub DKI Jakarta](https://dishub.jakarta.go.id/dekat-bersahabat-jauh-lebih-hemat-tarif-integrasi-transum-jakarta-rp250-per-kilometer-maksimal-rp10-000/), from 2 January 2027; the fares before that from the GTFS; prices of every route and the rules for changing checked against [JakLingko](https://jaklingkoindonesia.co.id/simulasi-tarif) | Official |
| Route colours | [Transjakarta route page](https://transjakarta.co.id/rute) | Official |
| Bus types per hull number | [Wikipedia: Armada Transjakarta](https://id.wikipedia.org/wiki/Armada_Transjakarta), checked against [en.wikipedia](https://en.wikipedia.org/wiki/Transjakarta), [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Transjakarta) photos and Damri's delivery counts | Open |
| Traffic cameras, DKI | [Pemprov DKI Jakarta](https://jakcctv.jakarta.go.id/publik) | Official |
| Traffic cameras, Bali Tower | [Molecool](https://molecool.id/live-cctv) (with an account) | Operator |
| Traffic cameras, toll roads | [Bina Marga](https://binamarga.pu.go.id/contents/cctv_tol) (video from the toll operators) and [BPJT](https://bpjt.pu.go.id/cctv/) (positions) | Official |
| Weather forecasts and warnings | [BMKG](https://data.bmkg.go.id) | Official |
| Footpaths and places for the trip planner | [OpenStreetMap](https://www.openstreetmap.org/copyright), via [Geofabrik](https://download.geofabrik.de/asia/indonesia/java.html) | Open |
| House numbers | [Overture Maps](https://docs.overturemaps.org/attribution/#places) places: Meta, Microsoft and others ([CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/)), Foursquare (© 2024 Foursquare Labs, Inc., [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)), AllThePlaces (CC0); only numbers and positions kept | Open |
| Region codes | [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah) (MIT) | Open |
| Basemap | [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | Open |
| Map library, video players | [MapLibre GL JS](https://maplibre.org) (BSD), [hls.js](https://github.com/video-dev/hls.js) (Apache 2.0), [mpegts.js](https://github.com/xqq/mpegts.js) (MIT) | Open |
| Font | [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) by Tokotype ([OFL 1.1](web/fonts/PlusJakartaSans-LICENSE.txt)) | Open |
| Icons | [Material Design Icons](https://pictogrammers.com/library/mdi/), [Temaki](https://github.com/rapideditor/temaki) | Open |

The app shows the same list in its **Sources** card (the ⓘ button, bottom right).

## Disclaimer

This is a personal, non-commercial learning project. It is **not affiliated with or endorsed by Transjakarta**, Pemprov DKI Jakarta or BMKG. The live bus feed and some camera streams are not published for public use. The app only reads them, lightly, and stores nothing. If you run it, please keep it that way. Arrival times are Transjakarta's own estimates and are shown as they come.

## License

The code is released under the [MIT License](LICENSE), © Mathew Darren Kusuma. It covers the code only, not the data, font, icons and libraries listed in [Data sources](#data-sources), which belong to their owners and keep their own terms.

The schedule is "GTFS Static Transjakarta" © 2026 PT Transportasi Jakarta, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) as stated on [Transjakarta's PPID page](https://ppid.transjakarta.co.id/informasi/berkala). The files in `gtfs_raw/extracted/` are unchanged; the map uses an adapted version of them, made by `build_web_data.py`.
