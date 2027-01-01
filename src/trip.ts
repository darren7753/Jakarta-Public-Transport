// Plan a trip: from A to B by Transjakarta and on foot. The two boxes, the ways to go (left panel), the steps of the chosen one
// (right panel; on a phone, a level deeper in the same one) and the names on the map. plan.ts does the sums; app.ts opens and closes it.
import { map, inset, mapColour, showTrip } from "./map.js";
import { fleet, isLive, screenOf, viewNow } from "./buses.js";
import { ORIGIN, geo, pointAt } from "./road.js";
import { ask, ownFare, initPlan, placeStops, retime, rideStops, search, stationOf, stopId, routesFrom, startsOf, goalsOf, stopsOf, walkLine } from "./plan.js";
import { find, loose, numbered, pasted, plain, streetKey } from "./find.js";
import { fareFor, paidApart } from "./fare.js";
import { many, min, num, onLang, tr } from "./lang.js";
import { greyRows, greyWays } from "./loading.js";
import { codeNote, codeSteps } from "./pluscode.js";
import { metres, readWalk } from "./walk.js";
import type { Arrivals, Asked, Option, RideLeg, WalkLeg } from "./plan.js";
import type { Words } from "./lang.js";
import type { Book, Entry } from "./find.js";
import type { Spot } from "./walk.js";
import type { AddressesJson, ArrivalsAnswer, Box, PlacesJson, Pt, Route, Schedule } from "./types.js";

export interface Place { name: string; at: Spot; stops?: string[]; route?: string }      // stops: it is a stop, and the trip starts or ends exactly there; route: with this route
export type End = "from" | "to";
export type Way = "map" | "stop" | "route" | "on";       // other ways to say where: on the map, from a list of stops or routes, or the stops of one route
interface Host {                                         // what app.ts lends us
  esc: (s: unknown) => string; badge: (r: Route) => string; put: (el: Element | null, html: string) => void; svg: (d: string, s?: number) => string;
  icon: { back: string; close: string; search: string; chev: string };
  changed: (what: "picked" | "options" | "times") => void;      // redraw; "picked": another way was chosen, so frame it too
  lite: () => boolean;                                   // the lighter view: not every bus is loaded
  choose: (how: Way, which: End, route?: Route) => void;
  warning: (r: Route) => string;                         // a weather warning on this route, as text
}

let codeHow = false;                                     // the steps to copy a Plus Code are open, in place of the other ways to say where
const MINE = "My location", POINT = "Point on the map";
let D: Schedule, H: Host, asked: Asked | null = null, live: Arrivals = { ts: 0, full: false, at: new Map(), on: new Set() };
const BAY = / Jalur \d+$/;
let ready: Promise<void> | null = null, loaded = false, failed = false, entries: Entry[] = [], stops: Entry[] = [], book: Book = {}, areas: { name: string; at: Spot }[] = [];
export const trip: { from: Place | null; to: Place | null; options: Option[]; key: string | null; busy: boolean; note: Words | null; editing: End | null } =
  { from: null, to: null, options: [], key: null, busy: false, note: null, editing: null };
export const initTrip = (data: Schedule, host: Host) => { D = data; H = host; };
export const chosen = () => trip.options.find(o => o.key === trip.key) || null;
const ridesOf = (o: Option) => o.legs.filter((l): l is RideLeg => l.kind === "ride");
// The routes of the chosen way; true: of its first bus, the one you look out for now
export const tripRoutes = () => { const o = chosen(), m = new Map<string, boolean>(); if (o) ridesOf(o).forEach((l, i) => [l.route, ...l.also].forEach(r => m.has(r.id) || m.set(r.id, !i))); return m; };
// The bus you would be waiting for first, once it is known
export const tripBus = () => { const o = chosen(), l = o && ridesOf(o)[0]; return l && l.live && fleet.has(l.bus!) ? l.bus : null; };

// ============================== the files it needs, fetched the first time ==============================
const KIND: Record<string, Words> = { station: ["Station", "Stasiun"], mall: ["Mall or shops", "Mal atau pertokoan"], area: ["Area", "Kawasan"], hospital: ["Hospital or clinic", "Rumah sakit atau klinik"], campus: ["Campus", "Kampus"],
  sight: ["Place to visit", "Tempat wisata"], stadium: ["Sports", "Olahraga"], hotel: ["Hotel", "Hotel"], office: ["Office", "Kantor"], market: ["Market", "Pasar"], school: ["School", "Sekolah"], worship: ["Place of worship", "Tempat ibadah"],
  park: ["Park", "Taman"], home: ["Housing", "Perumahan"], street: ["Street", "Jalan"], address: ["Address", "Alamat"], other: ["Place", "Tempat"], brt: ["BRT station", "Halte BRT"], stop: ["Bus stop", "Halte bus"] };
export function loadTrip() {
  if (!ready) failed = false;
  return ready ||= (async () => {
    const get = async (f: string) => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r; };
    const [plan, walk, places, wx, numbers] = await Promise.all([get("plan.json").then(r => r.json()), get("walk.bin").then(r => r.arrayBuffer()), get("places.json").then(r => r.json()) as Promise<PlacesJson>, get("weather.json").then(r => r.json()).catch(() => ({ places: [] })),
      get("addresses.json").then(r => r.json() as Promise<AddressesJson>).catch(() => null)]);
    book = numbers?.a || {};                            // without the house numbers, the middle of the street still works
    initPlan(D, plan); placeStops(D); readWalk(walk);
    areas = wx.places.map((p: [string, string, number, number]) => ({ name: p[1], at: [p[2], p[3]] }));
    const seen = new Map<string, Entry[]>();
    const bays = new Set(Object.values(D.stops).map(s => s[0]).filter(n => BAY.test(n)).map(n => n.replace(BAY, "")));
    Object.entries(D.stops).forEach(([id, [full, lat, lon]]) => {      // the platforms of one station, the bays of a terminal ("Blok M Jalur 2"), or the stops of one name close together, are one place
      const name = full.replace(BAY, ""), low = plain(name), l = seen.get(low) || seen.set(low, []).get(low)!, brt = /^[GH]/.test(id) || bays.has(name);
      const same = l.find(e => metres(e.at, [lat, lon]) < 300 && (e.kind === "brt") === brt); if (same) { same.ids!.push(id); return; }
      const e = { name, low, kind: brt ? "brt" : "stop", at: [lat, lon] as Spot, rank: brt ? 0 : 9.5, ids: [id] }; l.push(e); entries.push(e);
    });
    stops = [...entries];
    places.n.forEach((name, i) => entries.push({ name, low: plain(name), kind: places.kinds[places.k[i]], at: [places.p[2 * i] / 1e5, places.p[2 * i + 1] / 1e5], rank: places.k[i] + 1 }));
    loaded = true;
  })().catch(e => { ready = null; failed = true; console.error(e); H.changed("options"); });
}

// ============================== finding a place by name ==============================
const areaOf = (p: Spot) => { let best = "", d = 4000; for (const a of areas) { const m = metres(p, a.at); if (m < d) { d = m; best = a.name; } } return best; };
// A shared Google Maps link is short and says nothing itself: the server asks Google where it goes, once per link
const links = new Map<string, string>();
async function follow(link: string) {
  if (!links.has(link)) { const j = await fetch("/api/maplink?u=" + encodeURIComponent(link)).then(r => { if (r.status === 404) return { old: true }; if (!r.ok) throw new Error(String(r.status)); return r.json(); }); if (j.old) throw new Error("old"); links.set(link, j.to || ""); }
  return links.get(link)!;
}
// A link shared from a phone gives only the name and address. The server has a list of names: sure, or places that look like it
interface Named { sure: boolean; found: [string, number, number][] }
const named = new Map<string, Named>(), nameKey = (x: { name?: string; id?: string }) => `q=${encodeURIComponent(x.name!)}&id=${x.id || ""}`;
async function findNamed(key: string) {
  const j = await fetch("/api/place?" + key).then(r => r.ok ? r.json() as Promise<Named> : null).catch(() => null);
  named.set(key, j || { sure: false, found: [] }); if (!j) setTimeout(() => named.delete(key), 5000);      // not now: our own search still has something
}
// A short Plus Code is read as one around Jakarta, so a town we don't know after it means it is somewhere else
const ourTown = (town: string) => /\b(jakarta|bogor|depok|tangerang|bekasi)\b/i.test(town) || town.split(",").some(t => { const p = plain(t); return p.length > 2 && areas.some(a => (" " + plain(a.name) + " ").includes(" " + p + " ")); });
// What to call a point clicked on the map. Kept in English, also in the list of recent places; placeName() says it in the page's language
export const placeName = (name: string) => name === MINE ? tr(MINE, "Lokasi saya") : name === POINT ? tr(POINT, "Titik di peta") : name.startsWith("Near ") ? tr("Near ", "Dekat ") + name.slice(5) : name;
export function nameAt(p: Spot) {
  let near: Entry | null = null, d = 500;
  for (const e of entries) { if (e.kind === "area" || Math.abs(e.at[0] - p[0]) > .005) continue; const m = metres(e.at, p) + (e.kind === "street" ? 60 : 0); if (m < d) { d = m; near = e; } }
  return near ? (d < 60 ? "" : "Near ") + near.name : areaOf(p) || POINT;
}

// What is typed, as places. With a house number: a pin for that address and a road for the middle of its street (owner's pick, "B").
const PIN = '<path d="M10 17.500s5.500-4.800 5.500-9a5.500 5.500 0 0 0-11 0c0 4.200 5.500 9 5.500 9z"/><circle cx="10" cy="8.500" r="1.800"/>', ROAD = '<path d="M6 3 3.500 17M14 3l2.500 14M10 4v2.500M10 9v2.500M10 14v2.500"/>',
  BUS = '<path d="M4.500 13.500v-8a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v8zM4.500 9.500h11M6.500 13.500v2.500m7-2.500V16"/>', AIM = '<path d="m16.500 3.500-5.700 13-2-5.300-5.300-2z"/>', LINE = '<circle cx="5" cy="15" r="2"/><circle cx="15" cy="5" r="2"/><path d="M7 15h5.500a2.500 2.500 0 0 0 0-5h-5a2.500 2.500 0 0 1 0-5H13"/>',
  CLIP = '<path d="M8.500 11.500a3 3 0 0 0 4.300 0l2.700-2.700a3 3 0 0 0-4.300-4.300l-.9.9M11.500 8.500a3 3 0 0 0-4.300 0l-2.700 2.700a3 3 0 0 0 4.300 4.300l.9-.9"/>';
const tile = (d: string, cls = "") => `<i class="ic${cls}">${H.svg(d, 18)}</i>`;
interface Found { name: string; sub: string; at: Spot; icon: string; stops?: string[] }
const rowOf = (e: Entry, icons = false): Found => { const a = areaOf(e.at), street = e.kind === "street"; return { name: e.name, at: e.at, stops: e.ids, sub: (icons && street ? tr("Middle of the street", "Bagian tengah jalan") : tr(...KIND[e.kind])) + (a && plain(a) !== e.low ? " · " + a : ""), icon: street ? tile(ROAD, " g") : tile(e.ids ? BUS : PIN) }; };
// missing: the house number that was typed but that we don't have; close: nothing is called exactly this
function look(text: string): { rows: Found[]; missing: string; close: boolean } {
  const exact = find(entries, text), like = /\d/.test(text) || !exact.length ? loose(entries, areas, text) : [], n = numbered(entries, areas, book, text, like), l = exact.length ? exact : like;
  if (!n || !n.found.length && (exact.length || l[0]?.kind !== "street")) return { rows: l.map(e => rowOf(e)), missing: "", close: !exact.length && !!l.length };
  const at = exact.length ? exact.length : l[0].kind === "street" ? 0 : 1;      // a building named before its street stays first
  const rest = l.slice(at).filter(e => exact.length || !n.found.length || e.kind === "street" && streetKey(e.low) === n.key);      // found: no other streets that only look like it
  return { rows: [...l.slice(0, at), ...n.found, ...rest].slice(0, 8).map(e => rowOf(e, true)), missing: n.found.length ? "" : n.no, close: false };
}
export const placesLike = (text: string) => look(text).rows;
// Stops, by name or the closest first; `rest`: what to say under the name
export const stopsLike = (text: string) => find(stops, text);
export const stopsBy = (p: Spot, n: number) => stops.map(e => ({ e, m: Math.min(...e.ids!.map(s => metres(p, [D.stops[s][1], D.stops[s][2]]))) })).sort((a, b) => a.m - b.m).slice(0, n);
export const placeOf = (e: Entry): Place => ({ name: e.name, at: e.at, ...e.ids && { stops: e.ids } });
export const areaAt = areaOf, busTile = () => tile(BUS), pinIcon = (s: number) => H.svg(PIN, s);
// Routes by their number: "6", "6n", "jak 10", "rute 6". The one that is exactly that comes first
const byShort = (a: Route, b: Route) => a.short.localeCompare(b.short, undefined, { numeric: true });
export const usable = (r: Route) => r.type !== "Bus Wisata" && r.trips.some(t => t.freq.length);      // the planner knows it (plan.ts)
export function routesLike(text: string): Route[] {
  const flat = (x: string) => x.toLowerCase().replace(/[\s.-]/g, ""), q = flat(text.toLowerCase().replace(/^\s*(?:rute|route|bus|koridor|corridor)\s+(?=\S)/, "")); if (!q) return [];
  return D.routes.filter(r => usable(r) && flat(r.short).startsWith(q)).sort((a, b) => Number(flat(b.short) === q) - Number(flat(a.short) === q) || byShort(a, b));
}
// The other way round you wait across the street: the stop on both sides of it
const eitherSide = (p: Place | null): Place | null => { const e = p?.stops && stops.find(x => x.ids!.includes(p.stops![0])); return e ? { ...p!, stops: e.ids } : p; };
const routeOf = (p: Place | null) => p?.route ? D.routes.find(r => r.id === p.route) : undefined;

let recent: Place[] = []; try { recent = JSON.parse(localStorage.getItem("tj.places") || "[]").filter((p: Place) => p?.name && p.at?.length === 2 && (!p.stops || Array.isArray(p.stops))); } catch (e) {}
export function setEnd(which: End, p: Place | null, remember = true) {
  const all = p?.stops && BAY.test(p.name) && stops.find(e => e.ids!.includes(p!.stops![0])); if (all) p = { ...p!, stops: all.ids };      // which bay of a terminal doesn't matter
  trip[which] = p; asked = null; sure = false;
  if (p && remember && p.name !== MINE) { recent = [p, ...recent.filter(x => x.name !== p.name || x.route !== p.route)].slice(0, 5); try { localStorage.setItem("tj.places", JSON.stringify(recent)); } catch (e) {} }
  trip.options = []; trip.key = null; trip.note = null;
  trip.editing = !trip.from ? "from" : !trip.to ? "to" : null;
  H.changed("options"); draw(); compute();
}
onLang(() => { if (shownKey) marks(); });
export function clearTrip() { trip.from = trip.to = null; trip.options = []; trip.key = null; trip.note = null; trip.editing = null; trip.busy = false; asked = null; run++; }
export const wantsPoint = (): End | null => trip.editing || (!trip.from ? "from" : !trip.to ? "to" : null);
function locate(which: End) {
  if (!navigator.geolocation) { trip.note = ["This browser can't tell your location.", "Browser ini tidak bisa mengetahui lokasi kamu."]; H.changed("options"); return; }
  trip.note = ["Finding you…", "Mencari lokasi kamu…"]; H.changed("options");
  navigator.geolocation.getCurrentPosition(g => setEnd(which, { name: MINE, at: [g.coords.latitude, g.coords.longitude] }),
    () => { trip.note = ["Your location isn't available. Allow it in the browser, or type a place.", "Lokasi kamu tidak tersedia. Izinkan di browser, atau ketik tempatnya."]; H.changed("options"); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}

// ============================== working it out, and keeping it up to date ==============================
let run = 0, timer = 0, searchedAt = 0, open = false, sure = false;      // sure: the way that is open was picked by you, or found with every bus known; else a better one may still take its place
const now = () => Date.now() / 1000;
// The lighter view: the server follows only the routes this trip could use, from end to end: all those near the start, and any the search came up with.
// (Only the buses close by isn't enough: a route whose next bus is far away would look as if it could come any minute.)
let follows = new Set<string>();
const addWays = (ways: Option[]) => { const n = follows.size; ways.flatMap(o => ridesOf(o)).forEach(l => [l.route, ...l.also].forEach(r => follows.add(r.id))); return follows.size > n; };
async function arrivals(ids: string[]) {
  try {
    const j: ArrivalsAnswer = await fetch("/api/arrivals?stops=" + ids.map(encodeURIComponent).join(",") + (H.lite() ? "&routes=" + [...follows].map(encodeURIComponent).join(",") : "")).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    live = { ts: j.ts, full: !j.filling, on: new Set(j.routes), at: new Map(Object.entries(j.at).map(([s, l]) => [s, l.map(([bus, t, at, k, newer]) => ({ bus, trip: t, t: at, k, newer }))])) };
  } catch (e) { live = { ts: now(), full: false, at: new Map(), on: new Set() }; }
}
export const tripReady = () => loaded;
export const tripFilling = () => !live.full;
async function compute(quiet = false) {
  const { from, to } = trip, mine = ++run; clearTimeout(timer); if (!from || !to || !open) return;
  if (metres(from.at, to.at) < 40) { trip.options = []; trip.note = ["You are already there.", "Kamu sudah di sana."]; H.changed("options"); return; }
  if (!quiet) { trip.busy = true; H.changed("options"); }
  await loadTrip(); if (mine !== run) return;
  if (!loaded) { trip.busy = false; H.changed("options"); return; }
  await new Promise(r => setTimeout(r));                 // let the page paint "Looking…" first
  const fresh = !asked, q = asked ||= ask(from, to); let more = false;
  if (!startsOf(q).length || !goalsOf(q).length) {
    trip.options = q.a && q.b ? search(q, now(), live) : [];
    if (!trip.options.length) { const p = placeName((!startsOf(q).length ? from : to).name); trip.note = [`No Transjakarta stop within 2 km of ${p}.`, `Tidak ada halte Transjakarta dalam 2 km dari ${p}.`]; }
  } else {
    // Which buses are coming? First for the stops near the start, then also for the places to change that the search came up with.
    const by = startsOf(q).sort((a, b) => a[1] - b[1]).slice(0, 250).map(x => x[0]), near = by.map(stopId);
    if (fresh) follows = routesFrom(by);
    await arrivals(near); if (mine !== run) return;
    let found = search(q, now(), live);
    const mineNow = quiet && sure ? chosen() : null;     // the way you are reading stays, also when a faster one pushed it out
    if (mineNow) addWays([mineNow]);
    for (let i = 0, had = new Set<string>(); i < 3; i++) {      // again while it comes up with routes or places to change whose buses we didn't ask about yet
      addWays(found); const ids = stopsOf(mineNow ? [...found, mineNow] : found); ids.forEach(x => had.add(x));
      await arrivals([...new Set([...had, ...near])]); if (mine !== run) return;
      found = search(q, now(), live); more = addWays(found); if (!more && stopsOf(found).every(x => had.has(x))) break;
    }
    if (mineNow && !found.some(o => o.key === mineNow.key)) { const o = retime(mineNow, now(), live); if (isFinite(o.end)) found = [...found, o].sort((x, y) => Number(x.own === false) - Number(y.own === false) || x.end - y.end); }
    trip.options = found;
    trip.note = found.length ? null : ["No way to go by bus right now. Few routes run at this hour.", "Tidak ada bus ke sana saat ini. Hanya sedikit rute yang beroperasi pada jam ini."];
  }
  const was = trip.key; if (!chosen() || !sure) trip.key = trip.options[0]?.key ?? null;
  const known = live.full && !(more && H.lite()); if (known) sure = true;
  trip.busy = false; searchedAt = known ? now() : now() - 27;      // not every bus found yet: look again soon
  H.changed(quiet && was === trip.key ? "options" : "picked"); if (!quiet || was !== trip.key) draw(); else marks();
  timer = setTimeout(tick, 4000);
}
async function tick() {                                  // new times every few seconds; a whole new search every half minute
  if (!open || !trip.options.length) return;
  if (document.hidden) { timer = setTimeout(tick, 4000); return; }
  if (now() - searchedAt > 30) { compute(true); return; }
  const mine = run, ids = stopsOf(trip.options); if (ids.length) await arrivals(ids);
  if (mine !== run || !open) return;
  const next = trip.options.map(o => retime(o, now(), live)).filter(o => isFinite(o.end)).filter((o, i, all) => o.own !== false || o.key === trip.key || !all[0].own || o.end < all[0].end), before = chosen(), after = next.find(o => o.key === trip.key);
  trip.options = next; H.changed("times");
  if (before && after && ridesOf(before).some((l, i) => l.trip !== ridesOf(after)[i]?.trip)) draw();
  timer = setTimeout(tick, 4000);
}
export function setOpen(v: boolean) {                    // the planner is on screen (also behind a bus opened from it)
  if (v === open) return; open = v; clearTimeout(timer);
  if (v) { if (trip.from && trip.to) compute(!!trip.options.length); } else run++;
}
export function choose(key: string) { sure = true; if (trip.key !== key) { trip.key = key; draw(); } H.changed("picked"); }

// ============================== how times are written ==============================
const hhmm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), clock = (t: number) => hhmm.format(new Date(t * 1000));
const mins = (s: number) => Math.max(1, Math.round(s / 60)), total = (s: number) => { const m = mins(s); return m < 60 ? min(m) : `${Math.floor(m / 60)} ${tr("h", "jam")}${m % 60 ? " " + min(m % 60) : ""}`; };
const far = (m: number) => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${num(m / 1000, 1, 1)} km`;
const LIVE = () => `<span class="lv">Live</span>`, EST = () => `<span class="es">${tr("Estimated", "Perkiraan")}</span>`;
const nameOf = (s: number) => D.stops[stopId(s)]?.[0] || stopId(s);
const walkIcon = (s = 18) => H.svg('<circle cx="11" cy="3.6" r="1.5" fill="currentColor" stroke="none"/><path d="M8.2 17.500l1.600-4.600M12.800 17.500l-.900-3.700-2.200-2.300.800-4.200-2.900 1.500-.600 2.600M10.500 7.300l1.500 2.500 2.500.800"/>', s);

// ============================== the left panel ==============================
export const tripHead = () => `<h1></h1>`;
export const tripBody = () => `<div class="ab">${(["from", "to"] as End[]).map(w => `<label class="f"><i class="pt ${w === "from" ? "a" : "b"}"></i><span><small>${w === "from" ? tr("From", "Dari") : tr("To", "Ke")}</small>
  <span class="in"><i class="fb"></i><input type="search" data-end="${w}" autocomplete="off" spellcheck="false" placeholder="${innerWidth < 400 ? tr("Stop, route or place", "Halte, rute, tempat") : tr("Stop, route, place or address", "Halte, rute, tempat, alamat")}" aria-label="${w === "from" ? tr("From", "Dari") : tr("To", "Ke")}" role="combobox" aria-expanded="false" aria-controls="tripsug"></span></span></label>`).join("")}
  <button class="round swap" type="button" data-act="swap" aria-label="${tr("Swap from and to", "Tukar asal dan tujuan")}" title="${tr("Swap from and to", "Tukar asal dan tujuan")}">${H.svg('<path d="M6.500 4v12M3.500 13l3 3 3-3M13.500 16V4M10.500 7l3-3 3 3"/>', 18)}</button></div><div class="sug" id="tripsug" role="listbox"></div><div class="gm"></div><div class="ways"></div>`;

// What else you can use instead of typing. Shown under the boxes until both are filled in
const others = (w: End) => ([["me", AIM, placeName(MINE), tr("Stays in your browser", "Tetap di browser kamu")], ["map", PIN, tr("Choose on the map", "Pilih di peta"), tr("Tap any spot", "Ketuk titik mana saja")],
  ["stop", BUS, tr("Choose a bus stop", "Pilih halte"), tr("The closest ones first", "Mulai dari yang terdekat")], ["route", LINE, tr("Choose a route", "Pilih rute"), w === "from" ? tr("Then the stop where you get on", "Lalu halte tempat kamu naik") : tr("Then the stop where you get off", "Lalu halte tempat kamu turun")]])
  .map(([k, d, a, b]) => `<button class="row" type="button" data-how="${k}" data-for="${w}">${tile(d)}<span class="main"><b>${a}</b><small>${b}</small></span></button>`).join("");

interface Row { name: string; sub: string; icon?: string; p?: Place; r?: Route }      // a place, or a route whose stop is still to be chosen
export function wireTrip(el: HTMLElement) {
  const inputs = [...el.querySelectorAll<HTMLInputElement>("input[data-end]")], sug = el.querySelector<HTMLElement>(".sug")!, gm = el.querySelector<HTMLElement>(".gm")!; let list: Row[] = [], sel = -1;
  const paint = (i: HTMLInputElement) => {
    const which = i.dataset.end as End, text = i.value.trim(), typed = text && text !== placeName(trip[which]?.name || "");
    const rows: Row[] = [], put = (e: Entry) => { rows.push({ ...rowOf(e), p: placeOf(e) }); };
    let say = "", hint = "", steps = "", missing = "", bad = false, x = typed ? pasted(text) : null; const link = !!x && /[a-z]\.[a-z]/i.test(text);
    if (x?.ask) {                                        // a short link: ask, then look again
      const to = links.get(x.ask);
      if (to != null) x = to ? pasted(to) : {}; else { say = tr("Opening the link…", "Membuka link…"); follow(x.ask).catch(e => { say = e.message === "old" ? tr("Links need the newest version. Close the map's Terminal window, start it again and reload this page.", "Link butuh versi terbaru. Tutup jendela Terminal peta ini, jalankan lagi, lalu muat ulang halaman ini.") : tr("The link couldn't be opened. Check your internet, then paste it again.", "Link tidak bisa dibuka. Cek internet kamu, lalu tempel lagi."); bad = true; }).then(() => { if (field !== i || i.value.trim() !== text) return; if (bad) { H.put(sug, `<div class="empty">${say}</div>`); } else paint(i); }); }
    }
    const key = x?.name && !x.at ? nameKey(x) : "", known = named.get(key);
    if (!say && key && loaded && !known) { say = tr("Looking for the place…", "Mencari tempatnya…"); findNamed(key).then(() => { if (field === i && i.value.trim() === text) paint(i); }); }
    if (say || typed && !loaded) {}
    else if (x) {
      if (x.town && !ourTown(x.town)) say = tr("This Plus Code is for a town outside Greater Jakarta.", "Plus Code ini untuk kota di luar Jabodetabek.");
      else if (x.at) { const a = areaOf(x.at), name = x.name || nameAt(x.at); rows.push({ name, sub: (x.plus ? tr("From your Plus Code", "Dari Plus Code kamu") : link ? tr("From your link", "Dari link kamu") : tr("From your coordinates", "Dari koordinat kamu")) + (a && a !== name ? " · " + a : ""), p: { name, at: x.at }, icon: tile(PIN) }); }
      else if (known?.sure) { const [, lat, lon] = known.found[0], at: Spot = [lat, lon], a = areaOf(at), name = x.name!.split(",")[0].trim(); rows.push({ name, sub: tr("Found by the name in your link", "Ditemukan dari nama di link kamu") + (a && a !== name ? " · " + a : ""), p: { name, at }, icon: tile(PIN) }); }
      else if (x.name) {
        const l = look(x.name).rows, exact = l.filter(r => plain(r.name) === plain(x!.name!.split(",")[0]));
        for (const r of [...exact, ...(known?.found || []).map(([name, lat, lon]) => rowOf({ name, low: plain(name), kind: "other", at: [lat, lon], rank: 0 })), ...l])
          if (rows.length < 6 && !rows.some(o => plain(o.name) === plain(r.name) && metres(o.p!.at, r.at) < 300)) rows.push({ ...r, p: { name: r.name, at: r.at, ...r.stops && { stops: r.stops } } });
        if (rows.length) hint = tr("This link only has a name. Which one is it?", "Link ini hanya berisi nama. Yang mana tempatnya?");
      }
      if (!rows.length && !say) say = tr("This link doesn't say where the place is.", "Link ini tidak menyebutkan letak tempatnya.");
      if (link && !x.at) steps = codeSteps(known?.sure ? tr("Not the right spot? Use its Plus Code", "Titiknya kurang pas? Pakai Plus Code") : rows.length ? tr("Not in the list? Use its Plus Code", "Tidak ada di daftar? Pakai Plus Code") : tr("Use its Plus Code", "Pakai Plus Code"));
    } else if (typed) {
      const l = look(text), rs = routesLike(text).slice(0, 8), some = l.rows.filter(r => r.stops).length, more = stopsLike(text).filter(e => !l.rows.some(r => r.name === e.name && r.at === e.at)).slice(0, Math.max(0, 3 - some));      // a few stops always, however many places are called that
      if (l.rows.length || more.length) rs.splice(4);
      rs.forEach(r => rows.push({ name: r.long.replace(/ - /g, " – "), sub: tr("Route · pick a stop on it", "Rute · pilih haltenya"), icon: H.badge(r), r }));
      if (!rs.length || !l.close) [...l.rows.slice(0, 8 - more.length), ...more.map(e => rowOf(e))].sort((a, b) => Number(!!b.stops) - Number(!!a.stops)).forEach(r => rows.push({ ...r, p: { name: r.name, at: r.at, ...r.stops && { stops: r.stops } } })); missing = l.missing;
      if (l.close && !rs.length) hint = tr("No exact match. The closest:", "Tidak ada yang persis. Yang paling mirip:");
    } else recent.filter(p => p.name !== trip[which === "from" ? "to" : "from"]?.name).forEach(p => { const r = routeOf(p); rows.push({ name: p.name, sub: tr("Recent", "Terakhir dipakai"), p, icon: r ? H.badge(r) : tile(p.stops ? BUS : PIN, " g") }); });
    list = rows; sel = typed && rows.length ? 0 : -1;
    H.put(sug, (typed ? "" : others(which)) + (hint ? `<div class="hint">${hint}</div>` : "") +
      rows.map((r, k) => `<button class="row" type="button" role="option" data-k="${k}">${r.icon || ""}<span class="main"><b>${H.esc(placeName(r.name))}</b><small>${H.esc(r.sub)}</small></span></button>`).join("") +
      (missing ? `<button class="row" type="button" data-paste="1">${tile(CLIP)}<span class="main link"><b>${tr(`Need number ${H.esc(missing)} exactly?`, `Perlu nomor ${H.esc(missing)} persis?`)}</b><small>${tr("Paste its Google Maps link or Plus Code here", "Tempel link Google Maps atau Plus Code-nya di sini")}</small></span></button>` : "") +
      (!typed && rows.length ? `<button class="row clear" type="button" data-clear="1">${tr("Clear recent places", "Hapus tempat terakhir")}</button>` : "") +
      (typed && !rows.length ? !say && !loaded && !failed ? greyRows(3, tr("Loading the places…", "Memuat daftar tempat…"), 34) : `<div class="empty">${say || (!loaded ? tr("The list of places could not be loaded.", "Daftar tempat gagal dimuat.") : text.length < 2 ? tr("Keep typing.", "Lanjutkan mengetik.") : tr(`Nothing called “${H.esc(text)}”. Try another name, click it on the map, or paste its Google Maps link, Plus Code or coordinates here.`, `Tidak ada yang bernama “${H.esc(text)}”. Coba nama lain, klik di peta, atau tempel link Google Maps, Plus Code, atau koordinatnya di sini.`))}</div>` : ""));
    H.put(gm, typed ? steps : codeNote()); mark();
    if (typed && !loaded && !failed) loadTrip().then(() => document.activeElement === i && paint(i));
  };
  const mark = () => sug.querySelectorAll<HTMLElement>("[data-k]").forEach((b, k) => { b.classList.toggle("on", k === sel); b.setAttribute("aria-selected", String(k === sel)); });
  const shut = () => { el.classList.remove("typing"); inputs.forEach(i => { const p = trip[i.dataset.end as End], r = routeOf(p); i.value = placeName(p?.name || ""); i.setAttribute("aria-expanded", "false"); H.put(i.previousElementSibling, r ? H.badge(r) : ""); }); H.put(sug, ""); H.put(gm, ""); };
  let field: HTMLInputElement | null = null;
  const take = (row: Row) => { const which = field!.dataset.end as End, i = field!; field = null; i.blur(); if (row.r) { shut(); H.choose("on", which, row.r); return; } setEnd(which, row.p!); shut(); const next = !trip.to ? inputs[1] : !trip.from ? inputs[0] : null; next?.focus({ preventScroll: true }); };
  inputs.forEach(i => {
    i.onpointerdown = () => { loadTrip(); };              // about 4 MB, so only once a place is going to be looked for
    i.onfocus = () => { field = i; codeHow = false; trip.editing = i.dataset.end as End; el.classList.add("typing"); i.setAttribute("aria-expanded", "true"); i.select(); paint(i); };
    i.oninput = () => { paint(i); if (!i.value && trip[i.dataset.end as End]) { setEnd(i.dataset.end as End, null); trip.editing = i.dataset.end as End; } };
    i.onblur = () => setTimeout(() => { if (inputs.includes(document.activeElement as HTMLInputElement) || sug.contains(document.activeElement)) return; field = null; shut(); setTimeout(() => { if (!field && trip.from && trip.to) trip.editing = null; }, 900); }, 150);      // a slow click on the map still counts for this box
    i.onkeydown = e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (list.length) { sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length; mark(); sug.querySelector(".on")?.scrollIntoView({ block: "nearest" }); } }
      else if (e.key === "Enter" && list[sel]) { e.preventDefault(); take(list[sel]); }
      else if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); i.blur(); }
    };
  });
  sug.onpointerdown = gm.onpointerdown = e => e.preventDefault();           // keep the cursor in the box until the click is done
  sug.onclick = e => { const b = (e.target as Element).closest<HTMLElement>("button"); if (!b) return; if (b.dataset.paste) { field?.focus(); field?.select(); b.querySelector("small")!.textContent = tr("Copy it in Google Maps, then paste it over your text", "Salin di Google Maps, lalu tempel menimpa teks kamu"); } else if (b.dataset.clear) { recent = []; try { localStorage.removeItem("tj.places"); } catch (err) {} if (field) paint(field); } else if (!b.dataset.how) take(list[+b.dataset.k!]); };
  el.addEventListener("click", e => {
    const t = e.target as Element, w = t.closest<HTMLElement>("[data-way]");
    if (w) choose(w.dataset.way!);
    const how = t.closest<HTMLElement>("[data-how]")?.dataset; if (how) { const w = how.for as End; field?.blur(); field = null; shut(); how.how === "me" ? locate(w) : H.choose(how.how as Way, w); }
    const code = t.closest<HTMLElement>("[data-codehow]"); if (code) { codeHow = !!code.dataset.codehow; field?.blur(); field = null; shut(); paintTrip(el); el.querySelector<HTMLElement>(".ways [data-codehow]")?.focus({ preventScroll: true });
      const box = el.querySelector(".ways")!.closest(".scroll"), card = el.querySelector(".pcode.wide"); if (box) box.scrollTop = card ? box.scrollTop + card.getBoundingClientRect().top - box.getBoundingClientRect().top - 12 : 0; }
    if (t.closest('[data-act="swap"]')) { const { from, to } = trip; trip.from = eitherSide(to); trip.to = eitherSide(from); asked = null; trip.options = []; trip.key = null; trip.note = null; trip.editing = !trip.from ? "from" : !trip.to ? "to" : null; shut(); H.changed("options"); draw(); compute(); }
  });
  return () => { if (!field) shut(); };                  // the names in the boxes follow what was picked on the map
}

function bar(o: Option, scale: number) {                 // longer = more minutes: gray walking, striped waiting, the route's colour for its bus
  const part = (i: number, cls: string, s: number, txt: string, css = "") => s < 20 ? "" : `<i class="${cls}" data-step="${i}${cls}" style="width:${(s / scale * 100).toFixed(2)}%;${css}">${txt}</i>`;
  return `<span class="tbar">` + o.legs.map((l, i) => l.kind === "walk" ? part(i, "w", l.secs, l.secs / scale > .1 ? walkIcon(16) + mins(l.secs) : "")
    : part(i, "q", l.start - l.ready, "") + part(i, "r", l.end - l.start, (l.end - l.start) / scale > .02 * l.route.short.length + .03 ? H.esc(l.route.short) : "", `background:${l.route.color};color:${l.route.text}`)).join("") + "</span>";
}
const firstWait = (o: Option) => { const l = ridesOf(o)[0]; if (!l) return `<small class="nwt">${tr(`${far(o.m)} on foot`, `jalan kaki ${far(o.m)}`)}</small>`; const m = Math.round((l.start - now()) / 60);
  return `<small class="nwt">${H.esc(l.route.short)} ${l.live ? `${m < 1 ? tr("arrives <b>now</b>", "tiba <b>sekarang</b>") : tr(`arrives in ${m > 12 ? "about " : ""}<b>${m} min</b>`, `tiba ${m > 12 ? "sekitar " : ""}<b>${m} mnt</b> lagi`)} ${LIVE()}` : `${tr(`in about ${Math.max(1, m)} min`, `sekitar ${Math.max(1, m)} mnt lagi`)} ${EST()}`}</small>`; };
// Of a way that leaves the stop you chose: the walk it takes
const footLine = (o: Option) => { const a = o.legs[0], z = o.legs.at(-1)!, line = (x: string) => `<small class="nwt">${x}</small>`;
  return o.key === "walk" ? "" : a.kind === "walk" ? line(tr(`Walk <b>${min(mins(a.secs))}</b> to ${H.esc(nameOf(a.to))}`, `Jalan kaki <b>${min(mins(a.secs))}</b> ke ${H.esc(nameOf(a.to))}`)) : z.kind === "walk" ? line(tr(`Walk <b>${min(mins(z.secs))}</b> from ${H.esc(nameOf(z.from))}`, `Jalan kaki <b>${min(mins(z.secs))}</b> dari ${H.esc(nameOf(z.from))}`)) : ""; };
const atBrt = (s: number) => /^[GH]/.test(stopId(s));
const fareOf = (o: Option) => fareFor(ridesOf(o).map((l, i, all) => ({ route: l.route, also: l.also, start: l.start, end: l.end, brt: [l.from, l.to].every(atBrt), inside: i > 0 && atBrt(l.from) && atBrt(all[i - 1].to) && stationOf(l.from) === stationOf(all[i - 1].to) })), ownFare);
const fareTotal = (o: Option) => { const f = fareOf(o); return f ? `<b class="fare">${f.total}</b>` : ""; };
export function paintTrip(el: HTMLElement) {
  const os = trip.options, both = trip.from && trip.to, want = wantsPoint() || "from", ways = os.filter(o => o.key !== "walk").length;
  H.put(el.querySelector("h1"), `<b>${tr("Plan a trip", "Rencanakan perjalanan")}.</b> ${!both ? tr("Where to?", "Mau ke mana?") : failed ? tr("It didn't load.", "Gagal dimuat.") : trip.busy ? tr("Looking…", "Mencari…") : os.length ? many(os.length, "way to go.", "ways to go.", "pilihan.") : tr("No way found.", "Tidak ketemu.")}`);
  const opt = (o: Option) => `<button class="opt${o.key === trip.key ? " on" : ""}" type="button" data-way="${H.esc(o.key)}" aria-pressed="${o.key === trip.key}"><span class="t"><b>${total(o.end - o.start)}</b><small>${clock(o.start)} – ${clock(o.end)}</small></span>${bar(o, scale)}<span class="nf">${o.own === false && footLine(o) || firstWait(o)}${fareTotal(o)}</span></button>`;
  const own = os.filter(o => o.own), other = os.filter(o => !o.own), some = os.some(o => o.own != null), foot = other.every(o => o.walk > 0), name = [routeOf(trip.from), routeOf(trip.to)].find(Boolean)?.short;      // some: you chose a stop, so the ways that keep to it stand apart
  const stay = trip.from?.stops && trip.to?.stops ? tr("Between these stops", "Antara dua halte ini") : trip.from?.stops ? tr("From this stop", "Dari halte ini") : tr("To this stop", "Ke halte ini");
  const groups: [string, Option[]][] = !some ? [[tr("Leaving now", "Berangkat sekarang"), os]] : [[stay, own], [!own.length ? tr("Other ways", "Pilihan lain") : foot ? tr("Faster, with a walk", "Lebih cepat, dengan jalan kaki") : tr("Faster ways", "Pilihan lebih cepat"), other]];
  const none = some && !own.length ? `<div class="group empty">${name ? tr(`${H.esc(name)} doesn't take you there from this stop right now.`, `${H.esc(name)} tidak bisa mengantar kamu ke sana dari halte ini saat ini.`) : tr("No bus takes you there from exactly this stop right now.", "Tidak ada bus ke sana dari halte ini saat ini.")}</div>` : "";
  const scale = Math.max(...os.map(o => o.end - o.start), 1), held = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>("[data-way]")?.dataset.way;
  H.put(el.querySelector(".ways"), failed ? `<div class="group empty">${tr("The trip planner's files could not be loaded. Reload the page to try again.", "Berkas perencana perjalanan gagal dimuat. Muat ulang halaman untuk mencoba lagi.")}</div>` : (trip.note ? `<div class="group empty">${H.esc(tr(...trip.note))}</div>` : "") + (os.length
    ? `${none}${groups.filter(g => g[1].length).map(([h, l]) => `<h2>${h}</h2><div class="group">${l.map(opt).join("")}</div>`).join("")}
      <div class="key"><span><i class="w"></i>${tr("Walk", "Jalan kaki")}</span>${ways ? `<span><i class="q"></i>${tr("Wait", "Tunggu")}</span><span><i class="r"></i>${tr("Bus, in its route's colour", "Bus, sesuai warna rutenya")}</span>` : ""}</div>
      <p class="note">${tripFilling() && ways ? tr("Still finding buses, so more waits may turn live soon.", "Masih mencari bus, jadi waktu tunggu lain mungkin segera berubah menjadi live.") + "<br>" : ""}${tr("Live waits come from buses on the road. Estimated ones come from the timetable, and so can be off by some minutes.", "Waktu tunggu live berasal dari bus yang sedang jalan. Yang perkiraan berasal dari jadwal, jadi bisa meleset beberapa menit.")}</p>`
    : both && trip.busy ? `<h2>${tr("Leaving now", "Berangkat sekarang")}</h2>${greyWays(tr("Looking…", "Mencari…"))}` : !both ? codeHow ? codeSteps(tr("Copy a Plus Code on your phone", "Salin Plus Code di ponsel"), true) : `<h2>${want === "from" ? tr("Where do you start?", "Berangkat dari mana?") : tr("Where are you going?", "Mau pergi ke mana?")}</h2><div class="sug">${others(want)}</div>${codeNote()}<p class="note">${tr("Your trip is worked out on your own device.", "Perjalanan kamu dihitung di perangkat kamu sendiri.")}</p>` : ""));
  light();
  if (held && !document.activeElement?.closest("[data-way]")) [...el.querySelectorAll<HTMLElement>("[data-way]")].find(b => b.dataset.way === held)?.focus({ preventScroll: true });      // the keyboard stays where it was
}

// ============================== the bar and the steps point at each other ==============================
// The mouse on a piece of the chosen way's bar lights up its step, and the other way round: everything else fades. data-step: leg number + w(alk), q (wait) or r(ide)
let lit: string | null = null;
function light() {
  const bar = document.querySelector(".opt.on .tbar"), list = document.querySelector("#steps .steps"), all = [bar, list].map(x => x ? [...x.querySelectorAll<HTMLElement>("[data-step]")] : []);
  const on = lit != null && all.every(l => l.some(e => e.dataset.step === lit));
  [bar, list].forEach((x, k) => { x?.classList.toggle("lit", on); all[k].forEach(e => e.classList.toggle("hot", on && e.dataset.step === lit)); });
  return on ? all[1].filter(e => e.dataset.step === lit) : [];
}
function pointAtStep(e: PointerEvent) {
  let to: string | null = null; const t = e.type === "pointermove" && e.pointerType === "mouse" ? e.target as Element : null, bar = t?.closest?.(".opt.on .tbar");
  if (bar) {                                             // the nearest piece: some are only a few pixels wide
    let d = 12; for (const i of bar.querySelectorAll<HTMLElement>("[data-step]")) { const b = i.getBoundingClientRect(), x = Math.max(b.left - e.clientX, e.clientX - b.right, 0); if (x < d) { d = x; to = i.dataset.step!; } }
  } else to = t?.closest?.<HTMLElement>("#steps .steps > [data-step]")?.dataset.step || null;
  if (to === lit) return;
  lit = to; const rows = light(), box = rows[0]?.closest(".scroll"); if (!bar || !box) return;
  const v = box.getBoundingClientRect(), a = rows[0].getBoundingClientRect(), z = rows.at(-1)!.getBoundingClientRect();      // bring the step into view
  if (a.top < v.top + 24) box.scrollBy({ top: a.top - v.top - 40, behavior: "smooth" }); else if (z.bottom > v.bottom - 24) box.scrollBy({ top: z.bottom - v.bottom + 40, behavior: "smooth" });
}
document.addEventListener("pointermove", pointAtStep, { passive: true }); document.documentElement.addEventListener("pointerleave", pointAtStep);

// ============================== the steps ==============================
const row = (step: string, cls: string, time: string, node: string, body: string, c = "") => `<li class="${cls}"${step ? ` data-step="${step}"` : ""}${c ? ` style="--c:${c}"` : ""}><time>${time}</time><i class="n ${node}"></i><div>${body}</div></li>`;
export const stepsHead = (o: Option) => `<b>${total(o.end - o.start)}.</b> ${tr("Arrive at", "Tiba pukul")} ${clock(o.end)}.`;
// What each bus costs, then the total
function fareCard(o: Option) {
  const f = fareOf(o), rides = ridesOf(o); if (!f) return "";
  const free = f.total === tr("Free", "Gratis") || rides.some(l => [l.route, ...l.also].some(paidApart)) ? "" : tr(" Free with a free-travel card (KLG).", " Gratis dengan Kartu Layanan Gratis (KLG).");
  return `<section class="group fares"><h3>${tr("Fare", "Tarif")}</h3>${rides.map((l, i) => `<p>${H.badge(l.route)}<span>${l.also.length ? `${tr("or", "atau")} ${l.also.slice(0, 5).map(r => H.esc(r.short)).join(", ")}` : `${tr("to", "ke")} ${H.esc(l.trip.head)}`}</span><b>${f.rides[i]}</b></p>`).join("")}${rides.length > 1 ? `<p class="sum"><span>Total</span><b>${f.total}</b></p>` : ""}<small>${f.notes.join(" ")}${free}<br>${tr("Always tap out too. If you forget, your card is locked until it's reset.", "Jangan lupa tap out. Kalau lupa, kartu kamu terkunci sampai di-reset.")}</small></section>`;
}
export function stepsHtml(o: Option): string {
  const L = o.legs, out: string[] = [], rides = ridesOf(o);
  L.forEach((l, i) => {
    const prev = L[i - 1], next = L[i + 1];
    if (l.kind === "walk") {
      if (l.from < 0) out.push(row(i + "w", "w", clock(l.start), "a", `<b>${H.esc(placeName(trip.from!.name))}</b>`));
      const inside = l.from >= 0 && l.to >= 0 && stationOf(l.from) === stationOf(l.to);
      const at = out.pop()!.slice(0, -"</div></li>".length);      // in the row of the place it starts from, so its dotted line is one piece with even dots
      out.push(at + `<p class="wk">${walkIcon()}${inside ? tr("Change platform", "Pindah peron") : tr("Walk", "Jalan kaki")} ${min(mins(l.secs))} ${inside ? "" : `<small>${far(l.m)}</small>`}</p></div></li>`);
      if (l.to < 0) out.push(row("", "", clock(l.end), "b", `<b>${H.esc(placeName(trip.to!.name))}</b>`));
      return;
    }
    const w = l.start - l.ready, c = l.route.color, same = prev?.kind === "ride";
    if (!same) out.push(row(i + "q", "wt", clock(l.ready), "s", `<b>${H.esc(nameOf(l.from))}</b>`));
    const bus = l.bus && fleet.get(l.bus);
    out.push(row(i + "q", "wt gap", "", "", `<div class="wait"><b>${tr("Wait", "Tunggu")} ${l.live ? "" : tr("about ", "sekitar ")}${min(w < 45 ? tr("under 1", "kurang dari 1") : Math.round(w / 60))}</b> ${l.live ? LIVE() : EST()}<small>${l.live ? (bus ? `<button type="button" class="see" data-bus="${H.esc(l.bus)}">Bus ${H.esc(l.bus)}</button> ${tr("is on its way", "sedang menuju ke sini")}` : `Bus ${H.esc(l.bus)} ${tr("is on its way", "sedang menuju ke sini")}`)
      : `${tr("From the timetable: every", "Dari jadwal: setiap")} ${min(Math.max(1, Math.round(l.every / 60)))}`}</small></div>`));
    out.push(row(i + "r", "rd", clock(l.start), "s", `<p><button type="button" class="see" data-route="${H.esc(l.route.id)}" title="${tr("See this route", "Lihat rute ini")}">${H.badge(l.route)}</button><span>${tr("to", "ke")} ${H.esc(l.trip.head)}</span></p>${l.also.length ? `<small>${tr("or", "atau")} ${l.also.slice(0, 5).map(r => H.esc(r.short)).join(", ")}, ${tr("whichever comes first", "mana yang datang duluan")}</small>` : ""}`, c));
    const st = rideStops(l), k = st.length - 1;
    out.push(row(i + "r", "rd gap", "", "", `<details data-leg="${i}"><summary>${total(l.end - l.start)} · ${many(k, "stop", "stops", "halte")} ${H.icon.chev}</summary><ol>${st.slice(1, -1).map(s => `<li>${H.esc(D.stops[s]?.[0] || s)}</li>`).join("")}</ol></details>`, c));
    out.push(row(next ? i + 1 + (next.kind === "walk" ? "w" : "q") : "", next?.kind === "walk" ? "w" : "wt", clock(l.end), "s", `<b>${H.esc(nameOf(l.to))}</b><small>${tr("Get off here", "Turun di sini")}${next?.kind === "ride" ? tr(" and wait for the next bus", ", lalu tunggu bus berikutnya") : ""}</small>`));
  });
  const warn = [...new Set(rides.map(l => H.warning(l.route)).filter(Boolean))];
  return warn.map(x => `<div class="warn">${x}</div>`).join("") + `<div class="tot"><span><b>${o.walk ? mins(o.walk) : 0}</b>${tr("min walk", "mnt jalan kaki")}</span>${rides.length ? `<span><b>${Math.round(o.wait / 60)}</b>${tr("min wait", "mnt menunggu")}</span><span><b>${mins(o.ride)}</b>${tr("min on the bus", "mnt di bus")}</span>` : `<span><b>${far(o.m)}</b>${tr("on foot", "jalan kaki")}</span>`}</div>${fareCard(o)}<div class="group box"><ol class="steps">${out.join("")}</ol></div>`;
}
let memo = "";
export function paintSteps(el: Element) {                // keeps an opened list of stops open while the times change
  const o = chosen(); if (!o) return; const html = stepsHtml(o); if (html === memo && el.childElementCount) return;
  const openLegs = [...el.querySelectorAll<HTMLElement>("details[open]")].map(d => d.dataset.leg); memo = html;
  el.innerHTML = html; openLegs.forEach(i => el.querySelector(`details[data-leg="${i}"]`)?.setAttribute("open", "")); light();
}

// ============================== on the map ==============================
let points: Pt[] = [];
const around = (ps: Pt[]) => ps.reduce<Box>((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [180, 90, -180, -90]);
export function tripBox(): Box | null {                  // the whole trip, and your bus too unless that means zooming out a lot
  if (!points.length) return null;
  const b = around(points), id = tripBus(), e = id && fleet.get(id); if (!e) return b;
  const w = around([...points, [e.b.lon, e.b.lat]]), size = (x: Box) => Math.max(x[2] - x[0], x[3] - x[1]); return size(w) < size(b) * 2 + .01 ? w : b;
}
const lonLat = (p: Spot): Pt => [p[1], p[0]];
function rideLine(l: RideLeg): Pt[] {
  const g = geo(l.trip), s0 = g.stop[l.i], s1 = g.stop[l.j]; if (g.n < 2 || !(s1 > s0)) return rideStops(l).filter(s => D.stops[s]).map(s => [D.stops[s][2], D.stops[s][1]]);
  const out = (p: Pt): Pt => { const q = new maplibregl.MercatorCoordinate(p[0] + ORIGIN[0], p[1] + ORIGIN[1]).toLngLat(); return [q.lng, q.lat]; }, res = [out(pointAt(g, s0))];
  for (let i = 0; i < g.n; i++) if (g.s[i] > s0 && g.s[i] < s1) res.push(out([g.mx[i], g.my[i]]));
  res.push(out(pointAt(g, s1))); return res;
}
let shownKey = "";
export function draw(on = open) {
  const o = on ? chosen() : null, walks: Pt[][] = [], rides: { line: Pt[]; cl: string; cd: string }[] = [], dots: Pt[] = [], ends: { p: Pt; b: boolean }[] = [];
  if (on && trip.from) ends.push({ p: lonLat(trip.from.at), b: false }); if (on && trip.to) ends.push({ p: lonLat(trip.to.at), b: true });
  if (o && asked) o.legs.forEach(l => {
    if (l.kind === "walk") walks.push(walkLine(asked!, l as WalkLeg).map(lonLat));
    else { rides.push({ line: rideLine(l), cl: mapColour(l.route.color, false), cd: mapColour(l.route.color, true) }); rideStops(l).forEach(s => { const q = D.stops[s]; if (q) dots.push([q[2], q[1]]); }); }
  });
  points = [...ends.map(e => e.p), ...walks.flat(), ...rides.flatMap(r => r.line)];
  showTrip({ walks, rides, dots, ends }); shownKey = on ? "on" : ""; marks();
}
// The names: A, B, and where you get on and off. Each goes to the side of its point where it covers nothing else.
const box = document.getElementById("tripmarks")!, busTag = document.getElementById("tripbus")!;
let tags: { p: Pt; el: HTMLElement; gapPx: number }[] = [];
function marks() {
  const want: { p: Pt; name: string; cls: string }[] = [];
  if (shownKey) {
    if (trip.from) want.push({ p: lonLat(trip.from.at), name: trip.from.name, cls: "end" }); if (trip.to) want.push({ p: lonLat(trip.to.at), name: trip.to.name, cls: "end" });
    const o = chosen(), had = new Set([trip.from, trip.to].filter(p => p?.stops).map(p => p!.name));
    if (o) ridesOf(o).forEach(l => [l.from, l.to].forEach(s => { const q = D.stops[stopId(s)], n = q?.[0]; if (n && !had.has(n)) { had.add(n); want.push({ p: [q[2], q[1]], name: n, cls: "" }); } }));
  }
  H.put(box, want.map(w => `<span class="${w.cls}">${H.esc(placeName(w.name))}</span>`).join(""));
  tags = want.map((w, i) => ({ p: w.p, el: box.children[i] as HTMLElement, gapPx: w.cls ? 15 : 12 })); place();
}
let sides: number[] = [];
function place(settle = true) {
  if (!tags.length) return;
  const at = tags.map(t => map.project(t.p)), taken: number[][] = at.map(p => [p.x - 8, p.y - 8, p.x + 8, p.y + 8]);
  tags.forEach((t, i) => {
    const w = t.el.offsetWidth, h = t.el.offsetHeight, { x, y } = at[i], g = t.gapPx, spots = [[x + g, y - h / 2], [x - g - w, y - h / 2], [x - w / 2, y + g], [x - w / 2, y - g - h]];
    if (settle) {
      const cost = (q: number[]) => { const r = [q[0] - 3, q[1] - 3, q[0] + w + 3, q[1] + h + 3]; let c = 0; taken.forEach((b, k) => { if (k !== i && r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1]) c += k < at.length ? 1 : 3; });
        return c + (r[0] < inset.left || r[2] > innerWidth - inset.right ? 4 : 0) + (r[0] < inset.left + 4 || r[2] > innerWidth - inset.right - 64 ? 2 : 0) + (r[1] < 4 || r[3] > innerHeight - inset.bottom - 4 ? 2 : 0); };
      let best = 0, low = Infinity; spots.forEach((q, k) => { const c = cost(q) + k * .1; if (c < low) { low = c; best = k; } }); sides[i] = best;
      t.el.classList.toggle("off", low >= 2 && !t.el.classList.contains("end"));      // no free side: a name less is better than one under another or under a button
      if (low < 2 || t.el.classList.contains("end")) { const q = spots[best]; taken.push([q[0], q[1], q[0] + w, q[1] + h]); }
    }
    const q = spots[sides[i]] || spots[0]; t.el.style.transform = `translate3d(${Math.round(q[0])}px,${Math.round(q[1])}px,0)`;
  });
}
map.on("move", () => place(false)); map.on("moveend", () => place());
addEventListener("resize", () => place());
// Your bus carries its route and minutes. Called every frame, as the bus glides.
export function tagBus(show: boolean) {
  const id = show ? tripBus() : null, e = id ? fleet.get(id) : null; busTag.hidden = !e || !isLive(e.b); if (busTag.hidden) return;
  const l = ridesOf(chosen()!)[0], m = Math.round((l.start - now()) / 60), [bx, y] = screenOf(e!, viewNow(), performance.now()), edge = innerWidth - inset.right, x = bx < edge ? Math.min(bx, edge - 108) : bx;      // beside the map buttons, not under them
  H.put(busTag, `<b>${H.esc(l.route.short)}</b> · ${m < 1 ? tr("now", "sekarang") : min(m)}`); busTag.dataset.bus = id!;
  busTag.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-34px)`;
}
