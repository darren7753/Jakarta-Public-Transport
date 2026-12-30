// The map itself: a MapLibre (WebGL) vector map, our own minimal basemap style, the route lines and stops, and the camera.
// Needs vendor/maplibre-gl.js on the page. Knows nothing about the panels; app.ts tells it what to show.

import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, LayerSpecification, MapLibreEvent, PaddingOptions, StyleSpecification } from "maplibre-gl";
import { addStopImages, addCamImages } from "./icons.js";
import { tr, onLang } from "./lang.js";
import type { Bounds, Box, CamSpot, Lens, Pt, Rgb, Schedule, Stop, StopKind } from "./types.js";

type Palette = typeof PALETTE.light;
type Inset = { left: number; right: number; top: number; bottom: number };
type LineFeature = GeoJSON.Feature<GeoJSON.LineString>;
type AreaFeature = GeoJSON.Feature<GeoJSON.Polygon>;

// ============================== basemap style ==============================
// One small style, two palettes. Switching theme only changes colours, so it cross-fades instead of reloading the map.
const PALETTE = {
  light: { land: "#f2f2f5", park: "#e6eee4", water: "#cfdfee", building: "#e8e8ec", tower: "#fbfbfd", minor: "#ffffff", major: "#ffffff", motorway: "#dddde3",
           rail: "#dcdce1", border: "#b9b9c0", text: "#6e6e73", strong: "#1d1d1f", road: "#8a8a90", halo: "rgba(255,255,255,.9)",
           casing: "#ffffff", wx: "#ff9500", wxEdge: "#e07800", wxMinor: "#ffcc00", wxMinorEdge: "#b38f00", wxSevere: "#ff3b30", wxSevereEdge: "#d70015" },
  dark:  { land: "#1d1d1f", park: "#1f2721", water: "#11161d", building: "#262629", tower: "#3a3a3f", minor: "#2a2a2d", major: "#333337", motorway: "#3d3d42",
           rail: "#303034", border: "#55555b", text: "#98989d", strong: "#f5f5f7", road: "#7d7d83", halo: "rgba(20,20,22,.9)",
           casing: "#0c0c0d", wx: "#ff9f0a", wxEdge: "#ff9f0a", wxMinor: "#ffd60a", wxMinorEdge: "#ffd60a", wxSevere: "#ff453a", wxSevereEdge: "#ff453a" },
};
const byZoom = (...s: number[]) => ["interpolate", ["exponential", 1.4], ["zoom"], ...s] as unknown as ExpressionSpecification;
const NAME: ExpressionSpecification = ["coalesce", ["get", "name:latin"], ["get", "name"]];
const cls = (...c: string[]): ExpressionSpecification => ["match", ["get", "class"], c, true, false];
const T = "openmaptiles";
// MapLibre takes the weight from the first name and the letters from the first font it finds, which is the second one
const FONT = ["Plus Jakarta Sans Medium", "Plus Jakarta Sans"], FONT_BOLD = ["Plus Jakarta Sans Bold", "Plus Jakarta Sans"];
const round = { "line-cap": "round", "line-join": "round" } as const;

function baseLayers(c: Palette): { below: LayerSpecification[]; above: LayerSpecification[] } {
  const label = (id: string, src: string, filter: FilterSpecification, size: ExpressionSpecification, color: string, extra: { minzoom?: number; maxzoom?: number } = {}, layout: object = {}): LayerSpecification => ({
    id, type: "symbol", source: T, "source-layer": src, filter, ...extra,
    layout: { "text-field": NAME, "text-font": FONT, "text-size": size, "text-max-width": 8, ...layout },
    paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.4 } });
  const road = (id: string, filter: FilterSpecification, color: string, width: ExpressionSpecification, minzoom: number): LayerSpecification => ({
    id, type: "line", source: T, "source-layer": "transportation", filter, minzoom, layout: round,
    paint: { "line-color": color, "line-width": width } });
  return {
    below: [
      { id: "land", type: "background", paint: { "background-color": c.land } },
      { id: "green", type: "fill", source: T, "source-layer": "landcover", filter: cls("wood", "grass"), paint: { "fill-color": c.park, "fill-opacity": .7 } },
      { id: "park", type: "fill", source: T, "source-layer": "park", paint: { "fill-color": c.park } },
      { id: "water", type: "fill", source: T, "source-layer": "water", paint: { "fill-color": c.water } },
      { id: "river", type: "line", source: T, "source-layer": "waterway", minzoom: 10, paint: { "line-color": c.water, "line-width": byZoom(10, .6, 16, 4) } },
      { id: "building", type: "fill", source: T, "source-layer": "building", minzoom: 14, paint: { "fill-color": c.building, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 1] } },
      { id: "rail", type: "line", source: T, "source-layer": "transportation", filter: cls("rail", "transit"), minzoom: 11, paint: { "line-color": c.rail, "line-width": byZoom(11, .8, 16, 2.4) } },
      road("road-minor", cls("minor", "service", "track"), c.minor, byZoom(12.5, .5, 14, 2, 18, 16), 12.5),
      road("road-mid", cls("secondary", "tertiary"), c.minor, byZoom(10, .6, 13, 2.2, 18, 22), 10),
      road("road-major", cls("primary", "trunk"), c.major, byZoom(8, .7, 12, 2.4, 18, 26), 8),
      road("road-motorway", cls("motorway"), c.motorway, byZoom(7, .8, 12, 3, 18, 28), 7),
      { id: "border", type: "line", source: T, "source-layer": "boundary", filter: ["all", ["<=", ["coalesce", ["get", "admin_level"], 99], 5], ["!=", ["get", "maritime"], 1]],
        paint: { "line-color": c.border, "line-width": .8, "line-dasharray": [3, 3] } },
    ],
    above: [                                             // drawn over the route lines, so places stay readable
      label("t-road", "transportation_name", cls("primary", "secondary", "tertiary", "trunk", "minor", "motorway"), byZoom(13, 10, 17, 13), c.road, { minzoom: 13.5 }, { "symbol-placement": "line" }),
      label("t-area", "place", cls("suburb", "quarter", "neighbourhood", "village"), byZoom(11, 10.5, 15, 13), c.text, { minzoom: 11.5 }),
      label("t-town", "place", cls("town"), byZoom(8, 10.5, 14, 15), c.text, { minzoom: 8 }),
      label("t-city", "place", cls("city"), byZoom(7, 12, 13, 19), c.strong, { maxzoom: 14 }, { "text-font": FONT_BOLD }),
    ],
  };
}

// ============================== colours ==============================
// Official route colours, nudged only as far as needed to be visible on the map (pale yellow on white, navy on black).
const hex2rgb = (h: string): Rgb => { const n = parseInt(h.replace("#", ""), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgb2hex = (c: number[]) => "#" + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
const lum = (c: Rgb) => { const f = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
function mapColour(hex: string, dark: boolean) {
  let c = hex2rgb(hex);
  for (let i = 0; i < 30 && !dark && lum(c) > .5; i++) c = [c[0] * .97, c[1] * .955, c[2] * .9];
  for (let i = 0; i < 30 && dark && lum(c) < .16; i++) c = c.map(v => v + (255 - v) * .06) as Rgb;
  return rgb2hex(c);
}

// ============================== create the map ==============================
let dark = false, tilted = false;                        // tilted: the 3D view is on
try { dark = localStorage.getItem("tj.theme") === "dark"; } catch (e) {}
const TILT = 58, TOWER: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 15.5, .88, 18, .6];      // 3D view: degrees of tilt, and how solid buildings are (less so up close)
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const lineColour = (): ExpressionSpecification => ["get", dark ? "cd" : "cl"];
const lineW = (k: number, add = 0): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 8, .9 * k + add, 11, 1.7 * k + add, 14, 3.4 * k + add, 17, 5.5 * k + add];
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const bySev = (minor: string, moderate: string, severe: string): ExpressionSpecification => ["match", ["get", "sev"], "Minor", minor, ["Severe", "Extreme"], severe, moderate];
const stopImage = (): ExpressionSpecification => ["concat", ["get", "kind"], dark ? "-dark" : "-light"];
const camImage = (on: boolean) => `cam${on ? "-on" : ""}-${dark ? "dark" : "light"}`;
function fullStyle(): StyleSpecification {
  const c = PALETTE[dark ? "dark" : "light"], b = baseLayers(c), line = (id: string, source: string, paint: object): LayerSpecification => ({ id, type: "line", source, layout: round, paint });
  return {
    version: 8,                                          // no "glyphs": the names are drawn on the device, in the page's own font
    transition: { duration: 350, delay: 0 },
    light: { anchor: "viewport", color: "#ffffff", intensity: .2, position: [1.3, 210, 35] },
    sources: {
      [T]: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      routes: { type: "geojson", data: EMPTY, tolerance: .5 },
      peek: { type: "geojson", data: EMPTY }, sel: { type: "geojson", data: EMPTY }, trip: { type: "geojson", data: EMPTY },
      stops: { type: "geojson", data: EMPTY }, cams: { type: "geojson", data: EMPTY }, camsel: { type: "geojson", data: EMPTY },
      wx: { type: "geojson", data: EMPTY },
      tripwalk: { type: "geojson", data: EMPTY }, tripride: { type: "geojson", data: EMPTY }, tripdots: { type: "geojson", data: EMPTY },
    },
    layers: [
      ...b.below,
      // BMKG weather warnings (weather.ts): a light wash with a dashed edge, under the route lines, coloured by BMKG's severity
      // (yellow Minor, orange Moderate, red Severe/Extreme). The warning the banner shows has a solid edge.
      { id: "wx-fill", type: "fill", source: "wx", paint: { "fill-color": bySev(c.wxMinor, c.wx, c.wxSevere), "fill-opacity": ["case", ["get", "on"], .19, .13] } },
      { id: "wx-edge", type: "line", source: "wx", filter: ["!", ["get", "on"]], layout: round, paint: { "line-color": bySev(c.wxMinorEdge, c.wxEdge, c.wxSevereEdge), "line-width": byZoom(8, 1, 14, 2.2), "line-opacity": .8, "line-dasharray": [2, 1.6] } },
      { id: "wx-edge-on", type: "line", source: "wx", filter: ["get", "on"], layout: round, paint: { "line-color": bySev(c.wxMinorEdge, c.wxEdge, c.wxSevereEdge), "line-width": byZoom(8, 1.8, 14, 3.2), "line-opacity": .9 } },
      line("routes", "routes", { "line-color": lineColour(), "line-width": lineW(1), "line-opacity": .62 }),
      line("trip", "trip", { "line-color": lineColour(), "line-width": lineW(1.6, 11), "line-opacity": .2 }),
      line("sel-case", "sel", { "line-color": c.casing, "line-width": lineW(1.6, 4) }),
      line("sel", "sel", { "line-color": lineColour(), "line-width": lineW(1.6, 1) }),
      line("peek-case", "peek", { "line-color": c.casing, "line-width": lineW(1.4, 4) }),
      line("peek", "peek", { "line-color": lineColour(), "line-width": lineW(1.4, 1) }),
      // The planned trip (trip.ts): dots for walking, the bus rides in their routes' colours
      { id: "trip-walk", type: "line", source: "tripwalk", layout: round, paint: { "line-color": c.strong, "line-width": byZoom(10, 3.4, 16, 6), "line-dasharray": [.01, 1.9] } },
      line("trip-case", "tripride", { "line-color": c.casing, "line-width": lineW(1.9, 5) }),
      line("trip-ride", "tripride", { "line-color": lineColour(), "line-width": lineW(1.9, 1.4) }),
      // 3D view only. Drawn over the route lines but slightly see-through, so a line behind a tower still shows.
      { id: "towers", type: "fill-extrusion", source: T, "source-layer": "building", minzoom: 14, filter: ["!=", ["get", "hide_3d"], true], layout: { visibility: tilted ? "visible" : "none" },
        paint: { "fill-extrusion-color": c.tower, "fill-extrusion-opacity": tilted ? TOWER : 0, "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, ["coalesce", ["get", "render_min_height"], 0]],
          "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, ["coalesce", ["get", "render_height"], 5]] } },
      ...b.above,
      { id: "trip-stops", type: "circle", source: "tripdots", filter: ["==", ["get", "k"], "stop"], paint: { "circle-radius": byZoom(10, 1.6, 14, 4.4), "circle-color": c.casing, "circle-stroke-width": byZoom(10, 1.2, 14, 2.4), "circle-stroke-color": c.strong } },
      { id: "trip-ends", type: "circle", source: "tripdots", filter: ["!=", ["get", "k"], "stop"], paint: { "circle-radius": ["match", ["get", "k"], "to", 8, 6.5], "circle-color": ["match", ["get", "k"], "to", dark ? "#3470ec" : "#1c5ddc", c.casing],
        "circle-stroke-width": ["match", ["get", "k"], "to", 3, 4.5], "circle-stroke-color": ["match", ["get", "k"], "to", c.casing, c.strong] } },
      // Traffic cameras (cctv.ts): under the stop signs, so a stop always wins where they meet. All of them from zoom 13; the focused route's from 11.5.
      { id: "cam-icons", type: "symbol", source: "cams", minzoom: 13,
        layout: { "icon-image": camImage(false), "icon-size": ["interpolate", ["linear"], ["zoom"], 11.5, .36, 14, .56, 17, .86], "icon-allow-overlap": true, "icon-ignore-placement": true } },
      { id: "cam-sel", type: "symbol", source: "camsel",
        layout: { "icon-image": camImage(true), "icon-size": ["interpolate", ["linear"], ["zoom"], 11.5, .5, 14, .7, 17, 1], "icon-allow-overlap": true, "icon-ignore-placement": true } },
      // A stop is always its sign (roadside stop, BRT station, terminal), small when far out
      { id: "stop-icons", type: "symbol", source: "stops", filter: ["!=", ["get", "kind"], "terminal"],
        layout: { "icon-image": stopImage(), "icon-size": ["interpolate", ["linear"], ["zoom"], 9, .36, 13, .5, 14.5, .72, 17, 1], "icon-allow-overlap": true, "icon-ignore-placement": true } },
      { id: "stop-ends", type: "symbol", source: "stops", filter: ["==", ["get", "kind"], "terminal"],
        layout: { "icon-image": stopImage(), "icon-size": ["interpolate", ["linear"], ["zoom"], 10, .72, 14, 1, 17, 1.2], "icon-allow-overlap": true, "icon-ignore-placement": true } },
      { id: "stop-names", type: "symbol", source: "stops", minzoom: 13.2,
        layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 12, "text-anchor": "left", "text-offset": [1.25, 0], "text-max-width": 9, "text-optional": true },
        paint: { "text-color": c.strong, "text-halo-color": c.halo, "text-halo-width": 1.6 } },
    ],
  };
}

// The map keeps the first letters it draws, so the font has to be there before it starts (index.html loads it early). Never wait long for it.
await Promise.race([Promise.all(["500", "700"].map(w => document.fonts.load(w + ' 16px "Plus Jakarta Sans"'))), new Promise(r => setTimeout(r, 1500))]).catch(() => {});
const map = new maplibregl.Map({
  container: "map", style: fullStyle(), center: [106.83, -6.22], zoom: 9.6, maxZoom: 18, maxPitch: 70, pitch: tilted ? TILT : 0,
  dragRotate: false, touchPitch: false, renderWorldCopies: false, fadeDuration: 200,
  pixelRatio: Math.min(devicePixelRatio || 1, 2), attributionControl: false,
});
// What lies over the map (buses, weather, the minutes near you) goes inside it, so a finger, mouse or wheel that starts on a label still moves the
// map. Its own taps stay with it: the map must not also open what is under the label.
["halo", "buses", "tripmarks", "nearmarks", "litstops", "tripbus", "wxchips"].forEach(id => {
  const el = document.getElementById(id)!; map.getCanvasContainer().append(el);
  ["click", "dblclick", "mousemove", "contextmenu"].forEach(t => el.addEventListener(t, e => e.stopPropagation()));
});
const nameMap = () => map.getCanvas().setAttribute("aria-label", tr("Map", "Peta")); nameMap(); onLang(nameMap);      // for screen readers
// No MapLibre credits line (owner's choice): only "© OpenStreetMap" stays on the map (#osm in index.html); every source is in the Sources card.
const styleReady = new Promise(r => map.once("style.load", r)).then(() => Promise.all([addStopImages(map), addCamImages(map)]));

function setTheme(d: boolean) {
  dark = d;
  document.documentElement.dataset.theme = d ? "dark" : "light";
  try { localStorage.setItem("tj.theme", d ? "dark" : "light"); } catch (e) {}
  styleReady.then(() => fullStyle().layers.forEach(l => Object.entries(l.paint || {}).forEach(([k, v]) => {
    if (k.endsWith("color")) map.setPaintProperty(l.id, k, v);
  }))).then(() => { ["stop-icons", "stop-ends"].forEach(l => map.setLayoutProperty(l, "icon-image", stopImage()));
    map.setLayoutProperty("cam-icons", "icon-image", camImage(false)); map.setLayoutProperty("cam-sel", "icon-image", camImage(true)); });
}

// ============================== route lines + stops ==============================
const tripLine = new Map<string, LineFeature>();               // GTFS trip id -> the line feature that is drawn for it
const linesOf = new Map<string, LineFeature[]>();                // route id -> its line features
const boundsOf = new Map<string, Bounds>();               // route id -> [west, south, east, north]
const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const grow = (b: Box, x: number, y: number) => { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; };
const join = (bs: Box[]): Box => bs.reduce<Box>((a, b) => (grow(a, b[0], b[1]), grow(a, b[2], b[3]), a), [180, 90, -180, -90]);

// Until the roads are here (buildLines) a route's box comes from its stops, so opening one already frames it
function boundStops(D: Schedule) {
  D.routes.forEach(r => {
    const at = r.trips.flatMap(t => t.stops).filter(s => D.stops[s]).map((s): Pt => [D.stops[s][2], D.stops[s][1]]), bb: Bounds = [180, 90, -180, -90];
    at.forEach(p => grow(bb, p[0], p[1])); bb.line = () => at;
    if (at.length) boundsOf.set(r.id, bb);
  });
}
function buildLines(D: Schedule) {
  D.routes.forEach(r => {
    const seen = new Map<string, LineFeature>(), bb: Bounds = [180, 90, -180, -90], cl = mapColour(r.color, false), cd = mapColour(r.color, true);
    r.trips.forEach(t => {                               // one line per direction + destination
      const key = t.dir + "|" + t.head, sh = D.shapes![t.shape];
      if (seen.has(key)) { tripLine.set(t.id, seen.get(key)!); return; }
      if (!sh || sh.length < 2) return;
      const f: LineFeature = { type: "Feature", properties: { rid: r.id, head: t.head, cl, cd },
                  geometry: { type: "LineString", coordinates: sh.map(p => { grow(bb, p[1], p[0]); return [p[1], p[0]]; }) } };
      seen.set(key, f); tripLine.set(t.id, f);
    });
    linesOf.set(r.id, [...seen.values()]);
    bb.line = () => [...seen.values()].flatMap(f => f.geometry.coordinates as Pt[]);      // the exact shape, for framing a tilted map
    if (seen.size) boundsOf.set(r.id, bb);
  });
  delete shown.sel; delete shown.trip;                   // a route or bus opened before its road was here: draw it at the next showLines
  return styleReady.then(() => map.getSource<GeoJSONSource>("routes")!.setData(fc([...linesOf.values()].flat())));
}

// What the map should show. Each piece is skipped when it has not changed.
const shown: Record<string, unknown> = {};
const changed = (k: string, v: unknown) => shown[k] !== v && ((shown[k] = v), true);
function showLines({ visible, all, selected, dim = false, trip, stops }: { visible: Set<string>; all: boolean; selected: string | null; dim?: boolean; trip: string | null | undefined; stops: { key: string; list: () => [string, ...Stop, StopKind][] } }) {
  styleReady.then(() => {
    const key = all ? "*" : [...visible].join();
    if (changed("vis", key)) map.setFilter("routes", all ? null : ["in", ["get", "rid"], ["literal", [...visible]]]);
    if (changed("sel", selected)) {
      map.getSource<GeoJSONSource>("sel")!.setData(fc(selected ? linesOf.get(selected) || [] : []));
    }
    if (changed("dim", !!selected || dim)) paintRoutes();
    const tf = trip && tripLine.get(trip);
    if (changed("trip", tf)) map.getSource<GeoJSONSource>("trip")!.setData(fc(tf ? [tf] : []));
    if (changed("stops", stops.key)) map.getSource<GeoJSONSource>("stops")!.setData(fc(stops.list().map(([id, name, lat, lon, kind]) =>
      ({ type: "Feature", properties: { id, name, kind }, geometry: { type: "Point", coordinates: [lon, lat] } }))));
  });
}
// Traffic cameras. `r` is ",1,6B,2A," so one route's cameras can be picked with a plain text match.
function setCams(spots: CamSpot[]) {
  styleReady.then(() => map.getSource<GeoJSONSource>("cams")!.setData(fc(spots.map((s, i) => ({ type: "Feature", properties: { i, r: "," + s.r.join(",") + "," }, geometry: { type: "Point", coordinates: [s.p[1], s.p[0]] } })))));
}
function showCams({ on, route, sel }: { on: boolean; route: string | null; sel: CamSpot | null }) {                  // sel: the spot the selected bus (or the camera panel) is showing
  styleReady.then(() => {
    if (changed("camOn", on)) map.setLayoutProperty("cam-icons", "visibility", on ? "visible" : "none");
    if (changed("camRoute", route)) { map.setFilter("cam-icons", route ? ["in", "," + route + ",", ["get", "r"]] : null); map.setLayerZoomRange("cam-icons", route ? 11.5 : 13, 24); }
    if (changed("camSel", sel)) map.getSource<GeoJSONSource>("camsel")!.setData(fc(sel ? [{ type: "Feature", properties: { i: sel.i }, geometry: { type: "Point", coordinates: [sel.p[1], sel.p[0]] } }] : []));
  });
}
function showTrip({ walks, rides, dots, ends }: { walks: Pt[][]; rides: { line: Pt[]; cl: string; cd: string }[]; dots: Pt[]; ends: { p: Pt; b: boolean }[] }) {
  const set = (id: string, f: GeoJSON.Feature[]) => map.getSource<GeoJSONSource>(id)!.setData(fc(f)), point = (p: Pt, k: string): GeoJSON.Feature => ({ type: "Feature", properties: { k }, geometry: { type: "Point", coordinates: p } });
  styleReady.then(() => {
    set("tripwalk", walks.map(w => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: w } })));
    set("tripride", rides.map(r => ({ type: "Feature", properties: { cl: r.cl, cd: r.cd }, geometry: { type: "LineString", coordinates: r.line } })));
    set("tripdots", [...dots.map(p => point(p, "stop")), ...ends.map(e => point(e.p, e.b ? "to" : "from"))]);
  });
}
function setWarnings(features: AreaFeature[]) { styleReady.then(() => map.getSource<GeoJSONSource>("wx")!.setData(fc(features))); }
const paintRoutes = () => map.setPaintProperty("routes", "line-opacity", shown.dim ? .035 : shown.alone ? .2 : .62);
function peek(rid: string | null, alone = false) {                      // highlight one route while the pointer is on it; alone: the pointer is in a list, so the other routes fade
  if (changed("alone", !!rid && alone)) styleReady.then(paintRoutes);
  if (!changed("peek", rid)) return;
  styleReady.then(() => map.getSource<GeoJSONSource>("peek")!.setData(fc(rid && rid !== shown.sel ? linesOf.get(rid) || [] : [])));
}

// The pointer is on a stop in a list: the other stops fade. null: all as usual
function fadeStops(but: string[] | null) {
  if (!changed("faded", but?.join() ?? null)) return;
  const o = but ? ["case", ["in", ["get", "id"], ["literal", but]], 1, .28] as ExpressionSpecification : 1;
  styleReady.then(() => { ["stop-icons", "stop-ends"].forEach(l => map.setPaintProperty(l, "icon-opacity", o)); map.setPaintProperty("stop-names", "text-opacity", o); });
}

// ============================== camera ==============================
// `inset` is how much of each edge the floating panels cover. It is passed as the camera's padding, so "centre" always
// means the centre of the part of the map you can actually see.
let inset: Inset = { left: 0, right: 0, top: 0, bottom: 0 };
const ease = (t: number) => 1 - Math.pow(1 - t, 4);
const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => { const s = Math.sin(lat * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

// Where the camera should look from: flat and north-up, or the tilt and turn the user last chose in the 3D view.
// Every camera move includes it (`...pose()`), so an interrupted tilt is always finished by the next move.
const aim = { pitch: TILT, bearing: 0 };
let chase: number | null = null;                                        // while the map turns with a followed bus: the bearing it has now
const lead = () => chase == null ? 0 : .26 * (map.getContainer().clientHeight - inset.top - inset.bottom);      // then the bus sits below the middle, to show more road ahead
const pose = (): { pitch: number; bearing: number; padding: PaddingOptions & Inset } => ({ pitch: tilted ? aim.pitch : 0, bearing: chase ?? (tilted ? aim.bearing : 0), padding: { ...inset, top: inset.top + lead() } });
const setChase = (bearing: number) => { chase = bearing; };
function endChase(keep: boolean) { if (chase != null && keep && tilted) aim.bearing = map.getBearing(); chase = null; }      // keep: stay turned this way (3D only; the flat map is always north-up)
function settle() {                                      // back to the normal pose without moving what you are looking at
  const c = map.getContainer(), mid: Pt = [(inset.left + c.clientWidth - inset.right) / 2, (inset.top + c.clientHeight - inset.bottom) / 2];
  map.easeTo({ center: map.unproject(mid), ...pose(), duration: 600, easing: ease });
}
const turned = (e: MapLibreEvent<MouseEvent | TouchEvent | undefined>) => { if (tilted && e.originalEvent) { aim.pitch = map.getPitch(); aim.bearing = map.getBearing(); } };
map.on("rotate", turned); map.on("pitch", turned);
function turn(bearing: number, pitch: number, duration = 0) {            // used by the compass
  aim.bearing = bearing; aim.pitch = Math.min(70, Math.max(0, pitch));
  duration ? map.easeTo({ ...pose(), duration, easing: ease }) : map.jumpTo({ pitch: aim.pitch, bearing: aim.bearing });
}

// The camera as plain numbers. A ground point (x right, y down, in px from the centre, `up` px above the ground) is turned by the
// bearing, tilted by the pitch, then shrinks with distance. The bus shaders do the same sum, so buses stay glued to the map.
function lens(pitch = map.getPitch(), bearing = map.getBearing()): Lens {
  const p = pitch * Math.PI / 180, b = bearing * Math.PI / 180;
  return { sb: Math.sin(b), cb: Math.cos(b), sp: Math.sin(p), cp: Math.cos(p), d: map.getContainer().clientHeight / 2 / Math.tan(map.getVerticalFieldOfView() * Math.PI / 360) };
}
function through(l: Lens, x: number, y: number, up = 0): Pt | null {                      // -> [right, down] in px from where the centre is on screen, or null if behind the camera
  const rx = x * l.cb + y * l.sb, ry = y * l.cb - x * l.sb, w = l.d - ry * l.sp - up * l.cp;
  return w < l.d * .05 ? null : [rx * l.d / w, (ry * l.cp - up * l.sp) * l.d / w];
}
function cameraFor(b: Bounds, pad: number, at: { pitch: number; bearing: number } = pose()) {
  const W = Math.max(map.getContainer().clientWidth - inset.left - inset.right - 2 * pad, 80), H = Math.max(map.getContainer().clientHeight - inset.top - inset.bottom - 2 * pad, 80);
  const x0 = mercX(b[0]), x1 = mercX(b[2]), y0 = mercY(b[3]), y1 = mercY(b[1]), l = lens(at.pitch, at.bearing);
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, world = Math.min(W / (x1 - x0), H / (y1 - y0));
  const pts = at.pitch ? (b.line ? b.line() : [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]] as Pt[]).map(([x, y]): Pt => [mercX(x), mercY(y)]) : [];
  for (let i = 0; i < 12 && at.pitch; i++) {             // tilted: look at where the points land, then correct centre and zoom until they fit
    const c = pts.map(([x, y]) => through(l, (x - cx) * world, (y - cy) * world));
    if (c.includes(null)) { world *= .7; continue; }
    const X = c.map(q => q![0]), Y = c.map(q => q![1]), L = Math.min(...X), R = Math.max(...X), U = Math.min(...Y), V = Math.max(...Y);
    const sx = (L + R) / 2, sy = (U + V) / 2, ry = sy * l.d / (l.d * l.cp + sy * l.sp), rx = sx * (l.d - ry * l.sp) / l.d;      // that screen point, back on the ground
    cx += (rx * l.cb - ry * l.sb) / world; cy += (rx * l.sb + ry * l.cb) / world;
    world *= Math.min(W / (R - L), H / (V - U));
  }
  return { center: new maplibregl.MercatorCoordinate(cx, cy).toLngLat(), zoom: Math.min(Math.log2(world / 512), 15.5) };
}
function fit(b: Bounds, { pad = 48, duration = 900 } = {}) { map.easeTo({ ...pose(), ...cameraFor(b, pad), duration, easing: ease }); }

function gestures() {                                    // turning and tilting by hand belong to the 3D view only
  const f = tilted ? "enable" : "disable", r = f + "Rotation" as "enableRotation" | "disableRotation";
  map.dragRotate[f](); map.touchPitch[f](); map.touchZoomRotate[r](); map.keyboard[r]();
}
gestures();
let hideTowers = 0;
function setTilt(v: boolean, b?: Bounds | null) {                                  // b: bounds to frame while tilting, or nothing to stay put
  tilted = v; aim.pitch = TILT; aim.bearing = 0; gestures(); clearTimeout(hideTowers);
  styleReady.then(() => {
    if (v) map.setLayoutProperty("towers", "visibility", "visible"); else hideTowers = setTimeout(() => map.setLayoutProperty("towers", "visibility", "none"), 900);
    map.setPaintProperty("towers", "fill-extrusion-opacity", v ? TOWER : 0);
  });
  map.easeTo({ ...pose(), ...(b ? cameraFor(b, 40) : {}), duration: 1000, easing: t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2 });
}
function setInset(next: Inset, move = true) {
  const same = (["left", "right", "top", "bottom"] as const).every(k => next[k] === inset[k]);
  inset = next;
  if (!same && move) map.easeTo({ ...pose(), duration: 500, easing: ease });
}

export { map, dark, tilted, inset, pose, turn, setChase, endChase, settle, setTilt, lens, through, calm, ease, mercX, mercY, hex2rgb, mapColour, setTheme, boundStops, buildLines, boundsOf, join, showLines, setCams, showCams, showTrip, setWarnings, peek, fadeStops, cameraFor, fit, setInset };
