// Live buses: where each one is, and drawing them.
// All ~3,000 buses are drawn by the GPU on their own transparent canvas above the map, each as the kind of vehicle it is. The glide from one
// reported position to the next follows the trip's road. JavaScript works out where every bus is four times a second and hands the
// GPU the next quarter second of movement; per frame it only says what time it is and where the camera is.
import { map, dark, tilted, lens, through, mercX, mercY } from "./map.js";
import { ORIGIN, X, Y, metres, nearest, onRoad, pointAt } from "./road.js";
import { MODELS, vehicleOf, pxPerMetre } from "./vehicles.js";
import type { BusReport, LiveBus, ModelId, ModelShape, OnRoad, Pt, RawReport, Road, RoadReport, Sheet, TimedReport, Track, View } from "./types.js";

type Drawn = { p: Pt; h: number; g: Road | null | undefined; s: number };      // how a bus was drawn just before its report came in

const LIVE_AGE = 240;            // a bus counts as "live" if we heard from it within this many seconds (the feed is
                                 // sometimes slow or away for a few minutes)
const SILENT = 150;              // the whole city is asked every 30-60 s, or about every 100 s when the feed is slow (rush hour); after this many seconds without a report a bus is put in its new place at once
// id -> { b, kind (which model, a number), t0, dur, gap, rgb, look..., and one of two ways to move:
//   on its road:  g (the road), s0m -> s1m (metres along it), way (1, or -1 if it is driving its trip's road the other way), off (a small leftover offset that fades away)
//   off its road: g null, from -> to in a straight line, pointing at h1 }
const fleet = new Map<string, LiveBus>();
let serverClock = { ts: 0, local: 0 };
const setServerTime = (ts: number) => {                            // small differences are only how long the answer took: ease towards them, so a glide never stutters
  const now = performance.now(), off = ts - (serverNow() || 0);
  serverClock = { ts: serverClock.ts && Math.abs(off) < 1.5 ? ts - off * .9 : ts, local: now };
};
const redrawBuses = () => { lastDraw = 0; };
const serverNow = () => serverClock.ts + (performance.now() - serverClock.local) / 1000;
const ageOf = (b: BusReport) => Math.max(0, serverNow() - b.recv);
const isLive = (b: BusReport) => ageOf(b) <= LIVE_AGE;

// Progress towards the latest report. If the next one is late the bus keeps drifting at its last speed, slowing to a stop.
function progress(e: LiveBus, now: number) {
  const p = Math.max(0, (now - e.t0) / e.dur);
  if (p <= 1 || e.hold) return Math.min(p, 1);           // hold: easing back or parked, so no drifting
  const q = Math.min(p - 1, 1);
  return 1 + q - q * q / 2;
}
// The bus being looked at is drawn exactly BEHIND seconds ago: between the two reports around that moment, both already here. So its
// place on the map is where it really was, at a known time, and a camera's video held to the same delay shows the same moment (cctv.ts).
// e.track: { raws: its reports of the last minute { t: the report's own time, p: map position, m: [x, y] in metres }, g: its road (null: on none we know),
// way, reps: the same reports as { t, s: metres along that road }, pts: those with their times put right (timed), and what is left of the last correction, fading out since `at`:
// off (metres along the road), shift (map position), turn (radians) }
const BEHIND = 12, FADE = 2500;                            // FADE: ms, longer for a big correction, so it doesn't race along the road
// A video that can't be as fresh as that (a toll camera, 10-20 s) is not waited for: the map waits for the video instead (delayMap). It gets there gently.
let delay = { from: BEHIND, to: BEHIND, at: 0 };
const behindAt = (now: number) => delay.from + Math.sign(delay.to - delay.from) * Math.min(Math.abs(delay.to - delay.from), Math.max(0, now - delay.at) / 5000);
function delayMap(sec: number) { if (Math.abs(sec - delay.to) > .7) { const now = performance.now(); delay = { from: behindAt(now), to: sec, at: now }; } }
let chosen: string | null = null;
function between<T extends { t: number }>(pts: T[], t: number): [T, T, number] {                               // where in a list of reports time t is -> [the report before, the one after, how far from one to the other]
  const n = pts.length; if (n < 2 || t <= pts[0].t) return [pts[0], pts[0], 0];
  let i = n - 1; while (i > 1 && t < pts[i - 1].t) i--;
  const a = pts[i - 1], b = pts[i], q = Math.min(t - b.t, 6);
  return [a, b, q <= 0 ? (t - a.t) / (b.t - a.t) : 1 + (q - q * q / 12) / (b.t - a.t)];      // the next report is late: carry on, slowing to a stop
}
// Metres along its road at time t (server clock, seconds): a smooth line through the reports, so it brakes and pulls away like a bus, and never overshoots one
function trackAt(e: LiveBus, t: number) {
  const [a, b, q] = between(e.track!.pts, t); if (a === b || q >= 1) return b.s + (q > 1 ? b.v * (q - 1) * (b.t - a.t) : 0);
  const h = b.t - a.t, m = (b.s - a.s) / h, r = q * q, c = r * q;
  return a.s * (2 * c - 3 * r + 1) + b.s * (3 * r - 2 * c) + h * (calmed(a.v, m) * (c - 2 * r + q) + calmed(b.v, m) * (c - r));
}
const calmed = (v: number, m: number) => v * m <= 0 ? 0 : Math.sign(m) * Math.min(Math.abs(v), 3 * Math.abs(m));
// The GPS of a standing bus holds its place and lets go too late: the next report has it 50-80 m further within 3 s, when the cameras saw it leave
// up to 6 s before (90 passes, 2026-12-20). So when a place could only be reached by pulling away harder than PULL, the bus left the one before
// it earlier than that report says. reps: [{ t, s }] in order -> the same with times a bus can drive, and its speed v at each.
const PULL = 1.1;
function timed(reps: RoadReport[], way: number) {
  const p = reps.map(r => ({ t: r.t, s: r.s }) as TimedReport), along = (a: RoadReport, b: RoadReport) => (b.s - a.s) * way;
  for (let i = p.length - 2; i >= 0; i--) {
    const a = p[i], b = p[i + 1], c = p[i + 2], far = along(a, b), dt = b.t - a.t; if (far < 8) continue;
    let k = i; while (k > 0 && Math.abs(along(p[k - 1], a)) < 4) k--;      // it stood there since report k
    const from = k < i ? 0 : i ? Math.max(0, along(p[i - 1], a) / (a.t - p[i - 1].t)) : far / dt;
    const v = Math.max(from, Math.min(16, Math.max(6, c ? along(b, c) / (c.t - b.t) : Math.min(10, far / dt)))), d = (v * v - from * from) / (2 * PULL);
    const need = far < d ? (Math.sqrt(from * from + 2 * PULL * far) - from) / PULL : (v - from) / PULL + (far - d) / v;
    if (need < dt + .5) continue;
    const t = Math.max(b.t - need, k < i ? p[k].t + .1 : i ? (p[i - 1].t + a.t) / 2 : a.t - 3);
    while (k < i && p[i - 1].t >= t) { p.splice(i - 1, 1); i--; }      // the reports that still had it standing after it left
    a.t = t;
  }
  const m = p.slice(1).map((b, i) => (b.s - p[i].s) / (b.t - p[i].t));
  p.forEach((q, i) => { const l = m[i - 1], r = m[i]; q.v = l == null ? r ?? 0 : r == null ? l : l * r <= 0 || Math.min(Math.abs(l), Math.abs(r)) < .3 ? 0 : 2 * l * r / (l + r); });
  return p;
}
const rawAt = (e: LiveBus, t: number, k: "p" | "m" = "p"): Pt => { const [a, b, q] = between(e.track!.raws, t); return [a[k][0] + (b[k][0] - a[k][0]) * q, a[k][1] + (b[k][1] - a[k][1]) * q]; };
const shownAt = (now: number) => serverNow() + (now - performance.now()) / 1000 - behindAt(now);      // the moment the map shows
const left = (k: Track, now: number) => { const t = Math.min(1, Math.max(0, (now - k.at) / Math.max(FADE, Math.abs(k.off) * 50))); return 1 - t * t * (3 - 2 * t); };
const alongAt = (e: LiveBus, now: number) => e.track?.g ? trackAt(e, shownAt(now)) + e.track.off * left(e.track, now) : e.s0m + (e.s1m - e.s0m) * progress(e, now);
const rawOf = (t: number, b: BusReport, raw: Pt): RawReport => ({ t, p: raw, m: [X(b.lon), Y(b.lat)] });
function keepTrack(e: LiveBus, was: Drawn) {                             // after a report of the chosen bus; was: how it was drawn until now { p, h, g, s }
  const now = performance.now(), t = e.b.recv, g = e.g, way = e.way || 1, k = e.track ||= { raws: [], reps: [], pts: [], g: null, h: NONE, off: 0 } as unknown as Track, last = k.raws[k.raws.length - 1], gap = last ? t - last.t : 0;
  const on = g && k.g === g && k.way === way && k.reps.length && gap < 130 && Math.abs(e.seen! - k.reps[k.reps.length - 1].s) < gap * 35;      // further along the same road, as far as it can have driven
  if (gap > 20 && !on || last && apart(last.p, e.raw) > 150 + gap * 35) k.raws = [];      // a long silence, or a jump: start again
  k.raws.push(rawOf(t, e.b, e.raw)); while (k.raws.length > 2 && t - k.raws[1].t > 60) k.raws.shift();
  if (!g) k.reps = [];
  else if (k.g === g && k.way === way && k.raws.length > 1 && k.reps.length) {
    const end = k.reps[k.reps.length - 1], back = (e.seen! - end.s) * way < 0 && Math.abs(e.seen! - end.s) < 35;      // GPS wander of a standing bus: wait there
    k.reps.push({ t, s: back ? end.s : e.seen! }); while (k.reps.length > 2 && t - k.reps[1].t > 60) k.reps.shift();
  } else {                                               // a road new to it (just opened, a new trip, turned round): its last reports, put on that road
    k.reps = [{ t, s: e.seen! }]; let bad = 0;
    for (let i = k.raws.length - 2; i >= 0; i--) {
      const r = k.raws[i], to = k.reps[0], far = 60 + (to.t - r.t) * 30, hit = nearest(g, r.m, way > 0 ? Math.max(0, to.s - far) : to.s - 35, way > 0 ? to.s + 35 : to.s + far);
      if (hit.d > 40) { if (bad++) break; continue; }      // one report beside the road is a GPS slip, two are another road
      bad = 0;
      k.reps.unshift({ t: r.t, s: way > 0 ? Math.min(hit.s, to.s) : Math.max(hit.s, to.s) });
    }
  }
  k.pts = timed(k.reps, way);
  const same = g && was.g === g, T = g ? trackAt(e, shownAt(now)) : 0, d = same ? was.s - T : 0;
  k.g = g; k.way = way; k.off = Math.abs(d) < 200 ? d : 0; k.shift = [0, 0]; k.turn = 0; k.at = now;
  const p = posAt(e, now), far = apart(was.p, p); if (far < 200) k.shift = [was.p[0] - p[0], was.p[1] - p[1]];
  const h = headingAt(e, now); if (was.h !== NONE && h !== NONE && far < 200) k.turn = turnBy(was.h, h);
  if (tooFar(was.p, was.h, p, h)) { k.shift = [0, 0]; k.turn = 0; hop(e, was.p, was.h, now); }
}
function watchBus(id: string | null) {                                  // the bus being looked at (null: none)
  if (chosen === id) return;
  const now = performance.now(), old = (chosen && fleet.get(chosen)) as LiveBus | undefined, e = (id && fleet.get(id)) as LiveBus | undefined;
  if (old?.track) {                                      // back to the plain glide, from where it is drawn now to its last report
    const p = posAt(old, now), h = headingAt(old, now), s = old.g ? alongAt(old, now) : 0; old.track = null;
    if (old.g) { old.s0m = s; const q = pointAt(old.g, s); old.off = [p[0] - q[0], p[1] - q[1]]; } else { old.from = p; old.to = old.raw; old.h1 = h; }
    old.t0 = now; old.dur = 4000; old.hold = true; old.lag = 0;
  }
  chosen = id; delay = { from: BEHIND, to: BEHIND, at: 0 };
  if (!e) return;
  const was: Drawn = { p: posAt(e, now), h: headingAt(e, now), g: e.g, s: e.g ? alongAt(e, now) : 0 }, t = e.b.recv;
  e.track = { raws: (e.hist || []).filter(h => h.b && h.t < t && t - h.t < SILENT).map(h => rawOf(h.t, h.b, h.raw)), reps: [], pts: [], g: null, h: was.h, off: 0 } as unknown as Track;
  keepTrack(e, was);
}
// Where the chosen bus was `behind` seconds ago, for a video that is that far behind: metres along its road, or (spotBehind) a place [x, y]. null when it isn't followed this way.
const alongBehind = (e: LiveBus, behind: number) => e.track?.g ? trackAt(e, serverNow() - behind) : null;
const spotBehind = (e: LiveBus, behind: number) => e.track ? rawAt(e, serverNow() - behind, "m") : null;
// A bus is never dragged sideways across the blocks. When a report puts it on another road (a new trip, the other side, off its route) and it can't
// drive there from where it is drawn, it fades out there and in at the new place: e.hop = { at: when, p, h: the place it left and how it stood there }.
const HOP_MS = 500, SIDE = 8, NEAR = 20, FASTEST = 28;     // SIDE, NEAR: metres sideways (as when changing lanes) and in all that a bus may still be eased over; FASTEST: m/s, about 100 km/h (toll roads)
const hopAt = (e: LiveBus, now: number) => e.hop ? Math.min(1, Math.max(0, (now - e.hop.at) / HOP_MS)) : 1;      // 0: still at the old place, 1: all of it at the new one
/** How far to the side of a bus pointing at h a move from a to b is, in metres. */
const sideways = (a: Pt, b: Pt, h: number) => h === NONE ? 0 : Math.abs((b[0] - a[0]) * Math.cos(h) + (b[1] - a[1]) * Math.sin(h)) / METRE;
// From a, pointing at h, to b, pointing at h2: too far to ease over, or turned right round (it would spin while driving off)
const tooFar = (a: Pt, h: number, b: Pt, h2: number) => apart(a, b) > NEAR || sideways(a, b, h) > SIDE || sideways(a, b, h2) > SIDE || h !== NONE && h2 !== NONE && Math.abs(turnBy(h, h2)) > 2;
function hop(e: LiveBus, p: Pt, h: number, now: number) {
  if (hopAt(e, now) >= 1) e.hop = { at: now, p, h };      // still changing places: it goes on leaving the first one
}
const fade = (e: LiveBus, now: number) => { const t = Math.min(1, Math.max(0, (now - e.t0) / Math.min(e.dur, 2500))); return 1 - t * t * (3 - 2 * t); };
/** How many minutes the travelling buses on the map are behind: each glides to its newest report for about as long as the time between its last two. */
function minutesBehind() {
  const now = performance.now(), g: number[] = [];
  for (const e of fleet.values()) if (e.dur > 1500 && now - e.t0 < e.dur && isLive(e.b)) g.push(e.gap);
  return g.length < 20 ? 1 : Math.max(1, Math.round(g.sort((a, b) => a - b)[g.length >> 1] / 60000));
}
function posAt(e: LiveBus, now = performance.now()): Pt {
  if (e.track) {
    const k = e.track, f = left(k, now), p = k.g ? pointAt(k.g, alongAt(e, now)) : rawAt(e, shownAt(now));
    return [p[0] + k.shift[0] * f, p[1] + k.shift[1] * f];
  }
  if (!e.g) { const f = progress(e, now); return [e.from[0] + (e.to[0] - e.from[0]) * f, e.from[1] + (e.to[1] - e.from[1]) * f]; }
  const p = pointAt(e.g, alongAt(e, now)), k = fade(e, now);
  return [p[0] + e.off[0] * k, p[1] + e.off[1] * k];
}
// Which way it points, in radians clockwise from north. On its road: from the road under its back to the road under its front, `half`
// metres either way, so it swings through corners like a real bus. Elsewhere: the way it moves, or what the feed says. NONE = unknown.
const NONE = -100, turnBy = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));      // the short way round
function headingAt(e: LiveBus, now = performance.now(), half = 8) {
  const k = e.track;
  let h = e.h1;
  if (k && !k.g) {                                       // off any road: the way it moves, turning at most a quarter turn a second. Standing, its GPS wanders: it keeps facing the way it did
    const t = shownAt(now), far: [Pt, Pt] = [rawAt(e, t - 5), rawAt(e, t + 5)], near: [Pt, Pt] = [rawAt(e, t - 1.5), rawAt(e, t + 1.5)], sec = now / 1000, m = Math.max(0, sec - (k.ht ?? -1e9)) * Math.PI / 2;
    if (apart(...far) > GUESS) { const to = against(bearing(...near), bearing(...far)) || apart(...near) < 3 ? bearing(...far) : bearing(...near); k.h = k.h === NONE ? to : k.h + Math.max(-m, Math.min(m, turnBy(k.h, to))); }
    k.ht = Math.max(k.ht ?? 0, sec); h = k.h !== NONE ? k.h : h;
  } else if (e.g) {
    const g = (k ? k.g : e.g)!, s = Math.min(g.s[g.n - 1] - 1, Math.max(1, alongAt(e, now)));
    let a = pointAt(g, s - half), b = pointAt(g, s + half);
    if (apart(a, b) < half * .35) { a = pointAt(g, s - 3); b = pointAt(g, s); }      // right where the road turns back on itself both ends meet: keep the way it came in
    h = Math.atan2(b[0] - a[0], a[1] - b[1]) + ((k ? k.way : e.way) < 0 ? Math.PI : 0);
    if (k) { k.h = h; k.ht = now / 1000; }
  }
  return h === NONE ? h : h - (k ? k.turn * left(k, now) : e.lag * fade(e, now));      // lag: how far it still has to turn since the last report
}
const lngLatOf = (e: LiveBus) => { const p = posAt(e); return new maplibregl.MercatorCoordinate(p[0] + ORIGIN[0], p[1] + ORIGIN[1]).toLngLat(); };

const METRE = 1 / (40075017 * Math.cos(6.2 * Math.PI / 180)), apart = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) / METRE;
const NEW_GAP = 3000;                                      // before a bus has sent its second report
// A standing bus's GPS wanders 15 m and more, which looks like driving backwards. So a bus only turns round (or changes to the other leg of
// a road it drives out and back) once it is TURN metres from e.mark: the furthest it got the way it was going. Less (GUESS) while its
// direction is only a first guess, not yet driven. A leg its next stop points to needs no proof.
const TURN = 60, GUESS = 25, bearing = (a: Pt, b: Pt) => Math.atan2(b[0] - a[0], a[1] - b[1]), against = (a: number, b: number) => a !== NONE && b !== NONE && Math.cos(a - b) < -.3;
function ingest(b: BusReport) {
  const e = b.id === chosen ? fleet.get(b.id) : null;
  if (!e) { take(b); if (b.id === chosen) { chosen = null; watchBus(b.id); } return; }
  const now = performance.now(), was: Drawn = { p: posAt(e, now), h: headingAt(e, now), g: e.track?.g, s: e.track?.g ? alongAt(e, now) : 0 };
  take(b);
  if (e.b === b) keepTrack(e, was);                      // not for a report we already had: that would start the correction over
}
function take(b: BusReport) {
  const raw: Pt = [mercX(b.lon) - ORIGIN[0], mercY(b.lat) - ORIGIN[1]], now = performance.now(), said = b.brg ? b.brg * Math.PI / 180 : NONE;
  let e = fleet.get(b.id);
  if (e && b.recv <= e.b.recv) return;                   // duplicate from the overlap window
  const sameTrip = e && e.g && e.b.trip === b.trip, step = e ? apart(e.raw, raw) : 0, soon = e && b.recv - e.b.recv < 60, sure = e && apart(e.mark, raw) >= (e.known ? TURN : GUESS),
    moved = step > 15 && soon ? bearing(e!.raw, raw) : null, at = sameTrip ? e!.seen : null;
  let road = onRoad(b, at, moved), way = wayOf(e, road, moved, said);
  if (!e) {
    e = { b, kind: MODELS.indexOf(vehicleOf(b.id, b.type)), t0: now, dur: 1, gap: NEW_GAP, a0: 0, a1: 0, s0: .4, s1: .4, rgb: [.6, .6, .6] } as unknown as LiveBus; fleet.set(b.id, e);
    rest(e, road, raw, said, way); mark(e, road, raw, true); return;
  }
  if (sameTrip && soon && road) {
    const other = (r: { s: number }, w: number) => w !== e!.way || Math.abs(r.s - e.seen!) > step + TURN;      // that would be turning round, or the other leg
    if (!sure && moved != null && other(road, way)) {      // only wandering: stay
      road = onRoad(b, at, null); way = e.way;
      if (!road || other(road, way)) road = { g: e.g, s: e.seen } as OnRoad;
    } else if (sure && moved == null) {                  // turned round, but too slowly for `moved`
      const m = bearing(e.mark, raw), r = onRoad(b, at, m), w = wayOf(e, r, m, said); if (r && other(r, w)) { road = r; way = w; }
    }
  }
  const gap = (b.recv - e.b.recv) * 1000, still = raw[0] === e.raw[0] && raw[1] === e.raw[1];      // gap: time between this bus's last two reports
  measure(e, b, road, raw);
  // its first glide on this page: the server may have kept it from a minute or two ago (--keep-warm), so catch up instead of staying that far behind
  e.gap = e.gap === NEW_GAP ? Math.min(gap, 60000) : gap > e.gap * 1.6 ? gap : e.gap * .6 + gap * .4; e.b = b;
  const cur = posAt(e, now), was = headingAt(e, now), along = e.g && alongAt(e, now), to = road ? pointAt(road.g, road.s) : raw, far = apart(cur, to);
  const gone = bearing(e.mark, raw);                      // which way it went since the mark; the mark moves along with it, and stays put while it wanders back
  if (road ? !sameTrip || way !== e.way || (road.s - e.markS) * way >= 0 || Math.abs(road.s - e.markS) > 500 : e.g || sure || !against(gone, was)) mark(e, road, raw, !soon);
  const turnFrom = () => { const h = headingAt(e, now); e.lag = 0; if (was !== NONE && h !== NONE) e.lag = turnBy(was, h); };
  if (gap > SILENT * 1000 || far > 150 + gap * .035) { rest(e, road, raw, road || was === NONE ? said : !sure ? was : said === NONE || against(gone, said) ? gone : said, way); if (!e.track && far > SIDE) hop(e, cur, was, now); return; }                 // long silence, or faster than 35 m/s: don't streak across the map
  if (still && far < 1 && !!road === !!e.g && (!road || road.g === e.g)) { e.raw = raw; return; }
  let back = false;
  if (road) {
    e.way = way;
    const onSame = e.g === road.g && Math.abs(road.s - along!) < far * 2.5 + 60;      // much longer by road than straight across: it was on the other side, don't race around
    // joining a road: from where that road passes the bus, if it does; else start as far back as it has to travel
    const reach = far * 2.5 + 60, near = onSame ? null : nearest(road.g, metres(cur), e.way > 0 ? road.s - reach : road.s, e.way > 0 ? road.s : road.s + reach);
    e.s0m = onSame ? along! : near!.d <= SIDE ? near!.s : Math.min(road.g.s[road.g.n - 1], Math.max(0, road.s - far * e.way));
    back = (road.s - e.s0m) * e.way < 0;
    e.g = road.g; e.from = e.to = to;
  } else {
    const aside = e.g && sideways(cur, to, was);           // off its route: driving there is fine, sliding there isn't
    back = !e.g && (e.to[0] - e.from[0]) * (to[0] - cur[0]) + (e.to[1] - e.from[1]) * (to[1] - cur[1]) < 0;
    e.g = null; e.from = cur; e.to = to;
    const go = bearing(cur, to);
    e.h1 = was === NONE ? far > 12 ? go : said : far <= 12 || against(go, was) && !sure ? was : against(go, was) ? gone : go;
    if (aside && aside > SIDE && aside > far * .7) { e.from = to; e.h1 = was; if (!e.track) hop(e, cur, was, now); }
  }
  // the same place again: finish the glide it was on, don't dash there. back: it had drifted too far, ease back slowly. And never faster than a bus can drive
  const remaining = Math.max(1500, e.t0 + e.dur - now), long = road ? Math.abs(road.s - e.s0m) : far;
  e.hold = still || back; e.t0 = now; e.dur = Math.max(long / FASTEST * 1000, still ? remaining : Math.min(Math.max(e.gap * 1.1, 1500), SILENT * 1000) * (back ? 2.5 : 1));
  if (road) { e.seen = road.s; e.s1m = back && Math.abs(e.s0m - road.s) < 35 ? e.s0m : road.s; }      // a little too far ahead: wait there, don't reverse up the road
  e.raw = raw; e.lag = 0;
  if (road && !e.track) {
    const p = pointAt(e.g!, e.s0m); e.off = [0, 0];
    if (tooFar(cur, was, p, headingAt(e, now))) { hop(e, cur, was, now); return; }
    e.off = [cur[0] - p[0], cur[1] - p[1]];
  }
  turnFrom();
}
// The roads arrive after the first buses: put every bus on its road
function toRoads() {
  const id = chosen; watchBus(null);
  fleet.forEach(e => {
    e.alt = undefined; if (e.g) return;
    const said = e.b.brg ? e.b.brg * Math.PI / 180 : NONE, road = onRoad(e.b, null, null); if (!road) return;
    rest(e, road, e.raw, said, wayOf(undefined, road, null, said)); mark(e, road, e.raw, true);
  });
  watchBus(id); uploadBuses();
}
function mark(e: LiveBus, road: OnRoad | null, raw: Pt, anew: boolean) {                      // anew: first seen, or after a long silence: its direction is a guess until it has driven 40 m
  e.mark = raw; e.markS = road ? road.s : 0;
  if (anew) { e.known = false; e.start = raw; } else e.known ||= apart(e.start, raw) >= 40;
}
// Speed: the feed has none (the TiJe API's `speed` is always 0), so it is how far the bus moved over its last ~10 s of reports,
// along its road when it stayed on one (straight across otherwise). The bus being looked at reports every ~3 s, and over 3 s the
// GPS jitter is a big part of the distance, so we measure from the newest report at least SPEED_SPAN s old. Buses only seen by the
// pass over the city get the average since their last report (dt says which).
const SPEED_SPAN = 10;
function measure(e: LiveBus, b: BusReport, road: OnRoad | null, raw: Pt) {
  const now = b.recv, h = e.hist && e.b.trip === b.trip && now - e.b.recv <= 150 ? e.hist : (e.speed = null, []);
  h.push({ t: now, g: road ? road.g : null, s: road ? road.s : 0, raw, b });
  while (h.length > 2 && now - h[1].t >= SPEED_SPAN) h.shift();      // h[0]: the newest report at least SPEED_SPAN s back, if any
  e.hist = h;
  const a = h[0], dt = now - a.t;
  if (h.length < 2 || dt < 3) return;
  const d = road && a.g === road.g ? Math.abs(road.s - a.s) : apart(a.raw, raw);      // how far, either way along the road
  const kmh = d / dt * 3.6;
  if (kmh > 80) return;                                    // a jump in the GPS (city buses here don't go faster)
  e.speed = { kmh, at: now, dt };
}
// Which way along its road the bus drives: 1 with its trip, -1 against it (some buses run their listed trip backwards, e.g. just
// after turning round, and the TiJe API gives the same trip id both ways). From its movement since a recent report; after a long gap
// from which way it went along the road; else keep what we knew; for a bus new to this road, from its GPS
// heading when that says so clearly (it is rough, and useless when the bus stands still, so it never overrides what we know).
function wayOf(e: LiveBus | undefined, road: OnRoad | null, moved: number | null, said: number) {
  if (!road) return e?.way || 1;
  if (moved != null) return Math.cos(moved - road.dir) < -.5 ? -1 : 1;
  if (e && e.g === road.g && e.seen != null && Math.abs(road.s - e.seen) > 80) return Math.sign(road.s - e.seen);
  if (e && e.g === road.g && e.way) return e.way;
  if (said !== NONE) { const c = Math.cos(said - road.dir); if (c < -.6) return -1; if (c > .6) return 1; }
  return 1;
}
function rest(e: LiveBus, road: OnRoad | null, raw: Pt, said: number, way = 1) {             // put it there at once, no gliding
  e.t0 = performance.now(); e.dur = 1; e.raw = raw; e.lag = 0; e.off = [0, 0]; e.h1 = said; e.seen = road?.s; e.way = way;
  e.g = road ? road.g : null; e.s0m = e.s1m = road ? road.s : 0; e.from = e.to = road ? pointAt(road.g, road.s) : raw;
}

// ============================== drawing ==============================
// Visitors choose how buses look (setLook): 3D, or simple icons that save 3 MB of download and the graphics memory. Phones start with icons.
// 3D     pictures  the model photographed from 48 directions (bus_models/ makes them); the flat map, and the 3D view when zoomed out
//        solids    the model itself, turning and tilting with the map; the 3D view up close
// icons  signs     the route's number on its colour, with a point where the bus is heading; close up, and always for the bus you opened or point at
//        dots      a dot with a nose in the route's colour; zoomed out, and for buses that stand back
// Icons also show until the 3D files have loaded, or if they can't be.
const CAMERA = `
attribute vec4 aPath; attribute vec3 aRgb; attribute vec4 aLook; attribute vec2 aTurn, aFade; attribute float aKind;
uniform vec2 uCentre, uAnchor, uSize; uniform vec4 uTurn; uniform float uWorld, uStep, uMix, uD;
vec2 ground() { return (mix(aPath.xy, aPath.zw, uStep) - uCentre) * uWorld; }      // where the bus is, in px from the map's centre
float heading() { return mix(aTurn.x, aTurn.y, uStep); }
uniform float uSigns;                                    // 0: dots, 1: signs (signsAt)
float asSign() { float s = mix(aLook.z, aLook.w, uMix); return max(uSigns * smoothstep(.85, .98, s), uSigns < 0. ? 0. : smoothstep(1.1, 1.25, s)); }
float seen() { return mix(aLook.x, aLook.y, uMix) * clamp(mix(aFade.x, aFade.y, uStep), 0., 1.); }      // aFade: changing places (hop)
vec3 through(vec3 g) {                                   // same sum as through() in map.ts; z is the distance from the camera
  vec2 r = vec2(g.x * uTurn.y + g.y * uTurn.x, g.y * uTurn.y - g.x * uTurn.x);
  return vec3(r.x, r.y * uTurn.w - g.z * uTurn.z, uD - r.y * uTurn.z - g.z * uTurn.w);
}
vec4 clip(vec3 c) {
  float n = uD * .05, f = uD * 12.;
  return vec4((uAnchor.x / uSize.x * 2. - 1.) * c.z + 2. * c.x * uD / uSize.x, (1. - uAnchor.y / uSize.y * 2.) * c.z - 2. * c.y * uD / uSize.y, (c.z * (f + n) - 2. * f * n) / (f - n), c.z);
}
float onScreen(vec2 g, vec3 c) {                         // the heading as it looks on screen
  float h = heading(); vec3 c2 = through(vec3(g + vec2(sin(h), -cos(h)) * 6., 0.)); vec2 a = c.xy / c.z, b = c2.xy / c2.z;
  return atan(b.x - a.x, a.y - b.y);
}`;
const VS = CAMERA + `
uniform float uR, uDpr, uDir;
varying vec3 vRgb; varying float vA, vR, vBox, vBrg, vDir;
void main() {
  vec2 g = ground(); vec3 c = through(vec3(g, 0.));
  float s = mix(aLook.z, aLook.w, uMix);
  vA = seen() * (1. - asSign());
  vR = uR * s * clamp(uD / c.z, .62, 1.3);               // further away is smaller, within reason
  vDir = aTurn.y > -50. ? uDir * step(.9, s) : 0.;
  vBox = vR * 1.9 + 4.; vRgb = aRgb; vBrg = onScreen(g, c);
  gl_Position = vA < .01 || c.z < uD * .05 ? vec4(2., 2., 0., 1.) : clip(c);
  gl_PointSize = 2. * vBox * uDpr;
}`;
const FS = `
precision highp float;
varying vec3 vRgb; varying float vA, vR, vBox, vBrg, vDir; uniform float uDpr; uniform vec3 uRing;
void main() {
  vec2 p = (gl_PointCoord - .5) * 2. * vBox;
  float s = sin(vBrg), c = cos(vBrg);
  vec2 h = vec2(p.x * c + p.y * s, -p.x * s + p.y * c);              // heading points to -y
  float ring = min(1.6, .25 + vR * .22), R = vR + ring, tip = R * mix(1., 1.62, vDir);
  float sn = R / tip, cs = sqrt(max(0., 1. - sn * sn));
  float d = length(p) - R;                                           // circle ...
  if (vDir > .01 && h.y < -R * sn) d = abs(h.x) * cs - (tip + h.y) * sn;   // ... with a nose showing where it is heading
  float aa = .75 / uDpr;
  float body = 1. - smoothstep(-aa, aa, d), fill = 1. - smoothstep(-aa, aa, d + ring);
  float shade = .2 * smoothstep(2.6, 4.5, vR) * (1. - smoothstep(0., 2.5, d)) * (1. - body);
  vec3 col = mix(uRing, vRgb, fill);
  float a = vA * (body + shade);
  gl_FragColor = vec4(col * body * vA, a);
}`;

// Pictures and solids need WebGL 2 (a stack of textures, and drawing one shape many times).
const V2 = "#version 300 es\n#define attribute in\n#define varying out\nprecision highp float;\n", F2 = "#version 300 es\n#define varying in\nprecision highp float;\nprecision highp sampler2DArray;\nout vec4 colour;\n";
// Signs. aKind holds what is on it: which text (its cell in the texture), dark or white letters, and the width in px.
const CELL = [64, 20], ROW = 8, CRISP = 3, TALL = 9;       // px of one text in the texture, texts beside each other, how sharp; half a sign's height
const VSG = V2 + CAMERA + `
attribute vec2 aPos; uniform float uGrow; varying vec2 vP, vCell; varying vec3 vRgb; varying float vA, vHalf, vBrg, vDir, vInk, vS;
void main() {
  float k = floor(aKind / 128.), tag = floor(k / 2.); vInk = k - tag * 2.; vHalf = (aKind - k * 128.) * .5; vCell = vec2(mod(tag, ${ROW}.), floor(tag / ${ROW}.));
  vec2 g = ground(); vec3 c = through(vec3(g, 0.));
  vA = seen() * asSign(); vRgb = aRgb; vBrg = onScreen(g, c); vDir = aTurn.y > -50. ? 1. : 0.;
  vS = uGrow * (1. + (mix(aLook.z, aLook.w, uMix) - 1.) * .6) * clamp(uD / c.z, .62, 1.3);
  vP = aPos * 2. * vec2(vHalf + 10., ${TALL + 10}.);
  gl_Position = clip(c); gl_Position.xy += vP * vS * vec2(2., -2.) / uSize * gl_Position.w;
  if (vA < .01 || c.z < uD * .05) gl_Position = vec4(2., 2., 0., 1.);
}`;
const FSG = F2.replace("out vec4", "uniform sampler2D uTexts; uniform vec2 uCells; uniform float uDpr; uniform vec3 uRing; out vec4") + `
varying vec2 vP, vCell; varying vec3 vRgb; varying float vA, vHalf, vBrg, vDir, vInk, vS;
void main() {
  vec2 b = vec2(vHalf, ${TALL}.), q = abs(vP) - b + 6.; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 6.;
  if (vDir > .5) {                                       // the point, on the edge towards where the bus is heading
    vec2 f = vec2(sin(vBrg), -cos(vBrg)), e = vP - f * min(b.x / max(abs(f.x), 1e-4), b.y / max(abs(f.y), 1e-4)); float y = dot(e, f), x = abs(e.y * f.x - e.x * f.y);
    d = min(d, max((x * 7.5 + (y - 5.5) * 5.) / 9.014, -y - 5.));
  }
  float aa = .75 / (uDpr * vS), body = 1. - smoothstep(-aa, aa, d - .75), fill = 1. - smoothstep(-aa, aa, d + .75);
  vec2 t = vP + vec2(${CELL[0] / 2}., ${CELL[1] / 2}.); float ink = t.x < 0. || t.y < 0. || t.x > ${CELL[0]}. || t.y > ${CELL[1]}. ? 0. : texture(uTexts, (vCell + t / vec2(${CELL[0]}., ${CELL[1]}.)) / uCells).r;
  vec3 col = mix(uRing, mix(vRgb, vInk > .5 ? vec3(.114, .114, .122) : vec3(1.), ink), fill);
  float shade = .22 * (1. - smoothstep(0., 3., d)) * (1. - body);
  colour = vec4(col * body * vA, vA * (body + shade));
}`;
const N = MODELS.length;
const BIG = `
uniform float uPx[${N}], uSpan[${N}], uHigh[${N}]; uniform float uSolid;
float grown() { return 1. + (mix(aLook.z, aLook.w, uMix) - 1.) * .6; }
`;
const VSP = V2 + CAMERA + BIG + `
uniform vec3 uSheet; attribute vec2 aPos; varying vec3 vAt; varying vec2 vCell; varying float vA;
void main() {
  int k = int(aKind + .5); vec2 g = ground(); vec3 c = through(vec3(g, uHigh[k] * .5 * uPx[k] * uTurn.z));
  vA = seen() * (1. - smoothstep(.5, 1., uSolid));
  // which way it points on screen, measured on the ground (from the raised centre it would lean on a tilted map)
  float brg = aTurn.y > -50. ? onScreen(g, through(vec3(g, 0.))) : 1.5708, turn = 6.2831853 / uSheet.z, n = floor(brg / turn + .5), off = brg - n * turn;
  n = mod(n, uSheet.z);                                  // nearest picture, then turned the last few degrees
  vCell = aPos + .5; vAt = vec3(mod(n, uSheet.x), floor(n / uSheet.x), aKind);
  vec2 p = vec2(aPos.x * cos(off) - aPos.y * sin(off), aPos.x * sin(off) + aPos.y * cos(off)) * uSpan[k] * uPx[k] * grown() * clamp(uD / c.z, .62, 1.3);
  gl_Position = clip(c); gl_Position.xy += p * vec2(2., -2.) / uSize * gl_Position.w;
  if (vA < .01 || c.z < uD * .05) gl_Position = vec4(2., 2., 0., 1.);
}`;
const FSP = F2 + `
uniform sampler2DArray uPics; uniform vec3 uSheet; varying vec3 vAt; varying vec2 vCell; varying float vA;
void main() { colour = texture(uPics, vec3((vAt.xy + clamp(vCell, .01, .99)) / uSheet.xy, vAt.z), -.4) * vA; }`;
const VSS = V2 + CAMERA + BIG + `
attribute vec4 aPos, aNor; attribute vec2 aUv; varying vec2 vUv, vRoad; varying vec3 vNor; varying float vA, vDay, vShade;
void main() {
  int i = int(aKind + .5); vec3 q = aPos.xyz * .001;
  float h = aTurn.y > -50. ? heading() : 1.5708, k = uPx[i] * grown();
  vec2 f = vec2(sin(h), -cos(h)), r = vec2(cos(h), sin(h));
  vA = seen() * smoothstep(0., .5, uSolid); vShade = aPos.w; vRoad = q.xy; vUv = aUv; vDay = aNor.w;
  vec2 n = f * aNor.x + r * aNor.y; vNor = vec3(n.x * uTurn.y + n.y * uTurn.x, n.y * uTurn.y - n.x * uTurn.x, aNor.z);      // which way this bit faces: right on the screen, towards you, up
  vec2 g = ground() + (f * q.x + r * q.y + aPos.w * vec2(uTurn.y, uTurn.x) * .16 * uHigh[i]) * k;      // the shadow falls to the right of the screen
  gl_Position = vA < .01 ? vec4(2., 2., 0., 1.) : clip(through(vec3(g, q.z * k)));
}`;
// Light as in bus_models/studio.js, so a bus looks the same as its picture: the sun from the upper left of the screen, however the map is turned; a bright sky; and dark, glossy parts (the windows) mirror that sky.
const FSS = F2 + `
uniform sampler2D uSkin; uniform vec2 uHalf; uniform vec4 uTurn; varying vec2 vUv, vRoad; varying vec3 vNor; varying float vA, vDay, vShade;
void main() {
  if (vShade > .5) {                                     // the soft shadow on the road
    float d = length(max(abs(vRoad) - uHalf + .7, 0.)) * 1.27 / uHalf.y;      // a van's is smaller than a bus's
    colour = vec4(0., 0., 0., vA * .36 * (1. - smoothstep(0., 2.1, d))); return;
  }
  vec3 n = normalize(vNor), sun = vec3(-.434, .237, .868), eye = vec3(0., uTurn.zw), c = texture(uSkin, vUv, -.5).rgb, up = reflect(-eye, n);
  float edge = pow(1. - max(dot(n, eye), 0.), 4.), dark = 1. - smoothstep(.05, .3, max(c.r, max(c.g, c.b)));
  c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.16) * vDay * (.62 + .13 * n.z + .27 * max(dot(n, sun), 0.));
  c += vDay * smoothstep(-.1, .9, up.z) * (.015 + .1 * dark + .25 * edge) + .16 * pow(max(dot(up, sun), 0.), 40.);
  colour = vec4(clamp(c, 0., 1.) * vA, vA);
}`;

const busCanvas = document.getElementById("buses") as HTMLCanvasElement, halo = document.getElementById("halo")!;
const asked: WebGLContextAttributes = { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" };
const gl2 = busCanvas.getContext("webgl2", asked), gl = (gl2 || busCanvas.getContext("webgl", asked)) as WebGL2RenderingContext;      // WebGL 2 calls only where gl2 is there
const STRIDE = 16, SPAN = 300, EVERY = 250;                // ms: how much movement each upload covers, and how often to upload
let dots: Program, signs: Program, pics: Program, solid: Program, quad: WebGLBuffer, corners: WebGLBuffer, triangles: WebGLBuffer, busBuffer: WebGLBuffer, busCount = 0, rounds: Group[][] = [], busData = new Float32Array(0), busesReady = false, modelsReady = false;
let uploadAt = 0, uploadView: View | null = null, lookAt = 0, lastDraw = 0;
const busLayer: { show: boolean; halo: string | null; beforeFrame: (() => void) | null } = { show: true, halo: null, beforeFrame: null };   // set by app.ts: buses on/off, which bus has the halo, per-frame hook
const LOOK_MS = 320;

type Program = { id: WebGLProgram; u: Record<string, WebGLUniformLocation> };
type Group = { kind: number; at: number; n: number };       // buses of one model, next to each other in busData
const INSTANCE: [name: string, size: number][] = [["aPath", 4], ["aRgb", 3], ["aLook", 4], ["aTurn", 2], ["aKind", 1], ["aFade", 2]], SHAPE = 6;      // attribute slots: 0-5 describe a bus, 6-8 a corner of its shape
function program(vs: string, fs: string): Program {
  const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(o)); return o; };
  const id = gl.createProgram(), u: Program["u"] = {};
  gl.attachShader(id, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(id, sh(gl.FRAGMENT_SHADER, fs));
  [...INSTANCE.map(x => x[0]), "aPos", "aNor", "aUv"].forEach((n, i) => gl.bindAttribLocation(id, i, n));      // same slots in every program
  gl.linkProgram(id);
  for (let i = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(id, i)!.name.replace("[0]", ""); u[n] = gl.getUniformLocation(id, n)!; }
  return { id, u };
}
function initGl() {
  dots = program(VS, FS); busBuffer = gl.createBuffer(); modelsReady = false; textsAt = null; made = [];
  INSTANCE.forEach((_, i) => gl.enableVertexAttribArray(i));
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  busesReady = true; if (!gl2) return;
  signs = program(VSG, FSG);
  quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, -.5, .5, .5, .5]), gl.STATIC_DRAW);
  if (look === "3d") useModels();
}

// ---------- how buses look: the visitor's choice ----------
export type Look = "3d" | "icon";
const phone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;
let look: Look = phone ? "icon" : "3d"; try { const v = localStorage.getItem("tj.look"); if (v === "3d" || v === "icon") look = v; } catch (e) {}
const busLook = () => look;
// false: the 3D files couldn't be loaded, so the icons stay
async function setLook(v: Look): Promise<boolean> {
  try { localStorage.setItem("tj.look", v); } catch (e) {}
  if (v === look) return true;
  look = v; if (v === "3d") return gl2 ? useModels() : false;
  dropModels(); uploadBuses(); return true;
}
let made: (WebGLTexture | WebGLBuffer | Program)[] = [];      // on the graphics card for 3D only
async function useModels(): Promise<boolean> {
  try {
    const m = await loadModels(); if (look !== "3d" || modelsReady || gl.isContextLost()) return true;
    pics = program(VSP, FSP); solid = program(VSS, FSS);
    corners = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(m.bin, 0, m.corners * 16), gl.STATIC_DRAW);
    triangles = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(m.bin, m.corners * 16), gl.STATIC_DRAW);
    made = [pics, solid, corners, triangles];
    const tex = (type: number, unit: number) => { const t = gl.createTexture(); made.push(t); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(type, t); }, smooth = (type: number) => {
      gl.generateMipmap(type); gl.texParameteri(type, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(w => gl.texParameteri(type, w, gl.CLAMP_TO_EDGE));
    };
    const { size, cols, frames } = m.sheet, w = size * cols, h = size * frames / cols;
    tex(gl.TEXTURE_2D_ARRAY, 0); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 5, gl.RGBA8, w, h, N);
    m.pics.forEach((img, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, img));
    smooth(gl.TEXTURE_2D_ARRAY);
    m.skins.forEach((img, i) => { tex(gl.TEXTURE_2D, 1 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); smooth(gl.TEXTURE_2D); });
    modelsReady = true; uploadBuses(); return true;
  } catch (err) { if (look !== "3d") return true; loading = null; console.warn("No bus models, drawing icons instead:", err); return false; }
}
function dropModels() {                                    // stops a download that is still going, and gives the memory back (about 85 MB on the graphics card)
  stop.abort(); loading?.then(m => [...m.pics, ...m.skins].forEach(p => p.close()), () => {}); loading = null; models = null; sheet = null; modelsReady = false; rounds = [];
  made.forEach(x => "id" in x ? gl.deleteProgram(x.id) : x instanceof WebGLTexture ? gl.deleteTexture(x) : gl.deleteBuffer(x)); made = [];
}
let models: ModelShape[] | null = null, stop = new AbortController(), loading: Promise<{ sheet: Sheet; corners: number; bin: ArrayBuffer; pics: ImageBitmap[]; skins: ImageBitmap[] }> | null = null;                         // models.bin: `corners` x 16 bytes, then the triangles
function loadModels() {                                    // kept in memory: needed again if the graphics card resets
  if (loading) return loading; const { signal } = stop = new AbortController();
  const get = (f: string, as: "json" | "blob" | "arrayBuffer") => fetch("buses/" + f, { cache: "no-cache", signal }).then(r => { if (!r.ok) throw new Error(f + " " + r.status); return r[as](); });
  const picture = (f: string) => (get(f, "blob") as Promise<Blob>).then(b => createImageBitmap(b, { premultiplyAlpha: "premultiply" }));
  return loading = Promise.all([get("buses.json", "json") as Promise<{ sheet: Sheet; corners: number; models: Record<ModelId, ModelShape> }>, get("models.bin", "arrayBuffer") as Promise<ArrayBuffer>, Promise.all(MODELS.map(id => picture(id + ".webp"))), Promise.all(MODELS.map(id => picture(id + "-skin.webp")))])
    .then(([meta, bin, pics, skins]) => { if (!signal.aborted) { models = MODELS.map(id => meta.models[id]); sheet = meta.sheet; } return { sheet: meta.sheet, corners: meta.corners, bin, pics, skins }; });
}

// ---------- the numbers on the signs: every text is drawn once, into one texture ----------
const texts = new Map<string, { n: number; w: number }>(), pen = document.createElement("canvas").getContext("2d")!, LETTERS = '700 11px "Plus Jakarta Sans", -apple-system, "Segoe UI", sans-serif';
let textsAt: WebGLTexture | null = null, textsIn = 0;      // textsIn: how many are in the texture
const textOf = (t: string) => { let x = texts.get(t); if (!x) { pen.font = LETTERS; x = { n: texts.size, w: Math.round(Math.min(CELL[0] - 2, Math.max(20, pen.measureText(t).width + 9))) }; texts.set(t, x); } return x; };
document.fonts?.load(LETTERS, "JAK 1").then(() => { texts.clear(); textsIn = 0; uploadBuses(); }, () => {});      // measured and drawn again with the real letters
const textRows = () => Math.ceil(textsIn / ROW);
function drawTexts() {
  textsIn = Math.ceil((texts.size + 1) / ROW) * ROW; const c = document.createElement("canvas"), g = (c.width = CELL[0] * ROW * CRISP, c.height = CELL[1] * textRows() * CRISP, c.getContext("2d")!);
  g.scale(CRISP, CRISP); g.font = LETTERS; g.textAlign = "center"; g.fillStyle = "#fff";
  texts.forEach(({ n, w }, t) => g.fillText(t, (n % ROW + .5) * CELL[0], (Math.floor(n / ROW) + .5) * CELL[1] + 4, w - 5));
  gl.activeTexture(gl.TEXTURE0 + N + 1); textsAt ||= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, textsAt);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(w => gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE)); c.width = c.height = 0;
}
const signsAt = (z: number) => Math.min(1, Math.max(0, (z - 12.9) / .4));      // 0: dots, 1: signs
const signSize = (z: number) => .86 + .14 * Math.min(1, Math.max(0, (z - 13) / 1.5)) + .15 * Math.min(1, Math.max(0, (z - 15.5) / 2));
const textOn = (e: LiveBus) => textOf(e.sign || e.b.route || "?");
const isSign = (e: LiveBus, v: View) => !!gl2 && !modelsReady && (e.s1 > 1.2 || signsAt(v.z) > .5 && e.s1 > .9);
let sheet: Sheet | null = null;
busCanvas.addEventListener("webglcontextlost", e => { e.preventDefault(); busesReady = modelsReady = false; });
busCanvas.addEventListener("webglcontextrestored", () => { initGl(); sizeBuses(); uploadBuses(); });

const mixNow = () => { const t = Math.min(1, (performance.now() - lookAt) / LOOK_MS); return t * (2 - t); };

// Decide how every bus should look; `lookOf(e)` returns [opacity, scale]. Any change is a short cross-fade.
function styleBuses(lookOf: (e: LiveBus) => Pt) {
  const m = mixNow(); let any = false;
  fleet.forEach(e => {
    const [a, s] = lookOf(e);
    if (a !== e.a1 || s !== e.s1) any = true;
    e.next = [a, s];
  });
  if (any) {
    fleet.forEach(e => {
      e.a0 += (e.a1 - e.a0) * m; e.s0 += (e.s1 - e.s0) * m;
      [e.a1, e.s1] = e.next!;
    });
    lookAt = performance.now();
  }
  uploadBuses();
}

const metresPerPx = (z: number) => 78271.5 * Math.cos(6.2 * Math.PI / 180) / 2 ** z;
const tier = (e: LiveBus) => e.s1 < 1 ? 0 : e.s1 === 1 ? 1 : 2;       // faded buses underneath, highlighted ones on top
const signOf = (e: LiveBus) => { const t = textOn(e); return (t.n * 2 + (e.inky ? 1 : 0)) * 128 + t.w; };
type Item = { e: LiveBus; p: Pt; x: number; y: number; order: number; at?: number; gone?: boolean };      // gone: the place it is fading out of
function uploadBuses() {
  if (!busesReady) return;
  const now = uploadAt = performance.now(), then = now + SPAN, v = uploadView = viewNow(), pointing = modelsReady || v.z > 12.4, icons = !!gl2 && !modelsReady, list: Item[] = [];
  const half = v.px.map((px, i) => Math.min(24, Math.max(8, .35 * (models ? models[i].len : 12) * px * metresPerPx(v.z))));      // where the wheels are on the bus as drawn
  fleet.forEach(e => {
    if (!e.a0 && !e.a1) return;
    const add = (p: Pt, gone?: boolean) => { const x = (p[0] - v.cx) * v.world, y = (p[1] - v.cy) * v.world; list.push({ e, p, x, y, order: tier(e) * 1e9 + y * v.cb - x * v.sb, gone }); };      // nearer buses in front of those behind
    add(posAt(e, now)); if (hopAt(e, now) < 1) add(e.hop!.p, true);
  });
  list.sort((a, b) => a.order - b.order);
  if (busData.length < list.length * STRIDE * 2) busData = new Float32Array((list.length + 500) * STRIDE * 2);
  const d = busData; let i = 0;
  const put = (o: Item) => {
    if (o.at != null) { d.copyWithin(i, o.at, o.at + STRIDE); i += STRIDE; return; }
    const { e, p, gone } = o, q = gone ? p : posAt(e, then), f = hopAt(e, now), f2 = hopAt(e, then), h = !pointing && e.s1 < 1.2 ? NONE : gone ? e.hop!.h : headingAt(e, now, half[e.kind]), k = h === NONE || gone ? h : h + turnBy(h, headingAt(e, then, half[e.kind])); o.at = i;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = q[0]; d[i + 3] = q[1]; d[i + 4] = e.rgb[0]; d[i + 5] = e.rgb[1]; d[i + 6] = e.rgb[2];
    d[i + 7] = e.a0; d[i + 8] = e.a1; d[i + 9] = e.s0; d[i + 10] = e.s1; d[i + 11] = h; d[i + 12] = k; d[i + 13] = icons ? signOf(e) : e.kind; d[i + 14] = gone ? 1 - f : f; d[i + 15] = gone ? 1 - f2 : f2;
    i += STRIDE;
  };
  list.forEach(put); busCount = list.length; rounds = [];
  if (tilted && modelsReady && v.z > 14) {                 // solids: one group per model, only what is on screen or could be soon
    const c = map.getContainer(), W = c.clientWidth, H = c.clientHeight, groups = new Map<number, Item[]>();
    list.forEach(o => {
      const s = through(v, o.x, o.y); if (!s || Math.abs(s[0] + v.ax - W / 2) > W || Math.abs(s[1] + v.ay - H / 2) > H) return;
      const k = (o.e.s1 < 1 ? 0 : N) + o.e.kind; groups.has(k) ? groups.get(k)!.push(o) : groups.set(k, [o]);
    });
    rounds = [0, N].map(r => MODELS.map((_, kind) => ({ kind, at: i, n: (groups.get(r + kind) || []).map(put).length })).filter(g => g.n));
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, busBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, busData.subarray(0, i), gl.DYNAMIC_DRAW);
  lastDraw = 0;
}

const sharpness = () => Math.min(devicePixelRatio || 1, 2);
let sized = 1;                                             // the sharpness the canvas was made for: it changes when the window moves to another screen
function sizeBuses() {
  const c = map.getContainer(), d = sized = sharpness();
  busCanvas.width = Math.round(c.clientWidth * d); busCanvas.height = Math.round(c.clientHeight * d);
  gl.viewport(0, 0, busCanvas.width, busCanvas.height); lastDraw = 0;
}
const busRadius = (z: number) => Math.min(6.5, Math.max(1.75, 1.75 + (z - 9.3) * .72));

// The camera right now: where the map's centre is on screen, the scale there, and the lens (tilt and turn). See map.ts.
const solidAt = (z: number) => tilted && modelsReady ? Math.min(1, Math.max(0, (z - 14.4) / .6)) : 0;       // 0 = pictures, 1 = solids
function viewNow(): View {
  const c = map.getCenter(), a = map.project(c), z = map.getZoom(), world = 512 * 2 ** z;
  return { cx: mercX(c.lng) - ORIGIN[0], cy: mercY(c.lat) - ORIGIN[1], ax: a.x, ay: a.y, world, z, ...lens(), solid: solidAt(z),
           px: MODELS.map((_, i) => pxPerMetre(models ? models[i].len : 12, z)) };       // px per metre of bus, per model
}
function screenOf(e: LiveBus, v: View, now: number, up = 0): Pt {
  const p = posAt(e, now), s = through(v, (p[0] - v.cx) * v.world, (p[1] - v.cy) * v.world, up);
  return s ? [v.ax + s[0], v.ay + s[1]] : [-1e4, -1e4];
}
const grown = (e: LiveBus) => 1 + (e.s1 - 1) * .6;                    // as grown() in the shaders
const lengthOf = (e: LiveBus, v: View) => modelsReady ? models![e.kind].len * v.px[e.kind] * grown(e) : isSign(e, v) ? textOn(e).w * signSize(v.z) * grown(e) : busRadius(v.z) * 2;      // px on screen

function drawBuses() {
  if (!busesReady) return;
  const v = viewNow(), u0 = uploadView!;
  if (busLayer.show && (performance.now() - uploadAt >= EVERY || rounds.length && Math.hypot(v.cx - u0.cx, v.cy - u0.cy) * v.world + Math.abs(v.z - u0.z) * 600 > 250)) uploadBuses();
  const now = performance.now(), d = sized;
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  lastDraw = now;
  const use = ({ id, u }: Program) => {
    gl.useProgram(id);
    gl.uniform2f(u.uCentre, v.cx, v.cy); gl.uniform2f(u.uAnchor, v.ax, v.ay); gl.uniform2f(u.uSize, busCanvas.width / d, busCanvas.height / d);
    gl.uniform4f(u.uTurn, v.sb, v.cb, v.sp, v.cp); gl.uniform1f(u.uD, v.d); gl.uniform1f(u.uWorld, v.world);
    gl.uniform1f(u.uStep, Math.min(1.5, (now - uploadAt) / SPAN)); gl.uniform1f(u.uMix, mixNow()); gl.uniform1f(u.uSigns, gl2 ? signsAt(v.z) : -1);
    if (u.uPx) { gl.uniform1fv(u.uPx, v.px); gl.uniform1fv(u.uSpan, models!.map(m => m.span)); gl.uniform1fv(u.uHigh, models!.map(m => m.high)); gl.uniform1f(u.uSolid, v.solid); }
    return u;
  };
  const buses = (at: number, each: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, busBuffer); let off = at * 4; INSTANCE.forEach(([, k], i) => { gl.vertexAttribPointer(i, k, gl.FLOAT, false, STRIDE * 4, off); if (gl2) gl.vertexAttribDivisor(i, each); off += k * 4; }); };
  const ring = (u: Program["u"]) => dark ? gl.uniform3f(u.uRing, .08, .08, .09) : gl.uniform3f(u.uRing, 1, 1, 1);
  const shape = (...on: number[]) => [0, 1, 2].forEach(i => on.includes(i) ? gl.enableVertexAttribArray(SHAPE + i) : gl.disableVertexAttribArray(SHAPE + i));
  if (busLayer.show && busCount && !modelsReady) {
    const u = use(dots); buses(0, 0); if (gl2) shape();
    gl.uniform1f(u.uR, busRadius(v.z)); gl.uniform1f(u.uDpr, d); gl.uniform1f(u.uDir, Math.min(1, Math.max(0, v.z - 12.5)));
    ring(u);
    gl.drawArrays(gl.POINTS, 0, busCount);
    if (gl2) {
      if (texts.size > textsIn || !textsAt || !textsIn) drawTexts();
      const u = use(signs); buses(0, 1); shape(0);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(SHAPE, 2, gl.FLOAT, false, 8, 0);
      gl.uniform1i(u.uTexts, N + 1); gl.uniform2f(u.uCells, ROW, textRows()); gl.uniform1f(u.uGrow, signSize(v.z)); gl.uniform1f(u.uDpr, d); ring(u);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, busCount);
    }
  }
  if (busLayer.show && busCount && modelsReady && v.solid < 1) {
    const u = use(pics); buses(0, 1); shape(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(SHAPE, 2, gl.FLOAT, false, 8, 0);
    gl.uniform1i(u.uPics, 0); gl.uniform3f(u.uSheet, sheet!.cols, sheet!.frames / sheet!.cols, sheet!.frames);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, busCount);
  }
  if (busLayer.show && modelsReady && v.solid > 0) {
    const u = use(solid); shape(0, 1, 2); gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    gl.vertexAttribPointer(SHAPE, 4, gl.SHORT, false, 16, 0); gl.vertexAttribPointer(SHAPE + 1, 4, gl.BYTE, true, 16, 8); gl.vertexAttribPointer(SHAPE + 2, 2, gl.UNSIGNED_SHORT, true, 16, 12);
    const draw = (g: Group, from: number, n: number) => { const m = models![g.kind]; buses(g.at, 1); gl.uniform1i(u.uSkin, 1 + g.kind); gl.uniform2f(u.uHalf, m.len / 2, m.wid / 2); gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, (m.first + from) * 2, g.n); };
    rounds.forEach(round => {                              // faded ones first; in each round shadows, then the buses, nearest in front
      round.forEach(g => draw(g, 0, 6));
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); round.forEach(g => draw(g, 6, models![g.kind].count - 6)); gl.disable(gl.DEPTH_TEST);
    });
  }
  const h = busLayer.show && busLayer.halo && fleet.get(busLayer.halo);
  halo.classList.toggle("on", !!h);
  if (h) { const [x, y] = screenOf(h, v, now), k = Math.max(.8, lengthOf(h, v) * 1.3 / 76); halo.style.transform = `translate3d(${x}px,${y}px,0) scale(${k},${k * v.cp})`; }      // lies on the road
}


// While the map moves, buses are redrawn in the same frame as the map, so they can never slide off it. While it is still,
// redraw only as often as a bus could visibly move: a few times a second zoomed out, every frame up close. Saves battery.
map.on("render", drawBuses);
map.on("resize", sizeBuses);
function busLoop(now: number) {
  if (sharpness() !== sized) map.setPixelRatio(sharpness());      // another screen: this resizes the map, and the buses with it
  if (busLayer.beforeFrame) busLayer.beforeFrame();      // app.ts keeps a followed bus centred here
  const mpp = 78271 / 2 ** map.getZoom(), every = Math.min(250, 20 * mpp);
  if (now - lookAt < LOOK_MS + 40 || now - lastDraw >= every) drawBuses();
  requestAnimationFrame(busLoop);
}
initGl(); sizeBuses(); requestAnimationFrame(busLoop);

// The bus under the pointer: the one whose body (a line from its back to its front, as it looks on screen) is nearest.
function busAt(pt: { x: number; y: number }): string | null {
  if (!busLayer.show) return null;
  const v = viewNow(), now = performance.now(); let best: string | null = null, bestD = 1e9;
  fleet.forEach((e, id) => {
    if (e.a1 < .05) return;
    const len = lengthOf(e, v), up = modelsReady ? models![e.kind].high * v.px[e.kind] * grown(e) * .5 * v.sp : 0, [x, y] = screenOf(e, v, now, up);
    let dx = pt.x - x, dy = pt.y - y;
    if (Math.abs(dx) > len + 12 || Math.abs(dy) > len + 12) return;
    if (isSign(e, v)) { const d2 = Math.max(Math.abs(dx) / (len / 2 + 4), Math.abs(dy) / (TALL * len / textOn(e).w + 5)) + (e.s1 < 1 ? .3 : 0); if (d2 <= Math.min(bestD, 1)) { bestD = d2; best = id; } return; }
    const wide = modelsReady ? models![e.kind].wid / models![e.kind].len : 1, h = headingAt(e, now), p = posAt(e, now);
    if (modelsReady && h !== NONE) {
      const s = Math.max(0, len * (1 - wide) / 2) / v.world, q = through(v, (p[0] + Math.sin(h) * s - v.cx) * v.world, (p[1] - Math.cos(h) * s - v.cy) * v.world, up);
      if (q) { const fx = q[0] + v.ax - x, fy = q[1] + v.ay - y, t = Math.min(1, Math.max(-1, (dx * fx + dy * fy) / (fx * fx + fy * fy || 1))); dx -= fx * t; dy -= fy * t; }
    }
    const r = Math.max(9, len * wide / 2 + 5), dd = Math.hypot(dx, dy) / r + (e.s1 < 1 ? .3 : 0);
    if (dd < Math.min(bestD, e.s1 < 1 ? 1.3 : 1)) { bestD = dd; best = id; }
  });
  return best;
}

export { LIVE_AGE, BEHIND, minutesBehind, behindAt, delayMap, watchBus, alongBehind, spotBehind, alongAt, fleet, busLayer, headingAt, posAt, ageOf, isLive, lngLatOf, ingest, toRoads, styleBuses, uploadBuses, redrawBuses, setServerTime, busAt, viewNow, screenOf, busLook, setLook };
