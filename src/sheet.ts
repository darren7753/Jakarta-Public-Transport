// The phone's bottom panel: low (mostly map), half, or full (mostly details). Drag it by its handle or anywhere on it, or tap the handle.
// In low and half the panel's own content doesn't scroll: dragging up makes the panel bigger first, like other map apps.
import { tr } from "./lang.js";

export type Stage = "low" | "half" | "full";
export const sheet = matchMedia("(max-width: 480px), (max-width: 760px) and (min-height: 481px)");      // the same rule in styles.css. A small phone on its side gets the panel beside the map
const side = document.getElementById("side")!, grab = document.getElementById("grab")!, TOP = 52;      // TOP: the map left above a full panel
let stage: Stage = "half", changed = (s: Stage) => {};
export const stageNow = () => stage;
const margin = () => parseFloat(getComputedStyle(side).bottom) || 8;
// How high each one is, in px. Low shows the heading of whatever is open.
function height(s: Stage) {
  const full = innerHeight - TOP - margin(), half = Math.min(full, Math.max(innerHeight * .5, 210));
  if (s !== "low") return Math.round(s === "full" ? full : half);
  const heads = side.querySelectorAll<HTMLElement>(".view:not([inert]) > .head"), h = heads[heads.length - 1];
  return Math.round(Math.min(half - 40, Math.max(96, h ? h.offsetTop + h.offsetHeight : 150)));
}
// How much of the map's bottom it covers. A full panel lies over the map without moving it.
export const covers = () => height(stage === "full" ? "half" : stage) + margin();
export function paintSheet() {
  if (!sheet.matches) return;
  document.documentElement.style.setProperty("--sheet", height(stage) + "px");
  side.classList.toggle("full", stage === "full");
  grab.setAttribute("aria-label", stage === "full" ? tr("Make the panel smaller", "Perkecil panel") : tr("Make the panel bigger", "Perbesar panel")); grab.title = grab.getAttribute("aria-label")!;
}
export function setStage(s: Stage) { if (!sheet.matches || s === stage) return; stage = s; paintSheet(); changed(s); }
export const onStage = (f: (s: Stage) => void) => { changed = f; };

interface Drag { x: number; y: number; h: number; on: boolean; at: [t: number, y: number][] }
let drag: Drag | null = null, tapped = true;
const begin = (x: number, y: number) => { drag = { x, y, h: side.offsetHeight, on: false, at: [] }; tapped = true; };
function moveTo(y: number, t: number) {
  const d = drag!; d.on = true; tapped = false; side.classList.add("dragging");
  d.at.push([t, y]); while (d.at.length > 2 && t - d.at[0][0] > 90) d.at.shift();
  document.documentElement.style.setProperty("--sheet", Math.round(Math.max(height("low"), Math.min(height("full"), d.h + d.y - y))) + "px");
}
function end() {
  const d = drag; drag = null; if (!d?.on) return;
  side.classList.remove("dragging");
  const a = d.at[0], b = d.at[d.at.length - 1], v = b[0] > a[0] ? (a[1] - b[1]) / (b[0] - a[0]) : 0, now = d.h + d.y - b[1], all: Stage[] = ["low", "half", "full"];      // v: px a millisecond, upwards
  const near = all.reduce((p, s) => Math.abs(height(s) - now) < Math.abs(height(p) - now) ? s : p);
  const next = Math.abs(v) < .4 ? near : v > 0 ? all.find(s => height(s) > now) || "full" : all.reverse().find(s => height(s) < now) || "low";      // a flick goes one further
  if (next === stage) paintSheet(); else setStage(next);
}
// Fingers: anywhere on the panel. When it is full, its content scrolls, and only pulling down from the very top moves the panel.
side.addEventListener("touchstart", e => { drag = null; if (sheet.matches && e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
side.addEventListener("touchmove", e => {
  if (!drag || e.touches.length > 1) return;
  const { clientX: x, clientY: y } = e.touches[0], dx = x - drag.x, dy = y - drag.y;
  if (!drag.on) {
    if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
    let el = e.target as HTMLElement | null, scrolled = false;
    for (; el && el !== side; el = el.parentElement) if (el.scrollTop > 0) scrolled = true;
    const inside = (e.target as Element).closest(".scroll");
    if (Math.abs(dx) > Math.abs(dy) || stage === "full" && inside && (dy < 0 || scrolled)) { drag = null; return; }
  }
  if (e.cancelable) e.preventDefault(); moveTo(y, e.timeStamp);
}, { passive: false });
side.addEventListener("touchend", end); side.addEventListener("touchcancel", end);
// A mouse (a narrow window): the handle
grab.addEventListener("pointerdown", e => { if (e.pointerType === "touch") return; grab.setPointerCapture(e.pointerId); begin(e.clientX, e.clientY); });
grab.addEventListener("pointermove", e => { if (drag && e.pointerType !== "touch" && (drag.on || Math.abs(e.clientY - drag.y) > 3)) moveTo(e.clientY, e.timeStamp); });
grab.addEventListener("pointerup", e => { if (e.pointerType !== "touch") end(); }); grab.addEventListener("pointercancel", end);
grab.addEventListener("click", () => { if (tapped) setStage(stage === "half" ? "full" : "half"); tapped = true; });
side.addEventListener("wheel", e => { if (sheet.matches && stage !== "full" && e.deltaY > 0) setStage("full"); }, { passive: true });
// Typing needs the room above the keyboard
side.addEventListener("focusin", e => { if ((e.target as Element).matches("input")) setStage("full"); });
