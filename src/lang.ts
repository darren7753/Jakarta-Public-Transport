// English or Indonesian. In the code every text stands in both, side by side: tr("Stops", "Halte"). Texts written in index.html are in PAGE below.
// Names of stops, routes, services and places are never translated. Indonesian says "kamu", never "Anda" (owner, 2026-12-29).
export type Lang = "en" | "id";
export type Words = [en: string, id: string];            // a text that is kept for later, so it can still follow the language
export let lang: Lang = document.documentElement.lang === "id" ? "id" : "en";      // picked by the script at the top of index.html: Indonesian, unless English was chosen before (owner, 2026-12-31)
export const tr = (en: string, id: string) => lang === "id" ? id : en;

export const num = (n: number, digits = 0, least = 0) => n.toLocaleString(lang === "id" ? "id-ID" : "en-US", { maximumFractionDigits: digits, minimumFractionDigits: least });      // 3,427 and 1.2, or 3.427 and 1,2
export const many = (k: number, one: string, more: string, id: string) => `${num(k)} ${tr(k === 1 ? one : more, id)}`;                  // Indonesian has no plural
export const min = (m: number | string) => `${m} ${tr("min", "mnt")}`;
export const sec = (s: number) => `${s} ${tr("s", "dtk")}`;

const told: (() => void)[] = [];
export const onLang = (f: () => void) => { told.push(f); };
export function setLang(l: Lang) {
  if (l === lang) return;
  lang = l; try { localStorage.setItem("tj.lang", l); } catch (e) {}
  paintPage(); told.forEach(f => f());
}
// The switch: on the first screen, and in Map options where the map has no room for its own button. Each language is called by its own name.
export const langSwitch = () => `<div class="seg langs" role="group" aria-label="${tr("Language", "Bahasa")}">${([["en", "English"], ["id", "Indonesia"]] as const).map(([l, name]) => `<button type="button" lang="${l}" data-lang="${l}" class="${l === lang ? "on" : ""}" aria-pressed="${l === lang}">${name}</button>`).join("")}</div>`;

// ============================== the texts written in index.html ==============================
const PAGE: Record<string, string> = {
  "Routes and buses": "Rute dan bus", "Show the panel": "Tampilkan panel", "Your bus: click to open it": "Bus kamu: klik untuk membukanya", "Weather forecast": "Prakiraan cuaca",
  "Route map": "Peta rute", "Original": "Asli", "Hide the route map": "Tutup peta rute", "What the symbols mean": "Arti simbol", "The steps of your trip": "Langkah perjalanan kamu",
  "Fit page": "Paskan", "Zoom out": "Perkecil", "Zoom in": "Perbesar", "Weather forecast time": "Waktu prakiraan cuaca", "Weather for this area": "Cuaca di area ini",
  "While following the bus": "Saat mengikuti bus", "Turn with bus": "Ikut arah bus", "The map turns so the bus always heads up": "Peta berputar sehingga bus selalu menghadap ke atas",
  "Fixed map": "Peta tetap", "The map does not turn; the bus stays in the centre": "Peta tidak berputar; bus tetap di tengah",
  "Show the whole route": "Lihat seluruh rute", "Show the whole network": "Lihat seluruh jaringan", "Compass: click to face north": "Kompas: klik untuk menghadap utara", 
  "Map options": "Opsi peta", "Light": "Terang", "Dark": "Gelap", "Buses": "Bus", "About 1 MB a minute": "Sekitar 1 MB per menit", "Uses the least data": "Paling hemat kuota", "Bus style": "Tampilan bus", "3 MB more, downloaded once": "Tambah 3 MB, sekali unduh", "Route number, the lightest": "Nomor rute, paling ringan", "Downloading…": "Mengunduh…", "Your route, stop or trip": "Rute, halte, perjalanan kamu", "All": "Semua", "Only what I open": "Yang dibuka saja",
  "Stops": "Halte", "Hardly any data": "Hampir tanpa kuota", "3–30 MB a minute to watch": "3–30 MB per menit saat ditonton", "Not on the map": "Tidak tampil di peta", "Warnings still show": "Peringatan tetap tampil", "Show": "Tampilkan", "Hide": "Sembunyikan", "Cameras": "Kamera", "Weather": "Cuaca", "Show the guide": "Lihat panduan", "Like this map? Give it a star": "Suka peta ini? Beri bintang", "Like this map? Give it a star on GitHub": "Suka peta ini? Beri bintang di GitHub",
  "Sources": "Sumber data", "Where every part of this map comes from": "Asal setiap bagian peta ini", "Unofficial": "Tidak resmi", "Official": "Resmi", "Account": "Akun",
  "Live buses": "Posisi bus", "Transjakarta (MQTT streaming, REST fallback)": "Transjakarta (MQTT streaming, cadangan REST)", "Routes, stops, schedule": "Rute, halte, jadwal", ", adapted for this map": ", disesuaikan untuk peta ini", "Fares": "Tarif",
  "Transjakarta, Dishub and JakLingko": "Transjakarta, Dishub, dan JakLingko", "Route colours": "Warna rute", "Official route maps": "Peta rute resmi",
  "Bus types": "Jenis bus", "Wikipedia, Commons photos & Damri": "Wikipedia, foto Commons & Damri", "Traffic cameras, DKI": "Kamera lalu lintas, DKI", "Traffic cameras, Bali Tower": "Kamera lalu lintas, Bali Tower", "Traffic cameras, toll roads": "Kamera lalu lintas, jalan tol", "Bina Marga and BPJT": "Bina Marga dan BPJT",
  "Region codes": "Kode wilayah", "Map": "Peta", "OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors": "OpenFreeMap · © OpenMapTiles · © kontributor OpenStreetMap", 
  "Footpaths and places": "Jalan kaki dan tempat", "OpenStreetMap, via Geofabrik": "OpenStreetMap, lewat Geofabrik", "Addresses and places": "Alamat dan tempat", "Overture Maps, from Meta, Foursquare and others": "Overture Maps, dari Meta, Foursquare, dan lainnya", "Icons": "Ikon", "Plus Jakarta Sans, by Tokotype": "Plus Jakarta Sans, dari Tokotype",
};
// The dates in Sources, so a new date there needs no translating
const MONTHS: Record<string, string> = { May: "Mei", Aug: "Agu", Oct: "Okt", Dec: "Des" }, day = (s: string) => s.replace(/\b(May|Aug|Oct|Dec)\b/g, m => MONTHS[m]);
const DATED: [RegExp, (...m: string[]) => string][] = [
  [/^List of (\d.+)$/, (_, d) => `Daftar ${day(d)}`], [/^Copy of (\d.+)$/, (_, d) => `Salinan ${day(d)}`], [/^Version of (\d.+)$/, (_, d) => `Versi ${day(d)}`], [/^Version (\d.+)$/, (_, v) => `Versi ${v}`],
  [/^From (\d.+), copy of (\d.+)$/, (_, a, b) => `Mulai ${day(a)}, salinan ${day(b)}`],
];
const inId = (s: string): string | undefined => { if (PAGE[s]) return PAGE[s]; for (const [re, f] of DATED) { const m = re.exec(s); if (m) return f(...m); } return undefined; };
const page: ((l: Lang) => void)[] = [];                  // one for each text found, once, before anything else has written on the page
const tree = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
for (let n = tree.nextNode() as Text | null; n; n = tree.nextNode() as Text | null) { const t = n, en = t.data.trim(), id = !t.parentElement!.closest("script") && inId(en); if (id) page.push(l => { t.data = l === "id" ? id : en; }); }
document.querySelectorAll("[title],[aria-label]").forEach(e => ["title", "aria-label"].forEach(a => { const en = e.getAttribute(a), id = en && inId(en); if (id) page.push(l => e.setAttribute(a, l === "id" ? id : en)); }));
function paintPage() { document.documentElement.lang = lang; page.forEach(f => f(lang)); }
if (lang === "id") paintPage();
