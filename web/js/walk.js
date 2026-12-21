// Walking: every path and street near the stops (web/walk.bin, built from OpenStreetMap by build_trip.py), and the shortest way over them.
// Junctions are numbers; an edge is one stretch of path between two junctions, with its exact shape. No page, no map: works anywhere.
const KX = 111320 * Math.cos(-6.25 * Math.PI / 180), KY = 110570; // metres per degree around Jakarta
let nLat, nLon, a, b, len, foot;
let first, pLat, pLon; // an edge's inner shape points: first[e] .. first[e + 1]
let start, out; // the edges at each junction: out[start[n]] .. out[start[n + 1]]
const CELL = 100, grid = new Map();
const cell = (x, y) => Math.floor(x / CELL) * 1e6 + Math.floor(y / CELL);
export const metres = (p, q) => Math.hypot((p[0] - q[0]) * KY, (p[1] - q[1]) * KX);
const shape = (e) => {
    const s = [[nLat[a[e]], nLon[a[e]]]];
    for (let i = first[e]; i < first[e + 1]; i++)
        s.push([pLat[i], pLon[i]]);
    s.push([nLat[b[e]], nLon[b[e]]]);
    return s;
};
export function readWalk(buf) {
    const u = new Uint8Array(buf);
    let i = 0;
    const get = () => { let v = 0, m = 1, c; do {
        c = u[i++];
        v += (c & 127) * m;
        m *= 128;
    } while (c > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
    const N = get(), M = get();
    let x = 0, y = 0;
    nLat = new Float64Array(N);
    nLon = new Float64Array(N);
    a = new Int32Array(M);
    b = new Int32Array(M);
    len = new Int32Array(M);
    foot = new Uint8Array(M);
    first = new Int32Array(M + 1);
    for (let n = 0; n < N; n++) {
        x += get();
        y += get();
        nLon[n] = x / 1e5;
        nLat[n] = y / 1e5;
    }
    const la = [], lo = [];
    let last = 0;
    for (let e = 0; e < M; e++) {
        a[e] = last += get();
        b[e] = a[e] + get();
        const l = get();
        len[e] = l >> 1;
        foot[e] = l & 1;
        first[e] = la.length;
        x = Math.round(nLon[a[e]] * 1e5);
        y = Math.round(nLat[a[e]] * 1e5);
        for (let k = get(); k > 0; k--) {
            x += get();
            y += get();
            lo.push(x / 1e5);
            la.push(y / 1e5);
        }
    }
    first[M] = la.length;
    pLat = Float64Array.from(la);
    pLon = Float64Array.from(lo);
    start = new Int32Array(N + 1);
    for (let e = 0; e < M; e++) {
        start[a[e] + 1]++;
        start[b[e] + 1]++;
    }
    for (let n = 0; n < N; n++)
        start[n + 1] += start[n];
    out = new Int32Array(2 * M);
    const put = start.slice();
    for (let e = 0; e < M; e++) {
        out[put[a[e]]++] = e;
        out[put[b[e]]++] = e;
    }
    grid.clear();
    for (let e = 0; e < M; e++) { // which edges pass through each 100 m square
        const s = shape(e), had = new Set();
        for (let k = 1; k < s.length; k++) {
            const steps = Math.max(1, Math.ceil(metres(s[k - 1], s[k]) / (CELL / 2)));
            for (let j = 0; j <= steps; j++)
                had.add(cell((s[k - 1][1] + (s[k][1] - s[k - 1][1]) * j / steps) * KX, (s[k - 1][0] + (s[k][0] - s[k - 1][0]) * j / steps) * KY));
        }
        had.forEach(c => { const l = grid.get(c); l ? l.push(e) : grid.set(c, [e]); });
    }
}
// The closest path to a place, up to 600 m away, or null
export function snap(p) {
    const x = p[1] * KX, y = p[0] * KY;
    let best = null;
    for (let r = 0; r <= 6 && !(best && best.gap <= (r - 1) * CELL); r++) {
        for (let i = -r; i <= r; i++)
            for (let j = -r; j <= r; j++) {
                if (Math.max(Math.abs(i), Math.abs(j)) !== r)
                    continue;
                for (const e of grid.get(cell(x + i * CELL, y + j * CELL)) || []) {
                    const s = shape(e);
                    let along = 0, total = 0;
                    for (let k = 1; k < s.length; k++)
                        total += metres(s[k - 1], s[k]);
                    for (let k = 1; k < s.length; k++) {
                        const dx = (s[k][1] - s[k - 1][1]) * KX, dy = (s[k][0] - s[k - 1][0]) * KY, l2 = dx * dx + dy * dy, l = Math.sqrt(l2);
                        const u = l2 ? Math.max(0, Math.min(1, ((x - s[k - 1][1] * KX) * dx + (y - s[k - 1][0] * KY) * dy) / l2)) : 0;
                        const q = [s[k - 1][0] + (s[k][0] - s[k - 1][0]) * u, s[k - 1][1] + (s[k][1] - s[k - 1][1]) * u], gap = metres(p, q);
                        if (!best || gap < best.gap)
                            best = { edge: e, off: (along + u * l) / (total || 1) * len[e], gap, at: q };
                        along += l;
                    }
                }
            }
    }
    return best;
}
// How far every junction within `max` metres is on foot (Dijkstra, with a small binary heap)
export function reach(from, max) {
    const on = snap(from);
    if (!on)
        return null;
    const far = new Map(), via = new Map(), hd = [], hn = [], he = [];
    const push = (d, n, e) => {
        let i = hd.length;
        hd.push(d);
        hn.push(n);
        he.push(e);
        while (i) {
            const p = (i - 1) >> 1;
            if (hd[p] <= d)
                break;
            hd[i] = hd[p];
            hn[i] = hn[p];
            he[i] = he[p];
            i = p;
        }
        hd[i] = d;
        hn[i] = n;
        he[i] = e;
    };
    const pop = () => {
        const d = hd.pop(), n = hn.pop(), e = he.pop(), L = hd.length;
        if (!L)
            return;
        let i = 0;
        for (;;) {
            let c = 2 * i + 1;
            if (c >= L)
                break;
            if (c + 1 < L && hd[c + 1] < hd[c])
                c++;
            if (hd[c] >= d)
                break;
            hd[i] = hd[c];
            hn[i] = hn[c];
            he[i] = he[c];
            i = c;
        }
        hd[i] = d;
        hn[i] = n;
        he[i] = e;
    };
    push(on.gap + on.off, a[on.edge], on.edge);
    push(on.gap + len[on.edge] - on.off, b[on.edge], on.edge);
    while (hd.length) {
        const d = hd[0], n = hn[0], e = he[0];
        pop();
        if (d > max)
            break;
        if (far.has(n))
            continue;
        far.set(n, d);
        via.set(n, e);
        for (let i = start[n]; i < start[n + 1]; i++) {
            const f = out[i], m = a[f] === n ? b[f] : a[f];
            if (!far.has(m))
                push(d + len[f], m, f);
        }
    }
    return { from, on, max, far, via };
}
// Metres from there to a place on an edge, or Infinity
export function metresTo(r, to) {
    const { edge: e, off, gap } = to;
    return gap + Math.min((r.far.get(a[e]) ?? Infinity) + off, (r.far.get(b[e]) ?? Infinity) + len[e] - off, e === r.on.edge ? r.on.gap + Math.abs(off - r.on.off) : Infinity);
}
// A part of an edge's shape, from `x` to `y` metres along it (either way round)
function piece(e, x, y) {
    if (x > y)
        return piece(e, y, x).reverse();
    const s = shape(e);
    let total = 0;
    for (let k = 1; k < s.length; k++)
        total += metres(s[k - 1], s[k]);
    const f = total / (len[e] || 1), res = [];
    let along = 0;
    const cut = (k, d) => { const l = metres(s[k - 1], s[k]) || 1, u = Math.max(0, Math.min(1, (d - along) / l)); return [s[k - 1][0] + (s[k][0] - s[k - 1][0]) * u, s[k - 1][1] + (s[k][1] - s[k - 1][1]) * u]; };
    for (let k = 1; k < s.length; k++) {
        const l = metres(s[k - 1], s[k]);
        if (!res.length && along + l >= x * f)
            res.push(cut(k, x * f));
        if (res.length) {
            if (along + l >= y * f) {
                res.push(cut(k, y * f));
                break;
            }
            res.push(s[k]);
        }
        along += l;
    }
    return res.length ? res : [s[s.length - 1]];
}
// The way there, as points to draw: from the start itself to `end`
export function pathTo(r, to, end) {
    const { edge: e, off } = to, A = (r.far.get(a[e]) ?? Infinity) + off, B = (r.far.get(b[e]) ?? Infinity) + len[e] - off;
    if (e === r.on.edge && r.on.gap + Math.abs(off - r.on.off) <= Math.min(A, B))
        return [r.from, ...piece(e, r.on.off, off), end];
    if (!isFinite(Math.min(A, B)))
        return [r.from, end];
    let n = A <= B ? a[e] : b[e];
    const back = [piece(e, A <= B ? 0 : len[e], off)];
    for (;;) {
        const f = r.via.get(n), m = a[f] === n ? b[f] : a[f];
        // the first stretch: from where the start meets the path
        const direct = f === r.on.edge && Math.abs(r.on.gap + (a[f] === n ? r.on.off : len[f] - r.on.off) - r.far.get(n)) < .5;
        if (direct) {
            back.push(piece(f, r.on.off, a[f] === n ? 0 : len[f]));
            break;
        }
        back.push(piece(f, a[f] === n ? len[f] : 0, a[f] === n ? 0 : len[f]));
        n = m;
    }
    return [r.from, ...back.reverse().flat(), end];
}
