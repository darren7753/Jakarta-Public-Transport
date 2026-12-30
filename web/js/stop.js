// One stop: which buses come next, by route and direction. Pure sums on the timetable and the server's arrivals, no page and no map (app.ts shows it).
// A BRT station has a stop id per platform; here all platforms of one name are one place. A roadside stop is one side of the road.
import { clockMin, local } from "./plan.js";
import { stopKind } from "./icons.js";
import { metres } from "./walk.js";
const SOON = 60 * 60, AHEAD = 3; // buses further away than this say little; buses listed per line
let D, halts = new Map(), calls = new Map(), turns = new Map();
const nameOf = (id) => D.stops[id]?.[0] || id, spot = (id) => [D.stops[id][1], D.stops[id][2]];
export function initStops(data) {
    D = data;
    halts = new Map();
    calls = new Map();
    turns = new Map();
    const byName = new Map();
    D.routes.forEach(r => r.trips.forEach(t => t.stops.forEach((s, i) => D.stops[s] && (calls.get(s) || calls.set(s, []).get(s)).push([r, t, i]))));
    calls.forEach((l, id) => {
        const name = nameOf(id), kind = stopKind(id, name), rs = l.map(x => x[0]), brt = kind === "station";
        const same = brt ? byName.get(name)?.find(h => metres(h.at, spot(id)) < 300) : undefined;
        const h = same || { key: id, name, kind, ids: [], at: spot(id), routes: [] };
        h.ids.push(id);
        h.routes = [...new Set([...h.routes, ...rs])].sort((a, b) => a.short.localeCompare(b.short, undefined, { numeric: true }));
        halts.set(id, h);
        if (brt && !same)
            (byName.get(name) || byName.set(name, []).get(name)).push(h);
    });
}
export const haltOf = (id) => halts.get(id);
export const allHalts = () => halts.values();
// By name: BRT stations first, then names that start with it
export function findStops(q) {
    const rank = (h) => (h.kind === "stop" ? 2 : 0) + (nameOf(h.key).toLowerCase().startsWith(q) ? 0 : 1);
    return [...new Set(halts.values())].filter(h => nameOf(h.key).toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b) || nameOf(a.key).localeCompare(nameOf(b.key), undefined, { numeric: true }));
}
// A trip named "Monas dan Blok M" goes to Monas, turns, and ends at Blok M: before the turn it is a bus to Monas, after it a bus to Blok M
// The turn is the stop with that name, or else the one farthest from the start.
const words = (s) => new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(w => !/^(arah|jalur|via|term|jln|stasiun|rusun|simpang|selatan|utara|timur|barat)$/.test(w)));
function turnOf(t) {
    let k = turns.get(t);
    if (k != null)
        return k;
    k = -1;
    const cut = t.head.indexOf(" dan "), n = t.stops.length;
    if (cut > 0) {
        let d = 0;
        const a = t.stops.find(s => D.stops[s]), name = [...words(plain(t.head.slice(0, cut)))];
        let far = -1;
        t.stops.forEach((s, i) => { if (!D.stops[s])
            return; const m = metres(spot(a), spot(s)); if (m > d) {
            d = m;
            far = i;
        } });
        k = far;
        let off = Infinity;
        if (name.length)
            t.stops.forEach((s, i) => { if (i < n * .15 || i > n * .9 || Math.abs(i - far) >= off)
                return; const w = words(nameOf(s)); if (name.every(x => w.has(x))) {
                off = Math.abs(i - far);
                k = i;
            } });
    }
    turns.set(t, k);
    return k;
}
const plain = (s) => s.replace(/ via .*| \(.*/i, "").trim(); // "Ragunan via Semanggi" and "Ragunan" are one direction
const place = (id) => nameOf(id).replace(/ (Jalur|Arah) .*| \d+$/, "");
function callOf(r, t, i) {
    const last = t.stops.length - 1, k = turnOf(t), cut = t.head.indexOf(" dan "), here = place(t.stops[i]);
    if (i >= last || i > last / 2 && place(t.stops[last]) === here)
        return null;
    const out = k > i && place(t.stops[k]) !== here && metres(spot(t.stops[i]), spot(t.stops[k])) > 250 && plain(t.head.slice(0, cut)).toLowerCase() !== here.toLowerCase(), to = plain(cut < 0 ? t.head : out ? t.head.slice(0, cut) : t.head.slice(cut + 5));
    if (i && to.toLowerCase() === here.toLowerCase())
        return null;
    return { r, t, i, to, key: r.id + ">" + place(t.stops[out ? k : last]), then: t.stops.slice(i + 1, i + 5).map(place) };
}
// Only what runs around `now`, as the planner leaves now: a Sunday or night detour would only be in the way. When nothing does: what runs today, or else everything.
export function directionsOf(r, now = Date.now() / 1000) {
    const soon = r.trips.filter(t => gapNow(t, now) || gapNow(t, now + 1800)), today = r.trips.filter(t => D.services[t.svc]?.includes(local(now).day)), trips = [soon, today, r.trips].find(l => l.length);
    const all = [], out = [], key = (s) => halts.get(s)?.key || s;
    trips.forEach(t => {
        const k = turnOf(t), cut = t.head.indexOf(" dan "), add = (to, l) => { l = l.filter((s, i) => D.stops[s] && key(s) !== key(l[i - 1] || "")); if (l.length > 1)
            all.push({ to: plain(to), stops: l }); };
        if (cut > 0 && k > 0 && k < t.stops.length - 1) {
            add(t.head.slice(0, cut), t.stops.slice(0, k + 1));
            add(t.head.slice(cut + 5), t.stops.slice(k));
        }
        else
            add(t.head, t.stops);
    });
    all.sort((a, b) => b.stops.length - a.stops.length).forEach(v => {
        let best = null, most = 0;
        for (const w of out) { // how many of its stops the other has too, in the same order
            const at = new Map(w.stops.map((s, i) => [key(s), i])), run = [];
            let n = 0;
            v.stops.forEach(s => { const p = at.get(key(s)); if (p == null)
                return; let len = 0; for (let i = 0; i < p; i++)
                if (run[i] > len)
                    len = run[i]; run[p] = len + 1; if (len + 1 > n)
                n = len + 1; });
            if (n / v.stops.length > most) {
                most = n / v.stops.length;
                best = w;
            }
        }
        if (!best || most < .4) {
            out.push({ to: v.to, stops: [...v.stops] });
            return;
        }
        const have = new Set(best.stops.map(key));
        let after = -1;
        v.stops.forEach(s => { if (have.has(key(s))) {
            after = Math.max(after, best.stops.findIndex(x => key(x) === key(s)));
            return;
        } best.stops.splice(++after, 0, s); have.add(key(s)); });
    });
    return out;
}
const callsAt = (id) => (calls.get(id) || []).map(([r, t, i]) => callOf(r, t, i));
// Minutes between buses of a trip at this moment
function gapNow(t, now) {
    const l = local(now);
    if (!D.services[t.svc]?.includes(l.day))
        return 0;
    const f = t.freq.find(x => l.min >= clockMin(x[0]) && l.min < clockMin(x[1]) + 1);
    return f ? f[2] : 0;
}
// Where a bus goes whose trip isn't in our timetable: like the trip of its route that has the most of its stops still ahead
function likeOf(cs, route, rest) {
    let best = null, top = 0;
    const ahead = new Set(rest);
    for (const c of cs)
        if (c?.r.id === route) {
            const mine = c.t.stops.slice(c.i + 1), both = mine.filter(s => ahead.has(s)).length, share = both / (mine.length + ahead.size - both);
            if (share > top) {
                top = share;
                best = c;
            }
        }
    return best;
}
export function boardOf(h, a, now) {
    const lines = new Map(), routeOf = new Map(D.routes.map(r => [r.id, r]));
    const line = (r, key, to, weight, c) => {
        let l = lines.get(key) || [...lines.values()].find(x => x.route === r && x.names.has(to));
        if (!l)
            lines.set(key, l = { route: r, to, next: [], every: 0, starts: true, rates: new Map(), names: new Map(), then: new Set() });
        l.names.set(to, (l.names.get(to) || 0) + weight);
        if (c?.i !== 0)
            l.starts = false;
        c?.then.forEach(x => l.then.add(x));
        return l;
    };
    for (const id of h.ids) {
        const cs = callsAt(id), seen = new Map(), list = a?.at[id] || [];
        cs.forEach(c => { if (!c)
            return; const g = gapNow(c.t, now); if (g)
            line(c.r, c.key, c.to, 1 / g, c).rates.set(c.t, 1 / g); });
        list.forEach(x => seen.set(x[0], (seen.get(x[0]) || 0) + 1));
        [...list].sort((x, y) => x[3] - y[3]).forEach(([bus, trip, t, , newer]) => {
            const left = seen.get(bus);
            seen.set(bus, left - 1); // how often it still calls here, this time included: a loop can pass a stop twice
            let c = null;
            if (newer) {
                const rest = newer.slice(1), r = routeOf.get(newer[0]);
                if (!rest.length || !r)
                    return;
                c = likeOf(cs, r.id, rest);
                if (!c) {
                    const e = place(rest[rest.length - 1]);
                    if (e === place(id))
                        return;
                    c = { r, t: null, i: 1, to: e, key: r.id + ">" + e, then: rest.slice(0, 4).map(place) };
                }
            }
            else {
                const mine = cs.map((c, k) => ({ c, t: calls.get(id)[k][1] })).filter(x => x.t.id === trip);
                c = mine[Math.max(0, mine.length - left)]?.c || null;
            }
            if (c && t > now - 45 && t < now + SOON)
                line(c.r, c.key, c.to, .001, c).next.push({ t, bus });
        });
    }
    const rank = new Map(h.routes.map((r, i) => [r.id, i])), named = new Map();
    lines.forEach(l => {
        const to = [...l.names].sort((x, y) => y[1] - x[1])[0][0], rate = [...l.rates.values()].reduce((s, x) => s + x, 0), k = l.route.id + ">" + to, o = named.get(k);
        if (o) {
            o.next.push(...l.next);
            o.rate += rate;
            o.starts &&= l.starts;
            l.then.forEach(x => o.then.add(x));
        }
        else
            named.set(k, { route: l.route, to, next: l.next, every: 0, starts: l.starts, rate, then: l.then });
    });
    let all = [...named.values()];
    // A route has short runs and variants. One with no bus on its way is left out when a bus of that route is coming that starts out the same way, or the usual run does
    const beats = (x, y) => x.next.length !== y.next.length && (!x.next.length || !y.next.length) ? x.next.length > 0 : x.rate > y.rate;
    all = all.filter(l => l.next.length || !all.some(o => o !== l && o.route === l.route && beats(o, l) && [...l.then].some(x => o.then.has(x))));
    all.forEach(l => {
        const had = new Set();
        l.every = l.rate ? Math.max(1, Math.round(1 / l.rate)) : 0; // the same bus at two platforms counts once
        l.next = l.next.sort((x, y) => x.t - y.t).filter(x => !had.has(x.bus) && had.add(x.bus)).slice(0, AHEAD);
    });
    all.sort((x, y) => (rank.get(x.route.id) ?? 99) - (rank.get(y.route.id) ?? 99) || x.to.localeCompare(y.to));
    return { lines: all, off: h.routes.filter(r => !all.some(l => l.route === r) && r.trips.length) };
}
// routes: only these are looked for (the lighter view); null: every bus is followed anyway
export async function askArrivals(ids, routes) {
    const r = await fetch("/api/arrivals?stops=" + ids.map(encodeURIComponent).join(",") + (routes ? "&routes=" + routes.map(encodeURIComponent).join(",") : ""), { cache: "no-store" });
    if (!r.ok)
        throw new Error(String(r.status));
    return r.json();
}
