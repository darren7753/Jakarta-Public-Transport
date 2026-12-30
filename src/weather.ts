// Weather from BMKG's open data, through live_server.py (/api/weather/...):
//  - warnings (BMKG's nowcast): their areas as a light wash on the map, a banner over the map, and a line in the route panel
//    naming the stretch of the route inside the area ("Thunderstorm warning until 14:30 between Polda Metro Jaya and Bank Indonesia");
//  - forecast chips on the map, per city, kecamatan or kelurahan depending on the zoom, for now or one of the next 3-hour steps.
// BMKG's terms ask that BMKG is shown as the source: the banner, the chip cards and the map credits do that.
import { map, inset, setWarnings, fit, join } from "./map.js";
import { lang, onLang, tr } from "./lang.js";
import { sheet } from "./sheet.js";
import type { Box, Forecasts, ForecastSlot, Pt, Route, Schedule, Trip, Warning, WarningJson, WeatherPlaces } from "./types.js";

type Icon = "sun" | "moon" | "pcloud" | "pmoon" | "cloud" | "haze" | "rain" | "storm";
interface Group { id: string; lv: number; name: string; kel: string[]; kids: string[]; lat: number; lon: number; box: Box | null }      // an area with a chip: lv is its level (LEVELS), kel and kids the codes of the kelurahan and of the next level inside it
interface Sum { icon: Icon; lo: number; hi: number; code: number; wetCode?: number; n?: number; rain?: number; wet?: string[] }
interface AppState { follow: boolean; hide1: boolean }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const put = (el: Element, html: string) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
const WIB = 7 * 3600e3;                                  // Jakarta time, whatever the computer's own time zone is
const hhmm = (sec: number) => new Date(sec * 1000 + WIB).toISOString().slice(11, 16);

// ============================== icons ==============================
const ico = (d: string, s = 20, w = 1.8) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" stroke-width="${w}" aria-hidden="true">${d}</svg>`;
const CLOUD = "M7 18h10a4 4 0 0 0 .4-7.98A6 6 0 0 0 6.2 10.9 3.6 3.6 0 0 0 7 18z", HIGH = "M7 15h10a3.6 3.6 0 0 0 .4-7.2A5.5 5.5 0 0 0 6.6 8.5 3.3 3.3 0 0 0 7 15z";
const SHAPES: Record<Icon, string> = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/>',
  pcloud: '<path d="M8 4.5v1.2M3.8 8.6H5M5 5.6l.9.9M12.1 5.6l-.9.9"/><path d="M5.6 11a3 3 0 0 1 5.3-2.6"/><path d="M9 19h8.5a3.4 3.4 0 0 0 .3-6.8A5 5 0 0 0 8.4 12a3.5 3.5 0 0 0 .6 7z"/>',
  pmoon: '<path d="M11.4 9.4A4.3 4.3 0 1 1 7.6 3.8a3.4 3.4 0 0 0 3.8 5.6z"/><path d="M9 19h8.5a3.4 3.4 0 0 0 .3-6.8A5 5 0 0 0 8.4 12a3.5 3.5 0 0 0 .6 7z"/>',
  cloud: `<path d="${CLOUD}"/>`,
  haze: '<path d="M4 8h16M6 12h12M4 16h16M8 20h8"/>',
  rain: `<path d="${HIGH}"/><path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/>`,
  storm: `<path d="${HIGH}"/><path d="M12.8 15.5l-2.2 3.3h3l-2 3.2"/>`,
};
const BOLT = '<path d="M13.5 3L6 13.5h5.5L10.5 21 18 10.5h-5.5z" fill="currentColor" stroke="none"/>';
const bolt = (s = 16) => ico(BOLT, s);
const CLOSE = '<path d="M7 7l10 10M17 7L7 17"/>';
// BMKG weather codes: 0-1 clear, 2 partly cloudy, 3-4 cloudy/overcast, 5/10/45 haze, smoke, fog, 60-63 and 80 rain, 95/97 thunderstorm
function kind(code: number, night: boolean): Icon {
  if (code <= 1) return night ? "moon" : "sun";
  if (code === 2) return night ? "pmoon" : "pcloud";
  if (code === 5 || code === 10 || code === 45) return "haze";
  if (code >= 95) return "storm";
  if (code >= 60) return "rain";
  return "cloud";
}
const tint: Partial<Record<Icon, string>> = { sun: "sun", pcloud: "sun", rain: "rain", storm: "storm" };
const wxIcon = (k: Icon, s: number, w: number) => `<span class="wi ${tint[k] || ""}">${ico(SHAPES[k], s, w)}</span>`;
// BMKG's own Indonesian names for its codes; the server only passes on the English ones
const CUACA: Record<number, string> = { 0: "Cerah", 1: "Cerah", 2: "Cerah berawan", 3: "Berawan", 4: "Berawan tebal", 5: "Udara kabur", 10: "Asap/kabut", 17: "Petir", 45: "Kabut", 60: "Hujan ringan", 61: "Hujan ringan", 63: "Hujan sedang", 65: "Hujan lebat", 80: "Hujan lokal", 95: "Hujan petir", 97: "Hujan petir" };
const descOf = (code: number) => lang === "id" ? CUACA[code] || F!.desc[code] || "" : F!.desc[code] || "";
const label = (code: number, night: boolean) => night && /^(sunny|clear)/i.test(F!.desc[code] || "") ? tr("Clear", "Cerah") : descOf(code) || "–";

// ============================== state ==============================
let D = null as unknown as Schedule, onChange = () => {}, state = (): AppState => ({ follow: false, hide1: false });
let warns: Warning[] & { key?: string } = [], version = 0, page = 0, pageId: string | null = null;      // page: which warning the banner shows (most severe first)
const routesAt = new Map<string, string[]>();                              // stop id -> route ids, to name the routes under a warning
// Active warnings, the worst first (BMKG's severity: Extreme, Severe, Moderate, Minor), then the one lasting longest
const RANK: Record<string, number> = { Extreme: 3, Severe: 2, Moderate: 1, Minor: 0 };
const active = () => warns.filter(w => !w.expires || w.expires * 1000 > Date.now()).sort((a, b) => (RANK[b.severity] ?? 1) - (RANK[a.severity] ?? 1) || (b.expires || 0) - (a.expires || 0));

// ============================== warnings ==============================
function inside(x: number, y: number, ring: Pt[]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inWarn = (w: Warning, x: number, y: number) => x >= w.box[0] && x <= w.box[2] && y >= w.box[1] && y <= w.box[3] && w.polys.some(r => inside(x, y, r));
const stopIn = (w: Warning, s: string) => { const p = D.stops[s]; return p && inWarn(w, p[2], p[1]); };

function setList(list: WarningJson[]) {
  const key = list.map(w => w.id + w.expires).join();
  if (key === warns.key) return;
  warns = list as Warning[]; warns.key = key; version++;
  warns.forEach(w => {
    w.box = join(w.polys.map(r => join(r.map(([x, y]): Box => [x, y, x, y]))));
    const rs = new Set<string>();
    Object.keys(D.stops).forEach(s => { if (stopIn(w, s)) (routesAt.get(s) || []).forEach(r => rs.add(r)); });
    w.routes = [...rs].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  });
  routeText.clear();
  paintBar(); onChange();
}
// The areas on the map, coloured by severity; the one the banner shows gets a solid edge. Its time and severity are in the banner.
function drawAreas(list: Warning[], shown: Warning | null) {
  const sev = (w: Warning) => w.severity in RANK ? w.severity : "Moderate";
  setWarnings(list.flatMap(w => w.polys.map(r => ({ type: "Feature", properties: { id: w.id, sev: sev(w), on: w === shown && list.length > 1 }, geometry: { type: "Polygon", coordinates: [r] } }))));
}
async function pollWarnings() {
  try {
    const j: { ok: boolean; warnings?: WarningJson[] } = await (await fetch("/api/weather/warnings", { cache: "no-store" })).json();
    if (j.ok) setList(j.warnings || []);
  } catch (e) {}                                         // server without weather, or offline: keep what we have
}
const span = (w: Warning) => w.effective && w.effective * 1000 > Date.now() + 60e3 ? tr(`from ${hhmm(w.effective)} to ${hhmm(w.expires!)}`, `pukul ${hhmm(w.effective)} sampai ${hhmm(w.expires!)}`) : w.expires ? tr(`until ${hhmm(w.expires)}`, `sampai ${hhmm(w.expires)}`) : tr("now", "sekarang");
const eventName = (w: Warning) => (w.event || "Weather").replace(/^./, c => c.toUpperCase());
const sevName = (w: Warning) => w.severity in RANK ? w.severity : "Moderate", SEVERITY: Record<string, string> = { Extreme: "Ekstrem", Severe: "Parah", Moderate: "Sedang", Minor: "Ringan" };
// BMKG's warnings come in English: the kinds it has, in Indonesian; one we don't know is just bad weather
const EVENTS: [RegExp, string][] = [[/thunder/i, "hujan petir"], [/heavy rain/i, "hujan lebat"], [/rain/i, "hujan"], [/wind/i, "angin kencang"], [/flood/i, "banjir"]];
const eventId = (w: Warning) => EVENTS.find(([re]) => re.test(w.event || ""))?.[1] || "cuaca buruk";
const warningText = (w: Warning) => tr(`${eventName(w)} warning ${span(w)}`, `${eventId(w).replace(/^./, c => c.toUpperCase())} ${span(w)}`);      // no "Peringatan": two lines on a phone, and the bolt and the severity already say it

// The line in the route panel: where on the route the warning is, by the route's own stops. It looks at the busiest trip that
// enters the area (most departures a day: on route 1 the main corridor, not a morning variant), and of its unbroken runs of stops
// inside the area takes the one reaching furthest: from its first stop to the stop furthest from that. Not its last stop: an
// out-and-back trip (Blok M - Tosari - Blok M) would start and end the run at the same stop.
const toMin = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
const runs = (t: Trip) => t.freq.reduce((n, [a, b, h]) => n + Math.max(0, toMin(b) - toMin(a)) / (h || 60), 0);
const routeText = new Map<string, { text: string; sev: string } | null>();
function routeWarning(r: Route) {
  const k = r.id + "|" + lang + version + "|" + Math.floor(Date.now() / 60e3);
  if (routeText.has(k)) return routeText.get(k)!;
  let out: { text: string; sev: string } | null = null;
  for (const w of active()) {
    let best: [t: Trip, first: number, far: number, d: number, n: number] | null = null, whole = false;
    for (const t of r.trips) {
      const ins = t.stops.map(s => stopIn(w, s));
      if (ins.length && ins.every(Boolean)) { whole = true; break; }
      for (let i = 0; i < ins.length; i++) {
        if (!ins[i] || (i && ins[i - 1])) continue;
        const p = D.stops[t.stops[i]], k = Math.cos(p[1] * Math.PI / 180);
        let far = i, d = 0;
        for (let j = i + 1; j < ins.length && ins[j]; j++) {
          const q = D.stops[t.stops[j]], dj = ((q[2] - p[2]) * k) ** 2 + (q[1] - p[1]) ** 2;
          if (dj > d) { d = dj; far = j; }
        }
        const n = runs(t);
        if (!best || n > best[4] || (n === best[4] && d > best[3])) best = [t, i, far, d, n];
      }
    }
    const name = (t: Trip, i: number) => D.stops[t.stops[i]][0];
    let where = whole ? tr("on this whole route", "di seluruh rute ini") : best ? (name(best[0], best[1]) === name(best[0], best[2]) ? `${tr("at", "di")} ${name(best[0], best[1])}` : tr(`between ${name(best[0], best[1])} and ${name(best[0], best[2])}`, `antara ${name(best[0], best[1])} dan ${name(best[0], best[2])}`)) : "";
    if (!where && r.trips.some(t => (D.shapes?.[t.shape] || []).some(([y, x]) => inWarn(w, x, y)))) where = tr("on part of this route", "di sebagian rute ini");
    if (where) { out = { text: tr(`${sevName(w) === "Moderate" ? eventName(w) : sevName(w) + " " + eventName(w).toLowerCase()} warning ${span(w)} ${where}.`, `Peringatan ${eventId(w)}${sevName(w) === "Moderate" ? "" : ` (${SEVERITY[sevName(w)].toLowerCase()})`} ${span(w)} ${where}.`), sev: sevName(w) }; break; }
  }
  if (D.shapes) routeText.set(k, out);                   // without the roads "on part of this route" can be missed
  return out;
}
const bolted = (wx: { text: string } | null) => wx ? `${bolt(15)}<span>${esc(wx.text)}</span>` : "";

// The banner over the map: always there while a warning is on. One warning at a time, the worst first; the arrows step through them.
const bar = $("wxbar");
bar.innerHTML = `<button class="wxgo" type="button" title=""><span class="bolt">${bolt(18)}</span><span class="txt"><b></b><small></small></span></button>
  <span class="pager" hidden><button class="round" type="button" data-p="-1" aria-label="">‹</button><span></span><button class="round" type="button" data-p="1" aria-label="">›</button></span>`;
function paintBar() {
  const list = active();
  bar.hidden = !list.length;
  if (!list.length) { drawAreas([], null); place(); return; }
  const at = list.findIndex(w => w.id === pageId);      // stay on the same warning when the list changes
  page = at >= 0 ? at : Math.min(page, list.length - 1);
  const w = list[page]; pageId = w.id;
  const rs = w.routes, sub = !rs.length ? tr("Close to the network; no stop is inside the area", "Dekat jaringan; tidak ada halte di dalam area ini") :
    `${tr(`Over route${rs.length > 1 ? "s" : ""}`, "Di atas rute")} ${rs.slice(0, 4).join(", ")}${rs.length > 4 ? tr(` and ${rs.length - 4} more`, ` dan ${rs.length - 4} lainnya`) : ""}`;
  bar.dataset.sev = sevName(w);
  put(bar.querySelector("b")!, `<span class="sev">${esc(tr(sevName(w), SEVERITY[sevName(w)]))}</span>${esc(warningText(w))}`);
  put(bar.querySelector("small")!, esc(sub));
  const pg = bar.querySelector<HTMLElement>(".pager")!; pg.hidden = list.length < 2; put(pg.querySelector("span")!, `${page + 1} ${tr("of", "dari")} ${list.length}`);
  bar.querySelector<HTMLElement>(".wxgo")!.title = tr(`Show the area on the map. ${w.headline || ""}`, "Tampilkan area ini di peta");      // its headline comes in English only
  bar.querySelector('[data-p="-1"]')!.setAttribute("aria-label", tr("Previous warning", "Peringatan sebelumnya")); bar.querySelector('[data-p="1"]')!.setAttribute("aria-label", tr("Next warning", "Peringatan berikutnya"));
  drawAreas(list, w);
  place();
}
bar.querySelector<HTMLElement>(".wxgo")!.onclick = () => { const w = active()[page]; if (w) fit(w.box, { pad: 40 }); };
bar.querySelector<HTMLElement>(".pager")!.onclick = e => {
  const b = (e.target as Element).closest<HTMLElement>("[data-p]"), list = active(); if (!b || !list.length) return;
  page = (page + +b.dataset.p! + list.length) % list.length; pageId = list[page].id; paintBar();
};

// ============================== forecast chips ==============================
// One chip per city when zoomed out, per kecamatan further in, per kelurahan (BMKG's own level) close in. A city or kecamatan
// chip sums up every kelurahan inside it: the most common weather, the temperature range, and how many of its kecamatan
// (or kelurahan) expect rain. The bar at the top moves every chip to one of BMKG's next 3-hour steps.
const LEVELS: { len: number; upTo: number; kids?: string }[] = [{ len: 5, upTo: 11.2, kids: "kecamatan" }, { len: 8, upTo: 13.2, kids: "kelurahan" }, { len: 13, upTo: 99 }];
const SEV: Record<Icon, number> = { sun: 0, moon: 0, pcloud: 1, pmoon: 1, haze: 2, cloud: 2, rain: 3, storm: 4 };
const layer = $("wxchips"), timeBar = $("wxtime"), pop = $("wxpop");
let W: WeatherPlaces | null = null, F: Forecasts | null = null, groups: Group[][] = [], byId = new Map<string, Group>(), step = 0, stepAt = 0, open: string | null = null, chipsOn = true, drawn = new Map<string, HTMLButtonElement>();
try { chipsOn = localStorage.getItem("tj.wxChips") !== "0"; } catch (e) {}

function setPlaces(w: WeatherPlaces) {                                  // weather.json -> the three levels of groups
  W = w; groups = [[], [], []]; byId = new Map();
  w.places.forEach(([code, name, lat, lon]) => {
    LEVELS.forEach((L, i) => {
      const id = code.slice(0, L.len);
      let g = byId.get(id)!;
      if (!g) { g = { id, lv: i, name: i === 0 ? w.cities[id] || id : i === 1 ? w.kec[id] || id : name, kel: [], kids: new Set(), lat: 0, lon: 0 } as unknown as Group; byId.set(id, g); groups[i].push(g); }
      g.kel.push(code); g.lat += lat; g.lon += lon;
      if (i < 2) (g.kids as unknown as Set<string>).add(code.slice(0, LEVELS[i + 1].len));      // a set while collecting, a list after
    });
  });
  byId.forEach(g => { g.lat /= g.kel.length; g.lon /= g.kel.length; g.kids = [...g.kids]; g.box = null; });
  groups.forEach(l => l.sort((a, b) => b.kel.length - a.kel.length));     // the bigger areas win when chips would overlap
}
const pos = (c: string): Pt | null => { const p = W!.places.find(q => q[0] === c); return p ? [p[3], p[2]] : null; };
const stepHour = (s: number) => +hhmm(F!.steps[s]).slice(0, 2), night = (s: number) => stepHour(s) >= 18 || stepHour(s) < 6;
const rainy = (code: number | undefined) => code! >= 60;
// What a group's chip says at step s: the most common weather (ties go to the worse), the range, and rain in how many of its parts.
// Kept until the forecasts change, so panning doesn't add it all up again every frame.
const sums = new Map<string, Sum | null>();
const sum = (g: Group, s: number) => { const k = g.id + "|" + s; if (!sums.has(k)) sums.set(k, add(g, s)); return sums.get(k)!; };
function add(g: Group, s: number): Sum | null {
  const vals = g.kel.map(c => F?.data[c]?.[s]).filter(Boolean) as ForecastSlot[];       // [temp, code, rain mm]
  if (!vals.length) return null;
  const n = new Map<Icon, number>(); vals.forEach(v => { const k = kind(v[1], night(s)); n.set(k, (n.get(k) || 0) + 1); });
  const icon = [...n].sort((a, b) => b[1] - a[1] || SEV[b[0]] - SEV[a[0]])[0][0];
  const ts = vals.map(v => v[0]), out: Sum = { icon, lo: Math.min(...ts), hi: Math.max(...ts), code: vals[0][1] };
  const wet = new Map<number, number>(); vals.forEach(v => { if (rainy(v[1])) wet.set(v[1], (wet.get(v[1]) || 0) + 1); });
  out.wetCode = [...wet].sort((a, b) => b[1] - a[1])[0]?.[0];                // the most common kind of rain, for the card's wording
  if (g.lv < 2) {
    const kids = g.kids.map(id => byId.get(id)!).map(k => k.kel.map(c => F!.data[c]?.[s]).filter(Boolean) as ForecastSlot[]).filter(v => v.length);
    out.n = kids.length; out.rain = kids.filter(v => v.some(x => rainy(x[1]))).length;
    out.wet = g.kids.map(id => byId.get(id)!).filter(k => k.kel.some(c => rainy(F!.data[c]?.[s]?.[1]))).map(k => k.name);
  }
  return out;
}
const range = (a: Sum) => a.lo === a.hi ? `${a.lo}°` : `${a.lo}–${a.hi}°`;
const rainWord = (a: Sum) => { const d = descOf(a.wetCode!).toLowerCase(); return /rain|shower|thunder|hujan|petir/.test(d) ? d : tr("rain", "hujan"); };
function chipHtml(g: Group, a: Sum) {
  const badge = a.n! > 1 && a.rain ? `<span class="rb" title="${tr(`Rain expected in ${a.rain} of its ${a.n} ${LEVELS[g.lv].kids}`, `Hujan diperkirakan di ${a.rain} dari ${a.n} ${LEVELS[g.lv].kids}`)}">${ico(DROP, 11, 2.2)}${a.rain}/${a.n}</span>` : "";
  return `${wxIcon(a.icon, 18, 1.9)}<b>${range(a)}</b><span class="nm">${esc(g.name)}</span>${badge}`;
}
const DROP = '<path d="M12 3.5c3 4 5 6.6 5 9.3a5 5 0 0 1-10 0c0-2.7 2-5.3 5-9.3z"/>';

// Draws the chips for the current zoom: only those on the visible map, the bigger areas first, none overlapping
let raf = 0;
const redraw = () => { if (!raf) raf = requestAnimationFrame(draw); };
function draw() {
  raf = 0;
  const show = chipsOn && F && W && !layer.hidden;
  if (!show) { drawn.forEach(el => el.hidden = true); paintPop(); return; }
  const z = map.getZoom(), lv = LEVELS.findIndex(L => z < L.upTo), b = map.getBounds(), cw = map.getContainer().clientWidth, ch = map.getContainer().clientHeight;
  const seen = new Set(), boxes = [timeBar, bar, $("followbar"), $("controls")]      // keep clear of the bars and buttons over the map
    .filter(el => !el.hidden && getComputedStyle(el).visibility !== "hidden").map(el => { const r = el.getBoundingClientRect(); return [r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]; });
  for (const g of groups[lv]) {
    if (g.lon < b.getWest() || g.lon > b.getEast() || g.lat < b.getSouth() || g.lat > b.getNorth()) continue;
    const a = sum(g, step); if (!a) continue;
    const p = map.project([g.lon, g.lat]), w = 66 + 6.4 * g.name.length + (a.n! > 1 && a.rain ? 40 : 0);
    if (p.x - w / 2 < inset.left + 4 || p.x + w / 2 > cw - inset.right - 4 || p.y < inset.top + 16 || p.y > ch - inset.bottom - 22) continue;      // whole chip on the visible map
    // In the way of a bigger area's chip: try a little higher or lower before leaving it out (central Jakarta's cities sit close together)
    const box = [0, 28, -28, 56, -56].map(dy => [p.x - w / 2 - 3, p.y + dy - 16, p.x + w / 2 + 3, p.y + dy + 16])
      .find(q => q[1] > inset.top && q[3] < ch - inset.bottom && !boxes.some(o => !(q[2] < o[0] || q[0] > o[2] || q[3] < o[1] || q[1] > o[3])));
    if (!box) continue;
    p.y = box[1] + 16; boxes.push(box); seen.add(g.id);
    let el = drawn.get(g.id);
    if (!el) { el = document.createElement("button"); el.type = "button"; el.className = "chip"; el.dataset.g = g.id; layer.append(el); drawn.set(g.id, el); }
    put(el, chipHtml(g, a)); el.hidden = false; el.classList.toggle("sel", open === g.id);
    el.setAttribute("aria-label", `${g.name}: ${range(a)}, ${descOf(a.code)}`);
    el.style.transform = `translate3d(${Math.round(p.x)}px,${Math.round(p.y)}px,0) translate(-50%,-50%)`;
  }
  drawn.forEach((el, id) => { if (!seen.has(id)) el.hidden = true; });
  if (open && !seen.has(open)) open = null;
  paintPop();
}

// The card a chip opens: the area's weather at the chosen step, where it rains, and the next steps
function paintPop() {
  const g = (open && byId.get(open)) as Group, el = (g && drawn.get(open!)) as HTMLButtonElement;      // either can be missing: checked here
  pop.hidden = !g || !el || el.hidden;
  if (pop.hidden) return;
  const a = sum(g, step)!, kids = LEVELS[g.lv].kids;
  const what = g.lv === 2 ? esc(label(a.code, night(step))) : a.rain ? `${esc(rainWord(a).replace(/^./, c => c.toUpperCase()))} ${tr(`in ${a.rain} of ${a.n}`, `di ${a.rain} dari ${a.n}`)} ${kids}` : tr(`No rain expected in its ${a.n} ${kids}`, `Tidak ada hujan di ${a.n} ${kids}-nya`);
  const wet = g.lv < 2 && a.rain ? `<p>${esc(a.wet!.slice(0, 8).join(", "))}${a.wet!.length > 8 ? tr(` and ${a.wet!.length - 8} more`, ` dan ${a.wet!.length - 8} lainnya`) : ""}</p>` : "";
  const made = F!.made ? new Date(Date.parse(F!.made + "Z") + WIB).toISOString().slice(11, 16) : "";
  put(pop, `<div class="band">${wxIcon(a.icon, 16, 1.9)}<span>${esc(g.name)}</span><small>${step ? hhmm(F!.steps[step]) : tr("Now", "Sekarang")}</small></div>
    <div class="body"><div class="big">${wxIcon(a.icon, 26, 1.7)}<b>${range(a)}</b><span>${what}</span></div>${wet}
    <div class="strip">${F!.steps.map((t, s) => { const q = sum(g, s); return q ? `<button type="button" data-step="${s}" class="${s === step ? "on" : ""}">${s ? hhmm(t) : tr("Now", "Kini")}${wxIcon(q.icon, 18, 1.8)}<b>${range(q)}</b></button>` : ""; }).join("")}</div></div>
    <div class="foot"><span>${tr("Forecast by BMKG", "Prakiraan BMKG")}${made ? tr(", made ", ", dibuat ") + made : ""}</span>${g.lv < 2 ? `<button type="button" data-zoom>${tr("Zoom in", "Perbesar")}</button>` : ""}</div>`);
  const r = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  const x = Math.max(inset.left + 8, Math.min($("controls").getBoundingClientRect().left - 8 - w, r.left + r.width / 2 - w / 2));
  const low = innerHeight - inset.bottom - 8 - h, y = r.bottom + 8 <= low ? r.bottom + 8 : r.top - 8 - h >= 8 ? r.top - 8 - h : Math.max(8, low);      // under its chip, else above it, else wherever it fits
  pop.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
}
layer.addEventListener("click", e => { const c = (e.target as Element).closest<HTMLElement>(".chip"); if (!c) return; open = open === c.dataset.g ? null : c.dataset.g!; redraw(); });
pop.addEventListener("click", e => {
  const s = (e.target as Element).closest<HTMLElement>("[data-step]");
  if (s) { setStep(+s.dataset.step!); return; }
  if ((e.target as Element).closest("[data-zoom]")) {
    const g = byId.get(open!); if (!g) return;
    g.box ||= join((g.kel.map(pos).filter(Boolean) as Pt[]).map(([x, y]): Box => [x, y, x, y]));
    open = null; fit(g.box, { pad: 60 });
  }
});
document.addEventListener("pointerdown", e => { if (open && !(e.target as Element).closest("#wxpop, #wxchips .chip")) { open = null; redraw(); } });
addEventListener("keydown", e => { if (e.key === "Escape" && open) { open = null; redraw(); e.stopImmediatePropagation(); } }, true);      // before the panel's Esc

// The time bar: now and BMKG's next three steps. A chosen step goes back to "now" after three quiet minutes.
function setStep(s: number) { step = s; stepAt = Date.now(); paintTime(); redraw(); }
function paintTime() {
  timeBar.hidden = !chipsOn || !F || F.steps.length < 2 || state().follow;
  if (!timeBar.hidden) put(timeBar, `<span class="lead">${wxIcon("pcloud", 18, 1.9)}<span>${tr("Weather", "Cuaca")}</span></span>` + F!.steps.map((t, s) => `<button type="button" data-step="${s}" class="${s === step ? "on" : ""}" aria-pressed="${s === step}">${s ? hhmm(t) : `${tr("Now", "Kini")} <em>${hhmm(t)}</em>`}</button>`).join(""));
  place();
}
timeBar.addEventListener("click", e => { const b = (e.target as Element).closest<HTMLElement>("[data-step]"); if (b) setStep(+b.dataset.step!); });
async function pollForecasts() {
  try {
    const j: Forecasts = await (await fetch("/api/weather/forecasts", { cache: "no-store" })).json();
    if (!j.ok) return;
    const moved = F && F.steps[0] !== j.steps[0];
    F = j; F.got = Date.now(); sums.clear(); if (moved || step >= F.steps.length) step = 0;
    paintTime(); redraw();
  } catch (e) {}
}
onLang(() => { paintBar(); paintTime(); redraw(); });
function showChips(v: boolean) {
  chipsOn = v; try { localStorage.setItem("tj.wxChips", v ? "1" : "0"); } catch (e) {}
  if (!v) open = null;
  paintTime(); redraw();
}

// ============================== where the bars go ==============================
// Top middle of the visible map, one under the other: the follow bar (app.ts), the time bar, the warning banner.
// They keep clear of the "show the panel" pill at the top left.
function place() {
  const Wd = innerWidth, narrow = sheet.matches, g = narrow ? 8 : 16, st = state();
  const L = inset.left, R = inset.right;
  const pill = st.hide1 ? $("show1") : null, clearOf = () => pill && y < pill.offsetTop + pill.offsetHeight + 4 ? Math.max(L + g, pill.offsetLeft + pill.offsetWidth + 10) : L + g;      // lower than the pill: the whole width is free
  let y = st.follow ? $("followbar").offsetTop + 44 + 10 : g;
  const centre = (el: HTMLElement, maxW: number) => {
    const ctl = $("controls").getBoundingClientRect();     // on a phone the map buttons reach up to here: stay left of them
    const freeL = clearOf(), right = y + 90 > ctl.top ? Math.min(ctl.left - 8, Wd - R - g) : Wd - R - g, room = right - freeL, w = Math.min(maxW, Wd - L - R - 2 * g);
    if (maxW < 9999) el.style.maxWidth = Math.min(w, room) + "px";      // as wide as its text, up to this
    const ew = el.offsetWidth; let x = L + g + (Wd - L - R - 2 * g - ew) / 2;
    if (x + ew > right) x = right - ew;
    if (x < freeL) x = freeL;
    move(el, x, y); y += el.offsetHeight + 8;
  };
  if (!timeBar.hidden) {                                 // no room between two panels: leave it out rather than half behind one
    const freeL = clearOf(), ctl = $("controls").getBoundingClientRect(), end = y + 50 > ctl.top ? Math.min(Wd - R - g, Wd - R - ctl.width - g - 8) : Wd - R - g;      // on a low screen the map buttons reach up here
    timeBar.classList.remove("slim"); if (timeBar.offsetWidth > end - freeL) timeBar.classList.add("slim");      // tighter first: only the icon, less space
    const fits = timeBar.offsetWidth <= end - freeL; timeBar.classList.toggle("nofit", !fits);
    if (fits) centre(timeBar, 9999);
  }
  if (!bar.hidden) centre(bar, 580);
  redraw();                                              // chips keep clear of the bars
}
function move(el: HTMLElement, x: number, y: number) {
  el.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
  if (!el.classList.contains("placed")) requestAnimationFrame(() => el.classList.add("placed"));      // slide only after the first placement
}

// ============================== start ==============================
function initWeather(data: Schedule, opts: { onChange?: () => void; state?: () => AppState }) {
  D = data; onChange = opts.onChange || onChange; state = opts.state || state;
  D.routes.forEach(r => new Set(r.trips.flatMap(t => t.stops)).forEach(s => routesAt.has(s) ? routesAt.get(s)!.push(r.short) : routesAt.set(s, [r.short])));
  fetch("weather.json").then(r => r.ok ? r.json() : null).then(j => { if (j?.cities) { setPlaces(j); redraw(); } }).catch(() => {});
  pollWarnings(); pollForecasts();
  map.on("move", redraw);
  [timeBar, bar, $("followbar")].forEach(el => el.addEventListener("transitionend", redraw));     // the bars slide: look again where they stopped
  $("controls").addEventListener("transitionend", e => { if (e.target === e.currentTarget) place(); });      // and the map buttons, which move with the panel on a phone
  setInterval(() => {                                    // once a minute: new warnings, expired ones gone; every 5 minutes the forecasts
    if (document.hidden) return;
    pollWarnings(); paintBar(); onChange();
    if (step && Date.now() - stepAt > 180e3) setStep(0);
    if (Date.now() - (F?.got || 0) > 300e3) pollForecasts();
  }, 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { pollWarnings(); pollForecasts(); } });
  addEventListener("resize", () => { place(); redraw(); });
}

export { initWeather, routeWarning, bolted, showChips, paintTime as placeWx };
