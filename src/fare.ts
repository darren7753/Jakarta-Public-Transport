// What a trip costs, by the fares of 2 January 2027 (Dishub, Jakarta's transport agency; see Sources). Pure sums, no page and no map.
// One tap pays for 3 hours: Mikrotrans 2,000; with any other bus 5,000; with a Transjabodetabek 10,000. Changing to a dearer bus costs the
// difference. Royaltrans and the airport bus are outside this and have only their 2026 price. What isn't certain is said, not guessed.
import { num, tr } from "./lang.js";
import type { Route } from "./types.js";

export interface Ride { route: Route; also: Route[]; start: number; end: number; brt: boolean }      // also: other routes that may come first; brt: on and off at BRT stops
export interface Fare { total: string; rides: string[]; notes: string[] }
interface Price { cap: number; own: number }             // cap: what 3 hours cost with this bus; own: its separate fare (NaN: nobody has published one)

const MIKRO = 2000, CITY = 5000, OUTER = 10000, HOURS = 3 * 3600;
const AIRPORT = "SH2", OFFICES = "SH1";                  // SH1 goes to the airport's offices; whether it counts as an airport bus isn't said
const idr = (n: number) => tr("IDR ", "Rp") + num(n), range = (a: number, b: number) => a === b ? idr(a) : `${idr(a)}–${num(b)}`;
const unsure = () => tr("Fare not known", "Tarif belum diketahui"), about1 = () => tr("About ", "Sekitar ");
const isOwn = (r: Route) => r.type === "Royaltrans" || r.id === AIRPORT;
const pricesOf = (r: Route, brt: boolean, own: (r: Route) => number): Price[] => isOwn(r) ? [{ cap: 0, own: own(r) || NaN }]
  : r.type === "Mikrotrans" ? [{ cap: MIKRO, own: 0 }] : r.type !== "Transjabodetabek" ? [{ cap: CITY, own: 0 }]
  : brt ? [{ cap: CITY, own: 0 }, { cap: OUTER, own: 0 }] : [{ cap: OUTER, own: 0 }];

export function fareFor(rides: Ride[], own: (r: Route) => number): Fare | null {
  if (!rides.length) return null;
  const n = rides.length, low = Array<number>(n).fill(Infinity), high = Array<number>(n).fill(0), more = Array<boolean>(n).fill(true), blank = Array<boolean>(n).fill(false);
  let least = Infinity, most = 0, late = false, split = false;
  // Every bus that may come, and both answers where the rule is unclear: the cheapest and the dearest of all of them
  const go = (i: number, paid: number, since: number, sum: number) => {
    if (i === n) { least = Math.min(least, sum); most = Math.max(most, sum); return; }
    const r = rides[i], seen = new Set<string>(), over = paid > 0 && r.end - since > HOURS; if (over) late = true;
    for (const x of [r.route, ...r.also]) for (const p of pricesOf(x, r.brt, own)) {
      const key = p.cap + "/" + p.own; if (seen.has(key)) continue; seen.add(key);
      const take = (cost: number, paid: number, since: number) => { low[i] = Math.min(low[i], cost); high[i] = Math.max(high[i], cost); go(i + 1, paid, since, sum + cost); };
      if (!p.cap) { more[i] = false; if (p.own !== p.own) blank[i] = true; take(p.own || 0, paid, since); continue; }
      if (!paid) more[i] = false; else if (p.cap === OUTER && paid < OUTER) split = true;
      take(Math.max(p.cap - paid, 0), Math.max(p.cap, paid), paid ? since : r.start);
      if (over) take(p.cap, p.cap, r.start);
    }
  };
  go(0, 0, 0, 0);
  const routes = rides.flatMap(r => [r.route, ...r.also]), has = (f: (r: Route) => boolean) => routes.some(f), about = has(r => isOwn(r) || r.id === OFFICES), unknown = blank.some(Boolean);
  const nameless = [...new Set(routes.filter(r => isOwn(r) && !own(r)).map(r => r.short))];
  const text = rides.map((r, i) => {
    if (blank[i]) return unsure();
    if (more[i]) return !high[i] ? tr("Included", "Sudah termasuk") : !low[i] || low[i] === high[i] && split && paidLess(rides, i) ? tr(`Up to ${idr(high[i])} more`, `Tambah maks. ${idr(high[i])}`) : tr(`${range(low[i], high[i])} more`, `Tambah ${range(low[i], high[i])}`);
    return ([r.route, ...r.also].some(x => isOwn(x) || x.id === OFFICES) ? about1() : "") + range(low[i], high[i]);
  });
  const total = unknown ? least ? tr(`${idr(least)} or more`, `${idr(least)} atau lebih`) : unsure() : least === most && split && !about ? tr(`At most ${idr(most)}`, `Maksimal ${idr(most)}`) : (about ? about1() : "") + range(least, most);
  const mixed = rides.some((r, i) => low[i] < high[i] && !blank[i] && new Set([r.route, ...r.also].map(x => JSON.stringify(pricesOf(x, false, own)))).size > 1), notes: string[] = [];
  if (nameless.length) notes.push(tr(`No fare has been published for ${nameless.join(" or ")}. Check the TJ: Transjakarta app.`, `Tarif ${nameless.join(" atau ")} belum diumumkan. Cek aplikasi TJ: Transjakarta.`));
  if (has(r => isOwn(r) && !!own(r))) { const royal = has(r => r.type === "Royaltrans" && !!own(r)), air = has(r => r.id === AIRPORT); notes.push(tr(`${royal ? air ? "Royaltrans and the airport bus have their" : "Royaltrans has its" : "The airport bus has its"} own fare. ${royal && air ? "These are the 2026 prices." : "This is the 2026 price."}`, `${royal ? air ? "Royaltrans dan bus bandara" : "Royaltrans" : "Bus bandara"} punya tarif sendiri. Ini harga tahun 2026.`)); }
  if (has(r => r.id === OFFICES)) notes.push(tr("SH1 may count as an airport bus, with another fare.", "SH1 mungkin dihitung sebagai bus bandara, dengan tarif berbeda."));
  if (mixed) notes.push(tr("It depends on which bus comes first.", "Tergantung bus mana yang datang duluan."));
  if (rides.some(r => r.brt && [r.route, ...r.also].some(x => x.type === "Transjabodetabek" && !isOwn(x)))) notes.push(tr(`Transjabodetabek may cost only ${idr(CITY)} between BRT stops.`, `Transjabodetabek mungkin hanya ${idr(CITY)} antarhalte BRT.`));
  if (split && least === most && !about) notes.push(tr(`All buses together cost at most ${idr(OUTER)} within 3 hours.`, `Semua bus dalam 3 jam maksimal ${idr(OUTER)}.`));
  if (late) notes.push(tr("A fare lasts 3 hours. After that you may have to pay again.", "Satu tarif berlaku 3 jam. Setelah itu kamu mungkin harus bayar lagi."));
  if (!notes.length) notes.push(has(r => r.type !== "Mikrotrans") ? tr("Covers 3 hours, changes included.", "Berlaku 3 jam, termasuk pindah bus.") : tr("Covers 3 hours of Mikrotrans rides.", "Berlaku 3 jam untuk naik Mikrotrans."));
  return { total, rides: text, notes };
}
// A Transjabodetabek after a cheaper bus: how the 10,000 is split over the two taps isn't published
const paidLess = (rides: Ride[], i: number) => [rides[i].route, ...rides[i].also].some(r => r.type === "Transjabodetabek" && !isOwn(r));
