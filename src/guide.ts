// The guide. First visit: one question (plan a trip, or see every bus), then the list of everything the map can do. "Show the guide" in Map options opens the list.
// Tap a line and app.ts opens the real thing (Host.open); a tip points at it. Then back to the list, on to the next, or close the guide and stay there.
// A new feature needs a line in ITEMS, and a case in showMe() in app.ts if it isn't on the first page.
export type Feature = "trip" | "fare" | "near" | "stop" | "search" | "route" | "diagram" | "bus" | "camera" | "follow" | "weather" | "three" | "options" | "room" | "behind" | "sources";
interface Host {
  pick: (what: "trip" | "all" | "skip") => void;         // what was chosen on the first visit
  open: (what: Feature) => void;                         // go there; the tip finds it once it is on screen
  back: () => void;                                      // to where the visitor was before the first `open`
  stay: () => void;                                      // the guide was closed on a tip: keep what is open
  example: () => string;                                 // the example trip, when that is what the planner shows
}
// at: what the tip points at, one box around all of them; the first line that is on screen counts. scroll: bring it to the top of the panel
interface Item { id: Feature; group: string; icon: string; name: string; line: string; at: string[][]; scroll?: boolean; text: () => string }
const phone = matchMedia("(max-width: 760px)"), tight = matchMedia("(max-width: 1100px)"), mouse = matchMedia("(hover: hover)");
const GO = '<circle cx="5" cy="15" r="2"/><circle cx="15" cy="5" r="2"/><path d="M7 15h5.500a2.500 2.500 0 0 0 0-5h-5a2.500 2.500 0 0 1 0-5H13"/>', BUS = '<path d="M4 14.500V5.500A2 2 0 0 1 6 3.500h8a2 2 0 0 1 2 2v9zM4 10h12M6.500 14.500v2m7-2v2"/>';
const A = "Getting there", B = "Buses and routes", C = "The map", E = "Good to know", LIVE = ["#side .live"];
const ITEMS: Item[] = [
  { id: "trip", group: A, icon: GO, name: "Plan a trip", line: "Which bus to take, the walk and the wait", at: [["#side .ab", "#side .opt.on"]],
    text: () => H.example() + "Type a place, paste a Google Maps link, tap the map or use your location. Each way shows the walk, the wait and when you arrive." },
  { id: "fare", group: A, icon: '<rect x="2.500" y="5" width="15" height="10" rx="2"/><circle cx="10" cy="10" r="2.200"/>', name: "See the fare", line: "The whole trip, and what each bus adds", at: [[".fares"], ["#side .ab"]], scroll: true,
    text: () => "Tap a way to go to see its steps and its price, bus by bus. If a price isn't certain, it says so." },
  { id: "near", group: A, icon: '<path d="m16.500 3.500-5.700 13-2-5.300-5.300-2z"/>', name: "Stops near me", line: "The next buses around you", at: [["#side .cards .group:first-child"]],
    text: () => H.example() + "See the closest stops, the walk there and the next buses. A crossed-out bus leaves before you get there." + (mouse.matches ? " Point at a stop in the list to find it on the map, or the other way round." : "") },
  { id: "stop", group: A, icon: '<circle cx="10" cy="10" r="7.500"/><path d="M10 5.500V10l3 2"/>', name: "Next buses at a stop", line: "How many minutes until your bus", at: [["#side .board"]],
    text: () => "Tap a stop on the map, or search for its name. A green dot means a real bus is on its way." },
  { id: "search", group: A, icon: '<circle cx="8.500" cy="8.500" r="5.500"/><path d="m13 13 4 4"/>', name: "Search", line: "A route number, a place or a stop", at: [["#side .search"]], text: () => "Type 6A, Ragunan or the name of your stop." },
  { id: "route", group: B, icon: BUS, name: "Open a route", line: "Its live buses and timetable", at: [["#side h1", "#side .live"]], text: () => "Tap a line on the map, or pick a service and then a route. Its timetable is below the live buses." },
  { id: "diagram", group: B, icon: '<path d="M10 2.500v1m0 3.500v1.500m0 3.500v1.500"/><circle cx="10" cy="5" r="2"/><circle cx="10" cy="10" r="2"/><circle cx="10" cy="15" r="2"/>', name: "Route map", line: "Every bus on the line, and when it arrives", at: [["#side2"]],
    text: () => `${tight.matches ? "Tap “Show route map” on a route to open this. " : ""}See each bus and when it reaches the next stops. Tap Original for Transjakarta's own map.` },
  { id: "bus", group: B, icon: '<path d="M10 17.500s5.500-5 5.500-9.500a5.500 5.500 0 0 0-11 0c0 4.500 5.500 9.500 5.500 9.500z"/><circle cx="10" cy="8" r="1.800"/>', name: "Open a bus", line: "Next stop, speed and type of bus", at: [["#side .info"], LIVE], scroll: true,
    text: () => "Tap any bus on the map or in a route's list. Its details are below the camera." },
  { id: "camera", group: B, icon: '<path d="M3 7.500 13.500 4l1.500 4.500L4.500 12zM8 11l1 3v3H4"/>', name: "Traffic cameras", line: "Watch the road ahead of a bus", at: [["#side .ride"], ["#side .camgap"], LIVE], scroll: true,
    text: () => "Tap play to watch live. Once the bus has passed, the next camera takes over. You can also tap any camera on the map." },
  { id: "follow", group: B, icon: '<path d="m10 3 5.500 13.500L10 13.500l-5.500 3z"/>', name: "Follow a bus", line: "The map moves along with it", at: [["#followbar.on"], LIVE], text: () => "Tap Follow on a bus. The map can turn with the bus or stay fixed." },
  { id: "weather", group: C, icon: '<path d="M6 15.500a3.500 3.500 0 0 1 0-7 4.500 4.500 0 0 1 8.700 1.200A3 3 0 0 1 14.500 15.500z"/>', name: "Weather", line: "Storm warnings and the next hours", at: [["#opts.on label:has(#showwx)"], ["#wxtime:not(.nofit)"]],
    text: () => document.querySelector("#opts.on") ? "Turn this on to see the forecast on the map. Storm warnings from BMKG always show." : "Pick a time to see the forecast, or tap an area on the map. Storm warnings from BMKG show on the map too." },
  { id: "three", group: C, icon: '<path d="m10 2.500 6.500 3.700v7.600L10 17.500l-6.500-3.700V6.200zM3.500 6.200 10 10l6.500-3.800M10 10v7.500"/>', name: "3D view", line: "Buildings and buses in 3D", at: [["#c-3d", "#c-north"]], text: () => "The top button switches between 3D and the flat map. Drag the compass below it to look around, or tap it to face north." },
  { id: "options", group: C, icon: '<path d="M3 6.500h7m5 0h2M3 13.500h2m5 0h7"/><circle cx="12.500" cy="6.500" r="2"/><circle cx="7.500" cy="13.500" r="2"/>', name: "Map options", line: "Dark mode, and what the map shows", at: [["#opts.on"]],
    text: () => "Turn all buses, stops, cameras and weather on or off. Fewer buses saves data and battery. You can open this guide again here." },
  { id: "room", group: C, icon: '<rect x="3" y="4" width="14" height="12" rx="2.500"/><path d="M8 4v12"/>', name: "More room for the map", line: "Hide the panel, or see the whole city", at: [['#side [data-act="hide"]']],
    text: () => (phone.matches ? "Drag the panel up or down, or hide it with this button." : "Hide the panel with this button. A button at the top left brings it back.") + " The square button on the map shows the whole city." },
  { id: "behind", group: E, icon: '<circle cx="10" cy="10" r="7.500"/><path d="M10 9v5M10 6.300v.1"/>', name: "Why buses run a little behind", line: "About a minute, so they glide", at: [["#side .howlive"]],
    text: () => "The map collects positions in rounds, then glides each bus to its newest spot so it doesn't jump. A bus you open is only about 12 seconds behind." },
  { id: "sources", group: E, icon: '<path d="M4 4.500h4.500A1.500 1.500 0 0 1 10 6a1.500 1.500 0 0 1 1.500-1.500H16v11h-4.500A1.500 1.500 0 0 0 10 17a1.500 1.500 0 0 0-1.500-1.500H4zM10 6v11"/>', name: "Where the data comes from", line: "Every source, and how fresh it is", at: [["#c-src"]], text: () => "Tap this button to see where each part of the map comes from." },
];
const box = document.getElementById("guide") as HTMLDialogElement;
let H: Host, k = -1, timer = 0, top = 0;                 // k: the feature shown, -1: the question or the list; top: how far the list was scrolled
const icon = (d: string, s = 20) => `<i><svg width="${s}" height="${s}" viewBox="0 0 20 20" aria-hidden="true">${d}</svg></i>`;

function ask() {
  box.className = "ask"; box.setAttribute("aria-label", "Welcome");
  box.innerHTML = `<div class="hello" tabindex="-1" autofocus><h1><b>Welcome.</b> What would you like to do?</h1>
    <button type="button" class="pick" data-pick="trip">${icon(GO, 24)}<span><b>Plan a trip</b><small>Get from A to B. Shows only the buses you need, so it's light on data and battery.</small></span></button>
    <button type="button" class="pick" data-pick="all">${icon(BUS, 24)}<span><b>See every bus</b><small>The whole city live, thousands of buses. Uses more data and battery.</small></span></button>
    <p>You can change this any time in Map options.</p><button type="button" class="skip" data-pick="skip">Skip</button></div>`;
}
function list() {
  const was = k; k = -1; clearInterval(timer); box.className = "ask"; box.setAttribute("aria-label", "What you can do");
  box.innerHTML = `<div class="hello can" tabindex="-1" autofocus><h1><b>What you can do.</b> Tap one to see it.</h1><div class="all">${[A, C, B, E].map(g => `<section><h2>${g}</h2><div class="group">${
    ITEMS.map((t, i) => t.group !== g ? "" : `<button type="button" class="row" data-go="${i}">${icon(t.icon)}<span class="main"><b>${t.name}</b><small>${t.line}</small></span><span class="chev"><svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="m7.500 4 6 6-6 6"/></svg></span></button>`).join("")}</div></section>`).join("")}</div>
    <button type="button" class="next" data-go="end">Start using the map</button></div>`;
  box.querySelector(".all")!.scrollTop = top;
  (was < 0 ? box.querySelector<HTMLElement>(".can") : box.querySelector<HTMLElement>(`[data-go="${was}"]`))!.focus({ preventScroll: true });
}
function show(i: number) {
  const t = ITEMS[i], last = i === ITEMS.length - 1; if (k < 0) top = box.querySelector(".all")?.scrollTop || 0;
  k = i; H.open(t.id); box.className = "tips"; box.setAttribute("aria-label", t.name);
  if (!box.querySelector(".hole")) box.innerHTML = `<div class="hole"></div><div class="tipcard"></div>`;
  box.querySelector(".tipcard")!.innerHTML = `<h2>${t.name}</h2><button type="button" class="x" data-go="stay" aria-label="Close the guide and stay here" title="Close the guide and stay here"><svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg></button><p></p>
    <div class="nav"><button type="button" class="skip" data-go="list">All features</button><button type="button" class="next" data-go="${last ? "done" : i + 1}">${last ? "Done" : "Next"}</button></div>`;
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
  const b = (e.target as Element).closest<HTMLElement>("[data-pick],[data-go]"); if (!b) return; const to = b.dataset.go;
  if (to) { if (to === "end" || to === "stay") end(); else if (to === "done") { H.back(); end(); } else if (to === "list") { H.back(); list(); } else show(+to); return; }
  const what = b.dataset.pick as "trip" | "all" | "skip"; H.pick(what); if (what === "skip") end(); else list();
});
box.addEventListener("cancel", e => { e.preventDefault(); if (k >= 0) { H.back(); list(); } else { if (box.querySelector("[data-pick]")) H.pick("skip"); end(); } });      // Esc, or Android's back: one level up
box.addEventListener("close", () => { if (box.innerHTML && !box.open) end(); });      // the browser may close it itself on a second Esc
addEventListener("resize", place);
export function startGuide(host: Host, first: boolean) { H = host; top = 0; k = -1; first ? ask() : list(); if (!box.open) box.showModal(); }
export const guiding = () => box.open;
