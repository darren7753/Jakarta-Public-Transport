// What a trip costs, by the fares of 2 January 2027 (Pergub 31/2026, as told by Transjakarta, Dishub and JakLingko; see Sources). Pure sums, no page and no map.
// 3 hours cost at most: Mikrotrans 2,000; with any other bus 5,000; with a Transjabodetabek 10,000, but 5,000 between two BRT stops. Changing to a dearer bus costs the difference.
// The 3 hours run from the first tap in to the last tap in, so getting off later is fine. The airport buses and Royaltrans are paid separately.
// Same sums as JakLingko's own simulator (jaklingkoindonesia.co.id/simulasi-tarif). A route without a price says so.
import { num, tr } from "./lang.js";
import type { Route } from "./types.js";

export interface Ride { route: Route; also: Route[]; start: number; end: number; brt: boolean; inside: boolean }      // also: other routes that may come first; brt: on and off at BRT stops; inside: changed to within one BRT stop, so no new tap
export interface Fare { total: string; rides: string[]; notes: string[] }
interface Price { cap: number; own: number }             // cap: what 3 hours cost with this bus; own: its separate fare (NaN: nobody has published one)

const MIKRO = 2000, CITY = 5000, OUTER = 10000, HOURS = 3 * 3600, CLOSE = 30 * 60;
const AIRPORT: Record<string, number> = { SH1: 5000, SH2: 15000 };
const idr = (n: number) => tr("IDR ", "Rp") + num(n), range = (a: number, b: number) => a === b ? idr(a) : `${idr(a)}–${num(b)}`;
const unsure = () => tr("Fare not known", "Tarif belum diketahui");
const isRoyal = (r: Route) => r.type === "Royaltrans";
export const paidApart = (r: Route) => isRoyal(r) || r.id in AIRPORT;
const priceOf = (r: Route, brt: boolean, own: (r: Route) => number): Price => paidApart(r) ? { cap: 0, own: AIRPORT[r.id] || own(r) || NaN }
  : { cap: r.type === "Mikrotrans" ? MIKRO : r.type === "Transjabodetabek" && !brt ? OUTER : CITY, own: 0 };

export function fareFor(rides: Ride[], own: (r: Route) => number): Fare | null {
  if (!rides.length) return null;
  const n = rides.length, low = Array<number>(n).fill(Infinity), high = Array<number>(n).fill(0), more = Array<boolean>(n).fill(true), blank = Array<boolean>(n).fill(false);
  let least = Infinity, most = 0, late = false, close = false;
  // Every bus that may come: the cheapest and the dearest of all of them
  const go = (i: number, paid: number, since: number, sum: number) => {
    if (i === n) { least = Math.min(least, sum); most = Math.max(most, sum); return; }
    const r = rides[i], seen = new Set<string>();
    for (const x of [r.route, ...r.also]) {
      const p = priceOf(x, r.brt, own), key = p.cap + "/" + p.own; if (seen.has(key)) continue; seen.add(key);
      const take = (cost: number, paid: number, since: number) => { low[i] = Math.min(low[i], cost); high[i] = Math.max(high[i], cost); go(i + 1, paid, since, sum + cost); };
      if (!p.cap) { more[i] = false; if (p.own !== p.own) blank[i] = true; take(p.own || 0, paid, since); continue; }
      const gone = paid && !r.inside ? r.start - since : 0; if (gone > HOURS) late = true; else if (gone > HOURS - CLOSE) close = true;
      if (!paid || gone > HOURS) { more[i] = false; take(p.cap, p.cap, r.start); } else take(Math.max(p.cap - paid, 0), Math.max(p.cap, paid), since);
    }
  };
  go(0, 0, 0, 0);
  const routes = rides.flatMap(r => [r.route, ...r.also]), has = (f: (r: Route) => boolean) => routes.some(f), unknown = blank.some(Boolean);
  const nameless = [...new Set(routes.filter(r => isRoyal(r) && !own(r)).map(r => r.short))], air = [...new Set(routes.filter(r => r.id in AIRPORT).map(r => r.short))];
  const text = rides.map((r, i) => {
    if (blank[i]) return unsure();
    if (more[i]) return !high[i] ? tr("Included", "Sudah termasuk") : tr(`${range(low[i], high[i])} more`, `Tambah ${range(low[i], high[i])}`);
    return range(low[i], high[i]);
  });
  const total = unknown ? least ? tr(`${idr(least)} or more`, `${idr(least)} atau lebih`) : unsure() : range(least, most);
  const mixed = rides.some((r, i) => low[i] < high[i] && !blank[i] && new Set([r.route, ...r.also].map(x => JSON.stringify(priceOf(x, r.brt, own)))).size > 1), notes: string[] = [];
  if (nameless.length) notes.push(tr(`No fare has been published for ${nameless.join(" or ")}. Check the TJ: Transjakarta app.`, `Tarif ${nameless.join(" atau ")} belum diumumkan. Cek aplikasi TJ: Transjakarta.`));
  if (has(r => isRoyal(r) && !!own(r))) notes.push(tr("Royaltrans is paid separately.", "Royaltrans dibayar terpisah."));
  if (air.length) notes.push(tr(`${air.join(" and ")} ${air.length > 1 ? "are airport buses" : "is an airport bus"}, paid separately.`, `${air.join(" dan ")} adalah bus bandara, dibayar terpisah.`));
  if (mixed) notes.push(tr("It depends on which bus comes first.", "Tergantung bus mana yang datang duluan."));
  if (late) notes.push(tr("The 3 hours run out on the way, so you pay again.", "Batas 3 jam habis di tengah perjalanan, jadi kamu bayar lagi."));
  else if (close) notes.push(tr("Tap in on every bus within 3 hours of your first tap, or you pay again.", "Tap in di setiap bus paling lambat 3 jam setelah tap in pertama. Kalau lewat, kamu bayar lagi."));
  if (!notes.length) notes.push(has(r => r.type !== "Mikrotrans") ? tr("Covers 3 hours, changes included.", "Berlaku 3 jam, termasuk pindah bus.") : tr("Covers 3 hours of Mikrotrans rides.", "Berlaku 3 jam untuk naik Mikrotrans."));
  return { total, rides: text, notes };
}
