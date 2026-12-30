// What shows while something loads: grey shapes where a list will appear, and a small pink bus on its line for the map, the cameras and
// the official route maps (owner's pick, 2026-12-29). The first screen's own shapes are in index.html, so they don't wait for this code.
// Everything here fades in a moment late (styles.css), so something that loads quickly shows none of it.
import { calm } from "./map.js";

export const LINE = document.querySelector("#maploading .ln")!.outerHTML;      // drawn once, in index.html
const said = (what: string) => what && `<span class="vh">${what}</span>`;      // for screen readers
const bar = (w: number) => `<i class="bone" style="width:${w}%"></i>`;
const WIDE = [[62, 84], [48, 70], [70, 58], [54, 78]];

// Rows to stand in for a list. box: a square in front, as wide as what comes there (0: none)
export const greyRows = (n: number, what: string, box = 58) => said(what) + WIDE.slice(0, n).map(([a, b]) => `<div class="row sk" aria-hidden="true">${box ? `<i class="bone" style="width:${box}px;height:${box > 40 ? 23 : box}px;border-radius:${box > 40 ? 8 : 10}px"></i>` : ""}<span class="main">${bar(a)}${bar(b)}</span></div>`).join("");
// Stops near me: cards of a stop with its next buses
export const greyCards = (what: string) => said(what) + [2, 3].map(n => `<div class="group sk" aria-hidden="true"><div class="row stopcard"><span class="main">${bar(58)}${bar(30)}</span><i class="bone" style="width:64px;height:26px;border-radius:9px"></i></div>${greyRows(n, "").replace(/ sk"/g, '"')}</div>`).join("");
// The trip planner's ways to go
export const greyWays = (what: string) => said(what) + `<div class="group sk" aria-hidden="true">${[[34, 88], [28, 100], [38, 74]].map(([a, b]) => `<div class="opt"><span class="t">${bar(a)}${bar(24)}</span><i class="bone" style="width:${b}%;height:20px;margin:9px 0 10px;border-radius:6px"></i>${bar(46)}</div>`).join("")}</div>`;

const still = (html?: string) => !!html && / sk"/.test(html);
// The real thing takes the place of grey shapes: it fades in
export const arrive = (el: Element, before: string | undefined, now: string) => { if (still(before) && !still(now) && !calm.matches) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: "ease-out" }); };
// The map has drawn itself for the first time (or takes very long: then what it has is better seen)
export function mapReady() { const el = document.getElementById("maploading"); if (!el || el.classList.contains("done")) return; el.classList.add("done"); setTimeout(() => el.remove(), 500); }
