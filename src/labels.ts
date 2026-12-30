// What each round button on the right does, on a small card beside it (owner's pick, 2026-12-29): a name, and a line where the name alone
// says too little. For the mouse and the keyboard; a finger has nothing to hover with. GitHub's card is blue and asks for a star.
import { onLang, tr } from "./lang.js";

type Card = [name: string, line?: string];
const STAR = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.800l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/></svg>';
const column = document.getElementById("controls")!, box = document.createElement("div");
box.id = "label"; box.setAttribute("aria-hidden", "true");      // the buttons carry their own names for screen readers

// One tip beside Map options for someone who skipped the welcome screen: the guide is in there (owner's pick, 2026-12-29). It can only come
// right after that Skip, so once per browser. It leaves with a press on it, or as soon as something else is opened.
let tour: HTMLElement | null = null;
export function showTour(open: () => void) {
  if (tour) return;
  const el = tour = document.createElement("div"), opts = document.getElementById("c-opts")!; el.id = "tour"; el.setAttribute("role", "status");
  const paint = () => { el.innerHTML = `<span><b>${tr("Want a look around?", "Mau lihat-lihat dulu?")}</b><small>${tr("The guide is in here", "Panduannya ada di sini")}</small></span><button type="button" class="go">${tr("Show me", "Lihat")}</button><button type="button" class="x" aria-label="${tr("Close", "Tutup")}"><svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>`; place(); };
  const place = () => {                                  // its arrow points at the button; the tip itself stays within the column
    if (tour !== el) return;
    const c = column.getBoundingClientRect(), r = opts.getBoundingClientRect(), h = el.offsetHeight, y = r.top - c.top + r.height / 2, top = Math.max(0, Math.min(c.height - h, y - h / 2));
    el.style.top = Math.round(top) + "px"; el.style.setProperty("--y", Math.round(y - top) + "px");
  };
  const end = () => { if (tour !== el) return; tour = null; el.classList.remove("on"); setTimeout(() => el.remove(), 300); document.removeEventListener("click", away); removeEventListener("resize", place); };
  const away = (e: MouseEvent) => { const b = (e.target as Element).closest("button, a, input"); if (b && !el.contains(b) && !["c-in", "c-out", "c-lang", "c-theme"].includes(b.id)) end(); };
  el.onclick = e => { const b = (e.target as Element).closest("button"); if (!b) return; end(); if (b.className === "go") open(); };
  column.append(el); paint(); onLang(paint); addEventListener("resize", place);
  setTimeout(() => { el.classList.add("on"); document.addEventListener("click", away); }, 500);      // after the welcome screen has gone, and not for the press that closed it
}

// busy: something else is said there already (the guide, an open card)
export function initLabels(now: { tilted: () => boolean; dark: () => boolean; route: () => boolean; busy: () => boolean }) {
  const says: Record<string, () => Card> = {
    "c-route": () => now.route() ? [tr("Show this route", "Lihat rute ini"), tr("From one end to the other", "Dari ujung ke ujung")] : [tr("Show your trip", "Lihat perjalanan kamu"), tr("From start to finish", "Dari awal sampai tujuan")],
    "c-home": () => [tr("Show all routes", "Lihat semua rute"), tr("The whole network at once", "Seluruh jaringan sekaligus")],
    "c-3d": () => now.tilted() ? [tr("Flat map", "Peta datar"), tr("Straight from above", "Dilihat tepat dari atas")] : [tr("3D view", "Tampilan 3D"), tr("Tilt the map, raise the buildings.<br>Right-click and drag to turn it", "Miringkan peta, munculkan gedung.<br>Klik kanan lalu geser untuk memutar")],
    "c-north": () => [tr("Compass", "Kompas"), tr("Click to face north. To turn the map,<br>drag this, or right-click and drag the map", "Klik untuk ke utara. Untuk memutar peta,<br>geser ini, atau klik kanan lalu geser peta")],
    "c-in": () => [tr("Zoom in", "Perbesar")], "c-out": () => [tr("Zoom out", "Perkecil")],
    "c-lang": () => [tr("Switch to Indonesian", "Ganti ke bahasa Inggris")],
    "c-theme": () => now.dark() ? [tr("Light mode", "Mode terang"), tr("Easier to read in daylight", "Lebih jelas di siang hari")] : [tr("Dark mode", "Mode gelap"), tr("Easier on the eyes at night", "Lebih nyaman di malam hari")],
    "c-opts": () => [tr("Map options", "Opsi peta"), tr("Buses, stops, cameras, weather", "Bus, halte, kamera, cuaca")],
    "c-src": () => [tr("Sources", "Sumber data"), tr("Where the map's data comes from", "Asal data di peta ini")],
    "c-git": () => [tr("Like this map? Give it a star", "Suka peta ini? Beri bintang"), tr("It's free, and helps others<br>find this map on GitHub", "Gratis, dan membantu orang lain<br>menemukan peta ini di GitHub")],
  };
  let at: HTMLElement | null = null, timer = 0;
  const hide = () => { clearTimeout(timer); at = null; box.classList.remove("on"); };
  const show = (b: HTMLElement) => {
    clearTimeout(timer); if (now.busy() || !b.offsetWidth || tour && b.id === "c-opts") { hide(); return; }
    const [name, line] = says[b.id](), star = b.id === "c-git", html = `${star ? STAR : ""}<span><b>${name}</b>${line ? `<small>${line}</small>` : ""}</span>`;
    at = b; box.classList.toggle("star", star); if (box._h !== html) { box._h = html; box.innerHTML = html; }
    const c = column.getBoundingClientRect(), r = b.getBoundingClientRect(), h = box.offsetHeight;      // in the middle of its button, but never past the ends of the column
    box.style.top = Math.round(Math.max(0, Math.min(c.height - h, r.top - c.top + (r.height - h) / 2))) + "px"; box.classList.add("on");
  };
  const buttonOf = (e: Event) => (e.target as Element).closest<HTMLElement>(".ctl :is(button, a)");
  column.append(box);
  column.addEventListener("pointerover", e => {
    const b = buttonOf(e); if (e.pointerType !== "mouse" || e.buttons || b === at && b) { if (b) clearTimeout(timer); return; }
    clearTimeout(timer); timer = b ? setTimeout(show, at ? 0 : 90, b) : setTimeout(hide, 120);      // the gap between two buttons doesn't make it blink
  });
  column.addEventListener("pointerleave", hide);
  column.addEventListener("pointerdown", e => { if (buttonOf(e)?.id === "c-north") hide(); });      // it is being turned
  column.addEventListener("click", e => { const b = buttonOf(e); if (b && b === at) show(b); });      // it may do something else now: 3D is 2D, dark is light
  column.addEventListener("focusin", e => { const b = buttonOf(e); if (b?.matches(":focus-visible")) show(b); });
  column.addEventListener("focusout", hide);
  addEventListener("keydown", e => { if (e.key === "Escape") hide(); }); addEventListener("blur", hide);
}
