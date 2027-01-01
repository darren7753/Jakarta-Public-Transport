// The guide. First visit: one question (plan a trip, or see every bus), then the list of everything the map can do. "Show the guide" in Map options opens the list.
// Tap a line and app.ts opens the real thing (Host.open); a tip points at it. Then back to the list, on to the next, or close the guide and stay there.
// A new feature needs a line in ITEMS, and a case in showMe() in app.ts if it isn't on the first page.
import { langSwitch, setLang, tr } from "./lang.js";
import { sheet } from "./sheet.js";
import type { Lang, Words } from "./lang.js";
import type { Look } from "./buses.js";

export type Feature = "trip" | "fare" | "near" | "stop" | "search" | "route" | "diagram" | "bus" | "camera" | "follow" | "weather" | "three" | "look" | "options" | "language" | "room" | "behind" | "sources";
interface Host {
  look: () => Look; setLook: (v: Look) => void;          // how buses look
  pick: (what: "trip" | "all" | "skip") => void;         // what was chosen on the first visit
  open: (what: Feature) => void;                         // go there; the tip finds it once it is on screen
  back: () => void;                                      // to where the visitor was before the first `open`
  stay: () => void;                                      // the guide was closed on a tip: keep what is open
  example: () => string;                                 // the example trip, when that is what the planner shows
}
// at: what the tip points at, one box around all of them; the first line that is on screen counts. scroll: bring it to the top of the panel
interface Item { id: Feature; group: Words; icon: string; name: Words; line: Words; at: string[][]; scroll?: boolean; text: () => string }
const phone = sheet, tight = matchMedia("(max-width: 1100px)"), mouse = matchMedia("(hover: hover)");
const GO = '<circle cx="5" cy="15" r="2"/><circle cx="15" cy="5" r="2"/><path d="M7 15h5.500a2.500 2.500 0 0 0 0-5h-5a2.500 2.500 0 0 1 0-5H13"/>', BUS = '<path d="M4 14.500V5.500A2 2 0 0 1 6 3.500h8a2 2 0 0 1 2 2v9zM4 10h12M6.500 14.500v2m7-2v2"/>';
const A: Words = ["Getting there", "Bepergian"], B: Words = ["Buses and routes", "Bus dan rute"], C: Words = ["The map", "Peta"], E: Words = ["Good to know", "Baik diketahui"], LIVE = ["#side .live"];
const ITEMS: Item[] = [
  { id: "trip", group: A, icon: GO, name: ["Plan a trip", "Rencanakan perjalanan"], line: ["Which bus to take, the walk and the wait", "Naik bus apa, jalan kaki, lama tunggu"], at: [["#side .ab", "#side .opt.on"]],
    text: () => H.example() + tr("Type a stop, a route number, a place or an address, or paste a Google Maps link or a Plus Code (like RR4J+2C). You can also tap a spot on the map. If you choose a stop, the trip starts exactly there; faster ways with a walk are shown below it.", "Ketik halte, nomor rute, tempat, atau alamat, atau tempel link Google Maps atau Plus Code (misalnya RR4J+2C). Kamu juga bisa mengetuk titik di peta. Kalau kamu memilih halte, perjalanan mulai tepat dari sana; pilihan lebih cepat dengan jalan kaki ada di bawahnya.") + (mouse.matches ? tr(" Point at a stop in a list to find it on the map, or the other way round.", " Arahkan mouse ke halte di daftar untuk menemukannya di peta, atau sebaliknya.") : "") },
  { id: "fare", group: A, icon: '<rect x="2.500" y="5" width="15" height="10" rx="2"/><circle cx="10" cy="10" r="2.200"/>', name: ["See the fare", "Lihat tarif"], line: ["The whole trip, and what each bus adds", "Seluruh perjalanan, dan tambahan tiap bus"], at: [[".fares"], ["#side .ab"]], scroll: true,
    text: () => tr("Tap a way to go to see its steps and its price, bus by bus. If a price isn't certain, it says so. Always tap in and tap out.", "Ketuk satu pilihan untuk melihat langkah dan tarifnya, bus demi bus. Kalau tarifnya belum pasti, akan diberi tahu. Selalu tap in dan tap out.") },
  { id: "near", group: A, icon: '<path d="m16.500 3.500-5.700 13-2-5.300-5.300-2z"/>', name: ["Stops near me", "Halte di sekitar saya"], line: ["The next buses around you", "Bus berikutnya di dekat kamu"], at: [["#side .cards .group:first-child"]],
    text: () => H.example() + tr("See the closest stops, the walk there and the next buses. A crossed-out bus leaves before you get there.", "Lihat halte terdekat, jalan kaki ke sana, dan bus berikutnya. Bus yang dicoret berangkat sebelum kamu sampai.") + (mouse.matches ? tr(" Point at a stop in the list to find it on the map, or the other way round.", " Arahkan mouse ke halte di daftar untuk menemukannya di peta, atau sebaliknya.") : "") },
  { id: "stop", group: A, icon: '<circle cx="10" cy="10" r="7.500"/><path d="M10 5.500V10l3 2"/>', name: ["Next buses at a stop", "Bus berikutnya di halte"], line: ["How many minutes until your bus", "Berapa menit lagi bus kamu tiba"], at: [["#side .board"]],
    text: () => tr("Tap a stop on the map, or search for its name. A green dot means a real bus is on its way.", "Ketuk halte di peta, atau cari namanya. Titik hijau berarti busnya sudah di jalan menuju ke sana.") },
  { id: "search", group: A, icon: '<circle cx="8.500" cy="8.500" r="5.500"/><path d="m13 13 4 4"/>', name: ["Search", "Cari"], line: ["A route number, a place or a stop", "Nomor rute, tempat, atau halte"], at: [["#side .search"]], text: () => tr("Type 6A, Ragunan or the name of your stop.", "Ketik 6A, Ragunan, atau nama halte kamu.") },
  { id: "route", group: B, icon: BUS, name: ["Open a route", "Buka rute"], line: ["Its live buses and timetable", "Busnya sekarang dan jadwalnya"], at: [["#side h1", "#side .live"]], text: () => tr("Tap a line on the map, or pick a service and then a route. Its timetable is below the live buses. “Plan with this route” lets you tap where you get on and off.", "Ketuk garis di peta, atau pilih layanan lalu rutenya. Jadwalnya ada di bawah daftar bus. Dengan “Pakai rute ini”, kamu tinggal mengetuk tempat naik dan turun.") },
  { id: "diagram", group: B, icon: '<path d="M10 2.500v1m0 3.500v1.500m0 3.500v1.500"/><circle cx="10" cy="5" r="2"/><circle cx="10" cy="10" r="2"/><circle cx="10" cy="15" r="2"/>', name: ["Route map", "Peta rute"], line: ["Every bus on the line, and when it arrives", "Semua bus di rute ini, dan kapan tibanya"], at: [["#side2"]],
    text: () => (tight.matches ? tr("Tap “Show route map” on a route to open this. ", "Ketuk “Lihat peta rute” di sebuah rute untuk membukanya. ") : "") + tr("See each bus and when it reaches the next stops. Tap Original for Transjakarta's own map.", "Lihat setiap bus dan kapan tiba di halte berikutnya. Ketuk Asli untuk peta buatan Transjakarta.") },
  { id: "bus", group: B, icon: '<path d="M10 17.500s5.500-5 5.500-9.500a5.500 5.500 0 0 0-11 0c0 4.500 5.500 9.500 5.500 9.500z"/><circle cx="10" cy="8" r="1.800"/>', name: ["Open a bus", "Buka bus"], line: ["Last update, next stop and speed", "Update terakhir, halte berikutnya, dan kecepatan"], at: [["#side .info"], LIVE], scroll: true,
    text: () => tr("Tap any bus on the map or in a route's list. Under its name you see how long ago it last sent its position. Its details are below the camera.", "Ketuk bus mana pun di peta atau di daftar rute. Di bawah namanya tertulis kapan bus terakhir mengirim posisi. Detailnya ada di bawah kamera.") },
  { id: "camera", group: B, icon: '<path d="M3 7.500 13.500 4l1.500 4.500L4.500 12zM8 11l1 3v3H4"/>', name: ["Traffic cameras", "Kamera lalu lintas"], line: ["Watch the road ahead of a bus", "Lihat jalan di depan bus"], at: [["#side .ride"], ["#side .camgap"], LIVE], scroll: true,
    text: () => tr("Tap play to watch live. Once the bus has passed, the next camera takes over. You can also tap any camera on the map.", "Ketuk putar untuk menonton live. Setelah bus lewat, kamera berikutnya menggantikan. Kamu juga bisa mengetuk kamera mana pun di peta.") },
  { id: "follow", group: B, icon: '<path d="m10 3 5.500 13.500L10 13.500l-5.500 3z"/>', name: ["Follow a bus", "Ikuti bus"], line: ["The map moves along with it", "Peta ikut bergerak bersamanya"], at: [["#followbar.on"], LIVE], text: () => tr("Tap Follow on a bus. The map can turn with the bus or stay fixed.", "Ketuk Ikuti pada bus. Peta bisa ikut berputar bersama bus atau tetap diam.") },
  { id: "weather", group: C, icon: '<path d="M6 15.500a3.500 3.500 0 0 1 0-7 4.500 4.500 0 0 1 8.700 1.200A3 3 0 0 1 14.500 15.500z"/>', name: ["Weather", "Cuaca"], line: ["Storm warnings and the next hours", "Peringatan badai dan beberapa jam ke depan"], at: [["#opts.on #o-wx"], ["#wxtime:not(.nofit)"]],
    text: () => document.querySelector("#opts.on") ? tr("Choose Show to see the forecast on the map. Storm warnings from BMKG always show.", "Pilih Tampilkan untuk melihat prakiraan di peta. Peringatan badai dari BMKG selalu tampil.") : tr("Pick a time to see the forecast, or tap an area on the map. Storm warnings from BMKG show on the map too.", "Pilih waktu untuk melihat prakiraan, atau ketuk area di peta. Peringatan badai dari BMKG juga tampil di peta.") },
  { id: "three", group: C, icon: '<path d="m10 2.500 6.500 3.700v7.600L10 17.500l-6.500-3.700V6.200zM3.500 6.200 10 10l6.500-3.800M10 10v7.500"/>', name: ["3D view", "Tampilan 3D"], line: ["Tilt the map and raise the buildings", "Miringkan peta dan munculkan gedung"], at: [["#c-3d", "#c-north"]], text: () => tr("The top button switches between 3D and the flat map. ", "Tombol atas mengganti antara 3D dan peta datar. ") + (!mouse.matches ? tr("In 3D, twist the map with two fingers to turn it, or slide both up or down to tilt it.", "Di 3D, putar dua jari di peta untuk memutarnya, atau geser keduanya ke atas atau bawah untuk memiringkannya.")
    : /Mac/.test(navigator.platform) ? tr("In 3D, right-click and drag the map to turn and tilt it, or hold Control and drag.", "Di 3D, klik kanan lalu geser peta untuk memutar dan memiringkannya, atau tahan Control lalu geser.") : tr("In 3D, right-click and drag the map to turn and tilt it.", "Di 3D, klik kanan lalu geser peta untuk memutar dan memiringkannya.")) + tr(" You can also drag the compass, or press it to face north.", " Kamu juga bisa menggeser kompas, atau menekannya untuk menghadap utara.") },
  { id: "look", group: C, icon: BUS, name: ["Bus style", "Tampilan bus"], line: ["Simple icons, or 3D", "Ikon sederhana atau 3D"], at: [["#opts.on #o-look"]],
    text: () => tr("Icons show the route number and are the lightest. Zoomed out they are dots. 3D shows each bus as it really looks, and downloads 3 MB the first time.", "Ikon menampilkan nomor rute dan paling ringan. Kalau peta diperkecil, bus menjadi titik. 3D menampilkan bus seperti aslinya, dan mengunduh 3 MB saat pertama kali.") },
  { id: "options", group: C, icon: '<path d="M3 6.500h7m5 0h2M3 13.500h2m5 0h7"/><circle cx="12.500" cy="6.500" r="2"/><circle cx="7.500" cy="13.500" r="2"/>', name: ["Map options", "Opsi peta"], line: ["What the map shows", "Apa yang tampil di peta"], at: [["#opts.on"]],
    text: () => tr("Choose which buses and stops the map shows, and hide the cameras or the weather. Each row says how much data it uses. You can open this guide again here.", "Pilih bus dan halte yang tampil di peta, dan sembunyikan kamera atau cuaca. Setiap baris menyebutkan pemakaian kuotanya. Panduan ini juga bisa dibuka lagi di sini.") },
  { id: "language", group: C, icon: '<circle cx="10" cy="10" r="7.500"/><path d="M2.500 10h15M10 2.500c5 4.500 5 10.500 0 15-5-4.500-5-10.500 0-15"/>', name: ["Language and dark mode", "Bahasa dan mode gelap"], line: ["English or Indonesian, light or dark", "Indonesia atau Inggris, terang atau gelap"], at: [["#c-lang", "#c-theme"], ["#opts.on #lang", "#opts.on #theme"]],
    text: () => tr("Switch between English and Indonesian here, and between light and dark. What you have open stays open.", "Ganti antara bahasa Indonesia dan Inggris di sini, juga antara mode terang dan gelap. Yang sedang kamu buka tetap terbuka.") },
  { id: "room", group: C, icon: '<rect x="3" y="4" width="14" height="12" rx="2.500"/><path d="M8 4v12"/>', name: ["More room for the map", "Peta lebih luas"], line: ["Hide the panel, or see the whole city", "Sembunyikan panel, atau lihat seluruh kota"], at: [['#side [data-act="hide"]']],
    text: () => (phone.matches ? tr("Drag the panel up or down, or hide it with this button.", "Geser panel ke atas atau ke bawah, atau sembunyikan dengan tombol ini.") : tr("Hide the panel with this button. A button at the top left brings it back.", "Sembunyikan panel dengan tombol ini. Tombol di kiri atas memunculkannya lagi.")) + tr(" The square button on the map shows the whole city.", " Tombol kotak di peta menampilkan seluruh kota.") },
  { id: "behind", group: E, icon: '<circle cx="10" cy="10" r="7.500"/><path d="M10 9v5M10 6.300v.1"/>', name: ["Why buses run a little behind", "Kenapa posisi bus sedikit terlambat"], line: ["About a minute, so they glide", "Sekitar semenit, supaya geraknya mulus"], at: [["#side .howlive:not(.off)"]],
    text: () => tr("The map collects positions in rounds, then glides each bus to its newest spot so it doesn't jump. A bus you open is only about 12 seconds behind.", "Peta mengumpulkan posisi secara bergiliran, lalu menggeser tiap bus ke posisi terbarunya supaya tidak melompat. Posisi bus yang kamu buka hanya terlambat sekitar 12 detik.") },
  { id: "sources", group: E, icon: '<path d="M4 4.500h4.500A1.500 1.500 0 0 1 10 6a1.500 1.500 0 0 1 1.500-1.500H16v11h-4.500A1.500 1.500 0 0 0 10 17a1.500 1.500 0 0 0-1.500-1.500H4zM10 6v11"/>', name: ["Where the data comes from", "Dari mana datanya"], line: ["Every source, and how fresh it is", "Semua sumber, dan seberapa baru"], at: [["#c-src", "#c-git"]], text: () => document.getElementById("c-git")!.offsetParent ? tr("The top button shows where each part of the map comes from. The one below it opens this map's code on GitHub. If you like the map, give it a star there.", "Tombol atas menampilkan asal setiap bagian peta. Tombol di bawahnya membuka kode peta ini di GitHub. Kalau kamu suka petanya, beri bintang di sana.") : tr("Tap this button to see where each part of the map comes from. This map's code is on GitHub: the link is in Map options. If you like the map, give it a star there.", "Ketuk tombol ini untuk melihat asal setiap bagian peta. Kode peta ini ada di GitHub: linknya ada di Opsi peta. Kalau kamu suka petanya, beri bintang di sana.") },
];
const box = document.getElementById("guide") as HTMLDialogElement;
let H: Host, k = -1, timer = 0, top = 0;                 // k: the feature shown, -1: the question or the list; top: how far the list was scrolled
const icon = (d: string, s = 20) => `<i><svg width="${s}" height="${s}" viewBox="0 0 20 20" aria-hidden="true">${d}</svg></i>`;

const LOOKS: [Look, name: Words, tag: Words, line: Words][] = [["icon", ["Icons", "Ikon"], ["Light", "Ringan"], ["Saves data", "Hemat kuota"]], ["3d", ["3D", "3D"], ["Heavy", "Berat"], ["3 MB more to start", "Tambah 3 MB di awal"]]];
function ask() {
  box.className = "ask"; box.setAttribute("aria-label", tr("Welcome", "Selamat datang"));
  box.innerHTML = `<div class="hello" tabindex="-1" autofocus>${langSwitch()}<h1><b>${tr("Welcome", "Selamat datang")}.</b> ${tr("What would you like to do?", "Apa yang ingin kamu lakukan?")}</h1>
    <div class="looks" role="group" aria-labelledby="lookname"><b id="lookname">${tr("Bus style", "Tampilan bus")}</b>${LOOKS.map(([v, name, tag, line]) => `<button type="button" data-look="${v}"><img src="look-${v}.webp" alt="" width="480" height="222"><b>${tr(...name)} <span class="tag ${v}">${tr(...tag)}</span></b><small>${tr(...line)}</small></button>`).join("")}</div>
    <button type="button" class="pick" data-pick="trip">${icon(GO, 24)}<span><b>${tr("Plan a trip", "Rencanakan perjalanan")}</b><small>${tr("From A to B. Only the buses you need, so it uses the least data.", "Dari A ke B. Hanya bus yang kamu perlukan, jadi paling hemat kuota.")}</small></span></button>
    <button type="button" class="pick" data-pick="all">${icon(BUS, 24)}<span><b>${tr("See every bus", "Lihat semua bus")}</b><small>${tr("The whole city, about 1 MB a minute.", "Seluruh kota, sekitar 1 MB per menit.")}</small></span></button>
    <p>${tr("You can change this any time in Map options.", "Bisa diubah kapan saja di Opsi peta.")}</p><button type="button" class="skip" data-pick="skip">${tr("Skip", "Lewati")}</button></div>`;
  paintLooks();
}
const paintLooks = () => box.querySelectorAll<HTMLElement>("[data-look]").forEach(b => { const on = b.dataset.look === H.look(); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
function list() {
  const was = k; k = -1; clearInterval(timer); box.className = "ask"; box.setAttribute("aria-label", tr("What you can do", "Yang bisa kamu lakukan"));
  box.innerHTML = `<div class="hello can" tabindex="-1" autofocus><h1><b>${tr("What you can do", "Yang bisa kamu lakukan")}.</b> ${tr("Tap one to see it.", "Ketuk untuk melihatnya.")}</h1><div class="all">${[A, C, B, E].map(g => `<section><h2>${tr(...g)}</h2><div class="group">${
    ITEMS.map((t, i) => t.group !== g ? "" : `<button type="button" class="row" data-go="${i}">${icon(t.icon)}<span class="main"><b>${tr(...t.name)}</b><small>${tr(...t.line)}</small></span><span class="chev"><svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="m7.500 4 6 6-6 6"/></svg></span></button>`).join("")}</div></section>`).join("")}</div>
    <button type="button" class="next" data-go="end">${tr("Start using the map", "Mulai pakai peta")}</button></div>`;
  box.querySelector(".all")!.scrollTop = top;
  (was < 0 ? box.querySelector<HTMLElement>(".can") : box.querySelector<HTMLElement>(`[data-go="${was}"]`))!.focus({ preventScroll: true });
}
function show(i: number) {
  const t = ITEMS[i], last = i === ITEMS.length - 1; if (k < 0) top = box.querySelector(".all")?.scrollTop || 0;
  k = i; H.open(t.id); box.className = "tips"; box.setAttribute("aria-label", tr(...t.name));
  if (!box.querySelector(".hole")) box.innerHTML = `<div class="hole"></div><div class="tipcard"></div>`;
  box.querySelector(".tipcard")!.innerHTML = `<h2>${tr(...t.name)}</h2><button type="button" class="x" data-go="stay" aria-label="${tr("Close the guide and stay here", "Tutup panduan dan tetap di sini")}" title="${tr("Close the guide and stay here", "Tutup panduan dan tetap di sini")}"><svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg></button><p></p>
    <div class="nav"><button type="button" class="skip" data-go="list">${tr("All features", "Semua fitur")}</button><button type="button" class="next" data-go="${last ? "done" : i + 1}">${last ? tr("Done", "Selesai") : tr("Next", "Lanjut")}</button></div>`;
  place(); clearInterval(timer); timer = setInterval(place, 150);      // what it points at may still be loading, sliding or growing
  box.querySelector<HTMLElement>(".next")!.focus({ preventScroll: true });
}

// ============================== the tip, next to what it points at ==============================
interface Rect { l: number; t: number; r: number; b: number }
const M = 12;                                            // px: the least room to the edge of the screen
function seen(e: HTMLElement): Rect | null {             // the part of it that is on screen
  if (!e.offsetWidth || e.hidden || e.closest("[inert]") && !e.closest("#followbar")) return null;
  const q = e.getBoundingClientRect(), r = { l: Math.max(4, q.left), t: Math.max(4, q.top), r: Math.min(innerWidth - 4, q.right), b: Math.min(innerHeight - 4, q.bottom) }, s = e.closest(".scroll")?.getBoundingClientRect();
  if (s) { r.t = Math.max(r.t, s.top); r.b = Math.min(r.b, s.bottom - 6); }
  return r.r - r.l > 8 && r.b - r.t > 8 ? r : null;
}
function target(t: Item): Rect | null {
  for (const line of t.at) {
    const els = line.flatMap(s => [...document.querySelectorAll<HTMLElement>(s)]).filter(e => e.offsetWidth && !e.closest("[inert]"));
    if (t.scroll && els[0] && line !== LIVE) { const s = els[0].closest(".scroll"); if (s) { const by = els[0].getBoundingClientRect().top - s.getBoundingClientRect().top - 10; if (Math.abs(by) > 2) s.scrollTop += by; } }
    const rs = els.map(seen).filter((r): r is Rect => !!r);
    if (rs.length) return rs.reduce((a, r) => ({ l: Math.min(a.l, r.l), t: Math.min(a.t, r.t), r: Math.max(a.r, r.r), b: Math.max(a.b, r.b) }));
  }
  return null;
}
function place() {
  if (!box.open || k < 0) return;
  const t = ITEMS[k], hole = box.querySelector<HTMLElement>(".hole")!, tip = box.querySelector<HTMLElement>(".tipcard")!, p = tip.querySelector("p")!, text = t.text(), r = target(t); if (p.textContent !== text) p.textContent = text;
  const w = tip.offsetWidth, h = tip.offsetHeight, W = innerWidth, V = innerHeight, fit = (v: number, max: number) => Math.round(Math.max(M, Math.min(max - M, v)));
  let x = (W - w) / 2, y = (V - h) / 2;
  hole.classList.toggle("none", !r);
  if (!r) Object.assign(hole.style, { left: W / 2 + "px", top: V / 2 + "px", width: "0", height: "0" });      // nothing to point at (yet): the tip in the middle
  else {
    const g = 5, G = 14 + g, big = r.b - r.t > 90;
    Object.assign(hole.style, { left: r.l - g + "px", top: r.t - g + "px", width: r.r - r.l + 2 * g + "px", height: r.b - r.t + 2 * g + "px", borderRadius: (big ? 22 : Math.min(21, (r.b - r.t) / 2 + g)) + "px" });
    x = (r.l + r.r - w) / 2; y = r.t;                    // under it, above it, beside it, or else on its lower end
    if (r.b + G + h <= V - M) y = r.b + G; else if (r.t - G - h >= M) y = r.t - G - h;
    else if (r.r + G + w <= W - M) x = r.r + G; else if (r.l - G - w >= M) x = r.l - G - w; else y = r.b - h - 14;
  }
  tip.style.left = fit(x, W - w) + "px"; tip.style.top = fit(y, V - h) + "px"; requestAnimationFrame(() => box.classList.add("on"));      // from here on it slides
}

const end = () => { clearInterval(timer); if (k >= 0) H.stay(); k = -1; if (box.open) box.close(); box.innerHTML = ""; };
box.addEventListener("click", e => {
  const l = (e.target as Element).closest<HTMLElement>("[data-lang]"); if (l) { setLang(l.dataset.lang as Lang); ask(); box.querySelector<HTMLElement>(".langs .on")!.focus(); return; }
  const s = (e.target as Element).closest<HTMLElement>("[data-look]"); if (s) { H.setLook(s.dataset.look as Look); paintLooks(); return; }
  const b = (e.target as Element).closest<HTMLElement>("[data-pick],[data-go]"); if (!b) return; const to = b.dataset.go;
  if (to) { if (to === "end" || to === "stay") end(); else if (to === "done") { H.back(); end(); } else if (to === "list") { H.back(); list(); } else show(+to); return; }
  const what = b.dataset.pick as "trip" | "all" | "skip"; H.pick(what); if (what === "skip") end(); else list();
});
box.addEventListener("cancel", e => { e.preventDefault(); if (k >= 0) { H.back(); list(); } else { if (box.querySelector("[data-pick]")) H.pick("skip"); end(); } });      // Esc, or Android's back: one level up
box.addEventListener("close", () => { if (box.innerHTML && !box.open) end(); });      // the browser may close it itself on a second Esc
addEventListener("resize", place);
export function startGuide(host: Host, first: boolean) { H = host; top = 0; k = -1; first ? ask() : list(); if (!box.open) box.showModal(); }
export const guiding = () => box.open;
