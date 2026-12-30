// The trip planner: from any place to any place by Transjakarta and on foot. Pure sums, no page and no map (trip.ts shows it).
//   1. search()  finds the ways to go, round by round: every stop you can reach with one bus, then with two, ... (known as RAPTOR).
//   2. retime()  works out the times of one way again, from the buses that are on the road now. Cheap, so it runs every few seconds.
// A wait is "live" when a bus on the road says it is coming; otherwise it is half the time between buses in the timetable.
import { reach, metresTo, pathTo, metres } from "./walk.js";
import type { Reach, Spot } from "./walk.js";
import type { PlanData, Route, Schedule, Trip } from "./types.js";

const WALK = 1.25;                       // metres per second (4.5 km/h)
const GATE = 45;                         // seconds to get into or out of a BRT station (the stairs, tapping your card)
const CHANGE = 30;                       // seconds to spare when changing buses
// The timetable has every bus at ~12 km/h, also on a toll road. Real buses (recorded 2026-12-21, 16:00) take this much of its seconds
// between two stops: CITY of the first LONG seconds, ROAD of the rest.
const LONG = 360, CITY = .68, ROAD = .33;
export const drive = (secs: number) => Math.min(secs, LONG) * CITY + Math.max(secs - LONG, 0) * ROAD;
const NEAR = [1000, 2000], RIDES = 4;    // how far you walk to a stop (the second only when there is none within the first); most buses in a trip
const DEAR = 15 * 60;                    // Royaltrans and the airport bus cost several times more: only when they save this much
const SURE = 25 * 60;                    // seconds ahead that an arrival time is worth calling live

export interface Coming { bus: string; trip: string; t: number; k: number; newer?: string[] }      // t: epoch seconds at that stop; k: its place in the bus's list of stops; newer: on a trip our timetable doesn't have: its route, then the stops after this one
export interface Arrivals { ts: number; full: boolean; at: Map<string, Coming[]>; on: Set<string> }      // full: every bus has been heard; on: routes with a live bus
interface Run { dear: number; r: Route; t: Trip; s: number[]; off: number[] }                 // one trip of the timetable: its stops (numbers) and the seconds it really takes from the first
interface Way { run: Run; i: number; j: number }                                // riding it from its i-th to its j-th stop
export interface WalkLeg { kind: "walk"; from: number; to: number; m: number; secs: number; start: number; end: number }      // -1: where you start or want to be
export interface RideLeg {
  kind: "ride"; from: number; to: number; ways: Way[]; ready: number; start: number; end: number;      // ready: when you are at the stop
  route: Route; trip: Trip; i: number; j: number; live: boolean; bus: string | null; every: number; also: Route[];
}
export type Leg = WalkLeg | RideLeg;
export interface Option { key: string; legs: Leg[]; start: number; end: number; walk: number; wait: number; ride: number; m: number; own?: boolean }      // own: exactly from and to the stops you chose; false: a faster way that isn't; missing: you chose no stop
// start, goal: the stops themselves, when you chose a stop and not a place: no walk there. first, last: the route you want to get on or off there
export interface Asked { from: Spot; to: Spot; a: Reach | null; b: Reach | null; start: number[] | null; goal: number[] | null; first: string | null; last: string | null }
export interface End { at: Spot; stops?: string[]; route?: string }

let P: PlanData, runs: Run[] = [], at: [run: number, i: number][][] = [], num = new Map<string, number>(), days: Record<string, string> = {};
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const gate = (s: number) => P.station[s] ? GATE : 0;
export const walkSecs = (s: number, m: number) => m / WALK + gate(s);      // m metres to stop s, and into it
export const stopId = (s: number) => P.stops[s];
export const routesFrom = (stops: number[]) => new Set(stops.flatMap(s => at[s].map(([k]) => runs[k].r.id)));      // every route that calls at one of these
export const stationOf = (s: number) => P.station[s] || P.stops[s];

export function initPlan(D: Schedule, plan: PlanData) {
  P = plan; days = D.services; num = new Map(P.stops.map((s, i) => [s, i])); runs = []; at = P.stops.map(() => []);
  D.routes.forEach(r => r.type !== "Bus Wisata" && r.trips.forEach(t => {      // not the sightseeing buses
    const table = P.times[t.id]; if (!table || table.length !== t.stops.length || !t.freq.length) return;
    let sum = 0; const off = table.map((x, i) => sum += i ? drive(x - table[i - 1]) : 0);
    const s = t.stops.map(x => num.get(x)!), k = runs.push({ dear: P.dear[r.id] ? DEAR : 0, r, t, s, off }) - 1;
    s.forEach((x, i) => at[x].push([k, i]));
  }));
}

// ============================== what runs when ==============================
export const local = (t: number) => { const s = t + 7 * 3600; return { day: DAY[(Math.floor(s / 86400) + 4) % 7], min: (s % 86400) / 60 }; };      // Jakarta is UTC+7 all year
export const clockMin = (s: string) => { const [h, m] = s.split(":"); return +h * 60 + +m; };
// Seconds between buses of a trip for someone at its i-th stop at time t; 0: it does not run then
function gap(run: Run, i: number, t: number) {
  const l = local(t - run.off[i]); if (!days[run.t.svc]?.includes(l.day)) return 0;
  const f = run.t.freq.find(x => l.min >= clockMin(x[0]) && l.min < clockMin(x[1]) + 1); return f ? f[2] * 60 : 0;
}
// ... counting every trip of the route that goes on to the same next stop
function every(run: Run, i: number, t: number) {
  const next = run.s[i + 1]; let rate = 0;
  for (const [k, j] of at[run.s[i]]) if (runs[k].r === run.r && runs[k].s[j + 1] === next) { const g = gap(runs[k], j, t); if (g) rate += 1 / g; }
  return rate ? 1 / rate : 0;
}
// The next live bus of this trip at its i-th stop, from time t on. A bus on a trip we don't know counts if it is on this route and goes on to stop j.
function nextLive(run: Run, i: number, t: number, live: Arrivals, j = i + 1): Coming | null {
  const goes = (c: Coming) => c.newer ? c.newer[0] === run.r.id && c.newer.indexOf(run.t.stops[j], 1) > 0 : c.trip === run.t.id;
  let best: Coming | null = null;
  for (const c of live.at.get(run.t.stops[i]) || []) if (c.t >= t && goes(c) && (!best || c.t < best.t)) best = c;
  return best;
}
// When the timetable says one comes, on average. A bus we can't see yet has still to leave its first stop, so it can't be here before it has driven that far.
const guess = (run: Run, i: number, t: number, h: number, live: Arrivals) => (live.full && live.on.has(run.r.id) ? Math.max(t, live.ts + run.off[i]) : t) + h / 2;
const trusted = (c: Coming | null, t: number, h: number, live: Arrivals) => !!c && c.t - live.ts <= SURE && c.t - t <= Math.max(1.5 * h, 600);

function board(run: Run, i: number, t: number, live: Arrivals): number {
  const h = gap(run, i, t) && every(run, i, t), c = nextLive(run, i, t, live); if (!h) return c && c.t - live.ts <= SURE ? c.t : Infinity;
  const g = guess(run, i, t, h, live); return trusted(c, t, h, live) ? c!.t : c ? Math.min(c.t, g) : g;
}

// ============================== finding the ways ==============================
interface Label { t: number; c: number; s: number; prev: Label | null; kind: "start" | "ride" | "walk"; m: number; way?: Way }      // c: cost, the time with walking and changing counted extra

export function ask(from: End, to: End): Asked {
  const r = (p: Spot) => { for (const m of NEAR) { const x = reach(p, m); if (x && stopsNear(x).length) return x; } return reach(p, NEAR[1]); };
  const own = (e: End) => { const l = (e.stops || []).map(x => num.get(x)).filter((s): s is number => s != null && at[s].length > 0); return l.length ? l : null; };      // a stop the timetable no longer has is just a place
  const start = own(from), goal = own(to), calls = (l: number[] | null, id?: string) => id && l && routesFrom(l).has(id) ? id : null;
  return { from: from.at, to: to.at, a: r(from.at), b: r(to.at), start, goal, first: calls(start, from.route), last: calls(goal, to.route) };
}
// The stops a trip can start from or end at, with the metres to walk; strict: only the ones you chose
const ends = (r: Reach | null, own: number[] | null, strict: boolean) => { const l = new Map(strict && own || !r ? [] : stopsNear(r)); own?.forEach(s => l.set(s, 0)); return l; };
export const startsOf = (q: Asked) => [...ends(q.a, q.start, false)];
export const goalsOf = (q: Asked) => [...ends(q.b, q.goal, false)];
const cache = new WeakMap<Reach, [stop: number, m: number][]>();
export function stopsNear(r: Reach): [number, number][] {
  let l = cache.get(r); if (l) return l; l = [];
  const [y, x] = r.from, d = r.max / 110000;
  P.at.forEach((p, s) => { if (!p || !at[s].length) return; const w = where[s]; if (Math.abs(w[0] - y) > d || Math.abs(w[1] - x) > d) return;
    const m = metresTo(r, { edge: p[0], off: p[1], gap: p[2] }); if (m <= r.max) l!.push([s, m]); });
  cache.set(r, l); return l;
}
let where: Spot[] = [];
export function placeStops(D: Schedule) { where = P.stops.map(s => D.stops[s] ? [D.stops[s][1], D.stops[s][2]] : [0, 0]); }

export function rounds(q: Asked, now: number, live: Arrivals, banned: Set<string>, strict = false): Label[][] {
  const best = new Float64Array(P.stops.length).fill(Infinity), goal = ends(q.b, q.goal, strict), here = new Set(q.start), there = new Set(q.goal), first = strict && q.first, last = strict && q.last, res: Label[][] = []; let goalBest = Infinity;
  let marked = new Map<number, Label>();
  for (const [s, m] of ends(q.a, q.start, strict)) { const w = here.has(s) ? 0 : m / WALK + gate(s), l: Label = { t: now + w, c: now + w * 1.5, s, prev: null, kind: "start", m }; best[s] = l.c; marked.set(s, l); }
  for (let n = 0; n < RIDES && marked.size; n++) {
    const todo = new Map<number, number>(), got = new Map<number, Label>(), done: Label[] = [];
    marked.forEach((_, s) => { for (const [k, i] of at[s]) if (!banned.has(runs[k].r.id) && !(first && !n && runs[k].r.id !== first) && !(todo.get(k)! <= i)) todo.set(k, i); });
    todo.forEach((i0, k) => {
      const run = runs[k]; let on: { l: Label; i: number; t: number; c: number } | null = null;
      for (let i = i0; i < run.s.length; i++) {
        const s = run.s[i];
        if (on) {
          const go = (run.off[i] - run.off[on.i]), c = on.c + go;
          if (there.has(s) && c < goalBest && (!last || run.r.id === last)) { goalBest = c; done.push({ t: on.t + go, c, s, prev: on.l, kind: "ride", m: 0, way: { run, i: on.i, j: i } }); }      // at the stop you chose: you are there
          if (c < best[s] && c < goalBest) { best[s] = c; got.set(s, { t: on.t + go, c, s, prev: on.l, kind: "ride", m: 0, way: { run, i: on.i, j: i } }); }
        }
        const l = marked.get(s);
        if (l && i < run.s.length - 1) {
          const ready = l.t + (l.kind === "start" ? 0 : CHANGE), b = board(run, i, ready, live), again = (l.way || l.prev?.way)?.run.r === run.r ? 600 : 0, c = l.c + (b - l.t) + 120 + run.dear + again;      // again: off a bus only to take the same route, hardly ever worth it
          if (b < Infinity && (!on || c < on.c + (run.off[i] - run.off[on.i]))) on = { l, i, t: b, c };
        }
      }
    });
    marked = new Map(got);
    got.forEach((l, s) => {
      const arrive = (m: number) => { const w = m / WALK + gate(s), e: Label = { t: l.t + w, c: l.c + w * 1.5, s: -1, prev: l, kind: "walk", m }; done.push(e); if (e.c < goalBest) goalBest = e.c; };
      if (goal.has(s) && !there.has(s)) arrive(goal.get(s)!);
      const k = P.links[s];
      for (let i = 0; i < k.length; i += 2) {
        const o = k[i], w = k[i + 1] / WALK + (P.station[o] === P.station[s] ? 0 : gate(o) + gate(s)), c = l.c + w * 1.5;
        if (goal.has(o) && !(strict && q.goal)) arrive(k[i + 1] + goal.get(o)!);         // or on foot past a nearer stop that hardly any bus goes to
        if (c < best[o]) { best[o] = c; marked.set(o, { t: l.t + w, c, s: o, prev: l, kind: "walk", m: k[i + 1] }); }
      }
    });
    done.sort((x, y) => x.c - y.c); res.push(done.slice(0, 1));
  }
  return res;
}

function toOption(q: Asked, e: Label, now: number, live: Arrivals, strict: boolean): Option {
  const legs: Leg[] = [];
  for (let l: Label | null = e; l; l = l.prev) {
    if (l.kind === "ride") {
      const { run, i, j } = l.way!, from = run.s[i], to = run.s[j];
      legs.unshift({ kind: "ride", from, to, ways: sameWay(run, i, j), ready: 0, start: 0, end: 0, route: run.r, trip: run.t, i, j, live: false, bus: null, every: 0, also: [] });
    } else if (l.kind !== "start" || !q.start?.includes(l.s)) {      // you are at that stop already: no walk
      const from = l.kind === "start" ? -1 : l.prev!.s, extra = l.kind === "start" ? gate(l.s) : l.s < 0 ? gate(from) : P.station[l.s] === P.station[from] ? 0 : gate(l.s) + gate(from);
      legs.unshift({ kind: "walk", from, to: l.s, m: l.m, secs: l.m / WALK + extra, start: 0, end: 0 });
    }
  }
  if (strict) ([[q.first, legs[0]], [q.last, legs.at(-1)]] as [string | null, Leg][]).forEach(([id, l]) => { if (id && l.kind === "ride") l.ways = l.ways.filter(w => w.run.r.id === id); });      // the route you chose, and no other
  const o: Option = { key: "", legs, start: now, end: 0, walk: 0, wait: 0, ride: 0, m: 0 };
  o.key = legs.filter(x => x.kind === "ride").map(x => [...new Set(x.ways.map(w => w.run.r.id))].sort().join("/")).join(">") || "walk";
  return retime(o, now, live);
}
// Every trip that takes you from there to there about as fast: whichever comes first is yours
function sameWay(run: Run, i: number, j: number): Way[] {
  const secs = run.off[j] - run.off[i], to = run.s[j], res: Way[] = [{ run, i, j }];
  for (const [k, x] of at[run.s[i]]) {
    if (runs[k] === run) continue;
    const y = runs[k].s.indexOf(to, x + 1); if (y > 0 && runs[k].off[y] - runs[k].off[x] <= secs * 1.25 + 60) res.push({ run: runs[k], i: x, j: y });
  }
  return res;
}

// ============================== the times of one way ==============================
export function retime(o: Option, now: number, live: Arrivals): Option {
  let t = now; const n: Option = { ...o, legs: [], start: now, walk: 0, wait: 0, ride: 0, m: 0 };
  for (const l of o.legs) {
    if (l.kind === "walk") { n.legs.push({ ...l, start: t, end: t + l.secs }); t += l.secs; n.walk += l.secs; n.m += l.m; continue; }
    const ready = t + (n.legs.length > 1 || n.legs[0]?.kind === "ride" ? CHANGE : 0); let first: { w: Way; c: Coming } | null = null, plan: { w: Way; t: number } | null = null, rate = 0; const seen = new Set<string>();
    for (const w of l.ways) {
      const c = nextLive(w.run, w.i, ready, live, w.j); if (c && (!first || c.t < first.c.t)) first = { w, c };
      if (!seen.has(w.run.r.id)) { const h = every(w.run, w.i, ready); if (h) { rate += 1 / h; seen.add(w.run.r.id); } }
    }
    const h = rate ? 1 / rate : 0;
    if (h) for (const w of l.ways) { if (!gap(w.run, w.i, ready)) continue; const g = guess(w.run, w.i, ready, h, live); if (!plan || g < plan.t) plan = { w, t: g }; }
    const sure = first && (h ? trusted(first.c, ready, h, live) : true), use = sure || !plan ? first?.w : plan.w;
    if (!use) return { ...n, legs: o.legs, end: Infinity };              // nothing runs any more
    let start = sure ? first!.c.t : plan ? Math.min(plan.t, first ? first.c.t : Infinity) : first!.c.t, end = start + (use.run.off[use.j] - use.run.off[use.i]);
    if (sure) { const c = first!.c, d = live.at.get(use.run.t.stops[use.j])?.find(x => x.bus === c.bus && x.k > c.k); if (d) end = Math.max(d.t, start + 30); }      // the same bus also says when it is where you get off
    const also = [...new Set(l.ways.filter(w => w.run.r !== use.run.r && every(w.run, w.i, ready)).map(w => w.run.r))];
    n.legs.push({ ...l, ready: t, start, end, route: use.run.r, trip: use.run.t, i: use.i, j: use.j, live: !!sure, bus: sure ? first!.c.bus : null, every: h, also });
    n.wait += start - t; n.ride += end - start; t = end;
  }
  n.end = t; return n;
}

// The ways to go. When you chose a stop: first those that keep to it, then those that are faster but take a walk or another bus.
export function search(q: Asked, now: number, live: Arrivals): Option[] {
  if (!q.start && !q.goal) return ways(q, now, live, false);
  const own = ways(q, now, live, true).map(o => ({ ...o, own: true })), top = own[0];
  return [...own, ...ways(q, now, live, false).filter(o => !top || o.end < top.end - 60).slice(0, top ? 2 : 4).map(o => ({ ...o, own: false, key: o.key === "walk" ? o.key : "+" + o.key }))];
}
// Fastest first. Looks again without each route of the best way, so the others are really different.
function ways(q: Asked, now: number, live: Arrivals, strict: boolean): Option[] {
  const all = new Map<string, Option>();
  const add = (o: Option) => { if (!isFinite(o.end)) return; const old = all.get(o.key); if (!old || o.end < old.end) all.set(o.key, o); };
  const apart = metres(q.from, q.to);
  if (q.a && q.b && apart < 2500 && !strict) {                                      // near enough to walk?
    const r = apart * 1.6 + 400 <= q.a.max ? q.a : reach(q.from, 3000), m = r ? metresTo(r, q.b.on) : Infinity;
    if (m <= 2000) add({ key: "walk", legs: [{ kind: "walk", from: -1, to: -1, m, secs: m / WALK, start: now, end: now + m / WALK }], start: now, end: now + m / WALK, walk: m / WALK, wait: 0, ride: 0, m });
  }
  if (startsOf(q).length && goalsOf(q).length) {
    const look = (ban: string[]) => rounds(q, now, live, new Set(ban), strict).flat().map(l => toOption(q, l, now, live, strict)).forEach(add);
    look([]);
    const best = [...all.values()].filter(o => o.key !== "walk").sort((x, y) => x.end - y.end)[0];
    if (best) {
      const sets = best.legs.filter(l => l.kind === "ride").map(l => [...new Set(l.ways.map(w => w.run.r.id))]);
      sets.forEach(look); if (sets.length > 1) look(sets.flat());
    }
  }
  const list = [...all.values()].sort((x, y) => x.end - y.end), rides = (o: Option) => o.legs.filter(l => l.kind === "ride").length, top = list[0]; if (!top) return [];
  const limit = top.end + Math.max(15 * 60, (top.end - now) * .5);
  // Two ways that start with the same bus are one choice for now: only the better one, unless the other has fewer changes
  const begins = (o: Option) => o.key.split(">")[0], twin = (o: Option) => list.some(p => p !== o && begins(p) === begins(o) && rides(p) <= rides(o) && (p.end < o.end || p.end === o.end && list.indexOf(p) < list.indexOf(o)));
  return list.filter(o => o.end <= limit && !twin(o) && !list.some(p => rides(p) < rides(o) && p.end <= o.end + 180) && !(o.key !== "walk" && list.some(p => p.key === "walk" && p.end <= o.end))).slice(0, 4);
}

// The stops whose arrival times a set of ways depends on
export const stopsOf = (os: Option[]) => [...new Set(os.flatMap(o => o.legs.flatMap(l => l.kind === "ride" ? [P.stops[l.from], P.stops[l.to]] : [])))];

// ============================== the lines to draw ==============================
export function walkLine(q: Asked, l: WalkLeg): Spot[] {
  const spot = (s: number) => ({ edge: P.at[s]![0], off: P.at[s]![1] });
  if (l.from < 0 && l.to < 0) { const r = reach(q.from, 3500); return r && q.b ? pathTo(r, q.b.on, q.to) : [q.from, q.to]; }
  if (l.from < 0) return pathTo(q.a!, spot(l.to), where[l.to]);
  if (l.to < 0) { const p = spot(l.from), r = q.b && isFinite(metresTo(q.b, { ...p, gap: 0 })) ? q.b : reach(q.to, 3000); return r ? pathTo(r, p, where[l.from]).reverse() : [where[l.from], q.to]; }
  if (P.station[l.from] && P.station[l.from] === P.station[l.to] || !P.at[l.from] || !P.at[l.to]) return [where[l.from], where[l.to]];
  const r = reach(where[l.from], 700); return r && isFinite(metresTo(r, { ...spot(l.to), gap: 0 })) ? pathTo(r, spot(l.to), where[l.to]) : [where[l.from], where[l.to]];
}
export const walkThere = (r: Reach, s: number): Spot[] => pathTo(r, { edge: P.at[s]![0], off: P.at[s]![1] }, where[s]);
export const ownFare = (r: Route) => P.dear[r.id] || 0;      // rupiah, for a route outside the usual fares; 0: not published
export function rideStops(l: RideLeg): string[] { return l.trip.stops.slice(l.i, l.j + 1); }
