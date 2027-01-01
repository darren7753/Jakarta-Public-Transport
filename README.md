<div align="center">

# Keliling Jakarta

**Every Transjakarta bus, live on one map.**

See where your bus really is, when it reaches your stop and what the trip costs.

### [Open the map → kelilingjakarta.duckdns.org](https://kelilingjakarta.duckdns.org)

Free, on your phone or computer, with nothing to install.

<a href="docs/media/film.mp4"><img src="docs/media/film.webp" alt="A short film of the app: thousands of live buses over Jakarta, a route opened, one bus followed in 3D, a bus passing a live traffic camera, a planned trip with its time and fare, the stops nearby, and the weather in light and dark" width="900"></a>

[Watch it in full quality](docs/media/film.mp4)

</div>

## What you can do

<table>
  <tr>
    <td width="50%"><img src="docs/media/trip.jpg" alt="A planned trip: three ways to go with their time and fare, the ride on the map and the steps"></td>
    <td width="50%"><img src="docs/media/route.jpg" alt="Route 1 with its live route map"></td>
  </tr>
  <tr>
    <td><b>Plan a trip.</b> Which bus to take, how far you walk, how long you wait, when you arrive and what it costs. The first wait comes from the real bus on its way to you.</td>
    <td><b>Open a route.</b> The whole line as a live route map, with every bus on it and the time it reaches each stop.</td>
  </tr>
  <tr>
    <td><img src="docs/media/bus.jpg" alt="One bus followed on the map while a live traffic camera shows it driving past"></td>
    <td><img src="docs/media/3d.jpg" alt="Bundaran HI in 3D with real building heights and 3D buses"></td>
  </tr>
  <tr>
    <td><b>Follow a bus.</b> The map moves with it, and live traffic cameras along the road show it driving past.</td>
    <td><b>See the city in 3D.</b> Real building heights, and every bus in its own shape and colours.</td>
  </tr>
  <tr>
    <td><img src="docs/media/hero.jpg" alt="Central Jakarta with weather labels and two example thunderstorm warnings"></td>
    <td><img src="docs/media/dark.jpg" alt="The same map in dark mode"></td>
  </tr>
  <tr>
    <td><b>Check the weather.</b> BMKG's forecast for the next hours, and which routes a thunderstorm warning covers. The two warnings pictured are examples.</td>
    <td><b>Light or dark.</b> A calm map in both, so the routes stand out.</td>
  </tr>
</table>

And also:

- **Stops near me.** The closest stops, the walk to each and the buses you can still catch.
- **Next buses.** Tap any stop to see what comes next.
- **Start anywhere.** Plan from a stop, a route, a place, an address, a Google Maps link, a Plus Code or a spot on the map.
- **Fares that follow the date.** Today's fares today, and the new ones from 2 January 2027.
- **Every bus, or only yours.** Show the whole city, or just the buses you need to save data.
- **Light on your phone.** Simple icons with the route number, or 3D buses if you like. Map options says how much data each one uses.
- **Indonesian and English**, on a computer, a tablet or a phone. It opens in Indonesian; one button switches it.

## Every kind of bus

<div align="center">
<img src="docs/media/fleet.gif" alt="The nine bus models turning round" width="900">
</div>

From Mikrotrans vans to double-deckers: nine models, each in its real livery.

## Good to know

- Arrival times are Transjakarta's own, and they tend to be optimistic.
- Buses across the city are shown about a minute behind, and the one you open 12 seconds behind.
- Only a few people can watch the Bali Tower cameras at the same time. If it's full, try again a minute later.
- Your location stays in your browser. The app only asks for the stops around you.

## Coming next

- MRT Jakarta, LRT Jakarta, LRT Jabodebek and KRL Commuter Line on the same map

## Run it yourself

You don't need this to use the map. It's for running your own copy on your computer.

1. Download this repository (**Code → Download ZIP**) and extract it.
2. Open `Start Mac.command` or `Start Windows.bat`.
3. The map opens in your browser. The first start needs internet and takes a minute.

If your system blocks the launcher the first time: on a Mac, go to **System Settings → Privacy & Security → Open Anyway**; on Windows, choose **More info → Run anyway**.

Live buses need one extra file, because their feed isn't published for public use. Without it you still get the map, the routes and the weather. How to set that up, and everything else for developers, is in [docs/development.md](docs/development.md).

## Data sources

| Data | Source | Type |
|---|---|---|
| Live bus positions | Transjakarta (MQTT streaming, REST fallback) | Unofficial |
| Routes, stops, schedule | [Transjakarta GTFS](https://gtfs.transjakarta.co.id), © 2026 PT Transportasi Jakarta ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) | Official |
| Fares | [Transjakarta](https://www.instagram.com/p/Dhe0-X0GsvU/) and [Dishub DKI Jakarta](https://dishub.jakarta.go.id/dekat-bersahabat-jauh-lebih-hemat-tarif-integrasi-transum-jakarta-rp250-per-kilometer-maksimal-rp10-000/), from 2 January 2027; the fares before that from the GTFS; prices of every route and the rules for changing checked against [JakLingko](https://jaklingkoindonesia.co.id/simulasi-tarif) | Official |
| Route colours | [Transjakarta route page](https://transjakarta.co.id/rute) | Official |
| Bus types per hull number | [Wikipedia: Armada Transjakarta](https://id.wikipedia.org/wiki/Armada_Transjakarta), checked against [en.wikipedia](https://en.wikipedia.org/wiki/Transjakarta), [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Transjakarta) photos and Damri's delivery counts | Open |
| Traffic cameras, DKI | [Pemprov DKI Jakarta](https://jakcctv.jakarta.go.id/publik) | Official |
| Traffic cameras, Bali Tower | [Molecool](https://molecool.id/live-cctv) (with an account) | Operator |
| Traffic cameras, toll roads | [Bina Marga](https://binamarga.pu.go.id/contents/cctv_tol) (video from the toll operators) and [BPJT](https://bpjt.pu.go.id/cctv/) (positions) | Official |
| Weather forecasts and warnings | [BMKG](https://data.bmkg.go.id) | Official |
| Footpaths and places for the trip planner | [OpenStreetMap](https://www.openstreetmap.org/copyright), via [Geofabrik](https://download.geofabrik.de/asia/indonesia/java.html) | Open |
| Addresses and places | [Overture Maps](https://docs.overturemaps.org/attribution/#places) places: Meta, Microsoft and others ([CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/)), Foursquare (© 2024 Foursquare Labs, Inc., [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)), AllThePlaces (CC0); only names, addresses and positions kept | Open |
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
