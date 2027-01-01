// Finding a place from what is typed or pasted: by its name, by a full address, or from a Google Maps link or coordinates.
// Nothing here touches the page, so it can be tested on its own.
import { metres } from "./walk.js";
import type { Spot } from "./walk.js";

export interface Entry { name: string; low: string; kind: string; at: Spot; rank: number; ids?: string[] }      // ids: of a stop, its ids in the timetable
export interface Area { name: string; at: Spot }

// Written the same way on both sides: small letters, no signs, "M.H." as "mh", short forms in full
const SHORT: Record<string, string> = { jl: "jalan", jln: "jalan", st: "stasiun", sta: "stasiun", rs: "rumah sakit", rsu: "rumah sakit umum", gd: "gedung", ged: "gedung", univ: "universitas", kb: "kebon", ps: "pasar", psr: "pasar",
  jend: "jenderal", letjen: "letnan jenderal", mayjen: "mayor jenderal", brigjen: "brigadir jenderal", gg: "gang", kp: "kampung", tj: "tanjung", tjg: "tanjung", kby: "kebayoran", prpt: "prapatan", mal: "mall",
  monas: "monumen nasional", gbk: "gelora bung karno", kokas: "kota kasablanka", tmii: "taman mini indonesia indah" };
export const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b([a-z])\.\s?(?=[a-z](?:\.|\s|$))/g, "$1").replace(/[^a-z0-9]+/g, " ").trim().split(" ").map(w => Object.hasOwn(SHORT, w) ? SHORT[w] : w).join(" ")
  .replace(/\bm(?:[ou]hamm?ad)? husni thamrin/, "mh thamrin").replace(/\bhajjah r rasuna/, "hr rasuna");

const top = (res: [number, Entry][]) => {
  res.sort((a, b) => a[0] - b[0]);
  const out: Entry[] = []; for (const [, e] of res) { if (out.some(x => x.low === e.low && metres(x.at, e.at) < 400)) continue; out.push(e); if (out.length === 8) break; }
  return out;
};
// Every word typed starts a word of the name; "kemang" is rather Kemang than Kemanggisan
export function find(entries: Entry[], text: string): Entry[] {
  const q = plain(text); if (q.length < 2) return [];
  const words = q.split(" "), res: [number, Entry][] = [];
  for (const e of entries) {
    if (!e.low.includes(words[0])) continue;
    const pad = " " + e.low; if (!words.every(w => pad.includes(" " + w))) continue;
    res.push([(e.low === q ? 0 : e.low.startsWith(q) ? 4 : pad.includes(" " + q) ? 7 : 12) + ((pad + " ").includes(" " + words.at(-1) + " ") ? 0 : 5) + e.rank * .8 + e.low.length * .06, e]);
  }
  return top(res);
}

// ============================== when nothing is called exactly that ==============================
// Typos, house numbers and full addresses. An address is cut at its commas; each part is held against the names, rare words counting most,
// and the parts that are a kelurahan say which part of town is meant.
interface Index { words: Map<string, number[]>; own: Float64Array; tight: string[]; seen: Map<string, [number, string][]> }
let index: Index | null = null, indexed: Entry[] | null = null;
function indexOf(entries: Entry[]): Index {
  if (index && indexed === entries) return index;
  const words = new Map<string, number[]>();
  entries.forEach((e, i) => new Set(e.low.split(" ")).forEach(w => { const l = words.get(w); if (l) l.push(i); else words.set(w, [i]); }));
  index = { words, own: new Float64Array(entries.length), tight: entries.map(e => e.low.replaceAll(" ", "")), seen: new Map() }; indexed = entries;
  words.forEach((l, w) => { const r = weight(index!, w); l.forEach(i => index!.own[i] += r); });
  return index;
}
const TITLE = new Set("jenderal letnan mayor brigadir kolonel marsekal laksamana haji h kh dr prof ir raya rumah sakit".split(" "));      // often left out: "Jalan Gatot Subroto"
const weight = (x: Index, w: string) => rare(x.words.get(w)!.length) * (TITLE.has(w) ? .2 : 1);
const rare = (n: number) => Math.log(1e5 / n);
// How many letters are wrong, missing, extra or swapped; more than `max` counts as max + 1
export function slips(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c.push(v); if (v < low) low = v;
    }
    if (low > max) return max + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}
// The words of all names that this one could mean, with how sure that is. One seen only once or twice may be a typo itself (a school "Indoensia" is in the data).
function meant(x: Index, w: string): [number, string][] {
  const old = x.seen.get(w); if (old) return old;
  const out: [number, string][] = [], have = x.words.has(w), known = (x.words.get(w)?.length || 0) > 2, max = /\d/.test(w) || w.length < 3 ? 0 : w.length < 8 ? 1 : 2;
  if (have) out.push([known ? 1 : .8, w]);
  for (const v of x.words.keys()) {
    if (v === w) continue;
    if (w.length > 2 && v.startsWith(w)) out.push([known ? .6 : .9, v]);
    else if (max && v.length > 3 && (w.length > 3 || v[0] === w[0])) { const n = slips(w, v, max); if (n <= max) out.push([(n === 1 ? .75 : .6) * (known ? .5 : 1), v]); }
  }
  if (x.seen.size > 300) x.seen.clear();
  x.seen.set(w, out); return out;
}
const TOWN = new Set("jakarta selatan utara barat timur pusat kota dki daerah khusus ibukota indonesia kec kecamatan kel kelurahan kab kabupaten provinsi jawa banten bogor depok tangerang bekasi".split(" "));
const CITY: Record<string, Spot> = { jakarta: [-6.2, 106.83], depok: [-6.39, 106.82], bogor: [-6.595, 106.8], tangerang: [-6.18, 106.63], bekasi: [-6.24, 107] };
const DOOR = /\b(?:no|nomor|nomer|km|kav|kavling|rt|rw|lantai|lt|level|floor|unit|lot)\b(?: ?[a-z]?\d+[a-z]?\b)+|\b\d+(?:st|nd|rd|th) floor\b|\b\d{5}\b/g;      // "No. 12", "RT 5/RW 3", "Lantai 3", a postcode

export function loose(entries: Entry[], areas: Area[], text: string): Entry[] {
  const parts = text.split(/[,;\n]+/).map(s => plain(s).replace(DOOR, " ").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8);
  if (!parts.some(p => p.replaceAll(" ", "").length > 3)) return [];
  const x = indexOf(entries), town = new Map(areas.map(a => [plain(a.name), a.at] as [string, Spot])), hints: Spot[] = [], names: string[][] = [];
  parts.forEach((p, i) => {
    const words = p.split(" "), at = i && town.get(words.filter(w => w !== "kel" && w !== "kelurahan").join(" "));
    if (at) hints.push(at); else if (!i || names.length < 3 && words.some(w => !TOWN.has(w) && !/^\d/.test(w)) && !/^(kec|kecamatan|kota|kabupaten|kab)\b/.test(p)) names.push(words);
  });
  const score = new Map<number, number>(), door = /\d/.test(parts[0]) || plain(text.split(/[,;\n]/)[0]) !== parts[0];      // door: with a house number, so the street itself is meant
  names.forEach((words, n) => {
    const worth = new Map<number, number>(), cover = new Map<number, number>(), hits = new Map<number, number>(); let all = 0, need = 0;      // worth: how much was recognised, and how surely; cover: how much of the name that is
    for (const w of new Set(words)) {
      const small = TOWN.has(w) || /^\d/.test(w), best = new Map<number, [number, string, number]>(); let most = 0;
      const same = x.words.get(w)?.length || 0, cap = same > 2 ? rare(same) : 99;      // a word that exists is worth no more when it stands for a rarer one
      for (const [s, v] of meant(x, w)) { const l = x.words.get(v)!, r = Math.min(rare(l.length), cap) * s; if (r > most) most = r; for (const i of l) if (r > (best.get(i)?.[0] || 0)) best.set(i, [r, v, s]); }
      all += (small ? .15 : 1) * (most || 8); if (!small) need++;
      best.forEach(([r, v, s], i) => { worth.set(i, (worth.get(i) || 0) + r * (small ? .1 : 1)); cover.set(i, (cover.get(i) || 0) + weight(x, v)); if (!small && s >= .75) hits.set(i, (hits.get(i) || 0) + 1); });
    }
    worth.forEach((r, i) => {
      let own = Math.min(1, cover.get(i)! / x.own[i]); if (need && hits.get(i) === need) own = Math.max(own, .75);      // all that was typed is in the name
      if (r < 4 || own < .5) return;                     // too little of the name was typed
      const half = !n && names.length > 1 && own < .9 && hits.get(i) !== need ? .6 : 1;      // of an address, only half of the building's name: the street is safer
      const v = half * 10 * Math.min(1, r / 9) * own * own * Math.sqrt(Math.min(1, r / all)) * [1, .6, .45][n];      // the building comes before its street
      if (v > (score.get(i) || 0)) score.set(i, v);
    });
  });
  const run = names.length === 1 && names[0].length === 1 ? names[0][0] : "";      // "blokm", "lippomall": words written together
  if (run.length > 4) x.tight.forEach((t, i) => { if (t.startsWith(run)) score.set(i, Math.max(score.get(i) || 0, 12 * run.length / t.length + 6)); });
  const city = plain(text).split(" ").reverse().find(w => Object.hasOwn(CITY, w)) || "jakarta", res: [number, Entry][] = []; let best = 0;      // of streets with the same name, the one nearest to the middle of the city that is meant
  score.forEach((v, i) => {
    const e = entries[i], d = hints.length ? Math.min(...hints.map(h => metres(h, e.at))) : 0;
    if (door && e.kind === "street") v *= 1.25;
    v *= 1 - Math.min(.3, metres(CITY[city], e.at) / 1e5);
    v *= d < 2500 ? 1 : d < 6000 ? .7 : .3; if (v > best) best = v; res.push([-(v - e.rank * .12), e]);
  });
  return top(res.filter(r => -r[0] + r[1].rank * .12 > best * .65));
}

// ============================== house numbers ==============================
// web/addresses.json (build_addresses.py): street -> number, lat, lon, number, lat, lon... A street goes by its key, the same however it is written:
// no titles, no "raya", "IV" as 4. build_addresses.py reads SKIP and ROMAN (and SHORT) from here, so run it again after a change.
export type Book = Record<string, (number | string)[]>;
const SKIP = new Set("jalan raya jenderal letnan mayor brigadir kolonel marsekal laksamana haji hajjah h hj kh kyai kiai dr dokter drs prof profesor ir insinyur teuku tengku rs raden r".split(" "));
const ROMAN = "i ii iii iv v vi vii viii ix x xi xii xiii xiv xv xvi xvii xviii xix xx".split(" ");
export const streetKey = (low: string) => low.split(" ").filter(w => !SKIP.has(w)).map(w => ROMAN.includes(w) ? String(ROMAN.indexOf(w) + 1) : w).join("");
let streets: Map<string, Entry[]> | null = null, streetsOf: Entry[] | null = null;      // key -> the streets it can be
const NO = /\b(?:no|nomor|nomer)\b[.:\s]*(\d{1,4})(?!\d)\s?(?:([a-z])\b)?/i, END = /^([^,]*\D)\s(\d{1,4})\s?([a-z])?\s*(?:,|$)/i, OTHER = /\b(?:blok|kav|kavling|km|rt|rw|lt|lantai|level|lot|tower|unit)\.?$/i;

export interface Numbered { no: string; found: Entry[]; key: string }      // key: of the street
// A street with a house number, as typed: where that number is, for each street that may be meant. `like`: what loose() made of the text.
// null: no house number was typed. Nothing found: we don't have it (guessing from the numbers beside it was wrong as often as right).
export function numbered(entries: Entry[], areas: Area[], book: Book, text: string, like: Entry[]): Numbered | null {
  if (streetsOf !== entries) { streets = new Map(); streetsOf = entries; for (const e of entries) if (e.kind === "street") { const k = streetKey(e.low), l = streets.get(k); if (l) l.push(e); else streets.set(k, [e]); } }
  let m = NO.exec(text), n = m?.[1], c = m?.[2];
  if (!m) { m = END.exec(text); if (!m || OTHER.test(m[1].trim()) || streets!.has(streetKey(plain(text.split(",")[0])))) return null; n = m[2]; c = m[3]; }      // "Jalan Benda Timur 9" is a street
  if (!+n!) return null;
  const from = text.lastIndexOf(",", m.index + m[0].length - 2) + 1; if (from && like[0]?.kind !== "street") like = loose(entries, areas, text.slice(from));      // "Sarinah, Jl. M.H. Thamrin No.11": the street, not the building
  const first = like.find(e => e.kind === "street"); if (!first) return null;
  const k = streetKey(first.low), all = streets!.get(k)!, list = book[k] || [], no = String(+n!), letter = (c || "").toLowerCase(), found: Entry[] = [];
  const hints = text.split(",").slice(1).map(p => plain(p).replace(/^(?:kel|kelurahan) /, "")).flatMap(p => areas.filter(a => plain(a.name) === p).map(a => a.at));
  const same = like.filter(e => e.kind === "street" && streetKey(e.low) === k), away = (e: Entry) => hints.length ? Math.min(...hints.map(h => metres(h, e.at))) : 0, closest = Math.min(...same.map(away));
  for (const e of same) {
    if (away(e) > 3000 && (away(e) > closest || closest > 6000)) continue;      // in another part of town than the one typed; a big kelurahan's middle can be far
    const twins = all.filter(o => o.low === e.low); let hit: Spot | null = null, d = 4000, name = no;
    for (const want of letter ? [no + letter, no] : [no]) {
      for (let i = 0; i < list.length; i += 3) if (String(list[i]) === want) {
        const at: Spot = [+list[i + 1] / 1e5, +list[i + 2] / 1e5], far = metres(at, e.at);
        if (far < d && twins.every(o => metres(o.at, at) >= far - 1)) { d = far; hit = at; name = want.toUpperCase(); }      // nearer to this street than to another of that name
      }
      if (hit) break;
    }
    if (hit && !found.some(o => metres(o.at, hit!) < 60)) found.push({ name: `${e.name} ${name}`, low: `${e.low} ${name.toLowerCase()}`, kind: "address", at: hit, rank: 0 });
  }
  return { no: no + letter.toUpperCase(), found, key: k };
}

// ============================== Google Maps links, Plus Codes and coordinates ==============================
// ask: a short link; only Google knows where it goes. id: what Google calls the place, in a link that gives only its name (phones share those). Read as an S2 cell it is
// right at the place or kilometres off, so it only helps the server choose (place_lookup.py). plus: a Plus Code; town: what was written after a short one.
export interface Pasted { at?: Spot; name?: string; ask?: string; id?: string; plus?: boolean; town?: string }
const ok = (lat: number, lon: number): Spot | undefined => isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? [lat, lon] : undefined;
const PAIR = /^\s*\(?\s*(-?\d{1,2}\.\d+)\s*°?\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*°?\s*\)?\s*$/;
const DMS = /(\d{1,3})\s*°\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:\.\d+)?)\s*(?:"|″|”|'')\s*([NSEW])/gi;
const degrees = (s: string) => {
  const d = [...s.matchAll(DMS)], v = (m: RegExpMatchArray) => (+m[1] + +m[2] / 60 + +m[3] / 3600) * (/[SW]/i.test(m[4]) ? -1 : 1), ns = d.find(m => /[NS]/i.test(m[4])), ew = d.find(m => /[EW]/i.test(m[4]));
  return d.length === 2 && ns && ew ? ok(v(ns), v(ew)) : undefined;
};
const pair = (s?: string | null) => { const m = s && PAIR.exec(s.replace(/^loc:/, "")); return m ? ok(+m[1], +m[2]) : s ? degrees(s) : undefined; };
// "RR4J+2C Menteng" or "6P58RR4J+2C": a square of about 14 m, written in letters (Open Location Code). The short one leaves out its first letters and is
// the closest such square to here. All of Greater Jakarta is less than half a degree from HERE, so that always gives the right one.
const HERE: Spot = [-6.3, 106.83], LETTERS = "23456789CFGHJMPQRVWX", CODE = /(?:^|[\s,(])((?:[2-9CFGHJMPQRVWX]{2}){2,4})\+([2-9CFGHJMPQRVWX]{2,7})(?=$|[\s,)])/i;
function plusCode(text?: string | null): Pasted | null {
  const m = text && CODE.exec(text); if (!m) return null;
  const gone = 8 - m[1].length, s = ("2".repeat(gone) + m[1] + m[2]).toUpperCase(), n = [...s].map(c => LETTERS.indexOf(c)), at: Spot = [-90, -180]; let size = 20, high = 0, wide = 0;
  for (let i = 0; i < 10; i += 2) { at[0] += n[i] * size; at[1] += n[i + 1] * size; high = wide = size; size /= 20; }
  for (const x of n.slice(10)) { high /= 5; wide /= 4; at[0] += Math.floor(x / 4) * high; at[1] += x % 4 * wide; }
  at[0] += high / 2; at[1] += wide / 2;
  if (gone) { const step = gone === 4 ? 1 : 20; at.forEach((v, k) => { at[k] = v + Math.round((HERE[k] - v) / step) * step; }); }
  const town = text.slice(m.index + m[0].length).replace(/^[\s,)]+/, "").trim();
  return ok(...at) ? { at, plus: true, name: `${m[1]}+${m[2]}`.toUpperCase(), ...gone && town && { town } } : null;
}
// null: not a link, code or coordinates, so a name. {}: a link we can get nothing from.
export function pasted(text: string): Pasted | null {
  const c = pair(text); if (c) return { at: c };
  const link = /(?:https?:\/\/)?(?:(?:www\.|maps\.)?google\.[a-z.]{2,6}|maps\.app\.goo\.gl|goo\.gl)[\/?]\S*/i.exec(text)?.[0] || /https?:\/\/\S+/i.exec(text)?.[0]; if (!link) return plusCode(text);
  let u: URL; try { u = new URL(/^http/i.test(link) ? link : "https://" + link); } catch (e) { return {}; }
  if (/(^|\.)goo\.gl$/i.test(u.hostname)) return { ask: u.href };
  if (!/(^|\.)google\.[a-z.]{2,6}$/i.test(u.hostname)) return {};
  let path = u.pathname.replaceAll("+", " "); try { path = decodeURIComponent(path); } catch (e) {}      // "+" is a space here; a real one (in a Plus Code) is %2B
  const q = u.searchParams, asked = q.get("destination") || q.get("daddr") || q.get("query") || q.get("q"), last = (r: RegExp) => [...path.matchAll(r)].pop();
  const title = /\/(?:place|search)\/(.+?)(?=\/(?:@|data=|$)|$)/.exec(path)?.[1].trim(), said = [title, asked].find(s => s && !pair(s)) || undefined, code = plusCode(title) || plusCode(asked);
  const pin = last(/!3d(-?[\d.]+)!4d(-?[\d.]+)/g), way = last(/!1d(-?[\d.]+)!2d(-?[\d.]+)/g), eye = /@(-?[\d.]+),(-?[\d.]+)/.exec(path);
  const sure = pin && ok(+pin[1], +pin[2]) || way && ok(+way[2], +way[1]) || pair(asked) || pair(title) || pair(q.get("ll"));
  if (!sure && code) return code;
  const name = code ? undefined : said, at = sure || !name && eye && ok(+eye[1], +eye[2]) || undefined, id = at ? undefined : /0x[0-9a-f]{15,16}(?=:0x)/i.exec(q.get("ftid") || path)?.[0].toLowerCase();
  return { at, name, ...id && { id } };
}
