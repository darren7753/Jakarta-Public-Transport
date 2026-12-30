// Choosing a spot on the map for the trip planner: a message that says what to do, a pin under the mouse, and a card that says what you tapped
// before anything is filled in. app.ts opens it, and tells it what is under the mouse or finger.
import { map, inset, pose, ease } from "./map.js";
import { onLang, tr } from "./lang.js";
import { far } from "./cctv.js";
import { areaAt, loadTrip, nameAt, pinIcon, placeName, stopsBy } from "./trip.js";
import type { End, Place } from "./trip.js";
import type { Spot } from "./walk.js";

const $ = (id: string) => document.getElementById(id)!, bar = $("pickbar"), card = $("pickcard"), pin = $("pin"), ghost = $("ghost"), mouse = matchMedia("(hover: hover)");
let which: End | null = null, at: Spot | null = null, place: Place | null = null, sub: (() => string) | null = null, moved = (move: boolean) => {}, asked = 0;
export const picking = () => which;
const start = () => which === "from", go = () => start() ? tr("Start here", "Mulai dari sini") : tr("Go here", "Ke sini");
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

function paint() {
  document.body.classList.toggle("picking", !!which); bar.hidden = !which; card.hidden = !place; pin.hidden = !at; if (!which) { ghost.hidden = true; return; }
  bar.innerHTML = `${pinIcon(24)}<span><b>${start() ? tr("Tap where you start", "Ketuk tempat berangkat") : tr("Tap where you want to go", "Ketuk tempat tujuan")}</b><small>${at ? tr("Tap again to change it", "Ketuk lagi untuk mengubah") : tr("A stop, a building or any street", "Halte, gedung, atau jalan mana saja")}</small></span><button type="button" data-act="cancel">${tr("Cancel", "Batal")}</button>`;
  if (place) card.innerHTML = `<b>${esc(placeName(place.name))}</b><small>${esc(sub!())}</small><button type="button" data-act="ok">${go()}</button>`;
  put();
}
const put = () => { if (!at) return; const p = map.project([at[1], at[0]]); pin.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; };
map.on("move", put);
onLang(() => { if (which) paint(); });

let done: (w: End, p: Place) => void = () => {}, left = () => {};
// layout: the map's free part changed, so work it out again; ok: a spot was chosen; cancel: none was
export const initSpot = (h: { layout: (move: boolean) => void; ok: (w: End, p: Place) => void; cancel: () => void }) => { moved = h.layout; done = h.ok; left = h.cancel; };
export function openSpot(w: End) { which = w; at = place = null; paint(); moved(true); }
export function closeSpot() { if (!which) return; which = at = place = null; asked++; paint(); moved(true); }
// What was tapped: a stop, or any other point, which gets the name of what is there
export async function dropPin(p: Spot, stop?: { name: string; ids: string[]; sub: () => string }) {
  const n = ++asked; at = p; place = null; ghost.hidden = true; paint(); await loadTrip(); if (n !== asked) return;
  if (stop) { place = { name: stop.name, at: p, stops: stop.ids }; sub = stop.sub; }
  else {
    const near = stopsBy(p, 1)[0], area = areaAt(p), name = nameAt(p); place = { name, at: p };
    sub = () => [area === name ? "" : area, near ? near.e.name === name ? tr(`${far(near.m)} from the stop`, `${far(near.m)} dari halte`) : `${tr("closest stop", "halte terdekat")} ${near.e.name}, ${far(near.m)}` : ""].filter(Boolean).join(" · ").replace(/^./, c => c.toUpperCase()) || tr("On the map", "Di peta");
  }
  paint(); moved(false);
  const q = map.project([p[1], p[0]]), top = bar.getBoundingClientRect().bottom + 56, end = card.getBoundingClientRect().top - 16;      // not under the message or the card
  if (q.y < top || q.y > end) map.easeTo({ center: [p[1], p[0]], ...pose(), duration: 500, easing: ease });
  card.querySelector("button")!.focus({ preventScroll: true });
}
// The pin under the mouse, until one is placed. On a stop it says which one
export function hoverPin(p: { x: number; y: number } | null, name?: string) {
  ghost.hidden = !p || !!at || !which || !mouse.matches; if (ghost.hidden) return;
  const say = name || go(); if (ghost.lastElementChild!.textContent !== say) ghost.lastElementChild!.textContent = say;
  ghost.style.transform = `translate3d(${p!.x}px,${p!.y}px,0)`; ghost.classList.toggle("left", p!.x > innerWidth - inset.right - 260);
}
// How much of the map's bottom the card takes where the map is narrow, so the buttons beside it move up
export const cardRoom = () => place && innerWidth - inset.left - inset.right < 560 ? card.offsetHeight + 16 : 0;
bar.onclick = e => { if ((e.target as Element).closest("button")) left(); };
card.onclick = e => { if ((e.target as Element).closest("button") && place) done(which!, place); };

// ============================== the stop the mouse is on in a list ==============================
// A ring around it on the map, with its name. Both sides of a road can be one row: then each gets a ring
const lit = $("litstops"); let rings: Spot[] = [], later = 0;
const around = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 110800;
export function ringStops(at: Spot[], name = "") {        // name: only when the mouse is in the list; on the map the tooltip says it
  rings = []; at.forEach(p => { if (rings.length < 8 && !rings.some(r => around(r, p) < 40)) rings.push(p); });
  lit.innerHTML = rings.map((_, i) => `<i>${name && !i ? `<b>${esc(name)}</b>` : ""}</i>`).join(""); putRings();
  clearTimeout(later); if (name && rings.length && !rings.some(seen)) later = window.setTimeout(() => map.easeTo({ center: [rings[0][1], rings[0][0]], ...pose(), duration: 600, easing: ease }), 350);      // it is outside the map you see: go there, once the mouse rests on it
}
const seen = (p: Spot) => { const q = map.project([p[1], p[0]]); return q.x > inset.left + 12 && q.x < innerWidth - inset.right - 12 && q.y > inset.top + 12 && q.y < innerHeight - inset.bottom - 12; };
function putRings() {
  rings.forEach((p, i) => { const q = map.project([p[1], p[0]]), el = lit.children[i] as HTMLElement, b = el.firstElementChild as HTMLElement | null; el.style.transform = `translate3d(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px,0)`;
    if (!b) return; const w = b.offsetWidth / 2, x = Math.max(inset.left + 8 + w, Math.min(innerWidth - inset.right - 68 - w, q.x)) - q.x; b.style.transform = `translateX(calc(-50% + ${x.toFixed(1)}px))`; b.classList.toggle("under", q.y < inset.top + 60); });
}
map.on("move", putRings); addEventListener("resize", putRings);
