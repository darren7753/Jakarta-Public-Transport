// Traffic cameras on the routes (web/cctv.json, made by build_cctv.py), where they are along a bus's road, and the one video player.
// Three ways to play a camera, fastest first: Molecool/Bali Tower cameras (ids "balitower-m-…") play Molecool's own low-latency
// MPEG-TS (mpegts.js, ~1-2 s) with a token the server fetches for us (/api/cctv-token, needs a saved Molecool login); DKI's open
// Flussonic origins play low-latency HLS directly (~5 s); toll road cameras play the operator's own HLS, as Bina Marga's page does (~10-20 s).
// One stream at a time, and only while it is on screen.
import { X, Y, tripOf, routeTrips, geo, nearest } from "./road.js";
import { alongAt, alongBehind, spotBehind, ageOf, headingAt, behindAt, BEHIND } from "./buses.js";
import { min, num } from "./lang.js";
const isMol = (id) => typeof id === "string" && id.startsWith("balitower-m-"); // a Molecool / Bali Tower camera (play it direct)
const NEAR = 35; // metres: a camera this close to a bus's road is on it (the build keeps cameras within 30 m of the GTFS shape)
const TOP = 22; // metres a second, about 80 km/h: no bus here drives faster
const SPEED = 5; // metres a second, about 18 km/h, when the bus's own stop times can't tell
let spots = [];
const byRoute = new Map();
const direct = new Map(); // camera id -> where it plays from: the base of DKI's open origin, or a toll operator's playlist (.m3u8)
const isList = (u) => u.endsWith(".m3u8");
export function initCams(c) {
    spots = (c?.spots || []).map((s, i) => ({ ...s, i, x: X(s.p[1]), y: Y(s.p[0]) }));
    // For a bus: only cameras someone has looked at and found to show the road it drives (s.b, see build_cctv.py). The map shows the others too.
    spots.forEach(s => (s.b || []).forEach(r => byRoute.has(r) ? byRoute.get(r).push(s) : byRoute.set(r, [s])));
    spots.forEach(s => (s.d || []).forEach((u, k) => { if (u)
        direct.set(s.v[k], u); }));
    return spots;
}
export const spotAt = (i) => spots[i];
// Where along a road the cameras of a route are: [{ spot, s: metres from the start }], in order. An out-and-back road passes a camera twice.
const passCache = new WeakMap();
function passes(g, rid) {
    let byRid = passCache.get(g);
    if (!byRid)
        passCache.set(g, byRid = new Map());
    if (byRid.has(rid))
        return byRid.get(rid);
    const out = [];
    for (const sp of byRoute.get(rid) || []) {
        let run = null; // the stretch of road that is within NEAR of the camera
        for (let i = 1; i < g.n; i++) {
            const ax = g.x[i - 1], ay = g.y[i - 1], dx = g.x[i] - ax, dy = g.y[i] - ay, L = g.s[i] - g.s[i - 1];
            if (!L || Math.abs(sp.x - ax) > L + NEAR || Math.abs(sp.y - ay) > L + NEAR) {
                if (run) {
                    out.push(run);
                    run = null;
                }
                continue;
            }
            const t = Math.min(1, Math.max(0, ((sp.x - ax) * dx + (sp.y - ay) * dy) / (L * L))), d = Math.hypot(ax + t * dx - sp.x, ay + t * dy - sp.y), s = g.s[i - 1] + t * L;
            if (d > NEAR) {
                if (run) {
                    out.push(run);
                    run = null;
                }
                continue;
            }
            const dir = Math.atan2(dx, dy); // which way the road runs there
            if (!run)
                run = { spot: sp, s, d, dir };
            else if (d < run.d) {
                run.s = s;
                run.d = d;
                run.dir = dir;
            }
        }
        if (run)
            out.push(run);
    }
    // the same camera twice within 150 m is one pass (a road that wiggles past it)
    out.sort((a, b) => a.s - b.s);
    const list = out.filter((p, k) => !out.slice(0, k).some(q => q.spot === p.spot && p.s - q.s < 150));
    byRid.set(rid, list);
    return list;
}
// The road a bus is on: { g, s: metres along it, w: 1, or -1 if it drives it backwards, t: the trip }, or null.
// Normally its own trip's road (buses.ts keeps it on it). A trip missing from our schedule (the saved GTFS is older than the feed) has none:
// then take the road of one of the route's other trips that the bus is on, the one running the way the bus moves. Worked out once per report.
// "Blok M" and "Blok M Jalur 1" are the same destination; the feed's headsign is the best clue which way a trip runs
const sameHead = (a, b) => { a = (a || "").toLowerCase(); b = (b || "").toLowerCase(); return !!a && !!b && (a.includes(b) || b.includes(a)); };
function roadOf(e, now, behind) {
    if (e.g)
        return { g: e.g, s: (behind != null ? alongBehind(e, behind) : null) ?? alongAt(e, now), w: e.way || 1, t: tripOf(e.b.trip) };
    const then = spotBehind(e, behind ?? behindAt(now)); // where it was then, put on the road chosen below
    const at = (r) => { if (!r || !then)
        return r; const hit = nearest(r.g, then, Math.max(0, r.s - 600), r.s + 60); return hit.d > 60 ? r : { ...r, s: hit.s }; };
    if (e.alt?.recv === e.b.recv)
        return at(e.alt.road);
    const b = e.b, p = [X(b.lon), Y(b.lat)], h = headingAt(e);
    let best = null, top = Infinity;
    for (const t of routeTrips(b.route)) {
        const g = geo(t);
        if (g.n < 2)
            continue;
        const hit = nearest(g, p, 0, g.s[g.n - 1]);
        if (hit.d > 40)
            continue;
        let i = 1;
        while (i < g.n - 1 && g.s[i] < hit.s)
            i++;
        const dir = Math.atan2(g.x[i] - g.x[i - 1], g.y[i] - g.y[i - 1]), cost = hit.d + (h < -50 ? 0 : 35 * (1 - Math.cos(h - dir))) - (sameHead(t.head, b.head) ? 30 : 0);
        if (cost < top) {
            top = cost;
            best = { g, s: hit.s, w: 1, t };
        }
    }
    e.alt = { recv: b.recv, road: best };
    return at(best);
}
// The view of a spot that shows a bus driving this way (radians from north): most overpasses have one camera for each side of the road, and a
// camera on a pole sees only its own side. spot.h (build_cctv.py): for each view, the headings it shows, in degrees. -1: none shows it. No spot.h: not known, so view 1.
// When the first that does isn't sending, another that does is as good.
function viewFor(spot, dir) {
    if (!spot.h)
        return 0;
    const on = spot.h.flatMap((hs, k) => hs.some(h => Math.cos(dir - h * Math.PI / 180) > .5) ? [k] : []);
    return on.find(k => !player.failed(spot.v[k])) ?? on[0] ?? -1;
}
// The cameras on this bus's road from where it is now: [{ spot, view: the one that shows it, s, d: metres ahead (negative: passed) }], nearest ahead first.
// null when the bus is not on any road of its route. behind: count from where it was that many seconds ago (what a video that late shows).
export function camsAhead(e, now = performance.now(), behind) {
    const r = e && roadOf(e, now, behind);
    if (!r)
        return null;
    return passes(r.g, e.b.route).map(p => ({ ...p, view: viewFor(p.spot, p.dir + (r.w < 0 ? Math.PI : 0)), d: (p.s - r.s) * r.w })).filter(p => p.view >= 0).sort((a, b) => a.d - b.d);
}
// Seconds until the bus is `d` metres further along. From the bus's own stop times where it has them: each stop it reports
// (with minutes) is placed on its road, and the camera is timed between the two stops around it.
export function secondsTo(e, d, now = performance.now()) {
    const b = e.b, r = roadOf(e, now), pts = [[0, 0]], age = ageOf(b);
    if (!r)
        return d / SPEED;
    const { g, s, w, t } = r;
    if (t && g?.stop)
        for (const u of b.ups || []) {
            if (!u || u[2] == null)
                continue;
            const last = pts[pts.length - 1];
            let at = null;
            t.stops.forEach((id, i) => { if (id !== u[0])
                return; const x = (g.stop[i] - s) * w; if (x > last[0] + 20 && (at == null || x < at))
                at = x; });
            if (at == null)
                continue;
            // On a there-and-back road, a stop the bus is just passing is found again on the way back, kilometres on. No bus gets that far in the time
            // it says (whole minutes, so give it one more): leave that stop out.
            const t1 = Math.max(last[1] + 1, u[2] * 60 - age + (e.track ? behindAt(now) : 0));
            if (at - last[0] <= TOP * (t1 - last[1] + 60))
                pts.push([at, t1]);
        }
    for (let k = 1; k < pts.length; k++)
        if (d <= pts[k][0]) {
            const [a, b2] = [pts[k - 1], pts[k]];
            return a[1] + (b2[1] - a[1]) * (d - a[0]) / (b2[0] - a[0]);
        }
    const end = pts[pts.length - 1], v = end[1] > 60 && end[0] / end[1] > 1.5 && end[0] / end[1] < 15 ? end[0] / end[1] : SPEED;
    return end[1] + (d - end[0]) / v;
}
// The same for getting a camera ready in time: not later than at the speed it drives now
export const secondsAtMost = (e, d) => Math.min(secondsTo(e, d), d / Math.max(3, e.speed?.kmh / 3.6 || 0));
export const far = (m) => m < 975 ? `${m < 300 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50} m` : `${num(m / 1000, m < 9950 ? 1 : 0, m < 9950 ? 1 : 0)} km`;
export const soon = (sec) => min(sec < 45 ? "<1" : `~${Math.round(sec / 60)}`);
// ============================== the player ==============================
// Two <video> slots in the card: the one on screen, and one the next camera loads into (player.prepare, shortly before it is needed)
// while the old one plays on; they cross-fade once the next one plays (owner, 2026-12-19: smooth). hls.js (vendor/) plays the streams; browsers that play HLS themselves do it directly.
// Light: video downloads only while the card can be seen (tab visible, panel open, card scrolled into view). Out of sight a stream
// stops downloading; back in sight it jumps to the live edge. One stream at a time (two only for the moment of a switch).
// Latency, toll cameras: 2-10 s pieces, 4-11 s behind by the clocks printed in the pictures (2026-12-30), held at BEHIND too. JORR S's streams say
// when each picture was taken; the others don't, so hls.js's own distance from the live edge counts, which is TAIL seconds short.
// Latency, open origins (DKI's Flussonic): low-latency HLS in 1 s parts, could be ~3.5-5 s behind; held near BEHIND like Molecool's.
const TOLL = { liveSyncDuration: BEHIND - 1.5, liveMaxLatencyDuration: BEHIND + 25, maxLiveSyncPlaybackRate: 1, // pace() sets the speed
    maxBufferLength: BEHIND + 12, backBufferLength: 0, capLevelToPlayerSize: true, startFragPrefetch: true };
const TAIL = 1;
const delayOf = (h) => h?.playingDate ? (Date.now() - h.playingDate.getTime()) / 1000 : h?.latency ? h.latency + TAIL : null;
const LL = { lowLatencyMode: true, liveSyncDuration: BEHIND - 1.5, liveMaxLatencyDuration: BEHIND + 6, maxLiveSyncPlaybackRate: 1, // pace() sets the speed
    maxBufferLength: BEHIND + 4, backBufferLength: 0, capLevelToPlayerSize: true, startFragPrefetch: true };
// Molecool MPEG-TS (mpegts.js) could play 1 s behind, but the bus on the map is BEHIND seconds behind: the bus would cross the picture
// before it got there on the map. So the video is held back too (`pace`), and the spare seconds in the buffer ride out network hiccups.
const MOL = { enableWorker: true, liveBufferLatencyChasing: false, lazyLoad: false, autoCleanupSourceBuffer: true, stashInitialSize: 128 };
const srcOf = (id) => {
    if (isMol(id))
        return { url: null, still: null, cfg: null, mol: true }; // the url (with a token) is fetched in load()
    const b = direct.get(id);
    if (!b)
        return { url: null, still: null, cfg: null };
    return isList(b) ? { url: b, still: null, cfg: TOLL } : { url: b + "/index.ll.m3u8", still: b + "/preview.jpg", cfg: LL };
};
let lib = null, mlib = null, A = null, B = null, front = null, want = null, onchange = null;
let held = false, off = false, was = false, seen = null; // held: the app says hidden (tab, panel); off: the card is scrolled out of view
const quiet = () => held || off || document.hidden;
const loadLib = () => lib ||= window.Hls ? Promise.resolve() : new Promise((ok, no) => {
    const el = document.createElement("script");
    el.src = "vendor/hls.light.min.js";
    el.onload = ok;
    el.onerror = () => { lib = null; no(new Error("hls.js did not load")); };
    document.head.append(el);
});
const loadMpegts = () => mlib ||= window.mpegts ? Promise.resolve() : new Promise((ok, no) => {
    const el = document.createElement("script");
    el.src = "vendor/mpegts.js";
    el.onload = ok;
    el.onerror = () => { mlib = null; no(new Error("mpegts.js did not load")); };
    document.head.append(el);
});
export const warm = () => loadLib().catch(() => { }); // fetch hls.js early, so the first camera doesn't wait for it
// A camera's current still picture, shown before the video is asked for (tap to play). DKI's open origins have one; Molecool's comes
// with its token from the server; toll cameras have none (null). Remembered for 2 minutes, so going back costs nothing.
// Resolves to { url, at: when it was taken (ms) } or null. The url is unique per fetch, so the browser never shows an older copy.
const stills = new Map();
export function stillOf(id) {
    const had = stills.get(id);
    if (had && Date.now() - had.at < (had.none ? 20000 : 120000))
        return had.p;
    const at = Date.now(), b = direct.get(id), fresh = (u) => (u && { url: u + (u.includes("?") ? "&" : "?") + "t=" + at, at });
    const p = (b ? Promise.resolve(isList(b) ? null : b + "/preview.jpg") : isMol(id)
        ? fetch("/api/cctv-token?cam=" + encodeURIComponent(id)).then(r => r.ok ? r.json() : null).then(j => j?.still || null).catch(() => null)
        : Promise.resolve(null)).then(fresh);
    const rec = { p, at };
    stills.set(id, rec);
    p.then(x => { if (!x)
        rec.none = true; });
    return p;
}
const emit = () => onchange?.();
// Cameras that gave no picture: id -> when. One is not asked again for RETRY (a tap does ask), and a bus's card goes to the next one meanwhile.
const failures = new Map(), RETRY = 30000, SKIP = 90000;
const full = new Set(); // of those, the ones that work, but the server passes on as many videos as it can (its --max-cameras)
const back = () => front === A ? B : A;
const slot = (v) => ({ v, hls: null, mpegts: null, cfg: null, early: false, idle: false, over: false, dry: 0, again: null, edge: null, delay: null, cam: null, state: "off", tries: 0, retry: 0 });
async function load(s, id, early = false) {
    unload(s);
    s.cam = id;
    s.early = early;
    s.state = "loading";
    const v = s.v, gen = s.gen; // gen: this load; any unload since cancels it
    const { url, still, cfg } = srcOf(id);
    if (still)
        v.poster = still;
    else
        v.removeAttribute("poster");
    v.muted = true;
    v.playsInline = true;
    v.onplaying = () => { if (s.cam !== id)
        return; s.tries = s.dry = 0; s.state = "playing"; failures.delete(id); if (s !== front && want === id)
        show(s); emit(); };
    v.onwaiting = v.onended = () => { if (s.cam === id && s.state === "playing") {
        s.state = "loading";
        emit();
    } };
    const fail = s.fail = () => {
        if (s.cam !== id || s.gen !== gen)
            return;
        clearTimeout(s.retry);
        s.again = null;
        s.state = "error";
        failures.set(id, Date.now());
        if (s !== front && want === id)
            show(s);
        emit();
    };
    if (isMol(id)) {
        loadMol(s, id, fail, gen);
        return;
    }
    if (!url) {
        fail();
        return;
    }
    playHls(s, id, url, cfg, fail, gen);
}
// hls.js (or the browser's own HLS): the DKI open origins and the toll cameras.
async function playHls(s, id, url, cfg, fail, gen) {
    const v = s.v;
    try {
        await loadLib();
    }
    catch (err) {
        fail();
        return;
    }
    if (s.cam !== id || s.gen !== gen)
        return; // stopped or replaced meanwhile
    s.cfg = cfg;
    s.idle = quiet();
    if (window.Hls?.isSupported()) {
        const h = s.hls = new Hls({ ...cfg, autoStartLoad: !s.idle }); // out of sight: attach, but download nothing until it's seen
        h.on(Hls.Events.ERROR, (ev, d) => {
            if (!d.fatal || s.hls !== h)
                return;
            if (d.type === Hls.ErrorTypes.MEDIA_ERROR && ++s.tries <= 3) { // recovering resets the video: load and play again
                h.recoverMediaError();
                if (quiet())
                    s.idle = true;
                else {
                    h.startLoad(-1);
                    v.play().catch(() => { });
                }
                return;
            }
            if (++s.tries > 3) {
                fail();
                return;
            }
            clearTimeout(s.retry);
            s.retry = setTimeout(() => { if (s.hls !== h)
                return; if (!h.levels?.length)
                h.loadSource(url); quiet() ? s.idle = true : h.startLoad(-1); }, 4000);
        });
        h.loadSource(url);
        h.attachMedia(v);
    }
    else if (v.canPlayType("application/vnd.apple.mpegurl")) {
        v.src = url;
        v.onerror = fail;
    }
    else {
        fail();
        return;
    }
    if (!quiet())
        v.play().catch(() => { });
}
// Molecool cameras: ask the server for a fresh stream url (it holds the account and the token), then play it with mpegts.js.
// No token (not logged in, session expired, or an offline camera), or nothing came through: the card says so.
async function loadMol(s, id, fail, gen) {
    const v = s.v;
    let url = null;
    full.delete(id);
    try {
        const r = await fetch("/api/cctv-token?cam=" + encodeURIComponent(id));
        if (r.ok) {
            const j = await r.json();
            if (j.full)
                full.add(id);
            else
                url = new URL(j.url, location.href).href;
        }
    }
    catch (e) { } // absolute: mpegts.js reads it in a worker
    if (s.cam !== id || s.gen !== gen)
        return; // stopped or replaced while we waited
    if (!url) {
        fail();
        return;
    }
    try {
        await loadMpegts();
    }
    catch (e) {
        fail();
        return;
    }
    if (s.cam !== id || s.gen !== gen)
        return;
    const none = s.fail = () => {
        if (s.cam !== id || s.gen !== gen)
            return;
        if (v.readyState < 2 && s.mpegts) {
            try {
                s.mpegts.destroy();
            }
            catch (e) { }
            s.mpegts = null;
        } // it never sent a picture: let the connection go
        fail();
    };
    const connect = () => {
        const mp = s.mpegts = window.mpegts.createPlayer({ type: "mpegts", isLive: true, url }, MOL), E = window.mpegts.Events;
        // Broken off, or ended (a live stream has no end; the server or the network let go): connect again. While this one plays out the seconds it
        // has in hand, the new connection fills up in the other slot, also if the next camera was loading there: this one comes first. Only when the bus
        // is about to pass (due), the seconds in hand are enough, and the next camera keeps its place.
        const again = s.again = () => {
            if (s.mpegts !== mp || s.retry || s.over)
                return;
            if (s === front && s.state === "playing" && !quiet() && !v.error) {
                s.over = true;
                if (due == null || due > 10)
                    load(back(), id, true);
                return;
            }
            if (s.state === "playing") {
                s.state = "loading";
                emit();
            }
            if (++s.tries > 3) {
                s.fail();
                return;
            }
            s.retry = setTimeout(() => {
                s.retry = 0;
                if (s.mpegts !== mp)
                    return;
                if (quiet()) {
                    s.idle = true;
                    return;
                }
                start(s);
            }, s.tries === 1 ? 300 : 4000);
        };
        mp.on(E.ERROR, (kind, why, info) => { if (info?.code === 503)
            full.add(id); if (why === "HttpStatusCodeInvalid" && v.readyState < 2 && s.mpegts === mp)
            none();
        else
            again(); }); // the server can't reach this camera: asking again won't help
        mp.on(E.LOADING_COMPLETE, again);
        mp.attachMediaElement(v);
    };
    s.connect = connect;
    connect();
    if (quiet())
        s.idle = true; // out of sight: attached but not downloading until seen
    else {
        s.mpegts.load();
        if (!s.early)
            v.play().catch(() => { });
    }
}
function start(s) {
    s.idle = false;
    s.dry = 0;
    s.edge = s.delay = null;
    s.v.playbackRate = 1;
    if (s.v.readyState > 0 && !s.v.error) {
        try {
            s.mpegts.unload();
        }
        catch (e) { }
    }
    else {
        try {
            s.mpegts.destroy();
        }
        catch (e) { }
        s.connect();
    } // it ended before it sent anything, or sent a broken picture: that player can't be used again
    s.mpegts.load();
    if (!s.early)
        s.v.play().catch(() => { });
}
function wake(s) {
    if (s.mpegts) {
        start(s);
        return;
    }
    s.idle = false;
    if (s.hls) {
        s.hls.startLoad(-1);
        if (s.hls.liveSyncPosition)
            s.v.currentTime = s.hls.liveSyncPosition;
    }
    s.v.play().catch(() => { });
}
// Keeps a video `hold` seconds behind real time, like the bus on the map. Molecool: the newest picture received is about EDGE seconds old (by the
// clocks printed in the pictures, 2026-12-20). DKI's streams say when each picture was taken. A camera loaded early waits until it has that much in
// hand, then plays, hidden. One that had to start at once plays slower until it is there: gently, or faster when the bus is about to pass (player.due).
const EDGE = .3;
let hold = BEHIND, due = null;
function pace(s) {
    const v = s?.v, b = v?.buffered;
    if (!s?.cam || s.state === "error" || s.idle)
        return;
    if (s.over) {
        if (s === front && s.state !== "playing" && back().cam !== s.cam) {
            s.over = false;
            s.again?.();
        }
        return;
    } // played out, and nothing took over: connect again here
    const ahead = b.length ? b.end(b.length - 1) - v.currentTime : 0;
    // no picture for a while: a camera that never sent one is given up, one that did is connected again
    if (s.state === "loading" && ahead < .3 && !quiet()) {
        s.dry += .5;
        if (s.dry >= (s.hls ? 25 : 15)) {
            s.dry = 0;
            s.again && v.readyState > 1 ? s.again() : s.fail();
            return;
        }
    }
    else
        s.dry = 0;
    if (!b.length)
        return;
    if (s.mpegts) {
        const now = performance.now() / 1000, end = b.end(b.length - 1) - now;
        s.edge = s.edge == null ? end : Math.max(end, s.edge - .01); // pieces arrive in bursts: the best recent one counts
        if (v.currentTime < b.start(0) || v.currentTime > b.end(b.length - 1) + 1)
            v.currentTime = b.start(0) + .05; // a new connection counts from 0 again
        s.delay = EDGE + now + s.edge - v.currentTime;
    }
    else {
        const d = delayOf(s.hls);
        if (d == null || s.cfg === LL && !s.hls.playingDate)
            return;
        s.delay = d;
    }
    const over = s.delay - hold;
    if (s.early && s.mpegts) {
        if (over > -.3 || s.cam === want && front.over && front.state !== "playing") {
            s.early = false;
            v.play().catch(() => { });
        }
        return;
    }
    if (over > 5 && ahead > 5) {
        v.currentTime = Math.min(v.currentTime + over, b.end(b.length - 1) - .5);
        return;
    } // far too late (a long stall): jump
    const slow = over < 0 ? Math.min(.45, Math.max(.2, due ? -over / due : 0)) : 0;
    v.playbackRate = Math.abs(over) < .15 ? 1 : 1 + Math.min(.15, Math.max(-slow, over * .25));
}
setInterval(() => { pace(A); pace(B); }, 500);
function unload(s) {
    if (!s)
        return;
    s.gen = (s.gen || 0) + 1;
    clearTimeout(s.retry);
    s.retry = 0;
    s.again = s.connect = s.cfg = null;
    s.dry = 0;
    if (s.hls) {
        s.hls.destroy();
        s.hls = null;
    }
    if (s.mpegts) {
        try {
            s.mpegts.destroy();
        }
        catch (e) { }
        s.mpegts = null;
    }
    s.idle = s.early = s.over = false;
    s.edge = s.delay = null;
    s.v.playbackRate = 1;
    const v = s.v;
    v.onplaying = v.onwaiting = v.onended = v.onerror = null;
    v.removeAttribute("poster");
    if (s.cam) {
        v.removeAttribute("src");
        v.load();
    }
    s.cam = null;
    s.state = "off";
    s.tries = 0;
}
function show(s) {
    const old = front, gen = old.gen;
    front = s;
    s.v.classList.add("on");
    old.v.classList.remove("on");
    setTimeout(() => { if (old !== front && old.gen === gen)
        unload(old); }, 400); // not if it loads the next camera by now
}
// Out of sight: stop downloading, after GRACE (a glance at another tab or at the details below costs nothing). Back: go on, or start again at the live edge.
const GRACE = 10000;
let rest = 0;
function halt() {
    if (!quiet())
        return;
    for (const s of [A, B]) {
        if (!s?.cam || s.idle)
            continue;
        s.idle = true;
        s.over = false;
        s.hls?.stopLoad();
        if (s.mpegts) {
            try {
                s.mpegts.unload();
            }
            catch (e) { }
        }
        s.v.pause();
    }
}
function apply() {
    const p = quiet();
    if (p === was)
        return;
    was = p;
    clearTimeout(rest);
    if (p) {
        rest = setTimeout(halt, GRACE);
        return;
    }
    for (const s of [A, B]) {
        if (!s?.cam || s.state === "error")
            continue;
        if (s.idle) {
            if (s.cam === want || s.early)
                wake(s);
            else if (s !== front)
                unload(s); // the next camera: prepare() loads it again
            continue; // on screen, but the bus left it meanwhile: its last picture stays until the new one plays
        }
        if ((!s.early || s.hls) && !s.v.ended)
            s.v.play().catch(() => { });
    }
}
export const player = {
    set onchange(f) { onchange = f; },
    get cam() { return want; },
    // what the card should say: "playing" / "loading" (nothing to show yet) / "switching" (the old picture stays meanwhile) / "error" / "off"
    get state() {
        if (!want || !front)
            return "off";
        if (front.cam === want)
            return front.state;
        const s = back();
        return s.cam === want && s.state === "error" ? "error" : front.cam && front.state !== "off" ? "switching" : "loading";
    },
    // seconds the picture is behind real time, from the clock time the stream gives each piece (null until it is known)
    lag() {
        if (quiet() || !front || front.cam !== want || front.state !== "playing")
            return null;
        if (front.mpegts)
            return front.delay;
        const v = front.v;
        if (front.cfg === TOLL && front.hls && !front.hls.playingDate)
            return delayOf(front.hls);
        const t = front.hls?.playingDate || (v.getStartDate && !isNaN(v.getStartDate()) ? new Date(v.getStartDate().getTime() + v.currentTime * 1000) : null);
        const sec = t ? Math.max(0, (Date.now() - t.getTime()) / 1000) : null;
        return sec > 60 ? null : sec;
    },
    get slow() { return !!front && front.cam === want && front.cfg === TOLL; }, // long pieces: may fall behind, or not know its delay
    set hold(sec) { hold = sec; }, // seconds behind real time the video should be
    set due(sec) { due = sec; }, // seconds until the bus is in the picture (null: not known)
    failed(id) {
        const at = failures.get(id);
        return at != null && (Date.now() - at < SKIP || !!front?.cam && front.cam !== id && front.state !== "error");
    },
    full(id) { return full.has(id); }, // gave no picture because too many people are watching
    tapped() { failures.clear(); }, // someone asks for a camera: try it, whatever happened before
    bind(v1, v2) {
        if (A?.v === v1)
            return;
        this.stop();
        A = slot(v1);
        B = slot(v2);
        front = A;
        v1.classList.add("on");
        v2.classList.remove("on");
        seen?.disconnect();
        clearTimeout(rest);
        off = false;
        was = quiet(); // the timer was for the card before this one
        const obs = seen = new IntersectionObserver(all => { if (seen !== obs)
            return; off = !all[all.length - 1].isIntersecting; apply(); });
        obs.observe(v1.parentElement);
    },
    play(id) {
        if (!front)
            return;
        if (want === id && front.cam === id && (front.state !== "error" || Date.now() - (failures.get(id) ?? 0) < RETRY))
            return;
        want = id;
        const s = back();
        if (front.cam === id) {
            if (front.state === "error")
                load(front, id); // it had failed: try again
            else if (front.over) {
                if (s.cam !== id)
                    load(s, id, true);
            } // its stream broke off: connect again
            else {
                unload(s);
                if (front.idle && !quiet())
                    wake(front);
            } // still on: only drop what was loading
            emit();
            return;
        }
        const still = srcOf(id).still;
        if (s.cam === id && s.state !== "error") { // loaded early
            s.early = false;
            if (s.state === "playing" || still)
                show(s);
            if (!quiet())
                s.idle ? wake(s) : s.v.play().catch(() => { });
            emit();
            return;
        }
        if (!front.cam || front.state === "error" || front.state === "off")
            load(front, id);
        else if (still) {
            load(s, id);
            show(s);
        } // its still picture shows at once while the video starts
        else
            load(s, id); // the old one plays on until the new one does
        emit();
    },
    prepare(id) {
        if (!front?.cam || front.cam !== want || id === want || id && quiet())
            return;
        const s = back();
        if (s.cam === id || !s.cam && !id || front.over && s.cam === want)
            return; // the last: that slot is busy bringing this camera back
        if (id)
            load(s, id, true);
        else
            unload(s);
    },
    has(id) { return !!front && back().cam === id; }, // it is being loaded early
    ready(id) { const s = back(); return !!front && (front.cam === id || s.cam === id && s.state === "playing"); },
    stop() { unload(A); unload(B); want = due = null; emit(); },
    pause(p) { held = p; apply(); }, // the tab or the panel is hidden (or back)
};
