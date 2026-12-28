// The first visit: one question (plan a trip, or see every bus), then three tips on the real map. Skip is always there.
// It shows once; "Show the guide" in Map options brings it back.
interface Host {
  pick: (what: "trip" | "all" | "skip") => void;         // what was chosen
  ready: () => void;                                     // before each tip: the panel open, at a height where everything it points at can be seen
  map: () => DOMRect;                                    // the part of the map that can be seen
}
interface Tip { at: () => DOMRect | undefined; on?: "map"; title: string; text: string }
const box = document.getElementById("guide") as HTMLDialogElement, all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)].filter(e => e.offsetWidth && !e.closest("[inert]"));
const around = (...s: string[]) => {                     // one box around all of these
  const r = s.flatMap(all).map(e => e.getBoundingClientRect()); if (!r.length) return undefined;
  const x = Math.min(...r.map(q => q.left)), y = Math.min(...r.map(q => q.top)); return new DOMRect(x, y, Math.max(...r.map(q => q.right)) - x, Math.max(...r.map(q => q.bottom)) - y);
};
let H: Host, tips: Tip[] = [], k = -1;

const behind = (who: string): Tip => ({ at: () => H.map(), on: "map", title: `Why ${who} run a little behind`,
  text: "The map collects positions in rounds, then glides each bus to its newest spot so it doesn't jump. That puts buses a minute or two behind the real ones. Open a bus and it's only about 12 seconds." });
const change: Tip = { at: () => around("#c-opts"), title: "Change your mind?", text: "Turn all buses on or off here. You can also open this guide again." };
const forTrip = (): Tip[] => [{ at: () => around("#side .ab"), title: "Where to?", text: "Type a place, paste a Google Maps link, or tap the map." }, behind("your buses"), change];
const forAll = (): Tip[] => [{ at: () => around("#side .search", '#side [data-act="trip"]'), title: "Find your way", text: "Search, plan a trip, or tap any line or bus on the map." }, behind("buses"), change];

const icon = (d: string) => `<i><svg width="24" height="24" viewBox="0 0 20 20" aria-hidden="true">${d}</svg></i>`;
function ask() {
  k = -1; box.className = "ask"; box.setAttribute("aria-label", "Welcome");
  box.innerHTML = `<div class="hello" tabindex="-1" autofocus><h1><b>Welcome.</b> What would you like to do?</h1>
    <button type="button" class="pick" data-pick="trip">${icon('<circle cx="5" cy="15" r="2"/><circle cx="15" cy="5" r="2"/><path d="M7 15h5.500a2.500 2.500 0 0 0 0-5h-5a2.500 2.500 0 0 1 0-5H13"/>')}<span><b>Plan a trip</b><small>Get from A to B. Shows only the buses you need, so it's light on data and battery.</small></span></button>
    <button type="button" class="pick" data-pick="all">${icon('<path d="M4 14.500V5.500A2 2 0 0 1 6 3.500h8a2 2 0 0 1 2 2v9zM4 10h12M6.500 14.500v2m7-2v2"/>')}<span><b>See every bus</b><small>The whole city live, thousands of buses. Uses more data and battery.</small></span></button>
    <p>You can change this any time in Map options.</p><button type="button" class="skip" data-pick="skip">Skip</button></div>`;
}
function show(i: number) {
  k = i; const t = tips[i], last = i === tips.length - 1;
  H.ready(); box.className = "tips"; box.setAttribute("aria-label", t.title);
  if (!box.querySelector(".hole")) box.innerHTML = `<div class="hole"></div><div class="tipcard"></div>`;
  box.querySelector(".tipcard")!.innerHTML = `<h2>${t.title}</h2><p>${t.text}</p><div class="nav"><span class="dots" role="img" aria-label="Tip ${i + 1} of ${tips.length}">${tips.map((_, j) => `<i class="${j === i ? "on" : ""}"></i>`).join("")}</span>${last ? "" : `<button type="button" class="skip" data-to="end">Skip</button>`}<button type="button" class="next" data-to="${last ? "end" : i + 1}">${last ? "Done" : "Next"}</button></div>`;
  place(); [150, 450, 700].forEach(ms => setTimeout(place, ms));      // the panel may still be sliding
  box.querySelector<HTMLElement>(".next")!.focus({ preventScroll: true });
}
function place() {
  if (!box.open || k < 0) return;
  const t = tips[k], r = t.at(), hole = box.querySelector<HTMLElement>(".hole")!, tip = box.querySelector<HTMLElement>(".tipcard")!, p = t.on ? 0 : 5;
  hole.hidden = !r; if (!r) { tip.style.left = (innerWidth - tip.offsetWidth) / 2 + "px"; tip.style.top = (innerHeight - tip.offsetHeight) / 2 + "px"; return; }
  Object.assign(hole.style, { left: r.x - p + "px", top: r.y - p + "px", width: r.width + 2 * p + "px", height: r.height + 2 * p + "px", borderRadius: (t.on ? 24 : Math.min(21, r.height / 2 + p)) + "px" });
  const w = tip.offsetWidth, h = tip.offsetHeight, fit = (v: number, max: number) => Math.round(Math.max(12, Math.min(max - 12, v)));
  let x = r.x + r.width / 2 - w / 2, y = r.bottom + 14;    // under it, above it, or beside it; for the map: at its bottom edge when there is no room under it
  if (y + h > innerHeight - 12) { if (t.on) y = r.bottom - h - 24; else if (r.y - h - 14 >= 12) y = r.y - h - 14; else { y = r.y; x = r.x - w - 14 >= 12 ? r.x - w - 14 : r.right + 14; } }
  tip.style.left = fit(x, innerWidth - w) + "px"; tip.style.top = fit(y, innerHeight - h) + "px";
}
const end = () => { k = -1; box.close(); box.innerHTML = ""; };
box.addEventListener("click", e => {
  const b = (e.target as Element).closest<HTMLElement>("[data-pick],[data-to]"); if (!b) return;
  if (b.dataset.to) { b.dataset.to === "end" ? end() : show(+b.dataset.to); return; }
  const what = b.dataset.pick as "trip" | "all" | "skip"; H.pick(what);
  if (what === "skip") { end(); return; }
  tips = what === "trip" ? forTrip() : forAll(); show(0);
});
box.addEventListener("cancel", e => { e.preventDefault(); if (k < 0) H.pick("skip"); end(); });      // Esc, or Android's back
addEventListener("resize", place);
export function startGuide(host: Host) { H = host; ask(); if (!box.open) box.showModal(); }
export const guiding = () => box.open;
