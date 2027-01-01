// The shapes of the data the page works with: the JSON files in web/, the answers of live_server.py, and what the modules keep about each
// bus and camera. Types only: nothing here ends up in web/js/.
import type HlsLib from "hls.js";
import type * as MapLibre from "maplibre-gl";
import type MpegtsLib from "mpegts.js";

// ============================== small ones ==============================
export type Pt = [number, number];                        // x, y (metres, map position, px or lon/lat: the name next to it says which)
export type Box = [west: number, south: number, east: number, north: number];
export type Bounds = Box & { line?: () => Pt[] };         // line: the exact shape [lon, lat], for framing a tilted map
export type Rgb = [number, number, number];
export type StopKind = "terminal" | "station" | "stop";
export type ModelId = "artic-blue" | "maxi-blue" | "single-blue" | "single-red" | "single-orange" | "medium-red" | "royal-purple" | "double-decker" | "van";

// ============================== web/data.json (build_web_data.py) ==============================
export interface Trip {
  id: string; head: string; dir: string; svc: string; shape: string;
  first?: string; last?: string;                          // "05:00"
  freq: [from: string, to: string, minutes: number][];
  stops: string[];
}
export interface Route { id: string; short: string; long: string; type: string; color: string; text: string; trips: Trip[] }
export type Stop = [name: string, lat: number, lon: number];
export type Shapes = Record<string, [lat: number, lon: number][]>;
export interface Schedule {
  services: Record<string, string>;                       // "SH" -> "Mon Tue Wed ..."
  routes: Route[];
  stops: Record<string, Stop>;
  box: Box;                                               // the whole network
  shapes?: Shapes;                                        // the roads: web/shapes.json, loaded after the page has opened (undefined until then)
}
export type RouteImages = Record<string, { file: string; label: string; old?: string }[]>;      // web/route_images.json; old: the route's former code, when the picture still shows that one

// ============================== the trip planner's files (build_trip.py) ==============================
export interface PlanData {                               // web/plan.json; stops go by their place in `stops`
  stops: string[]; station: (string | 0)[];               // station: the station a platform belongs to
  at: ([edge: number, off: number, gap: number] | null)[];      // where it meets a path of web/walk.bin
  links: number[][];                                      // [stop, metres, stop, metres, ...]: other stops to change to on foot
  times: Record<string, number[]>;                        // trip id -> seconds from its first stop
  dear: Record<string, number>;                           // route id -> its own fare in rupiah: Royaltrans and SH2. The usual fares and the airport buses are in fare.ts
}
export interface PlacesJson { kinds: string[]; n: string[]; k: number[]; p: number[] }      // web/places.json; p: lat, lon, lat, lon... in 1e-5 degrees
export interface AddressesJson { release: string; a: Record<string, (number | string)[]> }      // web/addresses.json; street key -> number ("14b" with a letter), lat, lon, number... in 1e-5 degrees
// /api/arrivals?stops=...: the buses on their way to those stops
export interface ArrivalsAnswer { ts: number; filling: boolean; routes: string[]; at: Record<string, [bus: string, trip: string, t: number, k: number, newer?: string[]][]> }

// ============================== /api/live ==============================
export type Upcoming = [id: string, name: string, eta: number | null];      // eta: whole minutes; null at the stop it is standing at. /api/live sends 0 for a name the page knows (named() in app.ts puts it back)
// One bus report. Everything that is passed on from Transjakarta's feed as it is can be missing.
export interface BusReport {
  id: string; route: string | null; trip: string | null; type: string | null; head: string | null;
  lat: number; lon: number; brg: number | null;           // brg: degrees
  eta: number | null; next: string; cur: string; prev: string; ups: Upcoming[];
  dir: string | null; pax: string;
  gps: number; recv: number; seen: number;                // epoch seconds: the GPS time, the report's time, when the server stored it
}
export interface FullStops { id: string; recv: number; ups: Upcoming[] }
export interface LiveAnswer {
  ts: number; connected: boolean; msgs: number; last_msg_age: number | null; total: number; filling?: boolean;
  buses: BusReport[]; names?: Record<string, string>;
}
// /api/look: the opened bus, asked every second
export interface LookAnswer { ts: number; bus?: BusReport; full?: FullStops }

// ============================== roads (road.ts) ==============================
export interface Road { n: number; x: number[]; y: number[]; mx: number[]; my: number[]; s: number[]; stop: number[] }
export interface OnRoad { g: Road; s: number; dir: number }

// ============================== live buses (buses.ts) ==============================
export interface RawReport { t: number; p: Pt; m: Pt }    // p: map position, m: metres
export interface RoadReport { t: number; s: number }
export interface TimedReport extends RoadReport { v: number }
export interface Track {                                  // how the opened bus is drawn: see BEHIND in buses.ts
  raws: RawReport[]; reps: RoadReport[]; pts: TimedReport[];
  g: Road | null; way: number; h: number; ht?: number;
  off: number; shift: Pt; turn: number; at: number;
}
export interface HistoryEntry { t: number; g: Road | null; s: number; raw: Pt; b: BusReport }
export interface Speed { kmh: number; at: number; dt: number }
export interface RoadSpot { g: Road; s: number; w: number; t: Trip | undefined }      // a place on a road; w: 1, or -1 driving it backwards
export interface LiveBus {
  b: BusReport; kind: number;                             // kind: index in MODELS
  raw: Pt;
  t0: number; dur: number; gap: number; hold?: boolean;   // the glide: start, length, time between reports (ms), parked or easing back
  g: Road | null; s0m: number; s1m: number; way: number; off: Pt; seen?: number;      // on its road (seen: metres along it at the last report)
  from: Pt; to: Pt; h1: number;                           // off any road
  lag: number;
  hop?: { at: number; p: Pt; h: number };                 // changing places: since when, and the place it fades out of
  mark: Pt; markS: number; known?: boolean; start: Pt;
  a0: number; a1: number; s0: number; s1: number; next?: Pt; rgb: Rgb; sign?: string; inky?: boolean;      // looks: opacity and scale, before and after; next: [opacity, scale]; sign: the route number on its icon, in dark letters if inky
  track?: Track | null; hist?: HistoryEntry[]; speed?: Speed | null;
  alt?: { recv: number; road: RoadSpot | null };          // cctv.ts: the road guessed for a trip the schedule doesn't know
}
export interface Lens { sb: number; cb: number; sp: number; cp: number; d: number }
export interface View extends Lens { cx: number; cy: number; ax: number; ay: number; world: number; z: number; solid: number; px: number[] }
export interface ModelShape { span: number; len: number; wid: number; high: number; first: number; count: number }      // metres its picture covers and its size; where its triangles are (3 corners each, the first 6: its shadow)
export interface Sheet { size: number; cols: number; frames: number }

// ============================== cameras (cctv.ts, web/cctv.json from build_cctv.py) ==============================
export interface CamSpotJson {
  n: string; p: [lat: number, lon: number]; src?: string;
  v: string[]; r: string[]; b?: string[];                 // view ids; routes passing it; routes whose buses it shows
  d?: (string | null)[]; h?: number[][]; m?: (string | null)[];      // per view: open origin, the headings it shows (degrees), Molecool's stream name
}
export interface CamSpot extends CamSpotJson { i: number; x: number; y: number }
export interface CamPass { spot: CamSpot; s: number; d: number; dir: number }
export interface CamAhead extends CamPass { view: number }      // here d: metres ahead of the bus (negative: passed)
export interface Still { url: string; at: number }

// ============================== weather (/api/weather/..., web/weather.json) ==============================
export interface WarningJson {
  id: string; event: string; severity: string; headline: string;
  effective: number | null; expires: number | null;       // epoch seconds
  polys: Pt[][];                                          // rings of [lon, lat]
}
export interface Warning extends WarningJson { box: Box; routes: string[] }
export type ForecastSlot = [temp: number, code: number, rain: number];
export interface Forecasts {
  ok: boolean; made: string | null; steps: number[]; desc: Record<string, string>;
  data: Record<string, (ForecastSlot | null)[]>; got?: number;
}
export interface WeatherPlaces { cities: Record<string, string>; kec: Record<string, string>; places: [code: string, name: string, lat: number, lon: number][] }

// ============================== libraries loaded with a <script> tag, and what we hang on the page ==============================
declare global {
  const maplibregl: typeof MapLibre;
  const Hls: typeof HlsLib;
  interface Window { Hls?: typeof HlsLib; mpegts?: typeof MpegtsLib; tj: object }
  interface Element { _h?: string; _n?: number }          // the HTML / the number last written there, so the page is only touched when it changed
  interface HTMLVideoElement { getStartDate?(): Date }    // Safari only
}
