// Stops near me: the closest stops on foot, what you can still catch there, and the marks on the map. app.ts opens it and shows the panel.
// Where you are stays in the browser; the server is only asked about the stops.
import { map, inset } from "./map.js";
import { min } from "./lang.js";
import { far } from "./cctv.js";
import { reach, metres } from "./walk.js";
import { stopId, stopsNear, walkSecs, walkThere } from "./plan.js";
import { boardOf, haltOf, allHalts } from "./stop.js";
import type { Words } from "./lang.js";
import type { Halt, Line } from "./stop.js";
import type { Reach, Spot } from "./walk.js";
import type { ArrivalsAnswer } from "./types.js";

export interface NearStop { h: Halt; s: number; secs: number; m: number; air: boolean }      // s: its closest platform, by number (plan.ts); secs: the walk there, into the station too; m: metres; air: in a straight line, so secs is a guess
export interface Near {
  id: number;                                            // each time it is opened is a new one
  at: Spot | null; name: string; off: number;            // name: of a place you picked, "" for your own location; off: metres your location can be wrong
  stopsFrom?: Spot; ready?: boolean;                     // where `stops` was worked out for, and whether it is done
  asking: Words | null;                                  // you are asked where you are, and why (empty: you chose to)
  example: boolean; failed: boolean;                     // failed: the walking map could not be loaded
  stops: NearStop[]; looked: number; on: Reach | null;      // closest first; when that was worked out (it changes with the hour)
  shown: Halt[]; open: Set<string>; top: number;         // on the list now; stops with every line shown; how far it was scrolled
  got: ArrivalsAnswer | null; lost: boolean;
}
let opened = 0;
export const nowhere = (): Near => ({ id: ++opened, at: null, name: "", off: 0, asking: null, example: false, failed: false, stops: [], looked: 0, on: null, shown: [], open: new Set(), top: 0, got: null, lost: false });

const WALKS = [1200, 2500, 5000], ASK = 12, ALSO = 16, ALWAYS = 3, MOST = 8;      // metres; the closest stops, always asked about; more that have buses now; always shown; shown at most
const key = (l: Line) => l.route.id + ">" + l.to, linesAt = (h: Halt, t: number) => boardOf(h, null, t).lines;      // by the timetable
// The closest stops, however far: on foot, and past 5 km (or off every path) in a straight line. It goes on until there is one with buses now.
export function lookAround(o: Near) {
  o.stops = []; o.on = null; if (!o.at) return;
  const now = Date.now() / 1000, runs = (h: Halt) => linesAt(h, now).length > 0; let all: NearStop[] = [];
  for (const max of WALKS) {
    const r = reach(o.at, max), best = new Map<Halt, NearStop>(); if (!r) break;
    for (const [s, m] of stopsNear(r)) { const h = haltOf(stopId(s)), secs = walkSecs(s, m), had = h && best.get(h); if (h && (!had || secs < had.secs)) best.set(h, { h, s, secs, m, air: false }); }
    if (best.size) { o.on = r; all = [...best.values()].sort((a, b) => a.secs - b.secs); if (all.some(n => runs(n.h))) break; }
  }
  let open = all.some(n => runs(n.h));
  if (!open || all.length < ALWAYS) {
    const had = new Set(all.map(n => n.h)), rest = [...new Set(allHalts())].filter(h => !had.has(h)).map(h => ({ h, m: metres(o.at!, h.at) })).sort((a, b) => a.m - b.m);
    for (const { h, m } of rest) { const on = !open && runs(h); if (all.length >= ALWAYS && !on) { if (open) break; continue; } all.push({ h, s: -1, secs: m * 1.3 / 1.25, m, air: true }); open ||= on; }
  }
  // Which of them to ask about: the closest, and those further off with a line that runs now and that no closer stop has
  const had = new Set<string>(); let also = 0;
  o.stops = all.filter((n, i) => { const l = linesAt(n.h, now).map(key), fresh = l.some(k => !had.has(k)); l.forEach(k => had.add(k)); return i < ASK || fresh && also++ < ALSO; });
  o.looked = now;
}
// When a stop with nothing running has buses again, within a day; 0: not within a day
const starts = new Map<Halt, { t: number; asked: number }>();
function startOf(h: Halt, now: number) {
  let s = starts.get(h); if (s && (s.t ? s.t > now : now - s.asked < 3600)) return s.t;
  s = { t: 0, asked: now }; for (let t = Math.ceil(now / 300) * 300, end = t + 30 * 3600; t < end; t += 300) if (linesAt(h, t).length) { s.t = t; break; }
  starts.set(h, s); return s.t;
}
export const onFoot = (n: NearStop) => n.secs <= 3600;    // further than an hour's walk: its distance is shown, and no bus is called too soon
export const inTime = (l: Line, now: number, secs: number) => l.next.filter(x => x.t - now >= secs);
// lines: only those no closer stop has, the ones you catch soonest first; same: how many are left out; from: nothing runs now, this is when they start (0: not within a day)
export interface Card extends NearStop { lines: Line[]; same: number; from?: number }
export function cards(o: Near, now: number): Card[] {
  const had = new Set<string>(), out: Card[] = [];
  o.stops.forEach((n, i) => {
    let all = boardOf(n.h, o.got, now).lines, from: number | undefined;
    if (!all.length) { if (i >= ALWAYS) return; from = startOf(n.h, now); if (from) all = linesAt(n.h, from); }
    const k = (l: Line) => (from == null ? "" : "later ") + key(l), lines = all.filter(l => !had.has(k(l))); all.forEach(l => had.add(k(l)));
    if (i >= ALWAYS && !lines.length || out.length >= MOST) return;
    const walk = onFoot(n) ? n.secs : 0, when = (l: Line) => inTime(l, now, walk)[0]?.t ?? (l.next.length ? 2e12 : 1e12 + l.every);      // then the timetable's, last those that leave before you are there
    out.push({ ...n, lines: lines.sort((a, b) => when(a) - when(b)), same: all.length - lines.length, from });
  });
  return out;
}
export const pathThere = (o: Near, h: Halt) => { const n = o.stops.find(x => x.h === h); return n && !n.air && o.on ? walkThere(o.on, n.s) : null; };

export const away = (n: NearStop) => onFoot(n) ? min(Math.max(1, Math.round(n.secs / 60))) : far(n.m);

// ============================== on the map: you, and the minutes to each stop ==============================
const box = document.getElementById("nearmarks")!; let pins: { el: HTMLElement; at: Spot }[] = [], me: Spot | null = null, lit = "";      // lit: the stop the mouse is on, here or in the list
export function lightPin(key: string) { lit = key; place(); }
export function drawNear(o: Near | null, stops: NearStop[], sel: Halt | null) {
  me = o?.at || null; const html = (me ? `<i class="me${o!.name ? " set" : ""}"></i><i class="ring"></i>` : "") + stops.map(n => `<button type="button" tabindex="-1" data-stop="${n.h.key}" class="${n.h === sel ? "on" : ""}">${away(n)}</button>`).join("");
  if (box._h !== html) { box._h = html; box.innerHTML = html; }
  pins = me ? stops.map((n, i) => ({ el: box.children[i + 2] as HTMLElement, at: n.h.at })) : []; place();
}
function place() {
  if (!me) return;
  const xy = (p: Spot) => map.project([p[1], p[0]]), m = xy(me), taken = [[m.x - 14, m.y - 14, m.x + 14, m.y + 14]];
  (box.firstElementChild as HTMLElement).style.transform = `translate3d(${m.x.toFixed(1)}px,${m.y.toFixed(1)}px,0)`;
  const hot = pins.findIndex(n => n.el.dataset.stop === lit), ring = box.children[1] as HTMLElement; box.classList.toggle("lit", hot >= 0);
  if (hot >= 0) { const p = xy(pins[hot].at); ring.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; }
  const icons = pins.map(n => { const p = xy(n.at); return [p.x - 9, p.y - 9, p.x + 9, p.y + 9]; });
  pins.forEach(({ el, at }, i) => {                         // left of its stop, or above or below (its name is on the right); left out where it would cover another stop, until you zoom in
    const p = xy(at), w = el.offsetWidth, h = el.offsetHeight, spots = [[p.x - 14 - w, p.y - h / 2], [p.x - w / 2, p.y - 14 - h], [p.x - w / 2, p.y + 14]].map(([x, y]) => [x, y, x + w, y + h]);
    const q = spots.find(r => r[0] > inset.left + 4 && r[2] < innerWidth - inset.right - 62 && ![...taken, ...icons.filter((_, k) => k !== i)].some(b => r[0] - 3 < b[2] && r[2] + 3 > b[0] && r[1] - 3 < b[3] && r[3] + 3 > b[1]));
    el.classList.toggle("hot", i === hot); el.classList.toggle("off", !q && i !== hot); if (q) taken.push(q); const to = q || spots[0];      // the one the mouse is on always shows
    if (q || i === hot) el.style.transform = `translate3d(${Math.round(to[0])}px,${Math.round(to[1])}px,0)`;
  });
}
map.on("move", place); addEventListener("resize", place);
