const MIKRO = 2000, CITY = 5000, OUTER = 10000, HOURS = 3 * 3600;
const AIRPORT = "SH2", OFFICES = "SH1"; // SH1 goes to the airport's offices; whether it counts as an airport bus isn't said
const idr = (n) => "IDR " + n.toLocaleString("en-US"), range = (a, b) => a === b ? idr(a) : `${idr(a)}–${b.toLocaleString("en-US")}`;
const isOwn = (r) => r.type === "Royaltrans" || r.id === AIRPORT;
const pricesOf = (r, brt, own) => isOwn(r) ? [{ cap: 0, own: own(r) || NaN }]
    : r.type === "Mikrotrans" ? [{ cap: MIKRO, own: 0 }] : r.type !== "Transjabodetabek" ? [{ cap: CITY, own: 0 }]
        : brt ? [{ cap: CITY, own: 0 }, { cap: OUTER, own: 0 }] : [{ cap: OUTER, own: 0 }];
export function fareFor(rides, own) {
    if (!rides.length)
        return null;
    const n = rides.length, low = Array(n).fill(Infinity), high = Array(n).fill(0), more = Array(n).fill(true), blank = Array(n).fill(false);
    let least = Infinity, most = 0, late = false, split = false;
    // Every bus that may come, and both answers where the rule is unclear: the cheapest and the dearest of all of them
    const go = (i, paid, since, sum) => {
        if (i === n) {
            least = Math.min(least, sum);
            most = Math.max(most, sum);
            return;
        }
        const r = rides[i], seen = new Set(), over = paid > 0 && r.end - since > HOURS;
        if (over)
            late = true;
        for (const x of [r.route, ...r.also])
            for (const p of pricesOf(x, r.brt, own)) {
                const key = p.cap + "/" + p.own;
                if (seen.has(key))
                    continue;
                seen.add(key);
                const take = (cost, paid, since) => { low[i] = Math.min(low[i], cost); high[i] = Math.max(high[i], cost); go(i + 1, paid, since, sum + cost); };
                if (!p.cap) {
                    more[i] = false;
                    if (p.own !== p.own)
                        blank[i] = true;
                    take(p.own || 0, paid, since);
                    continue;
                }
                if (!paid)
                    more[i] = false;
                else if (p.cap === OUTER && paid < OUTER)
                    split = true;
                take(Math.max(p.cap - paid, 0), Math.max(p.cap, paid), paid ? since : r.start);
                if (over)
                    take(p.cap, p.cap, r.start);
            }
    };
    go(0, 0, 0, 0);
    const routes = rides.flatMap(r => [r.route, ...r.also]), has = (f) => routes.some(f), about = has(r => isOwn(r) || r.id === OFFICES), unknown = blank.some(Boolean);
    const nameless = [...new Set(routes.filter(r => isOwn(r) && !own(r)).map(r => r.short))];
    const text = rides.map((r, i) => {
        if (blank[i])
            return "Fare not known";
        if (more[i])
            return !high[i] ? "Included" : !low[i] || low[i] === high[i] && split && paidLess(rides, i) ? `Up to ${idr(high[i])} more` : `${range(low[i], high[i])} more`;
        return ([r.route, ...r.also].some(x => isOwn(x) || x.id === OFFICES) ? "About " : "") + range(low[i], high[i]);
    });
    const total = unknown ? least ? `${idr(least)} or more` : "Fare not known" : least === most && split && !about ? `At most ${idr(most)}` : (about ? "About " : "") + range(least, most);
    const mixed = rides.some((r, i) => low[i] < high[i] && !blank[i] && new Set([r.route, ...r.also].map(x => JSON.stringify(pricesOf(x, false, own)))).size > 1), notes = [];
    if (nameless.length)
        notes.push(`No fare has been published for ${nameless.join(" or ")}. Check the TJ: Transjakarta app.`);
    if (has(r => isOwn(r) && !!own(r))) {
        const royal = has(r => r.type === "Royaltrans" && !!own(r)), air = has(r => r.id === AIRPORT);
        notes.push(`${royal ? air ? "Royaltrans and the airport bus have their" : "Royaltrans has its" : "The airport bus has its"} own fare. ${royal && air ? "These are the 2026 prices." : "This is the 2026 price."}`);
    }
    if (has(r => r.id === OFFICES))
        notes.push("SH1 may count as an airport bus, with another fare.");
    if (mixed)
        notes.push("It depends on which bus comes first.");
    if (rides.some(r => r.brt && [r.route, ...r.also].some(x => x.type === "Transjabodetabek" && !isOwn(x))))
        notes.push(`Transjabodetabek may cost only ${idr(CITY)} between BRT stops.`);
    if (split && least === most && !about)
        notes.push(`All buses together cost at most ${idr(OUTER)} within 3 hours.`);
    if (late)
        notes.push("A fare lasts 3 hours. After that you may have to pay again.");
    if (!notes.length)
        notes.push(has(r => r.type !== "Mikrotrans") ? "Covers 3 hours, changes included." : "Covers 3 hours of Mikrotrans rides.");
    return { total, rides: text, notes };
}
// A Transjabodetabek after a cheaper bus: how the 10,000 is split over the two taps isn't published
const paidLess = (rides, i) => [rides[i].route, ...rides[i].also].some(r => r.type === "Transjabodetabek" && !isOwn(r));
