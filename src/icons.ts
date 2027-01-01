// Stop icons, shared by the map (as images) and the live line diagram (as inline SVG). 24 x 24 grid, solid shapes.
// From Material Design Icons (bus-multiple, bus-stop; Apache 2.0) and Temaki (transit-shelter; CC0).
import type { Map as MapLibreMap } from "maplibre-gl";
import type { StopKind } from "./types.js";
export const GEAR = '<path d="M8.604 3.598c.355 -1.463 2.437 -1.463 2.792 0a1.437 1.437 0 0 0 2.144 .888c1.286 -.783 2.758 .688 1.975 1.975a1.437 1.437 0 0 0 .887 2.143c1.463 .355 1.463 2.437 0 2.792a1.437 1.437 0 0 0 -.888 2.144c.783 1.286 -.688 2.758 -1.975 1.975a1.437 1.437 0 0 0 -2.143 .887c-.355 1.463 -2.437 1.463 -2.792 0a1.437 1.437 0 0 0 -2.144 -.888c-1.286 .783 -2.758 -.688 -1.975 -1.975a1.437 1.437 0 0 0 -.887 -2.143c-1.463 -.355 -1.463 -2.437 0 -2.792a1.437 1.437 0 0 0 .888 -2.144c-.783 -1.286 .688 -2.758 1.975 -1.975c.833 .507 1.913 .058 2.143 -.887z"/><circle cx="10" cy="10" r="2.5"/>';      // the Settings button, 20 x 20. From Tabler Icons (MIT)

export const STOP_GLYPH: Record<StopKind, string> = {
  terminal: '<path d="M10 5c-4.42 0-8 .5-8 4v10c0 .85.37 1.66 1 2.22V23c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h8v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1.78c.63-.56 1-1.37 1-2.22V9c0-3.5-3.58-4-8-4M5.5 20c-.83 0-1.5-.67-1.5-1.5S4.67 17 5.5 17s1.5.67 1.5 1.5S6.33 20 5.5 20m9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5s1.5.67 1.5 1.5s-.67 1.5-1.5 1.5m1.5-6H4V9h12zm6-9v10c0 .85-.37 1.66-1 2.22V19c0 .55-.45 1-1 1h-.12c.07-.32.12-.65.12-1V9c0-6-7-6-10-6c-.91 0-2.2 0-3.54.17C7.55 1.32 10.5 1 14 1c4.42 0 8 .5 8 4"/>',      // a row of buses
  station: '<path transform="scale(1.6)" d="M4 4v10H2V4H1V2h13v2zm1 7h8v3h-1v-2H6v2H5zm1-3h6v2.5H6z"/>',      // a platform shelter: BRT station
  stop: '<path d="M22 7v9c0 .71-.38 1.36-1 1.72v1.53c0 .41-.34.75-.75.75h-.5c-.41 0-.75-.34-.75-.75V18h-7v1.25c0 .41-.34.75-.75.75h-.5c-.41 0-.75-.34-.75-.75v-1.53c-.61-.36-1-1.01-1-1.72V7c0-3 3-3 6.5-3S22 4 22 7m-9 8c0-.55-.45-1-1-1s-1 .45-1 1s.45 1 1 1s1-.45 1-1m7 0c0-.55-.45-1-1-1s-1 .45-1 1s.45 1 1 1s1-.45 1-1m0-8h-9v4h9zM7 9.5C6.97 8.12 5.83 7 4.45 7.05A2.5 2.5 0 0 0 2 9.6A2.51 2.51 0 0 0 4 12v8h1v-8c1.18-.24 2-1.29 2-2.5"/>',      // a bus beside a stop sign: roadside stop
};
export const glyph = (kind: StopKind, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="fill:currentColor;stroke:none" aria-hidden="true">${STOP_GLYPH[kind]}</svg>`;
// BRT stations have G/H ids in the GTFS feed; everything else is a roadside stop
export const stopKind = (id: string, name: string, end?: boolean): StopKind => end || /^Term\./.test(name) ? "terminal" : /^[GH]/.test(id) ? "station" : "stop";

const tile = (kind: StopKind, bg: string, fg: string, edge: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 28 28" color="${fg}">
  <rect x="1.500" y="1.500" width="25" height="25" rx="${kind === "stop" ? 12.5 : 8}" fill="${bg}" stroke="${edge}" stroke-width="1.500"/>
  <g transform="translate(5 5) scale(.75)" fill="${fg}">${STOP_GLYPH[kind]}</g></svg>`;
// Adds "stop-light", "terminal-dark", ... to the map
export async function addStopImages(map: MapLibreMap) {
  const jobs: Promise<void>[] = [];
  for (const theme of ["light", "dark"]) for (const kind of Object.keys(STOP_GLYPH) as StopKind[]) {
    const d = theme === "dark", ink = d ? "#f5f5f7" : "#1d1d1f", paper = d ? "#2a2a2d" : "#ffffff", solid = kind === "terminal";
    const im = new Image(84, 84);
    im.src = "data:image/svg+xml," + encodeURIComponent(tile(kind, solid ? ink : paper, solid ? (d ? "#1d1d1f" : "#ffffff") : ink, solid ? paper : ink));
    jobs.push(im.decode().then(() => { const n = `${kind}-${theme}`; if (!map.hasImage(n)) map.addImage(n, im, { pixelRatio: 3 }); }));
  }
  await Promise.all(jobs);
}

// A traffic camera: our own drawing on the same 24 x 24 grid. On the map it is a round white tile like the stop signs;
// "cam-on" (blue ring) marks the camera the selected bus is showing.
export const CAM_GLYPH = '<g transform="translate(2.4 2.4)"><path d="M3 6.5 14 3l2 5.5L5 12z" fill="currentColor"/><path d="m14.6 4.8 3-1 1 3-3 1z" fill="currentColor"/>' +
  '<path d="m8.5 10.6 1 2.9V17H4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>';
export const camGlyph = (size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="fill:none;stroke:none" aria-hidden="true">${CAM_GLYPH}</svg>`;
export async function addCamImages(map: MapLibreMap) {
  const jobs: Promise<void>[] = [];
  for (const theme of ["light", "dark"]) for (const on of [false, true]) {
    const d = theme === "dark", ink = on ? (d ? "#3470ec" : "#1c5ddc") : d ? "#f5f5f7" : "#1d1d1f", paper = d ? "#2a2a2d" : "#ffffff";
    const im = new Image(84, 84);
    im.src = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 28 28" color="${ink}">
      <circle cx="14" cy="14" r="${on ? 12 : 12.5}" fill="${paper}" stroke="${ink}" stroke-width="${on ? 2.6 : 1.5}"/><g transform="translate(5 5) scale(.75)">${CAM_GLYPH}</g></svg>`);
    jobs.push(im.decode().then(() => { const n = `cam${on ? "-on" : ""}-${theme}`; if (!map.hasImage(n)) map.addImage(n, im, { pixelRatio: 3 }); }));
  }
  await Promise.all(jobs);
}
