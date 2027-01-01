// Keliling Jakarta: what is selected, and the panels around the map. Uses map.ts, buses.ts and viewer.ts.
import { map, dark, tilted, inset, pose, turn, setChase, endChase, settle, setTilt, calm, ease, hex2rgb, mapColour, setTheme, boundStops, buildLines, boundsOf, join, showLines, setCams, showCams, showTrip, peek, fadeStops, cameraFor, fit, setInset } from "./map.js";
import { LIVE_AGE, BEHIND, minutesBehind, behindAt, delayMap, watchBus, fleet, busLayer, headingAt, posAt, ageOf, isLive, lngLatOf, ingest, toRoads, styleBuses, uploadBuses, redrawBuses, setServerTime, busAt, viewNow, screenOf, busLook, setLook } from "./buses.js";
import { FRONT_MODELS, MODELS, frontsOf, vehicleName, vehicleOf } from "./vehicles.js";
import { langSwitch, many, min, num, onLang, sec, setLang, tr } from "./lang.js";
import { ORIGIN, initRoads } from "./road.js";
import { viewer } from "./viewer.js";
import { GEAR, stopKind, glyph, camGlyph } from "./icons.js";
import { initCams, spotAt, camsAhead, secondsTo, secondsAtMost, far, soon, player, warm, stillOf } from "./cctv.js";
import { initLine, showLine, updateLine, redrawLine, lineInfo, onLineClick, setFull, clock, forgetNames } from "./line.js";
import { initWeather, routeWarning, bolted, showChips, placeWx } from "./weather.js";
import { clearTrip, initTrip, trip, chosen, tripBus, tripRoutes, tripHead, tripBody, wireTrip, paintTrip, paintSteps, stepsHead, tripBox, draw as drawTrip, setOpen as setTripOpen, setEnd, wantsPoint, tagBus, loadTrip, tripReady, nameAt, placeName, placesLike, placeOf, areaAt, routesLike, stopsBy, stopsLike, usable, busTile } from "./trip.js";
import { initSpot, openSpot, closeSpot, dropPin, hoverPin, picking, cardRoom, ringStops } from "./spot.js";
import { askArrivals, boardOf, directionsOf, findStops, haltOf, initStops } from "./stop.js";
import { away, cards, onFoot, drawNear, lightPin, inTime, lookAround, nowhere, pathThere } from "./near.js";
import { startGuide, guiding } from "./guide.js";
import { initLabels, showTour } from "./labels.js";
import { LINE, arrive, greyCards, greyRows, mapReady } from "./loading.js";
import { sheet, setStage, stageNow, onStage, covers, paintSheet } from "./sheet.js";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const svg = (d, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
const ICON = {
    back: svg('<path d="M12.500 4 6.500 10l6 6"/>', 22), chev: svg('<path d="m7.500 4.500 5.500 5.500-5.500 5.500"/>', 14), search: svg('<circle cx="8.500" cy="8.500" r="5.500"/><path d="m13 13 4 4"/>', 18),
    side: svg('<rect x="2.500" y="3.500" width="15" height="13" rx="3"/><path d="M8 3.500v13"/>', 18), close: svg('<path d="m5.500 5.500 9 9m0-9-9 9"/>', 16),
    plus: svg('<path d="M10 4v12M4 10h12"/>'), minus: svg('<path d="M4 10h12"/>'), home: svg('<path d="M3 7V4.500A1.500 1.500 0 0 1 4.500 3H7m6 0h2.500A1.500 1.500 0 0 1 17 4.500V7m0 6v2.500a1.500 1.500 0 0 1-1.500 1.500H13m-6 0H4.500A1.500 1.500 0 0 1 3 15.500V13"/>'),
    route: svg('<circle cx="5" cy="15" r="2"/><circle cx="15" cy="5" r="2"/><path d="M7 15h5.500a2.500 2.500 0 0 0 0-5h-5a2.500 2.500 0 0 1 0-5H13"/>'),
    near: svg('<path d="m16.500 3.500-5.700 13-2-5.300-5.300-2z"/>'), walk: svg('<circle cx="11" cy="3.600" r="1.500" fill="currentColor" stroke="none"/><path d="M8.200 17.500l1.600-4.600M12.800 17.500l-.900-3.700-2.200-2.300.800-4.200-2.900 1.500-.600 2.600M10.500 7.300l1.500 2.500 2.500.8"/>', 16),
    north: svg('<path d="M10 2.500 13 10H7z" fill="#ff3b30" stroke="none"/><path d="M10 17.500 13 10H7z" fill="currentColor" stroke="none" opacity=".4"/>', 24),
    info: svg('<circle cx="10" cy="10" r="7.500"/><path d="M10 9v5M10 6.300v.1"/>'),
    opts: svg(GEAR),
    pin: svg('<path d="M7.500 3h5l-.8 4.600 2.800 2.800H5.500l2.800-2.800zM10 10.400V17"/>', 16),
};
const routes = (k) => many(k, "route", "routes", "rute"), buses = (k) => many(k, "bus", "buses", "bus");
const dash = (s) => String(s ?? "").replace(/ - /g, " – ");
const ago = (s) => s < 90 ? sec(Math.round(s)) : min(Math.round(s / 60)), earlier = (s) => tr(`${ago(s)} ago`, `${ago(s)} lalu`);
// What "live" means here: the feed has no "in service" flag, a bus just stops sending (parked, end of shift)
const quiet = () => `${LIVE_AGE / 60} ${tr("minutes", "menit")}`;
const hm = (m) => m >= 60 ? `${num(m / 60, 1)} ${tr("h", "jam")}` : min(m);
const toMin = (s) => { const [a, b] = s.split(":"); return +a * 60 + +b; };
const compass = (d) => tr("N NE E SE S SW W NW", "Utara Timur-laut Timur Tenggara Selatan Barat-daya Barat Barat-laut").split(" ").map(x => x.replace("-", " "))[Math.round((((d % 360) + 360) % 360) / 45) % 8];
function daysLabel(s) {
    const d = (s || "").split(" ");
    const day = (x) => tr(x, { Mon: "Senin", Tue: "Selasa", Wed: "Rabu", Thu: "Kamis", Fri: "Jumat", Sat: "Sabtu", Sun: "Minggu" }[x] || x);
    return d.length === 7 ? tr("Daily", "Setiap hari") : d.length > 1 && "Mon Tue Wed Thu Fri Sat Sun".includes(s) ? `${day(d[0])}–${day(d.at(-1))}` : d.map(day).join(", ");
}
const badge = (r) => `<span class="badge" style="background:${r.color};color:${r.text}">${esc(r.short)}</span>`;
// ============================== state ==============================
// Four levels, one panel: all services > one service > one route > one bus. Back, Esc and clicking empty map go up one.
// A stop (halt) opens over any of them, and a route or bus opened from it goes back to it.
let D, routeById = new Map(), types = [], routeImages = {}, network, stopText = new Map(), routesAt = new Map();
let service = null, route = null, bus = null, follow = false;
let live = null, polled = false, liveCount = 0, liveByRoute = new Map(), liveByType = new Map();
let hide1 = false, hide2 = false;
let halt = null;
let near = null, watching = 0; // Stops near me is open (a stop, route or bus opened from it goes back to it); watching: your location is followed
const planning = () => tripOn && !route && !bus && !halt; // the trip planner is what the panel shows
// What to load: every bus in the city, or (lite) only those of the route, bus or trip that is open. "trip": lite, and the page starts in the trip planner. null: never asked (guide.ts)
let start = null;
try {
    const v = localStorage.getItem("tj.show");
    if (v === "all" || v === "lite" || v === "trip")
        start = v;
}
catch (e) { }
const lite = () => start !== "all";
const wanted = () => lite() ? [...new Set([route, routeOfBus()?.id, ...(halt ? halt.h.routes.map(r => r.id) : []), ...(near ? near.stops.flatMap(n => n.h.routes.map(r => r.id)) : []), ...(tripOn ? tripRoutes().keys() : [])])].filter((x) => !!x).sort() : null;
const wantedKey = () => wanted()?.join() ?? "*";
function setShow(v) {
    start = v;
    try {
        localStorage.setItem("tj.show", v);
    }
    catch (e) { }
    paintBuses(!lite());
    if (!D)
        return;
    syncMap();
    current?.update();
    if (polled) {
        pollNow();
        lookNow();
    }
}
let everyStop = false; // Settings: every stop on the map, not only those of what is open
let tripOn = false, stepsOn = false; // the trip planner is open (a bus or route opened from it goes back to it); its steps are open (phone: a level of their own)
const picks = (step, which, r = null, back = null) => ({ step, which, r, back, way: 0, on: -1, off: -1, q: "", here: null });
let pick = null;
let camOpen = null, camsOn = true, camSel = null; // camOpen: the camera spot shown in the panel (over whatever was there); camSel: the one ringed on the map
try {
    camsOn = localStorage.getItem("tj.cams") !== "0";
}
catch (e) { }
try {
    hide1 = localStorage.getItem("tj.hideList") === "1";
    hide2 = localStorage.getItem("tj.hideImage") === "1";
}
catch (e) { }
let returnCam = null; // where the map was before drilling into a route from a list
const query = { home: "" }; // search text, remembered per list
const listKey = () => service ? "s:" + service : "home";
const routeOfBus = () => bus && fleet.get(bus) ? routeById.get(fleet.get(bus).b.route) : null;
const byShort = (a, b) => a.short.localeCompare(b.short, undefined, { numeric: true });
// A search matches a route's number or name; from 3 letters on it also finds routes by the stops they serve.
function listed() {
    const q = (query[listKey()] || "").trim().toLowerCase();
    const pool = D.routes.filter(r => r.trips.length && (!service || r.type === service));
    if (!q)
        return { q, direct: pool, viaStop: [] };
    const flat = q.replace(/[\s.]/g, "");
    const hit = (r) => r.long.toLowerCase().includes(q) || r.short.toLowerCase().replace(/[\s.]/g, "").includes(flat);
    const direct = pool.filter(hit).sort(byShort);
    direct.sort((a, b) => Number(b.short.toLowerCase() === q) - Number(a.short.toLowerCase() === q));
    const viaStop = q.length < 3 ? [] : pool.filter(r => !hit(r)).map(r => [r, stopText.get(r.id).find(s => s.toLowerCase().includes(q))]).filter(x => x[1]).sort((a, b) => byShort(a[0], b[0]));
    return { q, direct, viaStop };
}
// ============================== going somewhere ==============================
function go(next, { cam = null, dir = 0, to = null } = {}) {
    const from = depth();
    camOpen = null;
    pick = to;
    closeSpot();
    if (next.route && !route && dir >= 0)
        returnCam = { center: map.getCenter(), zoom: map.getZoom() };
    if ("service" in next)
        service = next.service;
    const chasing = follow && turning;
    endChase(false);
    if ((next.route ?? null) !== route)
        show2 = false;
    route = next.route ?? null;
    bus = next.bus ?? null;
    follow = false;
    paintFollow();
    map.scrollZoom.enable();
    busLayer.halo = bus;
    peek(null);
    syncMap();
    showView(dir || (depth() >= from ? 1 : -1));
    openMap(route).then(cam || (() => { })).then(() => { if (chasing && !map.isEasing())
        settle(); }); // nothing else moved the camera: undo the turn here
}
const depth = () => bus ? 5 : pick ? pick.step === "on" ? 4.2 : 2.3 : route ? 4 : halt ? 3.5 : near ? 1.5 : tripOn ? stepsOn ? 3 : 2 : service ? 1 : 0;
const fitRoute = () => route && boundsOf.has(route) && fit(boundsOf.get(route), { pad: 56 });
const fitList = () => service ? fit(join(D.routes.filter(r => r.type === service && boundsOf.has(r.id)).map(r => boundsOf.get(r.id)))) : fit(network, { pad: 24 });
const facing = (e) => { const h = e ? headingAt(e) : -100; if (h < -50)
    return ""; const d = ((Math.round(h * 180 / Math.PI) % 360) + 360) % 360; return `${compass(d)}, ${d}°`; };
const nearBus = () => tilted ? 16 : 14.2; // in 3D, close enough to see the buildings and the bus itself
const openService = (t) => go({ service: t }, { cam: () => service === t && fitList() });
const openRoute = (id, move) => go({ route: id }, { cam: () => move && route === id && !bus && fitRoute() });
function openBus(id) {
    const e = fleet.get(id);
    if (!e)
        return;
    const r = routeById.get(e.b.route);
    go({ route: r ? r.id : null, bus: id }, { cam: () => bus === id && map.flyTo({ center: lngLatOf(e), zoom: Math.max(map.getZoom(), nearBus()), ...pose(), duration: 1200, curve: 1.25, easing: ease }) });
    lookNow(); // tells the server at once, so the first fresh report comes a second sooner
}
function openTrip(which, p) {
    if (!tripOn)
        clearTrip(); // from the menu it starts empty; back from a bus or route it is as you left it
    tripOn = true;
    stepsOn = false;
    halt = null;
    closeNear();
    setTripOpen(true);
    go({});
    if (which)
        setEnd(which, p);
    nextBox();
}
function nextBox() {
    if (!trip.from || !trip.to)
        setTimeout(() => current?.key === "trip" && !sheet.matches && current.$(`input[data-end="${wantsPoint()}"]`)?.focus({ preventScroll: true }), calm.matches ? 0 : 440); // once the panel has slid in
}
// The other ways to say where a trip starts or ends (trip.ts shows them under its boxes)
function choose(how, which, r) {
    if (how === "map")
        openSpot(which);
    else if (how === "on")
        go({ route: r.id }, { to: picks("on", which, r, pick), cam: () => route === r.id && fitRoute() });
    else
        go({}, { to: picks(how, which) });
}
function openStop(id) {
    const h = haltOf(id);
    if (!h || halt?.h === h && !route && !bus)
        return;
    halt = { h, from: route, cam: { center: map.getCenter(), zoom: map.getZoom() }, ret: returnCam, got: null, lost: false };
    go({}, { dir: 1, cam: fitStop });
}
const fitStop = () => halt && !route && !bus && map.easeTo({ center: [halt.h.at[1], halt.h.at[0]], zoom: Math.max(map.getZoom(), 15), ...pose(), duration: 900, easing: ease });
// Stops near me: asks the browser where you are, and follows you while it is open (the walk gets shorter as you go)
function openNear(p) {
    closeNear();
    near = nowhere();
    halt = null;
    loadTrip().then(() => { if (near && !tripReady()) {
        near.failed = true;
        current?.update();
    } });
    if (p) {
        near.example = !!p.example;
        moveNear(p.at, p.name);
    }
    else
        watchMe();
    go({ service: null });
}
function closeNear() { near = null; if (watching)
    navigator.geolocation.clearWatch(watching); watching = 0; }
function watchMe() {
    const o = near;
    o.asking = null;
    o.name = "";
    o.example = false;
    current?.update();
    if (watching)
        navigator.geolocation.clearWatch(watching);
    if (!navigator.geolocation) {
        o.asking = ["This browser can't tell where you are.", "Browser ini tidak bisa mengetahui lokasi kamu."];
        return;
    }
    watching = navigator.geolocation.watchPosition(g => { if (near === o && !o.name && o.asking == null) {
        o.off = g.coords.accuracy;
        moveNear([g.coords.latitude, g.coords.longitude], "");
    } }, e => { if (near !== o || o.at || o.asking != null)
        return; o.asking = e.code === 1 ? ["Your location is off for this site.", "Lokasi kamu dimatikan untuk situs ini."] : ["Your location isn't available right now.", "Lokasi kamu sedang tidak tersedia."]; current?.update(); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
}
async function moveNear(at, name) {
    const o = near, first = !o.at || o.name !== name, far = first || Math.hypot((at[0] - o.stopsFrom[0]) * 110900, (at[1] - o.stopsFrom[1]) * 110600) > 25;
    if (name && watching) {
        navigator.geolocation.clearWatch(watching);
        watching = 0;
    }
    o.at = at;
    o.name = name;
    o.asking = null;
    if (!far) {
        paintNear();
        return;
    }
    o.stopsFrom = at;
    if (first) {
        o.stops = [];
        o.got = null;
        o.ready = false;
        o.open.clear();
    }
    current?.update();
    await loadTrip();
    if (near !== o || o.stopsFrom !== at || !tripReady())
        return;
    lookAround(o);
    o.ready = true;
    syncMap();
    current?.update();
    if (nearShown()) {
        current.fill();
        if (first)
            fitNear();
    }
}
// The mouse on a stop's card lights up the stop on the map, and the other way round
let litStop = "", litBy = "";
function lightStop(key, by) {
    if (!key && litBy !== by || key === litStop)
        return; // leaving one side doesn't undo what the other just lit
    litStop = key;
    litBy = by;
    lightPin(key);
    const c = litCard();
    if (c && by === "map")
        c.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
}
function litCard() { let on = null; if (nearShown())
    current?.el.querySelectorAll("[data-card]").forEach(c => { const y = c.dataset.card === litStop; c.classList.toggle("lit", y); if (y)
        on = c; }); return on; }
// The same in the lists where you choose a stop. A row lists its stops in data-ids
let pickLit = "";
const choosing = () => !!pick && pick.step !== "route" && camOpen == null, sameStop = (a, b) => a === b || !!haltOf(a) && haltOf(a) === haltOf(b);
function litRow() { let on = null; const ids = pickLit ? pickLit.split(",") : []; current?.el.querySelectorAll("[data-ids]").forEach(x => { const y = ids.length > 0 && x.dataset.ids.split(",").some(a => ids.some(b => sameStop(a, b))); x.classList.toggle("lit", y); if (y)
    on ||= x; }); return on; }
function lightPick(ids, by) {
    if (!ids && litBy !== by || ids === pickLit)
        return;
    pickLit = ids;
    litBy = by;
    const row = litRow(), l = ids ? ids.split(",").filter(s => D.stops[s]) : [];
    only(by === "map" ? row : null);
    fadeStops(by === "list" && l.length ? l : null);
    ringStops(l.map(s => [D.stops[s][1], D.stops[s][2]]), by === "list" ? row?.dataset.name || "" : "");
    if (row && by === "map")
        row.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
}
const unlight = () => { pickLit = litBy = ""; ringStops([]); fadeStops(null); };
// The mouse on the map fades the other rows of a list (.only). The mouse in a long list doesn't: you are still reading it, so there only the map fades
const only = (row) => current?.el.classList.toggle("only", !!row);
let litTimer = 0;
function lightRoute(rid) {
    clearTimeout(litTimer);
    let on = null;
    current?.el.querySelectorAll(".results [data-route], .results [data-pickroute]").forEach(x => { const y = !!rid && (x.dataset.route || x.dataset.pickroute) === rid; x.classList.toggle("lit", y); if (y)
        on ||= x; });
    if (!choosing())
        only(on);
    if (on)
        litTimer = window.setTimeout(() => on?.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" }), 180); // not for every line the mouse only crosses
}
const nearShown = () => near && !halt && !route && !bus && camOpen == null;
const paintNear = () => { if (litStop && !nearShown()) {
    litStop = "";
    lightPin("");
} drawNear(near, !near || route || bus ? [] : halt ? near.stops.filter(n => n.h === halt.h) : near.stops.filter(n => near.shown.includes(n.h)), halt && halt.h); };
function fitNear() {
    const o = near;
    if (!o?.at)
        return;
    const [y, x] = o.at, b = [x - .0016, y - .0016, x + .0016, y + .0016];
    (o.shown.length ? o.shown : o.stops.map(n => n.h)).slice(0, 4).forEach(h => { b[0] = Math.min(b[0], h.at[1]); b[1] = Math.min(b[1], h.at[0]); b[2] = Math.max(b[2], h.at[1]); b[3] = Math.max(b[3], h.at[0]); });
    fit(b, { pad: sheet.matches ? 44 : 110 });
}
const fitTrip = () => { const b = tripBox(); if (b && b[2] > b[0])
    fit(b, { pad: sheet.matches ? 44 : 84 }); };
function up(move = true) {
    if (camOpen != null) {
        camOpen = null;
        showView(-1);
        return;
    }
    if (pick) {
        if (pick.which === "both")
            go({ route }, { dir: -1 });
        else
            go({}, { dir: -1, to: pick.back, cam: () => move && !route && !!chosen() && fitTrip() });
        return;
    }
    if (halt) {
        if (bus || route) {
            go({}, { cam: () => move && fitStop() });
            return;
        }
        const { from, cam, ret } = halt;
        halt = null;
        returnCam = ret;
        go(from ? { route: from } : {}, { dir: -1, cam: () => move && !halt && !bus && route === from && map.easeTo({ ...cam, ...pose(), duration: 800, easing: ease }) });
        return;
    }
    if (near) {
        if (bus || route)
            go({}, { cam: () => move && nearShown() && fitNear() });
        else {
            closeNear();
            go({}, { dir: -1, cam: () => move && !near && !route && !tripOn && fitList() });
        }
        return;
    }
    if (tripOn) {
        if (bus || route)
            go({}, { cam: () => move && !route && fitTrip() });
        else if (stepsOn && tight.matches) {
            stepsOn = false;
            go({});
        }
        else {
            tripOn = stepsOn = false;
            setTripOpen(false);
            drawTrip();
            go({}, { cam: () => move && !service && !route && !tripOn && fitList() });
        }
        return;
    }
    if (bus) {
        const r = route;
        go({ route: r }, { cam: () => move && (r ? route === r && !bus && fitRoute() : fitList()) });
    }
    else if (route) {
        const c = returnCam;
        go({}, { cam: () => move && !route && (c ? map.easeTo({ ...c, ...pose(), duration: 800, easing: ease }) : fitList()) });
    }
    else if (service)
        go({ service: null }, { cam: () => move && !service && !route && fitList() });
}
// ============================== tell the map what to show ==============================
let visible = new Set(), allVisible = true;
function syncMap() {
    const { q, direct, viaStop } = listed();
    const board = halt && !route && !bus ? halt.h : null; // a stop is open: its routes and their buses, nothing else
    visible = new Set((board ? board.routes : [...direct, ...viaStop.map(x => x[0])]).map(r => r.id));
    allVisible = !q && !service && !board;
    const around = nearShown() && near.shown.length ? near.shown : null;
    const plan = planning(), way = plan && !!chosen();
    const every = everyStop || pick?.step === "stop"; // choosing a stop: any of them can be tapped
    const key = route ? "r:" + route + namesVer : way && pick?.step !== "stop" ? "" : board ? "h:" + board.key + namesVer : around ? "n:" + around.map(h => h.key).join() + namesVer : every ? "all:" + (allVisible ? "*" : [...visible].join()) + namesVer : "";
    document.body.classList.toggle("planning", plan);
    drawTrip(plan);
    paintNear();
    const path = near && halt && !route && !bus ? pathThere(near, halt.h) : null;
    if (path)
        showTrip({ walks: [path.map(([y, x]) => [x, y])], rides: [], dots: [], ends: [] });
    showLines({ visible, all: allVisible, selected: route, dim: way && pick?.step !== "route", trip: bus && fleet.get(bus)?.b.trip,
        stops: { key, list: () => {
                const ids = new Set(), ends = new Set();
                if (route)
                    routeById.get(route).trips.forEach(t => ends.add(t.stops[0]).add(t.stops[t.stops.length - 1]));
                if (board && !route)
                    board.ids.forEach(s => ids.add(s));
                else if (around)
                    around.forEach(h => h.ids.forEach(s => ids.add(s)));
                else
                    (route ? [routeById.get(route)] : every ? D.routes.filter(r => visible.has(r.id)) : []).forEach(r => r.trips.forEach(t => t.stops.forEach(s => ids.add(s))));
                return [...ids].filter(s => D.stops[s]).map((s) => [s, ...D.stops[s], stopKind(s, D.stops[s][0], ends.has(s))]);
            } } });
    $("c-route").hidden = !route && !way;
    $("c-route").setAttribute("aria-label", route ? tr("Show the whole route", "Lihat seluruh rute") : tr("Show the whole trip", "Lihat seluruh perjalanan"));
    syncCams(way);
    styleAll();
    if (polled && wantedKey() !== askedFor)
        pollNow();
}
const syncCams = (way = false) => showCams({ on: camsOn && !way, route, sel: camSel });
const selCam = (sp) => { if (camSel !== sp) {
    camSel = sp;
    syncCams();
} };
let hoverBus = null;
function styleAll() {
    const only = lite() ? new Set(wanted()) : null, mine = planning() ? tripRoutes() : null, yours = mine?.size ? tripBus() : null; // a planned trip: its routes stand out, and your bus most
    styleBuses(e => {
        const r = routeById.get(e.b.route);
        if (!isLive(e.b) || !(r ? visible.has(r.id) : allVisible))
            return [0, .4];
        if (e.b.id === bus)
            return [1, 1.5];
        if (only && !(r && only.has(r.id)))
            return [0, .4];
        if (e.b.id === hoverBus || e.b.id === yours)
            return [1, 1.3];
        if (mine?.size)
            return r && mine.has(r.id) ? mine.get(r.id) ? [.85, 1] : [.4, .8] : [.14, .6];
        return route && r?.id !== route || bus && !r ? [.22, .62] : bus ? [.8, 1] : [1, 1];
    });
}
const busRgb = {};
function colourBuses() {
    fleet.forEach(e => {
        const r = routeById.get(e.b.route), k = (r?.color || "#9a9a9f") + dark;
        e.rgb = busRgb[k] ||= hex2rgb(mapColour(k.slice(0, 7), dark)).map(v => v / 255);
        e.sign = (r?.short || e.b.route || "?").replace("JAK.", "JAK");
        e.inky = r?.text === "#1D1D1F"; // its number, on the simple icon
    });
}
// ============================== the panel ==============================
// Each level is a "view". Going deeper slides the new one in from the right, going back from the left. The two list views
// are kept so their scroll position and search text are still there when you come back.
let current = null;
const kept = new Map(), tops = new Map(); // tops: how far a view was scrolled that has to be made again (another language)
const viewKey = () => camOpen != null ? "cam:" + camOpen : pick ? `pick:${pick.step}:${pick.which}:${pick.r?.id}` : bus ? "bus:" + bus : route ? "route:" + route : halt ? "stop:" + halt.h.key : near ? "near:" + near.id : tripOn ? stepsOn && tight.matches ? "steps" : "trip" : listKey();
function showView(dir) {
    const key = viewKey(), old = current;
    if (old?.key === key) {
        old.update();
        return;
    }
    if (old?.scroller)
        old.top = old.scroller.scrollTop;
    if (old) {
        old.leave?.();
        clearTimeout(litTimer);
        old.el.classList.remove("only");
        old.el.querySelectorAll(".lit").forEach(x => x.classList.remove("lit"));
    }
    if (aside && aside.id !== bus)
        aside = null; // that bus was left for good
    watchBus(bus); // drawn at a fixed delay, also while a camera tapped on the map is open over it
    const v = kept.get(key) || (camOpen != null ? camView(spotAt(camOpen)) : pick ? pick.step === "on" ? stopsView(pick) : chooserView(pick) : bus ? busView(bus) : route ? routeView(routeById.get(route)) : halt ? stopView(halt) : near ? nearView(near) : key === "steps" ? stepsView() : tripOn ? tripView() : listView());
    v.key = key;
    if (!bus && !route && !halt && !near && !pick && camOpen == null)
        kept.set(key, v);
    v.top ??= tops.get(key);
    tops.delete(key);
    current = v;
    v.el.getAnimations().forEach(a => a.cancel());
    $("side").append(v.el);
    v.el.inert = false;
    v.update();
    v.scroller.scrollTop = v.top || 0;
    pillText();
    if (dir > 0 && (bus || route || halt || near || pick || camOpen != null) || stageNow() === "low" && dir > 0)
        setStage("half"); // phone: something new was opened, show it and the map
    if (!old) { // the first screen fades in over the grey shapes index.html started with
        const boot = $("side").querySelector(".boot"), gone = () => boot?.remove();
        if (boot && !calm.matches)
            v.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" }).finished.then(gone, gone);
        else
            gone();
        return;
    }
    old.el.inert = true;
    const o = { duration: calm.matches ? 1 : 420, easing: "cubic-bezier(.32,.72,0,1)", fill: "both" };
    const out = old.el.animate([{ transform: "none", opacity: 1 }, { transform: `translate3d(${dir * -90}px,0,0)`, opacity: 0 }], { ...o, duration: o.duration * .6 });
    v.el.animate([{ transform: `translate3d(${dir * 120}px,0,0)`, opacity: 0 }, { transform: "none", opacity: 1 }], o).onfinish = e => e.target.cancel();
    out.onfinish = () => { if (current !== old)
        old.el.remove(); out.cancel(); };
}
function shell(art, backLabel, head, body) {
    const el = document.createElement("div");
    el.className = "view" + (backLabel ? "" : " top");
    el.dataset.art = art;
    el.innerHTML = `<div class="bar">${backLabel ? `<button class="back" type="button" data-act="up">${ICON.back}<span>${esc(backLabel)}</span></button>` : "<span></span>"}
    <button class="round" type="button" data-act="hide" aria-label="${tr("Hide this panel", "Sembunyikan panel ini")}" title="${tr("Hide this panel", "Sembunyikan panel ini")}">${ICON.side}</button></div>
    <div class="head">${head}</div><div class="scroll">${body}</div>`;
    return { el, scroller: el.querySelector(".scroll"), $: (s) => el.querySelector(s) }; // update() comes from the view itself
}
const put = (el, html) => { if (el && el._h !== html) {
    const was = el._h;
    el._h = html;
    el.innerHTML = html;
    arrive(el, was, html);
} }; // touch the page only when something changed
const finding = () => lite() && (loadedFor !== wantedKey() || !!live?.filling); // the lighter view: this route's buses are still being looked for
const MINE = /^(localhost$|127\.|\[::1)/.test(location.hostname); // opened on the computer that runs live_server.py: say how to start it. A visitor of a public page can't
const feedNote = () => !polled ? "" : !live ? MINE ? tr("The live feed is offline. Start it with: uv run live_server.py", "Data live sedang mati. Jalankan dengan: uv run live_server.py") : tr("Live buses can't be reached right now. Trying again…", "Data bus live sedang tidak bisa dihubungi. Mencoba lagi…")
    : lite() ? ""
        : live.last_msg_age == null || live.last_msg_age > 30 ? tr("Waiting for buses to report in. Reconnecting…", "Menunggu kabar dari bus. Menyambung ulang…")
            : live.filling ? tr("Still finding buses across the city. The first pass takes a minute or two.", "Masih mencari bus di seluruh kota. Putaran pertama butuh satu atau dua menit.") : "";
const routeRow = (r, sub) => `<button class="row" type="button" data-route="${esc(r.id)}">${badge(r)}<span class="main"><span class="name">${esc(dash(r.long))}</span>${sub ? `<small>${tr("Stops at", "Berhenti di")} ${esc(sub)}</small>` : ""}</span><span class="num" data-n="${esc(r.id)}"></span></button>`;
const kindName = (k) => ({ terminal: tr("Terminus", "Terminal"), station: tr("BRT station", "Halte BRT"), stop: tr("Bus stop", "Halte bus") }[k]), STOPS = 5; // stops listed before "Show all"
const stopRow = (h) => `<button class="row" type="button" data-stop="${esc(h.key)}"><span class="tile halt">${glyph(h.kind, 20)}</span><span class="main"><b>${esc(D.stops[h.key][0])}</b><small>${kindName(h.kind)} · ${h.routes.slice(0, 6).map(r => esc(r.short)).join(", ")}${h.routes.length > 6 ? ` +${h.routes.length - 6}` : ""}</small></span><span class="chev">${ICON.chev}</span></button>`;
// The buses of a service from the front, instead of an icon. More than one: they drive past in turn (.fronts in the CSS), and each service starts a little after the one above it.
const frontUrl = (m) => `buses/${m}-front.webp`, sideUrl = (m) => `buses/${m}-side.webp`;
function serviceRows() {
    let turn = 0;
    return types.map(t => {
        const all = frontsOf(t.name), many = ["", " two", " three"][all.length - 1];
        return `<button class="row" type="button" data-service="${esc(t.name)}"><span class="tile fronts${many}"${many ? ` style="--from:${(6 - 1.3 * (turn++ % 4)).toFixed(1)}s"` : ""}>${all.map((m, i) => `<i style="background-image:url(${frontUrl(m)});--i:${i}"></i>`).join("")}</span>
          <span class="main"><b>${esc(t.name)}</b><small>${routes(t.routes.length)}</small></span><span class="num" data-t="${esc(t.name)}"></span><span class="chev">${ICON.chev}</span></button>`;
    }).join("");
}
function listView() {
    const s = service;
    const v = shell(s ? "line" : "home", s && tr("All services", "Semua layanan"), `<h1></h1><div class="warn" hidden></div>${s ? "" : `<button class="howlive" type="button" data-act="howlive" aria-haspopup="dialog" hidden><i></i><span></span>${ICON.info}</button>`}<label class="search">${ICON.search}<input type="search" autocomplete="off" spellcheck="false" aria-label="${tr("Search", "Cari")}" placeholder="${s ? tr("Search ", "Cari ") + esc(s) : tr("Route number, place or stop", "Nomor rute, tempat, atau halte")}"></label>`, `<div class="results"></div>`);
    const input = v.$("input"), box = v.$(".results"), k = listKey();
    let timer = 0;
    input.value = query[k] || "";
    v.fill = () => {
        const { q, direct, viaStop } = listed(), stops = !s && q.length >= 3 ? findStops(q) : [], few = v.all || stops.length <= STOPS + 1 ? stops : stops.slice(0, STOPS);
        put(box, !q && !s
            ? `<div class="group"><button class="row" type="button" data-act="trip"><span class="tile go">${ICON.route}</span><span class="main"><b>${tr("Plan a trip", "Rencanakan perjalanan")}</b><small>${tr("Which bus to take, the walk and the wait", "Naik bus apa, jalan kaki, lama tunggu")}</small></span><span class="chev">${ICON.chev}</span></button>
          <button class="row" type="button" data-act="near"><span class="tile go">${ICON.near}</span><span class="main"><b>${tr("Stops near me", "Halte di sekitar saya")}</b><small>${tr("The next buses around you", "Bus berikutnya di dekat kamu")}</small></span><span class="chev">${ICON.chev}</span></button></div>
          <div class="group">${serviceRows()}</div>`
            : (direct.length ? (q ? `<h2>${tr("Routes", "Rute")} <span>${direct.length}</span></h2>` : "") + `<div class="group">${(q ? direct : [...direct].sort(byShort)).map(r => routeRow(r)).join("")}</div>` : "") +
                (stops.length ? `<h2>${tr("Stops", "Halte")} <span>${stops.length}</span></h2><div class="group">${few.map(stopRow).join("")}${few.length < stops.length ? `<button class="row more" type="button" data-act="all">${tr(`Show all ${stops.length} stops`, `Tampilkan semua ${stops.length} halte`)}</button>` : ""}</div>` : "") +
                (viaStop.length ? `<h2>${tr("Routes that stop there", "Rute yang berhenti di sana")} <span>${viaStop.length}</span></h2><div class="group">${viaStop.map(([r, st]) => routeRow(r, st)).join("")}</div>` : "") +
                (!direct.length && !viaStop.length ? `<div class="group empty">${tr(`No route or stop matches “${esc(q)}”.`, `Tidak ada rute atau halte yang cocok dengan “${esc(q)}”.`)}</div>` : ""));
        box.querySelectorAll("[data-n],[data-t]").forEach(x => x._n = undefined);
    };
    input.oninput = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            query[k] = input.value;
            v.all = false;
            v.fill();
            v.scroller.scrollTop = 0;
            if (current !== v)
                return; // (something was opened meanwhile: the list is right when you come back)
            v.update();
            syncMap();
        }, 90);
    };
    v.fill();
    v.update = () => {
        const on = s ? liveByType.get(s) || 0 : liveCount, note = feedNote();
        put(v.$("h1"), `<b>${esc(s || "Keliling Jakarta")}.</b> ` + (lite() && !note ? s ? routes(types.find(t => t.name === s).routes.length) + "." : tr("Plan a trip, or open a route or stop.", "Mau ke mana?") : on ? (s ? `${buses(on)} ${tr("on", "di")} ${routes(types.find(t => t.name === s).routes.length)}.` : tr(`${num(on)} buses on the road right now.`, `${num(on)} bus sedang beroperasi.`))
            : note ? tr("Live map of every route.", "Peta live semua rute.") : polled ? tr("No buses on the road right now.", "Tidak ada bus yang beroperasi saat ini.") : tr("Finding buses…", "Mencari bus…")));
        v.$(".warn").hidden = !note;
        v.$(".warn").textContent = note;
        if (!s) {
            const l = v.$(".howlive"), off = !(on || lite());
            l.hidden = !!note;
            l.classList.toggle("off", off);
            put(v.$(".howlive span"), tr(`Live, about ${behindText()} behind`, `Live, posisi terlambat sekitar ${behindText()}`));
        } // not while the feed is away: then nothing is live. Unseen without buses, but its place stays: else the search moves up into the pattern
        box.querySelectorAll("[data-n],[data-t]").forEach(x => {
            const c = lite() ? -1 : x.dataset.n ? liveByRoute.get(x.dataset.n) || 0 : liveByType.get(x.dataset.t) || 0;
            if (x._n === c)
                return;
            x._n = c;
            if (c < 0) {
                x.textContent = x.title = "";
                x.classList.remove("on");
                return;
            }
            x.textContent = c ? num(c) : "–";
            x.classList.toggle("on", !!c);
            x.title = c ? many(c, "live bus", "live buses", "bus beroperasi") : tr("No live bus right now", "Tidak ada bus saat ini");
        });
    };
    return v;
}
// The trip planner (trip.ts): the two boxes and the ways to go; on a phone the steps are a level deeper, elsewhere they are the right-hand panel
function tripView() {
    const v = shell("trip", service || tr("All services", "Semua layanan"), tripHead(), tripBody()), names = wireTrip(v.el);
    v.update = () => { paintTrip(v.el); names(); };
    return v;
}
function stepsView() {
    const v = shell("trip", tr("All ways", "Semua pilihan"), "<h1></h1>", `<div class="stepbox"></div>`);
    v.update = () => { const o = chosen(); if (o) {
        put(v.$("h1"), stepsHead(o));
        paintSteps(v.$(".stepbox"));
    } };
    return v;
}
function tripChanged(what) {
    if (!tripOn || halt)
        return;
    if (stepsOn && !chosen()) {
        stepsOn = false;
        showView(-1);
    }
    current?.update();
    paintSide();
    if (route || bus)
        return;
    if (what === "times") {
        styleAll();
        return;
    }
    syncMap();
    if (what === "picked" && chosen()) {
        if (!guiding())
            document.activeElement?.blur();
        setStage("half");
    }
    layout(false);
    if (what === "picked")
        fitTrip();
}
const paintSide = () => { const o = chosen(), s = $("steps"); if (!o || tight.matches)
    return; if (!s.firstChild)
    s.innerHTML = `<div class="head"><h1></h1></div><div class="scroll"></div>`; put(s.querySelector("h1"), stepsHead(o)); paintSteps(s.querySelector(".scroll")); };
const FEW = 5; // live buses listed before "Show all"
const stopList = (t, c) => `<ol class="stops" style="--c:${c}">${t.stops.map(s => `<li>${esc(D.stops[s]?.[0] || s)}</li>`).join("")}</ol>`;
function routeView(r) {
    const trips = r.trips.map(t => {
        const mins = t.first && t.last ? toMin(t.last) - toMin(t.first) : 0, days = esc(daysLabel(D.services[t.svc] || t.svc));
        return `<div class="trip"><b>${tr("To", "Ke")} ${esc(t.head)}</b>${t.freq.length ? t.freq.map(x => `<p>${tr("Every", "Setiap")} ${hm(x[2])}, ${esc(x[0])}–${esc(x[1])} · ${days}</p>`).join("") : `<p>${tr("Departure times not listed", "Jam berangkat tidak tercantum")} · ${days}</p>`}
      ${mins > 0 ? `<p>${tr(`About ${hm(mins)} end to end`, `Sekitar ${hm(mins)} dari ujung ke ujung`)}</p>` : ""}<details data-trip="${esc(t.id)}"><summary>${many(t.stops.length, "stop", "stops", "halte")} ${ICON.chev}</summary></details></div>`;
    }).join("");
    const v = shell("line", halt ? halt.h.name : near ? nearName(near) : tripOn ? tr("Your trip", "Perjalanan kamu") : service || (query.home ? tr("Search results", "Hasil pencarian") : tr("All services", "Semua layanan")), `<h1></h1><div class="warn wxline" hidden></div><div class="acts">${usable(r) ? `<button class="pill on" type="button" data-act="plan">${tr("Plan with this route", "Pakai rute ini")}</button>` : ""}<button class="pill" type="button" data-act="image"></button></div>`, `<h2>${tr("Live now", "Sedang beroperasi")}</h2><div class="group live"></div><h2>${tr("Schedule", "Jadwal")}</h2><div class="group">${trips}</div>`);
    v.el.addEventListener("toggle", e => {
        const d = e.target;
        if (d.open && !d.querySelector("ol"))
            d.insertAdjacentHTML("beforeend", stopList(r.trips.find(t => t.id === d.dataset.trip), r.color));
    }, true);
    v.update = () => {
        const rows = [...fleet.values()].filter(e => e.b.route === r.id && isLive(e.b)).sort((a, b) => (a.b.head || "").localeCompare(b.b.head || "") || a.b.id.localeCompare(b.b.id)), looking = !polled || !!live && finding();
        put(v.$("h1"), `${badge(r)} <b>${esc(dash(r.long))}.</b> ${rows.length ? buses(rows.length) + tr(" live.", " beroperasi.") : looking ? tr("Finding its buses…", "Mencari busnya…") : tr("No live bus right now.", "Tidak ada bus saat ini.")}`);
        const wx = routeWarning(r), wl = v.$(".wxline");
        wl.hidden = !wx;
        wl.dataset.sev = wx?.sev || "";
        put(wl, bolted(wx)); // a BMKG weather warning on this route
        const box = v.$(".live"), some = v.all || rows.length <= FEW + 1 ? rows : rows.slice(0, FEW);
        if (!rows.length)
            put(box, looking ? greyRows(3, tr("Finding its buses…", "Mencari busnya…"), 0) : `<div class="empty">${tr("Buses appear here as soon as they start reporting.", "Bus muncul di sini begitu mulai mengirim posisi.")}</div>`);
        else {
            put(box, some.map(e => `<button class="row bus" type="button" data-bus="${esc(e.b.id)}"><span class="main"><b>${esc(e.b.id)}</b><small>${tr("To", "Ke")} ${esc(e.b.head || "–")}</small></span><span class="nx"><b></b><small></small></span><span class="chev">${ICON.chev}</span></button>`).join("") +
                (some.length < rows.length ? `<button class="row more" type="button" data-act="all">${tr(`Show all ${rows.length} buses`, `Tampilkan semua ${rows.length} bus`)}</button>` : ""));
            some.forEach((e, i) => {
                const [t, st] = box.children[i].querySelector(".nx").children, b = e.b, when = !b.next || b.eta == null ? "" : b.eta < 1 ? tr("Now", "Sekarang") : min(b.eta);
                if (t.textContent !== when)
                    t.textContent = when;
                if (st.textContent !== (b.next || ""))
                    st.textContent = b.next || "";
            });
        }
        imageButton(v.$('[data-act="image"]'));
    };
    return v;
}
// ============================== choosing a stop or a route for the planner ==============================
// Where you are, without asking for it unless `ask`: only to put the closest first
async function whereAmI(ask) {
    if (near?.at && !near.name)
        return near.at;
    const mine = [trip.from, trip.to].find(p => p?.name === "My location");
    if (mine)
        return mine.at;
    if (!navigator.geolocation || !ask && (await navigator.permissions?.query({ name: "geolocation" }).catch(() => null))?.state !== "granted")
        return null;
    return new Promise(ok => navigator.geolocation.getCurrentPosition(g => ok([g.coords.latitude, g.coords.longitude]), () => ok(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }));
}
// A list of stops or of routes, with a search box
function chooserView(p) {
    const stops = p.step === "stop", v = shell("trip", tr("Plan a trip", "Rencanakan perjalanan"), `<h1></h1><label class="search">${ICON.search}<input type="search" autocomplete="off" spellcheck="false" aria-label="${tr("Search", "Cari")}" placeholder="${stops ? tr("Name of the stop", "Nama halte") : tr("Route number or place", "Nomor rute atau tempat")}"></label>`, `<div class="results"></div>`);
    const input = v.$("input"), box = v.$(".results"), which = p.which;
    let state = p.here ? "here" : "asking";
    const lines = (ids) => { const rs = [...new Set(ids.flatMap(s => routesAt.get(s) || []))].filter(usable).sort(byShort); return rs.slice(0, 6).map(r => esc(r.short)).join(", ") + (rs.length > 6 ? ` +${rs.length - 6}` : ""); };
    let shown = [];
    const stopRows = (l) => { shown = l.map(x => placeOf(x.e)); return `<div class="group">${l.map(({ e, m }, i) => `<button class="row" type="button" data-pick="${i}" data-ids="${esc(e.ids.join())}" data-name="${esc(e.name)}">${busTile()}<span class="main"><b>${esc(e.name)}</b><small>${[m != null ? far(m) : areaAt(e.at), lines(e.ids)].filter(Boolean).join(" · ")}</small></span></button>`).join("")}</div>`; };
    const fill = () => { draw(); litRow(); };
    const draw = () => {
        const q = p.q.trim();
        if (stops && !tripReady()) {
            put(box, `<div class="group">${greyRows(5, tr("Loading the stops…", "Memuat daftar halte…"), 34)}</div>`);
            return;
        }
        if (stops) {
            const l = q.length > 1 ? stopsLike(q) : null;
            put(box, l ? l.length ? stopRows(l.map(e => ({ e }))) : `<div class="group empty">${tr(`No stop called “${esc(q)}”.`, `Tidak ada halte bernama “${esc(q)}”.`)}</div>`
                : state === "here" ? stopRows(stopsBy(p.here, 20)) : state === "asking" ? `<div class="group">${greyRows(5, tr("Finding you…", "Mencari lokasi kamu…"), 34)}</div>`
                    : `<div class="group empty">${tr("Your location isn't available, so the closest stops can't be shown. Type the name of the stop, or tap it on the map.", "Lokasi kamu tidak tersedia, jadi halte terdekat tidak bisa ditampilkan. Ketik nama haltenya, atau ketuk di peta.")}</div>`);
        }
        else {
            const low = q.toLowerCase(), some = q ? [...new Set([...routesLike(q), ...low.length > 2 ? D.routes.filter(r => usable(r) && r.long.toLowerCase().includes(low)).sort(byShort) : []])] : D.routes.filter(usable).sort(byShort);
            put(box, some.length ? `<div class="group">${some.map(r => `<button class="row" type="button" data-pickroute="${esc(r.id)}">${badge(r)}<span class="main"><span class="name">${esc(dash(r.long))}</span></span></button>`).join("")}</div>` : `<div class="group empty">${tr(`No route matches “${esc(q)}”.`, `Tidak ada rute yang cocok dengan “${esc(q)}”.`)}</div>`);
        }
    };
    input.value = p.q;
    input.oninput = () => { p.q = input.value; fill(); v.scroller.scrollTop = 0; };
    input.onkeydown = e => { if (e.key === "Enter")
        box.querySelector("[data-pick],[data-pickroute]")?.click(); };
    box.onclick = e => {
        const d = e.target.closest("[data-pick],[data-pickroute]")?.dataset;
        if (!d)
            return;
        if (d.pickroute)
            choose("on", which, routeById.get(d.pickroute));
        else
            openTrip(which, shown[+d.pick]);
    };
    v.take = s => { const h = haltOf(s); if (h && stops)
        openTrip(which, { name: h.name, at: h.at, stops: h.ids }); };
    v.update = () => put(v.$("h1"), stops ? `<b>${tr("Choose a stop", "Pilih halte")}.</b> ${state === "here" ? tr("Closest first.", "Mulai dari yang terdekat.") : which === "from" ? tr("Where you get on.", "Tempat kamu naik.") : tr("Where you get off.", "Tempat kamu turun.")}` : `<b>${tr("Choose a route", "Pilih rute")}.</b> ${tr("Then your stop.", "Lalu haltenya.")}`);
    if (stops) {
        loadTrip().then(fill);
        if (!p.here)
            whereAmI(true).then(at => {
                p.here = at;
                state = at ? "here" : "none";
                fill();
                v.update();
                if (at && current === v && !p.q.trim()) {
                    const [y, x] = at, b = [x - .0016, y - .0016, x + .0016, y + .0016];
                    shown.slice(0, 8).forEach(({ at: [q, z] }) => { b[0] = Math.min(b[0], z); b[1] = Math.min(b[1], q); b[2] = Math.max(b[2], z); b[3] = Math.max(b[3], q); });
                    fit(b, { pad: sheet.matches ? 44 : 110 });
                }
            });
    }
    v.leave = unlight;
    fill();
    if (!sheet.matches)
        setTimeout(() => current === v && input.focus({ preventScroll: true }), calm.matches ? 0 : 440);
    return v;
}
// The stops of one route: where you get on, where you get off, or first one and then the other
function stopsView(p) {
    const r = p.r, ways = directionsOf(r), both = p.which === "both", offs = p.which === "to";
    const v = shell("trip", both ? tr("Route ", "Rute ") + r.short : p.back ? tr("All routes", "Semua rute") : tr("Plan a trip", "Rencanakan perjalanan"), "<h1></h1>", `${ways.length > 1 ? `<div class="seg dirs">${ways.map((w, i) => `<button type="button" data-dir="${i}">${tr("To", "Ke")} ${esc(w.to)}</button>`).join("")}</div>` : `<h2>${tr("To", "Ke")} ${esc(ways[0].to)}</h2>`}<div class="group"><ol class="stops choosing" style="--c:${r.color}"></ol></div>`);
    const list = v.$(".choosing"), at = (s) => [D.stops[s][1], D.stops[s][2]], place = (s) => { const h = haltOf(s); return { name: D.stops[s][0], at: at(s), stops: h?.ids || [s], route: r.id }; };
    let near = -1, going = 0;
    const closest = () => { near = -1; if (!p.here || offs)
        return; let d = 3000; ways[p.way].stops.slice(0, -1).forEach((s, i) => { const [y, x] = at(s), m = Math.hypot((y - p.here[0]) * 110600, (x - p.here[1]) * 110900); if (m < d) {
        d = m;
        near = i;
    } }); };
    const show = () => { const go = () => list.children[near]?.scrollIntoView({ block: "center" }); go(); const was = v.scroller.scrollTop; setTimeout(() => current === v && p.on < 0 && Math.abs(v.scroller.scrollTop - was) < 2 && go(), 480); }; // again once a phone's panel has its new height
    v.update = () => {
        const w = ways[p.way], last = w.stops.length - 1;
        put(v.$("h1"), both ? `<b class="whole">${tr(`Plan with ${esc(r.short)}`, `Pakai ${esc(r.short)}`)}.</b> ${p.on < 0 ? `<span class="whole">${tr("Tap where you get on.", "Ketuk tempat naik.")}</span>` : `<span class="whole">${tr("Tap where you get off.", "Ketuk tempat turun.")}</span>`}` : `<b class="whole">${offs ? tr(`Get off ${esc(r.short)}`, `Turun dari ${esc(r.short)}`) : tr(`Get on ${esc(r.short)}`, `Naik ${esc(r.short)}`)}.</b> ${`<span class="whole">${tr("At which stop?", "Di halte mana?")}</span>`}`);
        v.el.querySelectorAll("[data-dir]").forEach((b, i) => { b.classList.toggle("on", i === p.way); b.setAttribute("aria-pressed", String(i === p.way)); });
        put(list, w.stops.map((s, i) => {
            const no = p.on >= 0 ? i < p.on : offs ? !i : i === last, tag = i === p.on ? `<em class="a">${tr("Get on", "Naik")}</em>` : i === p.off ? `<em class="b">${tr("Get off", "Turun")}</em>` : p.on < 0 && no ? `<em>${offs ? tr("First stop", "Halte pertama") : tr("Last stop", "Halte terakhir")}</em>` : i === near && p.on < 0 ? `<em>${tr("Closest", "Terdekat")}</em>` : ""; // the greyed one says why: nobody gets on at the last stop, or off at the first
            return `<li class="${no ? "no" : i === p.on || i === p.off ? "hit" : i === near && p.on < 0 ? "hit close" : ""}"><button type="button" data-i="${i}" data-ids="${esc(s)}" data-name="${esc(D.stops[s][0])}"${no ? ` aria-disabled="true" tabindex="-1"` : ""}><span>${esc(D.stops[s][0])}</span>${tag}</button></li>`;
        }).join(""));
        litRow();
    };
    v.leave = unlight;
    const tap = (i) => {
        const w = ways[p.way].stops;
        if (going || !w[i] || list.children[i]?.classList.contains("no"))
            return;
        if (!both) {
            openTrip(p.which, place(w[i]));
            return;
        }
        if (i === p.on)
            p.on = -1;
        else if (p.on < 0)
            p.on = i;
        else { // both are known: shown for a moment, then the ways to go
            p.off = i;
            going = window.setTimeout(() => { if (current !== v)
                return; const a = place(w[p.on]), b = place(w[i]); clearTrip(); openTrip(); setEnd("from", a); setEnd("to", b); }, 450);
        }
        v.update();
    };
    v.el.addEventListener("click", e => {
        const d = e.target.closest("[data-i],[data-dir]")?.dataset;
        if (!d || going)
            return;
        if (d.dir) {
            if (+d.dir !== p.way) {
                p.way = +d.dir;
                p.on = p.off = -1;
                closest();
                v.update();
                v.scroller.scrollTop = 0;
                show();
            }
        }
        else
            tap(+d.i);
    });
    v.take = s => {
        const h = haltOf(s), find = (k) => ways[k].stops.findIndex((x, i) => haltOf(x) === h && (p.on < 0 || i > p.on));
        let i = find(p.way);
        if (i < 0 && p.on < 0) {
            const k = ways.findIndex((_, k) => find(k) >= 0);
            if (k >= 0) {
                p.way = k;
                closest();
                v.update();
                i = find(k);
            }
        }
        if (i >= 0) {
            tap(i);
            list.children[i]?.scrollIntoView({ block: "nearest" });
        }
    };
    if (p.here)
        closest();
    else if (!offs)
        whereAmI(false).then(at => { if (!at || p.on >= 0)
            return; p.here = at; closest(); v.update(); if (current === v)
            show(); });
    return v;
}
// A stop: what comes next, one line per route and direction. Asked every few seconds while it is what the panel shows.
const ASK_MS = 5000;
// One line of a stop. walk: seconds to get there, 0 when we don't know where you are; buses that leave before that are crossed out
function lineRow(l, now, walk, lost, looking) {
    const mins = (t) => Math.round((t - now) / 60), say = (m) => m < 1 ? tr("Now", "Sekarang") : min(m), all = l.next, can = inTime(l, now, walk), gone = all.filter(x => !can.includes(x)).at(-1), more = can.slice(1).map(x => mins(x.t)).filter(m => m > 0);
    return `<button class="row next" type="button" data-line="${esc(l.route.id)}"${all.length ? ` data-next="${esc((can[0] || gone).bus)}"` : ""}>${badge(l.route)}<span class="main"><span class="name">${tr("to", "ke")} ${esc(l.to)}</span>${all.length ? "" : `<small>${lost ? tr("No live times right now", "Waktu live tidak tersedia") : looking ? tr("Finding its buses…", "Mencari busnya…") : l.starts ? tr("Starts here", "Berangkat dari sini") : tr("No bus on its way yet", "Belum ada bus yang menuju ke sini")}</small>`}</span>` +
        (!all.length ? `<span class="nx"><b>${tr("Every", "Setiap")} ${hm(l.every)}</b><small>${tr("Timetable", "Jadwal")}</small></span>` : can.length ? `<span class="nx"><b>${gone ? `<s title="${tr("Leaves before you get there", "Berangkat sebelum kamu sampai")}">${say(mins(gone.t))}</s>` : ""}<i></i>${say(mins(can[0].t))}</b>${more.length ? `<small>${tr("then", "lalu")} ${min(more.join(", "))}</small>` : ""}</span>`
            : `<span class="nx"><b><s>${say(mins(gone.t))}</s></b><small>${l.every ? `${tr("then every", "lalu setiap")} ${hm(l.every)}` : tr("too soon to reach", "tidak terkejar")}</small></span>`) + "</button>";
}
// A line of a stop where nothing runs yet: when it starts, by the timetable
const firstRow = (l, t) => `<button class="row next" type="button" data-line="${esc(l.route.id)}">${badge(l.route)}<span class="main"><span class="name">${tr("to", "ke")} ${esc(l.to)}</span></span><span class="nx"><b>${tr("From", "Mulai")} ${clock(t, 0)}</b><small>${tr("every", "setiap")} ${hm(l.every)}</small></span></button>`;
const nearName = (o) => o.name ? tr("Near ", "Dekat ") + placeName(o.name) : tr("Near you", "Di sekitar kamu");
// Stops near me: one card for each stop, or the question where you are
const FEW_LINES = 3;
function nearView(o) {
    const v = shell("stop", tr("All services", "Semua layanan"), "<h1></h1>", `<div class="where" hidden><p></p><label class="search">${ICON.search}<input type="search" autocomplete="off" spellcheck="false" aria-label="${tr("Where are you?", "Kamu di mana?")}" placeholder="${tr("Place, address or stop", "Tempat, alamat, atau halte")}"></label><div class="sug"></div><button class="pill" type="button" data-act="me">${tr("Use my location", "Pakai lokasi saya")}</button></div><div class="cards"></div><p class="note foot"></p>`);
    const input = v.$("input"), sug = v.$(".sug");
    let timer = 0, gone = false, busy = false;
    const suggest = () => {
        const q = input.value.trim(), l = q.length < 2 ? [] : placesLike(q);
        put(sug, l.map(p => `<button class="row" type="button" data-at="${p.at.join()}" data-name="${esc(p.name)}">${p.icon}<span class="main"><b>${esc(p.name)}</b><small>${esc(p.sub)}</small></span></button>`).join("") || (q.length < 2 ? "" : tripReady() ? `<div class="empty">${tr(`Nothing called “${esc(q)}”.`, `Tidak ada yang bernama “${esc(q)}”.`)}</div>` : greyRows(3, tr("Loading the places…", "Memuat daftar tempat…"), 34)));
        if (q.length > 1 && !tripReady())
            loadTrip().then(() => { if (tripReady() && current === v && input.value)
                suggest(); });
    };
    input.oninput = suggest;
    input.onkeydown = e => { if (e.key === "Enter")
        sug.querySelector("[data-at]")?.click(); };
    const ask = async () => {
        busy = true;
        if (o.stops.length && Date.now() / 1000 - o.looked > 60) {
            lookAround(o);
            syncMap();
        }
        const stops = o.stops, ids = stops.flatMap(n => n.h.ids);
        let got = o.got;
        if (ids.length && !document.hidden) {
            try {
                got = await askArrivals(ids, lite() ? wanted() : null);
                o.lost = false;
            }
            catch (e) {
                got = null;
                o.lost = true;
            }
        }
        busy = false;
        if (gone)
            return;
        if (stops === o.stops) {
            o.got = got;
            v.update();
        }
        timer = setTimeout(ask, !o.stops.length || stops !== o.stops ? 300 : o.got?.filling ? 2000 : ASK_MS);
    };
    v.fill = () => { if (!busy) {
        clearTimeout(timer);
        ask();
    } }; // other stops than before: ask at once
    v.top = o.top;
    v.leave = () => { gone = true; clearTimeout(timer); o.top = v.scroller.scrollTop; };
    v.update = () => {
        const now = Date.now() / 1000, asks = o.asking != null, list = asks ? [] : cards(o, now), looking = !o.lost && (!o.got || o.got.filling);
        put(v.$("h1"), `<b>${esc(nearName(o))}.</b> ${asks ? tr("Where are you?", "Kamu di mana?") : o.failed ? "" : !o.at ? tr("Finding you…", "Mencari lokasi kamu…") : !o.ready ? tr("Finding stops…", "Mencari halte…") : tr("Closest stops first.", "Mulai dari halte terdekat.")}`);
        v.$(".where").hidden = !asks;
        if (asks)
            put(v.$(".where p"), `${esc(tr(...o.asking))} ${tr("Tap the map where you are, or type a place.", "Ketuk posisi kamu di peta, atau ketik tempatnya.")}`);
        else if (input.value) {
            input.value = "";
            put(sug, "");
        }
        put(v.$(".cards"), o.failed ? `<div class="group empty">${tr("The walking map could not be loaded. Reload the page to try again.", "Peta jalan kaki gagal dimuat. Muat ulang halaman untuk mencoba lagi.")}</div>` : asks ? "" : !o.at || !o.ready ? greyCards(o.at ? tr("Finding stops…", "Mencari halte…") : tr("Finding you…", "Mencari lokasi kamu…")) : list.map(c => {
            const few = o.open.has(c.h.key) || c.lines.length <= FEW_LINES + 1 ? c.lines : c.lines.slice(0, FEW_LINES);
            return `<div class="group" data-card="${esc(c.h.key)}"><button class="row stopcard" type="button" data-stop="${esc(c.h.key)}"><span class="main"><b>${esc(D.stops[c.h.key][0])}</b><small>${kindName(c.h.kind)}</small></span><span class="walk">${onFoot(c) ? ICON.walk : ""}${away(c)}</span></button>${few.map(l => c.from ? firstRow(l, c.from) : lineRow(l, now, onFoot(c) ? c.secs : 0, o.lost, looking)).join("")}` +
                (few.length < c.lines.length ? `<button class="row more" type="button" data-more="${esc(c.h.key)}">${tr(`${c.lines.length - few.length} more`, `${c.lines.length - few.length} lagi`)}</button>` : c.from === 0 ? `<div class="same">${tr("No buses in the next day", "Tidak ada bus dalam sehari ke depan")}</div>` : c.same ? `<div class="same">${c.lines.length ? tr(`And ${c.same} more, also at closer stops`, `Dan ${c.same} lagi, juga ada di halte yang lebih dekat`) : tr("Same buses as the closer stops", "Bus yang sama dengan halte yang lebih dekat")}</div>` : "") + "</div>";
        }).join(""));
        if (litStop)
            litCard();
        put(v.$(".foot"), asks || o.failed || !o.at ? "" : (list.some(c => c.lines.some(l => l.next.length)) ? `<i></i>${tr("A real bus on its way. <s>Crossed out</s>: it leaves before you get there.", "Busnya sudah di jalan menuju ke sini. <s>Dicoret</s>: berangkat sebelum kamu sampai.")}<br>` : "") + (o.name ? `<button type="button" data-act="me">${tr("Use my location", "Pakai lokasi saya")}</button>` : `${o.off > 250 ? tr(`Your location can be off by about ${far(o.off)}. `, `Lokasi kamu bisa meleset sekitar ${far(o.off)}. `) : ""}<button type="button" data-act="where">${tr("Wrong place?", "Lokasinya salah?")}</button>`));
        if (list.length !== o.shown.length || list.some((c, i) => c.h !== o.shown[i])) {
            o.shown = list.map(c => c.h);
            syncMap();
        }
    };
    ask();
    return v;
}
function stopView(o) {
    const h = o.h, name = D.stops[h.key][0];
    const v = shell("stop", o.from ? tr("Route ", "Rute ") + routeById.get(o.from).short : near ? nearName(near) : tripOn ? tr("Your trip", "Perjalanan kamu") : service || (query.home ? tr("Search results", "Hasil pencarian") : tr("All services", "Semua layanan")), `<h1></h1><div class="acts two"><button class="pill" type="button" data-end="from">${tr("From here", "Dari sini")}</button><button class="pill" type="button" data-end="to">${tr("To here", "Ke sini")}</button></div>`, `<h2>${tr("Next buses", "Bus berikutnya")}</h2><div class="group board"></div><div class="off" hidden></div><p class="note"></p>`);
    let timer = 0, gone = false;
    const ask = async () => {
        if (!document.hidden) {
            try {
                o.got = await askArrivals(h.ids, lite() ? h.routes.map(r => r.id) : null);
                o.lost = false;
            }
            catch (e) {
                o.got = null;
                o.lost = true;
            }
        }
        if (gone)
            return;
        v.update();
        timer = setTimeout(ask, o.got?.filling ? 2000 : ASK_MS);
    };
    v.leave = () => { gone = true; clearTimeout(timer); };
    v.update = () => {
        const now = Date.now() / 1000, { lines, off } = boardOf(h, o.got, now), looking = !o.lost && (!o.got || o.got.filling);
        const n = near?.stops.find(x => x.h === h);
        put(v.$("h1"), `<b>${esc(name)}.</b> ${kindName(h.kind)}${n ? `, ${onFoot(n) ? tr(`${away(n)} walk`, `jalan kaki ${away(n)}`) : tr(`${away(n)} away`, `${away(n)} dari sini`)}` : ""}.`);
        put(v.$(".board"), lines.map(l => lineRow(l, now, n && onFoot(n) ? n.secs : 0, o.lost, looking)).join("") || (looking ? greyRows(3, tr("Finding buses…", "Mencari bus…")) : `<div class="empty">${tr("Nothing runs from here right now.", "Tidak ada bus dari sini saat ini.")}</div>`));
        const list = v.$(".off");
        list.hidden = !off.length || looking && !lines.length;
        put(list, `<h2>${tr("Not running now", "Sedang tidak beroperasi")}</h2><div class="chips">${off.map(r => `<button type="button" data-route="${esc(r.id)}">${badge(r)}</button>`).join("")}</div>`);
        put(v.$(".note"), lines.some(l => l.next.length) ? "<i></i>" + tr("A real bus on its way", "Busnya sudah di jalan menuju ke sini") : "");
    };
    ask();
    return v;
}
let aside = null; // the opened bus's camera card while a camera tapped on the map covers it
function busView(id) {
    const r = routeOfBus();
    const v = shell("line", halt ? halt.h.name : near ? nearName(near) : tripOn ? tr("Your trip", "Perjalanan kamu") : r ? tr("Route ", "Rute ") + r.short : tr("All services", "Semua layanan"), `<h1></h1><p class="heard"></p><p class="quiet" hidden></p><div class="acts"><button class="pill" type="button" data-act="follow"></button>${r ? `<button class="pill" type="button" data-act="image"></button>` : ""}</div>`, `<div class="ride"></div><div class="camgap" hidden></div><h2 class="camnext" hidden>${tr("Next cameras", "Kamera berikutnya")} <span></span></h2><div class="group camlist" hidden></div><h2>${tr("Details", "Detail")}</h2><div class="group info"></div>`);
    v.cam = camCard(true);
    v.$(".ride").append(v.cam.el);
    v.ride = { cur: null, pinned: false, late: 0 };
    if (aside?.id === id) {
        v.ride = { ...aside.ride, late: 0 };
        v.cam.watch = aside.watch;
    } // back from a camera tapped on the map: go on as before
    aside = null;
    v.leave = () => { aside = camOpen != null ? { id, ride: v.ride, watch: v.cam.watch } : null; player.stop(); selCam(null); };
    v.update = () => {
        const e = fleet.get(id), b = e.b, age = ageOf(b), on = age <= LIVE_AGE;
        ride(v, e, on);
        put(v.$("h1"), `${r ? badge(r) : ""} <b class="id">${esc(b.id)}.</b> ${on ? tr("To ", "Ke ") + esc(b.head || tr("an unlisted stop", "halte yang tidak terdaftar")) + "." : tr("No longer reporting.", "Tidak lagi mengirim posisi.")}`);
        v.$(".heard").hidden = !on;
        put(v.$(".heard"), `<i></i>${tr("Last update", "Update terakhir")} ${earlier(age)}`); // in the blue top, always in view (owner's pick, "A"); a silent bus gets the longer text instead
        v.$(".quiet").hidden = on;
        if (!on)
            put(v.$(".quiet"), tr(`Quiet for ${ago(age)}. Buses are hidden from the map after ${quiet()} without a report.`, `Tanpa kabar selama ${ago(age)}. Bus disembunyikan dari peta setelah ${quiet()} tanpa kabar.`));
        // The stops ahead, with their times, are on the live diagram; only when it isn't on screen does the next one show here
        const u = ((b.ups || []).find(x => x && x[1]) || (b.next ? [null, b.next, b.eta] : null));
        const nextStop = !u || (document.body.classList.contains("img") && shownMode() === "live") ? "" :
            esc(u[1]) + (u[2] == null ? tr(", here now", ", sedang di sini") : u[2] < 1 ? tr(", now", ", sekarang") : ` · ${clock(b.recv, u[2])} · ${min(u[2])}`);
        const trip = r && r.trips.find(t => t.id === b.trip);
        const plan = trip && trip.freq.length ? trip.freq.map(x => `${tr("Every", "Setiap")} ${hm(x[2])}, ${esc(x[0])}–${esc(x[1])}`).join("<br>") + "<br>" + esc(daysLabel(D.services[trip.svc] || trip.svc)) : "";
        put(v.$(".info"), [[tr("Next stop", "Halte berikutnya"), on && nextStop], [tr("Speed", "Kecepatan"), on && speedText(e)], [tr("Route", "Rute"), r ? esc(dash(r.long)) : tr("Not in the schedule", "Tidak ada di jadwal")], [tr("Service", "Layanan"), esc(b.type)], [tr("Vehicle", "Kendaraan"), vehicleName(vehicleOf(b.id, b.type))], [tr("Direction", "Arah"), esc(b.dir ? b.dir[0].toUpperCase() + b.dir.slice(1) : "")], [tr("Scheduled", "Jadwal"), plan], [tr("Passengers", "Penumpang"), esc(b.pax)],
            [tr("Facing", "Menghadap"), facing(fleet.get(b.id))], [tr("Position", "Posisi"), `${b.lat.toFixed(5)}, ${b.lon.toFixed(5)}`], [tr("Trip", "Perjalanan"), esc(b.trip)]].filter(x => x[1]).map(([a, c]) => `<div class="kv"><span>${a}</span><span>${c}</span></div>`).join(""));
        const f = v.$('[data-act="follow"]');
        f.textContent = follow ? tr("Following", "Mengikuti") : tr("Follow", "Ikuti");
        f.classList.toggle("on", !follow);
        f.setAttribute("aria-pressed", String(follow));
        imageButton(v.$('[data-act="image"]'));
    };
    return v;
}
// ============================== traffic cameras in the panel ==============================
// The card: the video, its name and a line under it, the views of the spot (some junctions have 2 to 7) and, for a bus, a pin.
// Tap to play (owner, 2026-12-17: as light as possible). A camera first shows one still picture (where its source has one) and
// a play button; nothing streams until it is tapped. After that the card keeps playing as it moves on to the next cameras, until
// stop is pressed or the bus (or camera) is left: `watch` lives on the card, and the card lives as long as its panel.
// PLAY is optically centred: the triangle's middle of mass, not its box, sits on the circle's centre
const PLAY = svg('<path d="M6.100 2.500v15l13-7.500z" fill="currentColor" stroke="none"/>', 36), STOP = svg('<rect x="5.500" y="5.500" width="9" height="9" rx="1.500" fill="currentColor" stroke="none"/>', 14);
function camCard(pin) {
    const el = document.createElement("div");
    el.className = "camcard";
    el.innerHTML = `<div class="vid"><video class="on" muted playsinline disablepictureinpicture></video><video muted playsinline disablepictureinpicture></video><img class="still" alt="" hidden>${LINE}<span class="live"></span>
    <button class="playbtn" type="button" data-act="camplay"><span>${PLAY}</span>${tr("Watch live", "Tonton live")}<small>${tr("3–30 MB a minute", "3–30 MB per menit")}</small></button><button class="stopbtn" type="button" data-act="camstop" aria-label="${tr("Stop the video", "Hentikan video")}" title="${tr("Stop the video", "Hentikan video")}">${STOP}</button>
    <div class="vfoot"><b></b><small></small></div><p class="msg" hidden></p></div>
    <div class="under"><div class="seg views"></div>${pin ? `<button class="round pin" type="button" data-act="pin" aria-pressed="false" title="${tr("Keep this camera", "Tetap di kamera ini")}">${ICON.pin}</button>` : ""}</div>`;
    const q = (s) => el.querySelector(s), [v1, v2] = el.querySelectorAll("video"), img = q(".still");
    const c = { el, spot: null, view: 0, watch: false, pic: null,
        show(sp, view, name, sub) {
            c.spot = sp;
            c.view = view;
            put(q(".views"), sp.v.length > 1 ? sp.v.map((_, k) => `<button type="button" data-view="${k}" class="${k === view ? "on" : ""}" aria-pressed="${k === view}">${tr("View", "Sudut")} ${k + 1}</button>`).join("") : "");
            q(".views").hidden = sp.v.length < 2;
            put(q(".vfoot b"), esc(name));
            put(q(".vfoot small"), esc(sub));
            const id = sp.v[view];
            if (c.watch) {
                player.bind(v1, v2);
                if (!document.hidden && !hide1) {
                    player.play(id);
                    playing();
                }
            }
            else if (player.cam)
                player.stop();
            if (c.pic?.id !== id && (!c.watch || player.state === "loading")) { // this camera's picture: one download, not a stream. Also while its first video starts
                c.pic = { id, at: 0 };
                img.hidden = true;
                img.removeAttribute("src");
                const none = () => { if (c.pic?.id === id) {
                    c.pic.none = true;
                    c.paint();
                } };
                stillOf(id).then(s => { if (c.pic?.id !== id || c.pic.done)
                    return; if (!s) {
                    none();
                    return;
                } img.onerror = none; img.onload = () => { if (c.pic?.id === id && !c.pic.done) {
                    c.pic.at = s.at;
                    img.hidden = false;
                    c.paint();
                } }; img.src = s.url; });
            }
            c.paint();
        },
        paint() {
            el.classList.toggle("watching", c.watch);
            const wait = c.watch ? null : c.pic, on = q(".vid").classList;
            on.toggle("fetching", !!wait && !wait.at && !wait.none); // its picture is on its way
            if (!c.watch) {
                const age = c.pic?.at ? Math.round((Date.now() - c.pic.at) / 1000) : null;
                put(q(".live"), age == null ? "" : `${tr("Picture", "Gambar")} <em>· ${age < 5 ? tr("just now", "baru saja") : earlier(age)}</em>`);
                q(".live").className = "live pic";
                q(".live").hidden = age == null;
                on.remove("frozen", "starting");
                q(".msg").hidden = true;
                return;
            }
            const id = c.spot?.v[c.view], st = player.cam === id ? player.state : "loading", lag = player.lag(), behind = lag == null && player.slow ? tr("10–30 seconds", "10–30 detik") : lag == null || lag < 4 ? tr("a few seconds", "beberapa detik") : sec(Math.round(lag));
            if (st === "playing" && c.pic) {
                c.pic.at = 0;
                c.pic.done = true;
            } // from now on its own last frame is newer
            img.hidden = !(st === "loading" && c.pic?.id === id && c.pic.at);
            q(".live").hidden = false; // a stream takes 4-8 s to start: its picture stays meanwhile
            put(q(".live"), st === "playing" ? `${"LIVE"} <em>· ${tr(`${behind} behind`, `terlambat ${behind}`)}${pin && lag != null && Math.abs(lag - behindAt(performance.now())) < 1.5 ? tr(", like the map", ", seperti peta") : ""}</em>` : st === "error" ? player.full(id) ? tr("BUSY", "PENUH") : "OFFLINE" : st === "switching" ? tr("Loading next camera", "Memuat kamera berikutnya") : tr("Loading", "Memuat"));
            q(".live").className = "live " + st;
            on.toggle("frozen", st === "switching");
            on.toggle("starting", st === "loading" || st === "switching");
            q(".msg").hidden = st !== "error";
            q(".msg").textContent = player.full(id) ? tr("Too many people are watching cameras right now. Try again in a minute.", "Terlalu banyak orang sedang menonton kamera. Coba lagi sebentar lagi.") : tr("This camera isn't sending video right now.", "Kamera ini sedang tidak mengirim video.");
        },
    };
    return c;
}
player.onchange = () => current?.cam?.paint();
const GAP = 3000; // metres: further than this, the card waits instead of showing a camera the bus won't reach for a while
const PAST = 60; // metres: the bus is out of the picture once it is this far past the camera
const IN = 50, OUT = 25; // metres before and after the camera where most buses are in the picture (93 passes looked at, 2026-12-20)
const SOON = 45; // seconds before the bus gets there that the next camera starts loading
const samePass = (a, b) => a && b && a.spot === b.spot && Math.abs(a.d - b.d) < 400; // by distance ahead, not place on the road: a bus can switch roads (see roadOf)
// The camera the bus is driving towards, counted from where the map has the bus (the video is held to that same moment, see BEHIND in buses.ts).
// Only the line under its name counts from the moment the video really shows, as a first video needs a while to get there: "passing now" is when
// the bus is in the picture. Once it is PAST the camera, the card moves on to the next one, as soon as that one plays.
function ride(v, e, on) {
    const R = v.ride, now = performance.now(), lag = player.lag(), box = v.$(".ride"), gap = v.$(".camgap"), head = v.$(".camnext"), rows = v.$(".camlist");
    delayMap(lag != null && player.slow ? Math.min(25, Math.max(BEHIND, lag)) : BEHIND); // a toll camera can't keep up with the map, so the map waits for it
    const all = on ? camsAhead(e, now, behindAt(now)) : null;
    if (!all && on && R.cur && now - (R.lost ||= now) < 20000) { // off its road for a moment (a detour, a GPS jump): leave the picture alone
        if (v.cam.watch && !player.cam && !box.hidden)
            v.cam.show(R.cur.spot, R.view, R.cur.spot.n, ""); // play was tapped just now
        return;
    }
    if (all)
        R.lost = 0;
    if (!all) { // quiet, or nowhere near any road of its route: say so rather than leave a hole
        box.hidden = head.hidden = rows.hidden = true;
        gap.hidden = !on;
        if (player.cam)
            player.stop();
        selCam(null);
        put(gap, `${camGlyph(26)}<b>${tr("No camera for now", "Belum ada kamera")}</b>${tr("This bus is away from its route's roads, so it is not clear which camera it will pass.", "Bus ini berada di luar jalan rutenya, jadi belum jelas kamera mana yang akan dilewati.")}`);
        return;
    }
    // The same pass as before: the nearest to where it was, as a road can pass one camera twice
    const kept = R.cur && all.filter(p => samePass(p, R.cur)).sort((a, b) => Math.abs(a.d - R.cur.d) - Math.abs(b.d - R.cur.d))[0];
    if (R.pinned && !kept)
        R.pinned = false; // its trip changed, and the kept camera is not on the new one
    const list = v.cam.watch ? all.filter(p => R.pinned && p === kept || !player.failed(p.spot.v[p.view])) : all; // cameras that gave no picture just now are skipped
    let cur = list.includes(kept) ? kept : null;
    const then = list.find(p => p.d > Math.max(-25, cur ? cur.d : -25) && p !== cur); // the one after it
    if (R.pinned)
        player.prepare(null);
    else {
        const nearer = list.find(p => p.d > 0);
        const past = cur && cur.d < -(then ? Math.min(PAST, (then.d - cur.d) / 2) : PAST), near = then && then.d < GAP, id = (near && then.spot.v[then.view]); // only used when near
        // once it is loading it stays, so a time that wavers around SOON doesn't drop it and start over
        if (v.cam.watch)
            player.prepare(near && (past || then.d < 300 || secondsAtMost(e, then.d) < (player.has(id) ? SOON * 2 : SOON)) ? id : null);
        if (!past)
            R.late = 0;
        if (!cur)
            cur = then || null;
        else if (cur.d > 0 && nearer && nearer.d < cur.d)
            cur = nearer; // it jumped back, or the first one was picked from far away
        else if (past) { // moving on: the old one plays until the next is ready, 10 s at most
            R.late ||= now;
            if (!v.cam.watch || !near || player.ready(id) || now - R.late > (player.state === "playing" ? 10000 : 3000)) {
                cur = then || null;
                R.late = 0;
            }
        }
    }
    if (cur !== kept)
        R.eager = false;
    if (cur !== kept || cur?.view !== R.cur?.view)
        R.view = cur ? cur.view : 0; // the view that shows this side of the road
    R.cur = cur;
    player.due = cur ? Math.max(4, cur.d > 0 ? secondsAtMost(e, cur.d) - 4 : 0) : null;
    const waiting = !cur || (!R.pinned && !R.eager && cur.d > GAP);
    box.hidden = waiting;
    gap.hidden = !waiting;
    if (waiting) {
        if (player.cam)
            player.stop();
        selCam(null);
        put(gap, !cur && all.some(p => p.d > -25 && !list.includes(p)) ? `${camGlyph(26)}<b>${all.some(p => player.full(p.spot.v[p.view])) ? tr("Too many people are watching cameras", "Terlalu banyak orang sedang menonton kamera") : tr("The cameras ahead aren't sending video", "Kamera di depan tidak mengirim video")}</b>${tr("They are tried again in a minute.", "Dicoba lagi dalam semenit.")}` : !all.length ? `${camGlyph(26)}<b>${tr("No traffic cameras on this trip", "Tidak ada kamera lalu lintas di perjalanan ini")}</b>` : !cur ? `${camGlyph(26)}<b>${tr("No more cameras on this trip", "Tidak ada kamera lagi di perjalanan ini")}</b>` :
            `${camGlyph(26)}<b>${tr(`No camera for ${far(cur.d)}`, `Tidak ada kamera sampai ${far(cur.d)} lagi`)}</b>${tr("Next", "Berikutnya")}: ${esc(cur.spot.n)}, ${soon(secondsTo(e, cur.d))}<button class="pill" type="button" data-act="camwatch">${tr("Watch now", "Tonton sekarang")}</button>`);
    }
    else {
        const d = (lag != null && camsAhead(e, now, lag)?.find(p => p.spot === cur.spot && Math.abs(p.s - cur.s) < 1))?.d ?? cur.d; // in the video
        const sub = d > IN ? `${tr(`in ${far(d)}`, `${far(d)} lagi`)} · ${soon(secondsTo(e, d))}` : d > -OUT ? tr("Bus is passing now", "Bus sedang lewat") : d > -PAST ? tr("Bus just passed", "Bus baru saja lewat") : tr(`Bus passed here, ${far(-d)} back`, `Bus sudah lewat, ${far(-d)} di belakang`);
        v.cam.show(cur.spot, Math.min(R.view, cur.spot.v.length - 1), cur.spot.n, sub);
        const pin = v.$(".pin");
        pin.classList.toggle("on", R.pinned);
        pin.setAttribute("aria-pressed", String(R.pinned));
        pin.title = R.pinned ? tr("Follow the bus again", "Ikuti bus lagi") : tr("Keep this camera", "Tetap di kamera ini");
        selCam(cur.spot);
    }
    const next = list.filter(p => p.d > Math.max(-25, cur ? cur.d : -25) && p !== cur);
    head.hidden = rows.hidden = !next.length;
    put(head.querySelector("span"), next.length > 3 ? `· ${next.length} ${tr("on the way", "di sepanjang jalan")}` : "");
    put(rows, next.slice(0, 3).map(p => `<button class="camrow" type="button" data-spot="${p.spot.i}" data-s="${p.s.toFixed(1)}">${camGlyph(18)}<span>${esc(p.spot.n)}</span><time>${far(p.d)} · ${soon(secondsTo(e, p.d))}</time></button>`).join(""));
}
function camView(sp) {
    const back = bus || (route ? tr("Route ", "Rute ") + routeById.get(route).short : halt ? halt.h.name : near ? nearName(near) : service || (query.home ? tr("Search results", "Hasil pencarian") : tr("All services", "Semua layanan")));
    const rs = sp.r.map(id => routeById.get(id)).filter(Boolean).sort(byShort);
    const v = shell("stop", back, `<h1></h1>`, `<div class="ride"></div><h2>${tr("Routes past this camera", "Rute yang melewati kamera ini")} <span>${rs.length}</span></h2><div class="group">${rs.map(r => routeRow(r)).join("")}</div>
    <p class="note">${tr("Video from", "Video dari")} ${esc(sp.src || tr("the city's cameras", "kamera kota"))}. ${tr("Tap the picture to watch it live.", "Ketuk gambarnya untuk menonton live.")}</p>`);
    v.cam = camCard(false);
    v.$(".ride").append(v.cam.el);
    v.view = 0;
    v.leave = () => { player.stop(); selCam(null); };
    v.update = () => {
        put(v.$("h1"), `<b>${esc(sp.n)}.</b> ${tr("Traffic camera", "Kamera lalu lintas")}${sp.v.length > 1 ? `, ${sp.v.length} ${tr("views", "sudut")}` : ""}.`);
        v.cam.show(sp, v.view, sp.n, sp.src || "");
        selCam(sp);
    };
    return v;
}
function openCam(i) { if (camOpen === i)
    return; camOpen = i; peek(null); showView(1); }
document.addEventListener("visibilitychange", () => {
    if (D) {
        if (document.hidden)
            sawIt();
        else
            welcomeBack(visit());
    }
    if (!document.hidden)
        current?.update(); // first the camera the bus is at now, so the one from before isn't loaded again
    playing();
    if (!document.hidden && polled) {
        lookNow();
        pollNow();
    }
});
$("side").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b)
        return;
    const d = b.dataset;
    if (d.view && current.cam) {
        player.tapped();
        const k = +d.view;
        current.ride ? current.ride.view = k : current.view = k;
        current.update();
        return;
    }
    if (d.spot && current.ride) {
        const R = current.ride, p = camsAhead(fleet.get(bus))?.find(x => x.spot.i === +d.spot && Math.abs(x.s - +d.s) < 1);
        if (p) {
            player.tapped();
            R.cur = p;
            R.pinned = true;
            R.view = p.view;
            current.update();
        }
        return;
    }
    if (d.act === "pin" && current.ride) {
        current.ride.pinned = !current.ride.pinned;
        current.update();
        return;
    }
    if (d.act === "camwatch" && current.ride) {
        player.tapped();
        current.ride.eager = true;
        if (current.cam)
            current.cam.watch = true;
        current.update();
        return;
    } // now, however far; then on to the next as usual
    if (d.act === "camplay" && current.cam) {
        player.tapped();
        current.cam.watch = true;
        current.update();
        return;
    }
    if (d.act === "camstop" && current.cam) {
        current.cam.watch = false;
        current.cam.pic = null;
        player.stop();
        current.update();
        return;
    }
    if (d.act === "trip") {
        openTrip();
        return;
    }
    if (d.act === "near") {
        openNear();
        return;
    }
    if (near && d.act === "me") {
        near.at = null;
        near.stops = [];
        watchMe();
        syncMap();
        return;
    }
    if (near && d.act === "where") {
        near.asking = ["", ""];
        current.update();
        syncMap();
        return;
    }
    if (near && d.more) {
        near.open.add(d.more);
        current.update();
        return;
    }
    if (near && d.at) {
        moveNear(d.at.split(",").map(Number), d.name);
        return;
    }
    if (d.act === "howlive") {
        howLive();
        return;
    }
    if (d.way && tight.matches) {
        stepsOn = true;
        showView(1);
        return;
    } // trip.ts has chosen it already; on a phone or an upright iPad its steps are a level deeper
    if (d.end && halt) {
        openTrip(d.end, { name: halt.h.name, at: halt.h.at, stops: halt.h.ids });
        return;
    }
    if (d.act === "plan" && route) {
        go({ route }, { to: picks("on", "both", routeById.get(route)), dir: 1 });
        return;
    }
    if (d.stop) {
        openStop(d.stop);
        return;
    }
    if (d.line) {
        d.next && fleet.has(d.next) ? openBus(d.next) : openRoute(d.line, true);
        return;
    } // a line on a stop's board: its next bus, or the route when none is coming
    if (d.service)
        openService(d.service);
    else if (d.route)
        openRoute(d.route, true);
    else if (d.bus)
        openBus(d.bus);
    else if (d.act === "all") {
        current.all = true;
        current.fill?.();
        current.update();
    }
    else if (d.act === "up")
        up();
    else if (d.act === "hide")
        setHide1(true);
    else if (d.act === "image")
        setHide2(!mapHidden());
    else if (d.act === "follow")
        setFollow(!follow);
});
$("side").addEventListener("pointerover", e => { const d = e.target.closest("[data-route],[data-line],[data-pickroute]")?.dataset; peek(d?.route || d?.line || d?.pickroute || null, e.pointerType === "mouse"); });
$("side").addEventListener("pointerover", e => { if (e.pointerType === "mouse" && nearShown())
    lightStop(e.target.closest("[data-card]")?.dataset.card || "", "list"); });
$("side").addEventListener("pointerover", e => { if (e.pointerType === "mouse" && choosing())
    lightPick(e.target.closest("[data-ids]")?.dataset.ids || "", "list"); });
$("side").addEventListener("pointerleave", () => { peek(null); lightStop("", "list"); lightPick("", "list"); });
// ============================== layout: what covers the map ==============================
// The right-hand panel shows the route as our live diagram, or as the official picture.
let image = null, imageFor = null, imageIndex = 0; // image: the loaded official picture for the focused route, or null
let mode = "live";
try {
    if (localStorage.getItem("tj.mapMode") === "original")
        mode = "original";
}
catch (e) { }
const pictures = () => routeImages[route] || [];
const shownMode = () => mode === "original" && pictures().length ? "original" : "live";
const BAR = 56;
// Not enough width for two panels and a map between them (phones, an upright iPad): the route map stays closed until asked for, then lies over the map
const tight = matchMedia("(max-width: 1100px)");
let show2 = false; // asked for, on such a screen; forgotten at the next route
const mapHidden = () => tight.matches ? !show2 : hide2;
function layout(move = true) {
    const way = planning() && !!chosen() && !tight.matches, m = shownMode(), showImg = way || !!(route && !pick && !mapHidden() && (m === "live" ? lineInfo() : imageFor)), side = $("side"), s2 = $("side2"), g = sheet.matches ? 8 : 16;
    document.body.classList.toggle("hide1", hide1);
    document.body.classList.toggle("img", showImg);
    if (route)
        s2.dataset.mode = m;
    else if (way)
        s2.dataset.mode = "trip";
    $("side").inert = hide1 || !!picking() && sheet.matches;
    s2.inert = !showImg;
    paintSheet();
    if (showImg && !sheet.matches) { // the live map: as wide as the list on the left; an official picture: exactly as wide as it needs, so no empty strip beside it
        const most = side.offsetWidth;
        s2.style.width = Math.round(Math.max(280, Math.min(520, innerWidth * .36, (innerHeight - 2 * g - BAR) * (viewer.ratio || .4)))) + "px";
        if (m === "live" || way)
            s2.style.width = Math.min(most, innerWidth * .36) + "px";
        if (tight.matches)
            s2.style.width = Math.min(m === "live" ? most : 420, innerWidth - side.offsetLeft - side.offsetWidth - 2 * g) + "px";
    }
    const next = { left: hide1 || sheet.matches ? 0 : side.offsetLeft + side.offsetWidth, right: showImg && !tight.matches ? parseInt(s2.style.width) + g : 0, top: planning() && chosen() && !$("wxbar").hidden ? $("wxbar").offsetHeight + g : 0, bottom: picking() ? cardRoom() : sheet.matches && !hide1 ? covers() : 0 };
    const st = document.documentElement.style;
    st.setProperty("--in-l", next.left + "px");
    st.setProperty("--in-r", next.right + "px");
    st.setProperty("--in-b", next.bottom + "px");
    setInset(next, move);
    placeWx();
}
const save = (k, v) => { try {
    localStorage.setItem(k, v ? "1" : "0");
}
catch (e) { } };
function setHide1(v) { hide1 = v; save("tj.hideList", v); if (!v)
    current?.update(); playing(); pillText(); layout(); (v ? $("show1") : current?.$("button"))?.focus({ preventScroll: true }); }
function setHide2(v) { if (tight.matches)
    show2 = !v;
else {
    hide2 = v;
    save("tj.hideImage", v);
} layout(); current.update(); }
function pillText() {
    const r = route && routeById.get(route);
    put($("show1"), ICON.side + (r ? badge(r) : "") + `<span>${esc(bus || (r ? dash(r.long) : halt ? halt.h.name : near ? nearName(near) : tripOn ? tr("Your trip", "Perjalanan kamu") : service || "Keliling Jakarta"))}</span>`);
}
function imageButton(b) {
    if (!b)
        return;
    b.textContent = mapHidden() ? tr("Show route map", "Lihat peta rute") : tr("Hide route map", "Tutup peta rute");
}
const waiting = (on) => { $("imgbox").classList.toggle("waiting", on); };
$("imgbox").insertAdjacentHTML("beforeend", LINE);
// Gets the panel ready before the camera moves, so it opens at its final width and the camera moves only once.
function openMap(id, index = 0) {
    showLine(id ? routeById.get(id) : null);
    updateLine(bus);
    paintMode();
    if (!id || shownMode() === "live") {
        if (imageFor !== id)
            imageFor = image = null;
        layout(false);
        return Promise.resolve();
    }
    if (id === imageFor && index === imageIndex && image) {
        layout(false);
        return Promise.resolve();
    }
    imageFor = id;
    imageIndex = index;
    image = null;
    paintMode();
    const list = pictures(), tabs = $("imgtabs"), im = new Image();
    im.src = "/route-images/" + encodeURIComponent(list[index].file);
    let late = false; // slow picture: the panel opens with the loading line in it, and the camera goes first
    const ready = im.decode().then(() => {
        if (imageFor !== id || imageIndex !== index)
            return;
        image = im;
        waiting(false);
        tabs.hidden = list.length < 2; // a few routes have two maps, e.g. Mikrotrans and Layanan AMARI
        put(tabs, list.map((x, i) => `<button type="button" data-i="${i}" class="${i === index ? "on" : ""}">${esc(x.label)}</button>`).join(""));
        layout(late);
        viewer.show(im, mapAlt(id));
    }).catch(() => { if (imageFor === id && imageIndex === index) {
        waiting(false);
        mode = "live";
        paintMode();
        layout(late);
    } });
    return Promise.race([ready, new Promise(r => setTimeout(() => { late = true; if (!image && imageFor === id && imageIndex === index) {
            waiting(true);
            layout(false);
        } r(); }, 250))]);
}
const mapAlt = (id) => tr("Official map of route ", "Peta resmi rute ") + routeById.get(id).short;
function paintMode() {
    const old = route && shownMode() === "original" ? pictures()[imageIndex]?.old : "";
    $("oldcode").hidden = !old;
    if (old)
        $("oldcode").textContent = tr(`This picture still has the old code (${old})`, `Gambar masih memakai kode lama (${old})`);
    $("mapmode").querySelectorAll("button").forEach(b => {
        const on = b.dataset.v === shownMode();
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
        if (b.dataset.v === "original") {
            b.disabled = !!route && !pictures().length;
            b.title = b.disabled ? tr("There is no official map for this route", "Tidak ada peta resmi untuk rute ini") : "";
        }
    });
}
$("mapmode").onclick = e => {
    const b = e.target.closest("button");
    if (!b || b.dataset.v === shownMode())
        return;
    mode = b.dataset.v;
    try {
        localStorage.setItem("tj.mapMode", mode);
    }
    catch (err) { }
    const id = route;
    openMap(id).then(() => { if (route === id)
        map.easeTo({ ...pose(), duration: 500, easing: ease }); });
};
$("imgtabs").onclick = e => { const b = e.target.closest("[data-i]"); if (b)
    openMap(route, +b.dataset.i); };
onLineClick(id => openBus(id), center => { if (follow)
    setFollow(false); map.flyTo({ center, zoom: Math.max(map.getZoom(), 15), ...pose(), duration: 1000, curve: 1.25, easing: ease }); });
$("hide2").onclick = () => setHide2(true);
$("show1").onclick = () => setHide1(false);
onStage(() => { layout(); playing(); });
const playing = () => player.pause(document.hidden || hide1 || sheet.matches && stageNow() === "low"); // a low panel hides the video
// ============================== follow a bus ==============================
// Two ways: the map turns so the bus always heads up the screen (like car navigation), or the map stays as it is. Both keep the bus in place.
let zoomTo = null, turning = true, cam = null; // cam: the follow camera between frames
try {
    turning = localStorage.getItem("tj.follow") !== "fixed";
}
catch (e) { }
let preferred = turning; // turning by hand only lasts until you follow the next bus
const ahead = (e) => { const h = headingAt(e, performance.now(), 30); return h < -50 ? map.getBearing() : h * 180 / Math.PI; }; // degrees; looks 30 m up and down the road, so it is calm
const angle = (d) => ((d + 180) % 360 + 360) % 360 - 180;
function paintFollow() {
    $("followbar").classList.toggle("on", follow);
    $("followbar").inert = !follow;
    $("followbar").querySelectorAll("button").forEach(b => { const on = (b.dataset.v === "turn") === turning; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
    $("c-north").hidden = !tilted && !(follow && turning);
    placeWx();
}
let aim = 0; // the zoom it is on its way to
function setFollow(v, ease2 = true, zoom) {
    const was = follow && turning, fresh = !follow, by = zoomTo;
    if (v && !follow)
        turning = preferred;
    follow = v;
    cam = null;
    zoomTo = null;
    v ? map.scrollZoom.enable({ around: "center" }) : map.scrollZoom.enable();
    if (v) {
        const e = fleet.get(bus);
        if (turning)
            setChase(ahead(e));
        else
            endChase(false);
        // Close enough to see the bus and its lane. Switching between the two ways keeps the zoom you chose
        aim = zoom ?? (fresh ? Math.max(map.getZoom(), tilted ? 17.2 : 17) : by ?? (map.isMoving() ? aim : map.getZoom()));
        map.easeTo({ center: lngLatOf(e), zoom: aim, ...pose(), duration: 1000, easing: ease });
    }
    else if (was) {
        endChase(true);
        ease2 ? settle() : map.once("moveend", () => { if (!follow && !map.isMoving())
            settle(); });
    } // after a drag, wait until it is over
    paintFollow();
    current.update();
}
function setTurning(v) {
    if (v === turning)
        return;
    turning = preferred = v;
    try {
        localStorage.setItem("tj.follow", v ? "turn" : "fixed");
    }
    catch (e) { }
    if (follow)
        setFollow(true);
    else
        paintFollow();
}
function holdMap() {
    if (!follow || !turning)
        return;
    turning = false;
    endChase(true);
    cam = null;
    paintFollow();
}
$("followbar").onclick = e => { const b = e.target.closest("button"); if (b)
    setTurning(b.dataset.v === "turn"); };
map.on("rotatestart", e => { if (e.originalEvent)
    holdMap(); });
map.on("dragstart", () => { if (follow)
    setFollow(false, false); });
// Once per frame. `x, y` is how far the camera still is from the bus; it fades to nothing, so zooming or a jump in the feed never makes it snap.
busLayer.beforeFrame = () => {
    tagBus(planning());
    if (!follow || !bus || map.isMoving()) {
        cam = null;
        return;
    }
    const now = performance.now(), e = fleet.get(bus), p = posAt(e, now), v = viewNow();
    if (!cam)
        cam = { x: v.cx - p[0], y: v.cy - p[1], p, t: now, hop: e.hop?.at };
    const dt = Math.min(100, now - cam.t), k = Math.exp(-dt / 220), z = map.getZoom(), to = {};
    if (e.hop?.at !== cam.hop || Math.hypot(p[0] - cam.p[0], p[1] - cam.p[1]) * v.world > 60) {
        cam.hop = e.hop?.at;
        cam.x += cam.p[0] - p[0];
        cam.y += cam.p[1] - p[1];
    }
    cam.x *= k;
    cam.y *= k;
    cam.p = p;
    cam.t = now;
    const x = p[0] + cam.x, y = p[1] + cam.y;
    let go = Math.hypot(x - v.cx, y - v.cy) * v.world > .02;
    if (turning) {
        const b = map.getBearing(), d = angle(ahead(e) - b);
        if (Math.abs(d) > .02) {
            to.bearing = b + d * (1 - Math.exp(-dt / 650));
            setChase(to.bearing);
            go = true;
        }
    }
    else {
        const b = map.getBearing(), d = angle(pose().bearing - b);
        if (Math.abs(d) > .02) {
            to.bearing = b + d * (1 - k);
            go = true;
        }
    }
    const top = map.getPadding().top, want = pose().padding;
    if (Math.abs(want.top - top) > .2) {
        to.padding = { ...want, top: want.top + (top - want.top) * k };
        go = true;
    }
    if (zoomTo != null) {
        const d = zoomTo - z;
        if (Math.abs(d) < .002)
            zoomTo = null;
        else {
            to.zoom = z + d * (1 - Math.exp(-dt / 110));
            go = true;
        }
    }
    if (go)
        map.jumpTo({ center: new maplibregl.MercatorCoordinate(x + ORIGIN[0], y + ORIGIN[1]).toLngLat(), ...to });
};
// ============================== pointer on the map ==============================
const tip = $("tip"), canvas = map.getCanvas();
let pt = null, hoverRaf = 0, hoverKey = "";
function lineAt(p, r = 5) {
    if (planning() && pick?.step !== "route")
        return undefined; // planning a trip: a click is a place, not a route
    const hit = map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ["sel", "routes"] })[0];
    return hit && hit.properties;
}
// Where icons overlap, the one whose middle is closest to the mouse or finger, not whichever is drawn on top
function iconAt(p, r, source, layers) {
    if (!map.getSource(source))
        return null;
    const far = (g) => { const q = map.project(g.coordinates); return Math.hypot(q.x - p.x, q.y - p.y); };
    return map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers }).map(f => ({ f, d: far(f.geometry) })).sort((a, b) => a.d - b.d)[0]?.f.properties ?? null;
}
function camAt(p) { const c = iconAt(p, 7, "cams", ["cam-sel", "cam-icons"]); return c && spotAt(c.i); }
function stopAt(p) { return iconAt(p, 6, "stops", ["stop-icons", "stop-ends"]); }
// Text colour on a route's own colour: the official one, unless it is too faint for small text (white on the light greens is).
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const inkOn = (r) => contrast(r.color, r.text) >= 4 ? r.text : ["#ffffff", "#1d1d1f"].sort((a, b) => contrast(r.color, b) - contrast(r.color, a))[0];
function usualModel(r) {
    const k = new Map();
    let best = null;
    fleet.forEach(e => { if (e.b.route === r.id && isLive(e.b))
        k.set(e.kind, (k.get(e.kind) || 0) + 1); });
    k.forEach((c, kind) => { if (best == null || c > k.get(best))
        best = kind; });
    return best == null ? vehicleOf("", r.type) : MODELS[best];
}
// Tooltip: a title band (the route's colour, or grey for a stop) over a plain body. Bus, line and stop share the layout.
const band = (r, txt) => `<div class="band"${r ? ` style="background:${r.color};color:${inkOn(r)}"` : ""}>${txt}</div>`;
const routeBand = (r, id) => band(r, r ? `<b class="code">${esc(r.short)}</b><span>${esc(dash(r.long))}</span>` : `<b class="code">${esc(id || "?")}</b>`);
const tipBody = (model, txt) => `<div class="body">${model ? `<i class="veh" style="background-image:url(${sideUrl(model)})"></i>` : ""}<span>${txt}</span></div>`;
// How fast a bus is going: buses.ts measures it from how far it moved between its last two reports (the feed has no speed).
// Buses on screen report every ~5-10 s, elsewhere every 30-60 s, or minutes when the feed is slow, so those are an average over that time.
// "" when unknown or out of date. With how it was measured, for the Details list.
function speedText(e) {
    const s = e.speed;
    if (!s || e.b.recv - s.at > 60 || !isLive(e.b))
        return "";
    const k = Math.round(s.kmh), avg = s.dt > 45, over = avg ? min(Math.round(s.dt / 60)) : sec(Math.round(s.dt)), speed = `${avg ? "~" : ""}${k} ${tr("km/h", "km/jam")}`;
    if (k < 2)
        return e.b.cur ? tr("At a stop", "Di halte") : tr("Not moving", "Tidak bergerak");
    return `${speed}<small>${avg ? tr(`average over the last ${over}`, `rata-rata ${over} terakhir`) : tr(`from how far it moved in the last ${over}`, `dari jarak yang ditempuh ${over} terakhir`)}</small>`;
}
const busTip = (e) => { const b = e.b, r = routeById.get(b.route); return routeBand(r, b.route) + tipBody(MODELS[e.kind], `<b>${esc(b.id)}</b> ${tr("to", "ke")} ${esc(b.head || "–")}${b.next ? `<small>${tr("Next", "Berikutnya")}: ${esc(b.next)}${b.eta != null ? `, ${min(b.eta)}` : ""}</small>` : ""}<small>${tr("Last update", "Update terakhir")} ${earlier(ageOf(b))}</small><small>${vehicleName(MODELS[e.kind])}</small>`); };
const lineTip = (r) => routeBand(r) + tipBody(usualModel(r), `<b>${!live ? tr("No live data", "Data live tidak tersedia") : liveByRoute.get(r.id) ? buses(liveByRoute.get(r.id)) + tr(" live", " beroperasi") : lite() ? tr("Open it to see its buses", "Buka untuk melihat busnya") : tr("No bus live right now", "Tidak ada bus saat ini")}</b><small>${esc(r.type)}</small>`);
const TIP_ROUTES = 6; // badges shown on a stop before "+n"
const stopTip = (s) => {
    const rs = routesAt.get(s.id) || [];
    return band(null, `${glyph(s.kind, 16)}<span>${kindName(s.kind)}</span>`) +
        tipBody(null, `<b>${esc(s.name)}</b>${rs.length ? `<span class="routes">${rs.slice(0, TIP_ROUTES).map(badge).join("")}${rs.length > TIP_ROUTES ? `<small>+${rs.length - TIP_ROUTES}</small>` : ""}</span>` : ""}`);
};
const camTip = (sp) => {
    const rs = sp.r.map(id => routeById.get(id)).filter(Boolean).sort(byShort);
    return band(null, `${camGlyph(16)}<span>${tr("Traffic camera", "Kamera lalu lintas")}${sp.v.length > 1 ? ` · ${sp.v.length} ${tr("views", "sudut")}` : ""}</span>`) +
        tipBody(null, `<b>${esc(sp.n)}</b><small>${esc(sp.src)}</small>${rs.length ? `<span class="routes">${rs.slice(0, TIP_ROUTES).map(badge).join("")}${rs.length > TIP_ROUTES ? `<small>+${rs.length - TIP_ROUTES}</small>` : ""}</span>` : ""}`);
};
function hover() {
    hoverRaf = 0;
    let key = "", html = "", rid = null, hb = null, on = "";
    if (picking()) {
        const s = pt && stopAt(pt);
        hoverPin(pt, s?.name);
    }
    else if (pt && !map.isMoving()) {
        const id = choosing() && stopAt(pt) ? null : busAt(pt); // a click there takes the stop, also under a bus
        if (id) {
            hb = id;
            key = "b" + id;
            html = busTip(fleet.get(id));
        }
        else {
            const s = stopAt(pt), c = !s && camAt(pt), l = !s && !c && lineAt(pt);
            if (s) {
                key = "s" + s.id;
                html = stopTip(s);
                on = nearShown() && haltOf(s.id)?.key || "";
            }
            else if (c) {
                key = "c" + c.i;
                html = camTip(c);
            }
            else if (l) {
                rid = l.rid;
                key = "l" + l.rid;
                html = lineTip(routeById.get(l.rid));
            }
        }
    }
    if (key) {
        put(tip, html);
        const w = tip.offsetWidth, h = tip.offsetHeight; // kept clear of the panels and of the buttons on the right (68 px)
        tip.style.transform = `translate3d(${Math.round(Math.max(inset.left + 8, Math.min(innerWidth - inset.right - 68 - w, pt.x - w / 2)))}px,${Math.round(pt.y - h - 16 < 8 ? pt.y + 20 : pt.y - h - 16)}px,0)`;
    }
    if (key === hoverKey)
        return;
    hoverKey = key;
    if (on || !document.querySelector("#nearmarks button:hover"))
        lightStop(on, "map"); // the mouse went from the map onto a stop's minutes: those light it themselves
    lightPick(choosing() && key[0] === "s" ? key.slice(1) : "", "map");
    lightRoute(rid);
    tip.classList.toggle("on", !!key);
    canvas.style.cursor = picking() ? "" : key ? "pointer" : "";
    peek(rid);
    if (hb !== hoverBus) {
        hoverBus = hb;
        styleAll();
    }
}
const queueHover = () => { if (!hoverRaf)
    hoverRaf = requestAnimationFrame(hover); };
map.on("mousemove", e => { pt = e.point; queueHover(); });
map.on("mouseout", () => { pt = null; queueHover(); });
map.on("movestart", queueHover);
map.on("click", e => {
    const s = stopAt(e.point);
    if (pick && camOpen == null) {
        const l = pick.step === "route" && lineAt(e.point);
        if (l && usable(routeById.get(l.rid)))
            choose("on", pick.which, routeById.get(l.rid));
        else if (s)
            current?.take?.(s.id);
        return;
    }
    if (picking() || planning() && wantsPoint() && camOpen == null) { // a tap while a box is empty also starts choosing on the map
        if (!picking()) {
            openSpot(wantsPoint());
            document.activeElement?.blur();
        }
        const h = s && haltOf(s.id);
        if (h)
            dropPin([D.stops[s.id][1], D.stops[s.id][2]], { name: h.name, ids: h.ids, sub: () => `${kindName(h.kind)} · ${h.routes.slice(0, 6).map(r => r.short).join(", ")}${h.routes.length > 6 ? ` +${h.routes.length - 6}` : ""}` });
        else
            dropPin([e.lngLat.lat, e.lngLat.lng]);
        return;
    }
    if (nearShown() && near.asking != null) {
        const p = s ? [D.stops[s.id][1], D.stops[s.id][2]] : [e.lngLat.lat, e.lngLat.lng];
        loadTrip().then(() => near && moveNear(p, s?.name || nameAt(p).replace(/^Near /, "")));
        return;
    }
    const id = busAt(e.point);
    if (id) {
        id === bus ? up(false) : openBus(id);
        return;
    }
    const c = !stopAt(e.point) && camAt(e.point);
    if (c) {
        openCam(c.i);
        return;
    }
    if (camOpen != null && !lineAt(e.point)) {
        up(false);
        return;
    }
    const l = lineAt(e.point);
    if (s) {
        openStop(s.id);
        return;
    }
    if (l) {
        if (l.rid !== route || bus)
            openRoute(l.rid, false);
        return;
    }
    if (route || halt)
        up(false); // empty map: one level up, without moving the map
});
$("nearmarks").onpointerover = e => { if (e.pointerType === "mouse" && nearShown())
    lightStop(e.target.closest("[data-stop]")?.dataset.stop || "", "map"); };
$("nearmarks").onpointerout = e => { if (!e.relatedTarget?.closest?.("#nearmarks [data-stop]"))
    lightStop("", "map"); };
$("nearmarks").onclick = e => { const b = e.target.closest("[data-stop]"); if (b)
    openStop(b.dataset.stop); };
$("tripbus").onclick = e => openBus(e.currentTarget.dataset.bus);
$("steps").onclick = e => { const b = e.target.closest("[data-bus],[data-route]"); if (b)
    b.dataset.bus ? openBus(b.dataset.bus) : openRoute(b.dataset.route, true); };
// Choosing on the map (spot.ts)
initSpot({ layout: move => { layout(move); queueHover(); }, ok: (w, p) => { closeSpot(); setEnd(w, p); setStage("half"); nextBox(); }, cancel: () => closeSpot() });
// ============================== controls ==============================
[["c-route", "route"], ["c-home", "home"], ["c-in", "plus"], ["c-out", "minus"], ["c-opts", "opts"], ["hide2", "close"], ["imgzoomin", "plus"], ["imgzoomout", "minus"]].forEach(([id, k]) => $(id).innerHTML = ICON[k]);
const zoomBy = (d) => {
    zoomTo = Math.min(18, Math.max(map.getMinZoom(), (zoomTo ?? map.getZoom()) + d));
    if (follow)
        return; // the follow camera zooms by itself
    map.easeTo({ ...pose(), zoom: zoomTo, duration: 420, easing: ease });
};
map.on("moveend", () => { if (!follow)
    zoomTo = null; });
map.on("zoomstart", e => { if (e.originalEvent)
    zoomTo = null; });
$("c-in").onclick = () => zoomBy(1);
$("c-out").onclick = () => zoomBy(-1);
$("c-home").onclick = () => { endChase(false); if (follow)
    setFollow(false); fit(network, { pad: 24 }); };
$("c-route").onclick = () => { endChase(false); if (follow)
    setFollow(false); route ? fitRoute() : fitTrip(); };
// 2D / 3D. In 3D the compass shows north: drag it to turn and tilt the map, click it to face north again.
const north = $("c-north");
north.innerHTML = ICON.north;
const paintTilt = () => { $("c-3d").textContent = tilted ? "2D" : "3D"; $("c-3d").setAttribute("aria-label", tilted ? tr("Switch to 2D", "Ganti ke 2D") : tr("Switch to 3D", "Ganti ke 3D")); paintFollow(); };
paintTilt();
$("c-3d").onclick = () => {
    const far = map.getZoom() < 12.5 || (route && !bus && map.getZoom() < 14);
    setTilt(!tilted, far && !follow ? (route ? boundsOf.get(route) : service ? null : network) : null);
    paintTilt();
};
const spin = () => { north.firstChild.style.transform = `rotateX(${map.getPitch() * .7}deg) rotate(${-map.getBearing()}deg)`; };
map.on("rotate", spin);
map.on("pitch", spin);
spin();
let grab = null;
north.onpointerdown = e => { north.setPointerCapture(e.pointerId); grab = { x: e.clientX, y: e.clientY, b: map.getBearing(), p: map.getPitch(), moved: false }; };
north.onpointermove = e => {
    if (!grab || !tilted)
        return;
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
    if (grab.moved ||= Math.hypot(dx, dy) > 4) {
        holdMap();
        turn(grab.b + dx * .6, grab.p - dy * .35);
    }
};
north.onpointerup = north.onpointercancel = () => { setTimeout(() => grab = null); };
north.onclick = () => { if (grab?.moved)
    return; holdMap(); tilted ? turn(0, map.getPitch(), 600) : map.easeTo({ ...pose(), duration: 600, easing: ease }); };
const win = $("opts"), wide = matchMedia("(min-width: 761px) and (min-height: 481px)"), optsOpen = () => win.classList.contains("on");
$("optback").innerHTML = ICON.back;
$("optx").innerHTML = ICON.close;
function optsPage(p) {
    if (win.dataset.tab !== p) {
        win.dataset.tab = p;
        win.querySelector(".scroll").scrollTop = 0;
    }
    win.querySelectorAll("nav button").forEach(b => b.dataset.tab === p ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
    $("optname").textContent = p === "sources" ? tr("Sources", "Sumber data") : !wide.matches ? tr("Settings", "Pengaturan") : p === "general" ? tr("General", "Umum") : p === "map" ? tr("Map", "Peta") : tr("About", "Tentang");
}
const optsPaint = () => optsPage(win.dataset.tab);
wide.addEventListener("change", optsPaint);
// Android's back button closes it, like a dialog (browsers without CloseWatcher leave the page, as they always did)
let watcher = null;
function watchBack() {
    watcher?.destroy();
    watcher = null;
    const W = window.CloseWatcher;
    if (W && optsOpen() && !guiding()) {
        watcher = new W();
        watcher.onclose = () => { watcher = null; optsUp(); };
    }
}
function opts(p) {
    const was = optsOpen();
    if (p) {
        optsPage(p);
        if (!was)
            win.querySelector(".scroll").scrollTop = 0;
    }
    if (was === !!p)
        return;
    const inside = win.contains(document.activeElement);
    win.classList.toggle("on", !!p);
    win.inert = !p;
    $("c-opts").setAttribute("aria-expanded", String(!!p));
    watchBack();
    if (p)
        win.focus({ preventScroll: true });
    else if (inside)
        $("c-opts").focus({ preventScroll: true });
}
const optsUp = () => { if (!wide.matches && win.dataset.tab === "sources") {
    optsPage("map");
    $("tosrcs").focus();
    watchBack();
}
else
    opts(false); }; // one step back: from the sources to the rest, else closed
win.inert = true;
optsPaint();
$("c-opts").onclick = () => opts("map");
$("optx").onclick = () => opts(false);
$("optback").onclick = optsUp;
$("tosrcs").onclick = () => { optsPage("sources"); $("optback").focus(); };
win.querySelector("nav").onclick = e => { const b = e.target.closest("button"); if (b)
    optsPage(b.dataset.tab); };
let onDim = false;
win.onpointerdown = e => { onDim = e.target === win; };
win.onclick = e => { if (onDim && e.target === win)
    opts(false); }; // a press beside it, not one that began inside it
win.addEventListener("keydown", e => {
    if (e.key !== "Tab")
        return;
    const all = [...win.querySelectorAll("button, a")].filter(x => x.offsetWidth), at = document.activeElement, first = all[0], last = all.at(-1);
    if (e.shiftKey ? at === first || at === win : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
    }
});
// A switch says underneath what you get, as "All buses" off alone sounded like no buses at all (owner, 2026-12-29)
const toggle = (id, set) => {
    const paint = (on) => { $(id).dataset.on = on ? "1" : "0"; $(id).setAttribute("aria-checked", String(on)); };
    $(id).onclick = () => { const on = $(id).dataset.on !== "1"; paint(on); set(on); };
    return paint;
};
toggle("o-dark", d => { setTheme(d); colourBuses(); uploadBuses(); redrawLine(); })(dark);
const paintBuses = toggle("o-buses", on => setShow(on ? "all" : "lite"));
paintBuses(!lite());
toggle("o-stops", on => { everyStop = on; if (D)
    syncMap(); })(everyStop);
toggle("o-cams", on => { camsOn = on; save("tj.cams", on); syncCams(); })(camsOn);
// How buses look. 3D is downloaded when it is chosen, which the row says meanwhile; if that fails it goes back to icons
const paintLook = (on) => { $("o-look").dataset.on = on ? "1" : "0"; $("o-look").querySelectorAll("button").forEach(b => { const me = (b.dataset.v === "1") === on; b.classList.toggle("on", me); b.setAttribute("aria-pressed", String(me)); }); };
$("o-look").onclick = e => { const b = e.target.closest("button"); if (b && !b.classList.contains("on"))
    useLook(b.dataset.v === "1" ? "3d" : "icon"); };
paintLook(busLook() === "3d");
async function useLook(v) {
    paintLook(v === "3d");
    const row = $("o-look");
    if (v === "3d")
        row.dataset.busy = "1";
    else
        delete row.dataset.busy;
    const ok = await setLook(v);
    if (busLook() !== v)
        return;
    delete row.dataset.busy;
    if (!ok) {
        setLook("icon");
        paintLook(false);
    }
}
let wxOn = true;
try {
    wxOn = localStorage.getItem("tj.wxChips") !== "0";
}
catch (e) { }
toggle("o-wx", on => { wxOn = on; showChips(on); })(wxOn);
initLabels({ tilted: () => tilted, route: () => !!route, busy: () => guiding() || optsOpen() });
// The other language: every text is written again, and what is open stays open
const paintLang = () => { $("lang").innerHTML = langSwitch(); };
$("lang").onclick = e => { const l = e.target.closest("[data-lang]"); if (l) {
    setLang(l.dataset.lang);
    $("lang").querySelector(".on").focus({ preventScroll: true });
} };
paintLang();
onLang(() => {
    paintLang();
    optsPaint();
    paintTilt();
    if (!D || !current)
        return;
    const old = current, { all, view, ride, cam } = old, watch = !!cam?.watch, top = old.scroller.scrollTop;
    old.leave?.();
    if (ride && bus && camOpen == null)
        aside = { id: bus, ride, watch };
    kept.forEach((v, k) => v.top != null && tops.set(k, v.top));
    kept.clear();
    old.el.remove();
    current = null;
    showView(0);
    const v = current;
    v.all = all;
    v.view = view;
    if (v.cam && camOpen != null)
        v.cam.watch = watch;
    if (listKey() === v.key)
        v.fill();
    v.update();
    v.scroller.scrollTop = top;
    syncMap();
    if (planning())
        paintSide();
    redrawLine();
    updateLine(bus);
    paintMode();
    if (image && route)
        $("routeimg").alt = mapAlt(route);
    layout(false);
});
// "How live is this?": what the line under the title means
let behindAsked = 0, behindMin = 1;
function behindText() {
    if (performance.now() - behindAsked > 10000) {
        behindAsked = performance.now();
        behindMin = minutesBehind();
    }
    return behindMin === 1 ? tr("a minute", "1 menit") : `${behindMin} ${tr("minutes", "menit")}`;
}
const howBox = $("howlive");
function howLive() {
    const row = (icon, b, t) => `<li>${svg(icon, 22)}<span><b>${b}</b><small>${t}</small></span></li>`;
    howBox.innerHTML = `<h2 id="howtitle">${tr("How live is this?", "Seberapa live ini?")}</h2><ul>${row('<circle cx="10" cy="10" r="7.500"/><path d="M10 6v4l2.500 1.700"/>', tr(`Map: about ${behindText()} behind`, `Peta: terlambat sekitar ${behindText()}`), tr("Positions are collected in rounds, then each bus glides to its newest spot instead of jumping.", "Posisi dikumpulkan bergiliran, lalu tiap bus bergeser mulus ke posisi terbarunya, tidak melompat.")) +
        row('<circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="1.800"/><path d="M10 1.500V4m0 12v2.500M1.500 10H4m12 0h2.500"/>', tr(`Opened bus: ${BEHIND} seconds behind`, `Posisi bus yang dibuka: terlambat ${BEHIND} detik`), tr("It is checked every 3 seconds.", "Dicek setiap 3 detik.")) +
        row('<path d="m3.500 3.500 13 13M8.300 5.200A7.500 7.500 0 0 1 17.500 10a10 10 0 0 1-1.700 2.500M5.500 6.200A10 10 0 0 0 2.500 10a8 8 0 0 0 10.300 4.300"/>', tr("Quiet buses are hidden", "Bus tanpa kabar disembunyikan"), tr(`After ${quiet()} without a position, such as when parked.`, `Setelah ${quiet()} tanpa posisi, misalnya saat parkir.`)) +
        row('<path d="M3.700 14.500a7.500 7.500 0 1 1 12.600 0M10 12l3.200-4"/>', tr("Speeds are measured", "Kecepatan diukur"), tr("Worked out from how far each bus moved.", "Dihitung dari jarak yang ditempuh tiap bus."))}</ul><button type="button" autofocus>${tr("Done", "Selesai")}</button>`;
    howBox.showModal();
    howBox.scrollTop = 0; // on a phone held sideways, focusing Done would scroll past the title
}
howBox.onclick = e => { if (e.target === howBox || e.target.closest("button"))
    howBox.close(); }; // Done, or a click outside the card
let before = null, turnNo = 0, example = false; // turnNo: which `open` is the newest, so a slow one gives up; example: the planner shows our trip, not yours
let sliding = { at: null, t: -1e4 }; // where the map is on its way back to
const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function until(ok, ms) { const mine = turnNo, t = performance.now(); while (mine === turnNo && !ok() && performance.now() - t < ms)
    await wait(120); return mine === turnNo && !!ok(); }
const tilt = (v) => { if (tilted !== v) {
    setTilt(v);
    paintTilt();
} };
const closeAll = () => { pick = null; closeSpot(); halt = null; closeNear(); tripOn = stepsOn = false; setTripOpen(false); drawTrip(); };
async function showMe(what) {
    const mine = ++turnNo;
    if (!["weather", "look", "options", "language", "sources"].includes(what))
        opts(false);
    const b = before ||= { service, route, bus, halt, near, tripOn, stepsOn, follow, hide1, hide2, mode, tilted, stage: stageNow(), from: trip.from, to: trip.to, ret: returnCam, at: performance.now() - sliding.t < 900 ? sliding.at : { center: map.getCenter(), zoom: map.getZoom() } };
    if (hide1) {
        hide1 = false;
        pillText();
    }
    show2 = false;
    hide2 = b.hide2;
    mode = b.mode;
    setStage("half");
    tilt(what === "three" || b.tilted);
    const one = D.routes.find(r => r.short === "1") || D.routes[0], stop = findStops("bundaran hi")[0] || haltOf(one.trips[0].stops[0]);
    const home = (cam = fitList) => { closeAll(); go({ service: null }, { cam }); };
    if (what === "trip" || what === "fare") {
        halt = null;
        stepsOn = false;
        if (!trip.from || !trip.to || !example && !trip.busy && !trip.options.length) {
            example = true;
            setTripOpen(false);
            clearTrip();
            setEnd("from", { name: "Monumen Nasional", at: [-6.17625, 106.8229] }, false);
            setEnd("to", { name: "Blok M", at: [-6.24331, 106.80175] }, false);
        }
        tripOn = true;
        setTripOpen(true);
        go({ service: null }, { cam: fitTrip });
        drawTrip();
        if (what === "fare" && await until(chosen, 15000)) {
            stepsOn = tight.matches;
            showView(1);
            layout();
            paintSide();
        }
    }
    else if (what === "stop") {
        closeAll();
        service = route = bus = null;
        openStop(stop.key);
    }
    else if (what === "near") {
        if (!b.near?.at) {
            closeAll();
            route = bus = null;
            openNear({ at: [-6.1932, 106.8216], name: "Plaza Indonesia", example: true });
        }
        else {
            closeAll();
            near = b.near;
            route = bus = null;
            go({ service: null }, { cam: fitNear });
        }
    }
    else if (what === "three")
        home(() => map.easeTo({ center: [stop.at[1], stop.at[0]], zoom: 16.4, ...pose(), duration: 1200, easing: ease }));
    else if (what === "route" || what === "diagram") {
        const id = route || one.id;
        if (!route)
            closeAll();
        go({ ...(route ? {} : { service: null }), route: id }, { cam: () => route === id && !bus && fitRoute() });
        if (what === "diagram") {
            mode = "live";
            paintMode();
            show2 = true;
            hide2 = false;
            await openMap(id);
            if (mine === turnNo) {
                layout();
                current.update();
            }
        }
    }
    else if (what === "bus" || what === "camera" || what === "follow") {
        if (!bus || !isLive(fleet.get(bus).b)) { // yours, or one of the example route with a camera not far ahead
            if (route !== one.id || bus) {
                closeAll();
                go({ service: null, route: one.id }, { cam: () => route === one.id && !bus && fitRoute() });
            }
            const those = () => [...fleet.values()].filter(e => e.b.route === one.id && isLive(e.b)), next = (e) => camsAhead(e)?.find(p => p.d > 150)?.d ?? 1e9;
            if (!await until(() => those().length, 15000))
                return;
            await until(() => those().some(e => next(e) < 1500), 2500);
            if (mine !== turnNo)
                return;
            openBus(those().sort((a, b) => next(a) - next(b))[0].b.id);
            await wait(80);
            if (mine !== turnNo)
                return;
        }
        else
            layout();
        if (what === "follow" && !follow)
            setFollow(true);
    }
    else { // on the first page
        home();
        opts(what === "options" || what === "look" || what === "weather" && !wxOn ? "map" : what === "language" ? "general" : what === "sources" ? "sources" : false);
    }
}
function putBack() {
    const b = before;
    turnNo++;
    before = null;
    opts(false);
    if (!b)
        return;
    setTripOpen(false);
    if (example) {
        clearTrip();
        trip.from = b.from;
        trip.to = b.to;
        example = false;
    }
    closeNear();
    tilt(b.tilted);
    ({ hide1, hide2, mode, halt, near, tripOn, stepsOn } = b);
    show2 = false;
    const id = b.bus && fleet.has(b.bus) ? b.bus : null;
    go({ service: b.service, route: b.route, bus: id }, { dir: -1, cam: () => map.easeTo({ ...b.at, ...pose(), duration: 700, easing: ease }) });
    sliding = { at: b.at, t: performance.now() };
    returnCam = b.ret;
    setTripOpen(tripOn);
    drawTrip();
    setStage(b.stage);
    layout(false);
    pillText();
    if (near && !near.name && near.asking == null)
        watchMe();
    if (id && b.follow)
        setFollow(true, true, b.at.zoom);
}
const guide = (how) => startGuide({
    look: busLook, setLook: useLook,
    pick: what => {
        if (how === "back" && what === "skip")
            return; // everything stays as it was
        setShow(what === "skip" ? sheet.matches ? "lite" : "all" : what);
        if (camOpen != null)
            up(false);
        if (what === "skip")
            showTour(() => guide("list"));
        if (what === "trip")
            openTrip();
        else if (what === "all") {
            closeAll();
            go({ service: null }, { cam: () => fitList() });
        }
    },
    open: showMe, back: putBack, stay: () => { turnNo++; before = null; example = false; if (optsOpen())
        setTimeout(() => { win.focus({ preventScroll: true }); watchBack(); }); if (near && (near.example || !near.name && !watching))
        openNear(); }, // the example place is not yours: now really look
    example: () => example || near?.example ? tr("Here is an example. ", "Ini contohnya. ") : "",
}, how);
$("again").onclick = () => { opts(false); guide("list"); };
// Back after a few hours: the welcome screen's main question once more, without the language, the bus style and the guide. Only when nothing is
// open, so nobody loses a route or trip they were looking at. tj.seen: when the map was last on screen, in any tab of this browser
const AWAY = 3 * 3600e3;
let seen = 0;
function visit() {
    if (document.hidden)
        return false;
    let was = seen;
    try {
        was = Math.max(was, +localStorage.getItem("tj.seen") || 0);
    }
    catch (e) { }
    sawIt();
    return seen - was > AWAY;
}
function sawIt() { seen = Date.now(); try {
    localStorage.setItem("tj.seen", String(seen));
}
catch (e) { } }
function welcomeBack(away) {
    const busy = route || bus || service || halt || near || camOpen != null || tripOn && (trip.from || trip.to) || picking() || guiding() || howBox.open || document.activeElement?.matches("input");
    if (away && start && !busy) {
        opts(false);
        guide("back");
    }
}
document.addEventListener("keydown", e => {
    const typing = e.target.matches("input[type=search]");
    if (e.key === "/" && !typing && D && !guiding() && !optsOpen() && !howBox.open && !route && !hide1) {
        e.preventDefault();
        current.$("input")?.focus();
    }
    if (e.key !== "Escape" || !D || guiding() || howBox.open)
        return;
    if (picking()) {
        closeSpot();
        return;
    }
    if (optsOpen()) {
        e.preventDefault();
        optsUp();
    } // handled here, so the browser doesn't also pass it to CloseWatcher
    else if (!(typing && e.target.value))
        up(); // Esc in a search field first clears it (the browser does that)
});
addEventListener("resize", () => { layout(false); if (planning() && camOpen == null) {
    showView(1);
    paintSide();
} });
// ============================== live feed ==============================
let since = 0;
// Stop names from the live feed win over the timetable's (matched by stop id), so a renamed stop shows its new name
// without waiting for a new GTFS file. The server sends only the names that differ.
let namesVer = 0;
const timetableName = new Map();
function useLiveNames(names) {
    let changed = false;
    new Set([...Object.keys(names), ...timetableName.keys()]).forEach(id => {
        if (!D.stops[id])
            return;
        const want = names[id] ?? timetableName.get(id);
        if (want === D.stops[id][0])
            return;
        if (!timetableName.has(id))
            timetableName.set(id, D.stops[id][0]);
        D.stops[id][0] = want;
        changed = true;
    });
    if (!changed)
        return;
    namesVer++;
    forgetNames();
    D.routes.forEach(r => stopText.set(r.id, [...new Set(r.trips.flatMap(t => t.stops.map(s => D.stops[s]?.[0] || "")))]));
    syncMap();
    redrawLine();
}
// Two questions to our server. poll: the whole city, the same answer for every visitor (so `since` is rounded: pages then ask for the same thing).
// look: what this page is looking at, so the server refreshes it more often; it brings the opened bus's own reports, every second.
const POLL_MS = 2000, page = Math.random().toString(36).slice(2);
const named = (b) => { b.ups.forEach(u => { if (u[1] === 0)
    u[1] = D.stops[u[0]]?.[0] || ""; }); return b; };
let pollTimer = 0, polling = false, askedFor = "", loadedFor = ""; // which buses the last question was about (wantedKey), and the last answer
const pollNow = () => { if (!polling) {
    clearTimeout(pollTimer);
    poll();
} };
async function poll() {
    polling = true;
    const only = wanted(), key = wantedKey();
    if (key !== askedFor) {
        askedFor = key;
        since = 0;
    } // other buses than before: from the start
    try {
        const res = await fetch(`/api/live?since=${since}${only ? "&routes=" + only.map(encodeURIComponent).join(",") : ""}`, { cache: "no-store" });
        if (!res.ok)
            throw new Error(String(res.status));
        const j = await res.json();
        live = j;
        loadedFor = key;
        setServerTime(+(res.headers.get("X-Now") || j.ts));
        if (j.names)
            useLiveNames(j.names);
        j.buses.forEach(b => ingest(named(b)));
        since = Math.max(0, Math.floor((j.ts - 3) / 2) * 2); // small overlap so nothing is missed
    }
    catch (e) {
        live = null;
    }
    polled = true;
    liveCount = 0;
    liveByRoute = new Map();
    liveByType = new Map();
    fleet.forEach(e => {
        if (!isLive(e.b))
            return;
        liveCount++;
        const r = routeById.get(e.b.route);
        if (!r)
            return;
        liveByRoute.set(r.id, (liveByRoute.get(r.id) || 0) + 1);
        liveByType.set(r.type, (liveByType.get(r.type) || 0) + 1);
    });
    colourBuses();
    styleAll();
    refresh();
    polling = false;
    pollTimer = setTimeout(poll, wantedKey() !== askedFor ? 0 : document.hidden ? 10000 : POLL_MS); // rest while the tab is in the background
}
const refresh = () => { current.update(); if (document.body.classList.contains("img"))
    updateLine(bus); if (hoverKey[0] === "b")
    queueHover(); };
let lookTimer = 0, looking = false;
const lookNow = () => { if (!looking) {
    clearTimeout(lookTimer);
    look();
} }; // without waiting for the next turn
async function look() {
    looking = true;
    const one = bus || (tripOn ? tripBus() : null); // the bus you would wait for is followed as closely as an opened one
    try {
        const c = map.getCenter(), view = lite() ? "" : `${c.lat.toFixed(4)},${c.lng.toFixed(4)},${(c.distanceTo(map.getBounds().getNorthEast()) / 1000).toFixed(1)}`; // km: from the centre to a corner of the screen
        const res = await fetch(`/api/look?page=${page}&view=${view}${one ? "&bus=" + encodeURIComponent(one) : ""}`, { cache: "no-store" });
        if (!res.ok)
            throw new Error(String(res.status));
        const j = await res.json();
        setServerTime(j.ts);
        setFull(j.full || null);
        if (j.bus) {
            ingest(j.bus);
            refresh();
        }
    }
    catch (e) { /* poll says so when the server is gone */ }
    looking = false;
    lookTimer = setTimeout(look, document.hidden ? 10000 : bus || tripOn ? 1000 : 4000);
}
// ============================== start ==============================
// The roads are most of the data and nothing waits for them: the map, the list and the buses come first, then the route lines
async function loadRoads() {
    let roads;
    try {
        const r = await fetch("shapes.json");
        if (!r.ok)
            throw new Error(String(r.status));
        roads = await r.json();
    }
    catch (e) {
        console.error("The route lines could not be loaded, trying again:", e);
        setTimeout(loadRoads, 5000);
        return;
    }
    D.shapes = roads;
    buildLines(D);
    toRoads();
    syncMap();
    redrawLine();
    current?.update();
}
FRONT_MODELS.forEach(m => { new Image().src = frontUrl(m); }); // ask for them now, so they are there when the list is
Promise.all([fetch("data.json").then(r => r.json()), fetch("route_images.json").then(r => r.ok ? r.json() : {}).catch(() => ({})), fetch("cctv.json").then(r => r.ok ? r.json() : null).catch(() => null)]).then(([d, imgs, cams]) => {
    D = d;
    routeImages = imgs;
    initRoads(d);
    initLine(d);
    initStops(d);
    initTrip(d, { esc, badge, put, svg, icon: ICON, changed: tripChanged, choose, lite, warning: r => bolted(routeWarning(r)) });
    setCams(initCams(cams));
    routeById = new Map(D.routes.map(r => [r.id, r]));
    D.routes.forEach(r => stopText.set(r.id, [...new Set(r.trips.flatMap(t => t.stops.map(s => D.stops[s]?.[0] || "")))]));
    D.routes.forEach(r => new Set(r.trips.flatMap(t => t.stops)).forEach(s => routesAt.has(s) ? routesAt.get(s).push(r) : routesAt.set(s, [r])));
    routesAt.forEach(rs => rs.sort(byShort));
    const g = new Map();
    D.routes.filter(r => r.trips.length).forEach(r => g.has(r.type) ? g.get(r.type).push(r) : g.set(r.type, [r]));
    // A service's tile takes the colour most of its routes share (a tie goes to the colour met first in the file)
    const usual = (routes) => {
        const n = new Map();
        routes.forEach(r => n.set(r.color.toUpperCase(), (n.get(r.color.toUpperCase()) || 0) + 1));
        const top = [...n].reduce((a, b) => b[1] > a[1] ? b : a)[0];
        return routes.find(r => r.color.toUpperCase() === top);
    };
    types = [...g].map(([name, routes]) => { const u = usual(routes); return { name, routes, color: u.color, text: u.text }; }).sort((a, b) => b.routes.length - a.routes.length);
    boundStops(D);
    network = D.box;
    const w = network[2] - network[0], h = network[3] - network[1];
    layout(false);
    map.jumpTo({ ...cameraFor(network, 24), ...pose() });
    map.setMinZoom(cameraFor(network, 24, { pitch: 0, bearing: 0 }).zoom - .6);
    map.setMaxBounds([[network[0] - w, network[1] - h], [network[2] + w, network[3] + h]]);
    syncMap();
    showView(1);
    paintBuses(!lite());
    if (start === "trip")
        openTrip();
    poll();
    look();
    loadRoads();
    const away = visit();
    if (!start)
        guide("first");
    else if (away)
        guide("back");
    setInterval(() => welcomeBack(visit()), 60000);
    initWeather(D, { onChange: () => current?.update(), state: () => ({ follow, hide1 }) });
    setTimeout(warm, 3000); // fetch the video player early, so the first camera only waits for its video
    if (matchMedia("(hover: hover)").matches)
        setTimeout(() => MODELS.forEach(m => { new Image().src = sideUrl(m); }), 1500); // the buses in the tooltips (90 KB in all)
}).catch(e => { console.error(e); $("side").innerHTML = `<div class="view"><div class="head" style="padding-top:28px"><h1><b>Keliling Jakarta.</b> ${tr("The route data could not be loaded.", "Data rute gagal dimuat.")}</h1><div class="warn">${MINE || location.protocol === "file:" ? tr("Open this page through the server", "Buka halaman ini lewat server") + ": uv run live_server.py" : tr("Check your connection, then reload this page.", "Periksa koneksi internet kamu, lalu muat ulang halaman ini.")}</div></div></div>`; });
// The loading line leaves once the streets are drawn. Not map.once("load"): that also waits for the buses' and routes' own layers, which keep changing
const drawn = () => { if (map.getSource("openmaptiles") && map.isSourceLoaded("openmaptiles")) {
    map.off("render", drawn);
    mapReady();
} };
map.on("render", drawn);
setTimeout(mapReady, 20000);
// For poking around in the browser console (and for tests)
window.tj = { setLang, player, camsAhead, openCam, lineInfo, headingAt, posAt, map, setTilt, fleet, openRoute, openBus, openTrip, openStop, openNear, get near() { return near; }, trip, chosen, setEnd, setHide2, lngLatOf, viewNow, screenOf, get state() { return { service, route, bus, tripOn, camOpen, follow, turning, hide1, hide2, inset, view: current, liveByRoute }; } };
