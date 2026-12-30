// The 3D bus models: smooth bodies with painted liveries that mimic the real Transjakarta fleet (not exact replicas; the
// reference photos are in bus_refs/). bake.html turns each one into pictures (the flat map, the list of services, the tooltips)
// and into a light mesh with its livery (the 3D view), in web/buses/.
//
// Axes: +X = front of the bus, +Y = up, +Z = the bus's right side. Units are metres. y = 0 is the road.
import * as THREE from "three";

const BLUE = "#1463dc", SKY = "#58bdf5", LIGHT = "#2b9df0", RED = "#ec2a20", ORANGE = "#f9692a", TANGERINE = "#fb6414", GOLD = "#ffb03a", PURPLE = "#841753",
      WHITE = "#f7f8f9", LOGO = "#1350b4", BLACK = "#0c0e11", SILVER = "#8f969d", COAL = "#23272c", PLATE = "#f4b400";

// L/W/H = size, axles = distance of each axle from the front, doors = [from, to] distances from the front,
// low = doors reach the floor (low-floor / street boarding) instead of stopping at BRT platform height, face = how its front looks.
export const MODELS = {
  "artic-blue":    { L: 18,   W: 2.55, H: 3.2,  axles: [2.7, 8.7, 15.3], joint: [10.2, 11.3], main: LIGHT, a: "#bfe6ff", b: BLUE, face: "city", grille: COAL,
                     doorsR: [[3.9, 5.2], [7, 8.1], [13, 14.2]], doorsL: [[.55, 1.35], [4.2, 5.4], [12.8, 14]], ac: [[3.4, 3], [13, 2.6]], text: "transjakarta" },
  "maxi-blue":     { L: 14,   W: 2.55, H: 3.2,  axles: [2.7, 9.7, 11], main: BLUE, a: SKY, b: BLUE, face: "city", grille: COAL,
                     doorsR: [[4.6, 5.9], [8, 9.1]], doorsL: [[.55, 1.35], [4.8, 6]], ac: [[4.2, 3], [9.2, 2]], text: "transjakarta" },
  "single-blue":   { L: 12,   W: 2.55, H: 3.2,  axles: [2.7, 8.8], main: BLUE, a: SKY, b: BLUE, face: "city", grille: SILVER,
                     doorsR: [[4.8, 6.1], [10, 10.8]], doorsL: [[.55, 1.35], [5, 6.2]], ac: [[4.6, 3.4]], text: "transjakarta" },
  "single-red":    { L: 12,   W: 2.55, H: 3.05, axles: [2.7, 8.8], main: RED, a: ORANGE, b: RED, low: true, face: "city", grille: COAL,
                     doorsR: [], doorsL: [[.5, 1.6], [5, 6.4]], ac: [[4.6, 3.4]], text: "metrotrans" },
  "single-orange": { L: 12,   W: 2.55, H: 3.2,  axles: [2.7, 8.8], main: TANGERINE, a: "#ffe3c8", b: TANGERINE, low: true, face: "city", grille: COAL,
                     doorsR: [], doorsL: [[.5, 1.6], [5, 6.4]], ac: [[3.2, 2], [6.6, 3]], text: "metrotrans" },
  "medium-red":    { L: 7.4,  W: 2.25, H: 2.95, axles: [1.75, 5.5], main: RED, a: GOLD, b: RED, low: true, face: "mini", mirror: RED,
                     doorsR: [], doorsL: [[2.7, 3.7]], ac: [[3, 2.2]], text: "minitrans" },
  "royal-purple":  { L: 8.6,  W: 2.3,  H: 3,    axles: [1.9, 6.4], main: PURPLE, a: GOLD, b: "#b5622f", low: true, royal: true, face: "royal",
                     doorsR: [], doorsL: [[.5, 1.25], [4.4, 5.5]], ac: [[3.6, 2.5]], text: "Royaltrans" },
  "double-decker": { L: 13.5, W: 2.55, H: 4.15, axles: [2.7, 9.3, 10.7], main: "#1c62b4", a: SKY, b: "#57b947", low: true, deck: true, face: "deck",
                     doorsR: [], doorsL: [[.55, 1.5], [5.6, 6.8]], ac: [], text: "transjakarta" },
  "van":           { L: 4.2,  W: 1.7,  H: 1.93, axles: [.8, 3.42], main: "#1b83ea", van: true },
};
const wheelRadius = m => m.van ? .3 : m.L < 10 ? .42 : .5;

// ---------- painting ----------
// Every panel is painted twice, side by side: its colour, and how rough it is (glass is smooth, so it mirrors the sky). In metres, y pointing UP.
const PX = 110, ROUGH = .42;                              // texture pixels per metre; the roughness of paint
class Panel {
  constructor(w, h, flip) {                               // flip: the bus's right-hand side, whose front is on the right
    const sheet = () => {
      const c = document.createElement("canvas"); c.width = Math.round(w * PX); c.height = Math.round(h * PX);
      const g = c.getContext("2d"); g.setTransform(c.width / w, 0, 0, -c.height / h, 0, c.height);
      if (flip) { g.translate(w, 0); g.scale(-1, 1); }
      return g;
    };
    this.flip = flip; this.colour = sheet(); this.rough = sheet();
  }
  both(col, rough, draw) {
    [[this.colour, col], [this.rough, `rgb(0,${Math.round(255 * Math.min(1, rough))},0)`]].forEach(([g, c]) => { g.fillStyle = g.strokeStyle = c; g.beginPath(); draw(g); });
  }
  rect(x, y, w, h, col, rough = ROUGH, r = 0) { this.both(col, rough, g => { r ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); }); }
  poly(pts, col, rough = ROUGH, r = 0) {                  // r: rounded corners
    const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    this.both(col, rough, g => {
      if (r) { g.moveTo(...mid(pts[n - 1], pts[0])); pts.forEach((p, i) => g.arcTo(...p, ...mid(p, pts[(i + 1) % n]), r)); }
      else pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p));
      g.closePath(); g.fill();
    });
  }
  path(draw, col, rough = ROUGH) { this.both(col, rough, g => { draw(g); g.fill(); }); }
  line(pts, w, col, rough = ROUGH, round = false) {
    this.both(col, rough, g => { g.lineWidth = w; g.lineJoin = round ? "round" : "miter"; g.lineCap = round ? "round" : "butt"; pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); });
  }
  disc(x, y, r, col, rough = ROUGH) { this.both(col, rough, g => { g.arc(x, y, r, 0, 7); g.fill(); }); }
  hole(x, y, r) { const g = this.colour; g.save(); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore(); }      // a wheel arch
  text(s, x, y, size, col, font = "700") {
    const g = this.colour; g.save(); g.translate(x, y); g.scale(this.flip ? -1 : 1, -1);
    g.font = `${font} ${size}px "Helvetica Neue", Arial, sans-serif`; g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(s, 0, 0); g.restore();
  }
  logo(x, y, r) {                                         // the round Transjakarta mark
    const d = this.flip ? -r : r;
    this.disc(x, y, r, LOGO); this.line([[x - d * .42, y - r * .5], [x - d * .42, y + r * .42], [x + d * .42, y - r * .42], [x + d * .42, y + r * .5]], r * .24, WHITE, ROUGH, true);
  }
  glass(pts, r = .06, edge = true) {                      // a window in its black rubber: darker at the top, a little light from the far side below
    const k = edge ? .028 : 0, mean = i => pts.reduce((a, p) => a + p[i], 0) / pts.length, cx = mean(0), cy = mean(1), ys = pts.map(p => p[1]);
    if (edge) this.poly(pts, BLACK, .5, r);
    const tint = this.colour.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
    tint.addColorStop(0, "#33414e"); tint.addColorStop(.4, "#1b242d"); tint.addColorStop(1, "#0d1217");
    this.poly(pts.map(([x, y]) => [x - Math.sign(x - cx) * k, y - Math.sign(y - cy) * k]), tint, .03, Math.max(.01, r - k));
  }
  maps() {
    const [map, roughnessMap] = [this.colour, this.rough].map(g => { const t = new THREE.CanvasTexture(g.canvas); t.anisotropy = 16; return t; });
    map.colorSpace = THREE.SRGBColorSpace; return { map, roughnessMap };
  }
}
const box4 = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

// ---------- liveries ----------
// Sides are painted with x = distance from the FRONT.
function busSide(m, right) {
  const { L, H, main, a, b } = m, p = new Panel(L, H, right), belt = m.deck ? 1.25 : 1.5, top = H - .36, doors = right ? m.doorsR : m.doorsL, seam = "rgba(40,50,60,.35)";
  p.rect(0, 0, L, H, WHITE);
  if (m.deck) {
    p.path(g => { g.moveTo(L - 8.8, .2); g.lineTo(L, .2); g.lineTo(L, H); g.lineTo(L - 2.7, H); g.bezierCurveTo(L - 2.4, 3.2, L - 3.4, 2.5, L - 5, 2.5); g.bezierCurveTo(L - 7, 2.5, L - 7.6, 1.4, L - 8.8, .2); }, main);
    p.rect(L - 4, H - .25, 4, .25, main);
    p.glass(box4(1.1, 1.3, 7.4, 1.02), .12); p.glass(box4(.35, 2.78, L - .95, .98), .16);
    p.line([[3.5, 3.95], [2.15, .95], [.9, .72]], .17, "#c4cad1", .25, true);
    p.logo(4.05, 2.56, .17); p.text("transjakarta", 5.7, 2.55, .36, LOGO);
    p.disc(7.5, 1, .44, b); p.disc(7.5, 1, .22, WHITE); p.disc(8.45, .92, .36, a);
  } else {
    p.path(g => { g.moveTo(0, 0); g.lineTo(1.05, 0); g.bezierCurveTo(1.4, .55, 1.9, 1.1, 2.45, belt); g.lineTo(0, belt); }, main);      // coloured nose, slanting back
    const r = m.joint ? L - 5.2 : L - Math.min(3.1, L * .3), s = Math.min(1, L / 11);                 // the coloured tail starts here
    p.poly([[r - .1, 0], [L, 0], [L, H], [L - .3, H], [r + .25, belt], [r + .45, .8]], main);
    if (m.joint) p.path(g => { g.moveTo(6.4, 0); g.lineTo(L, 0); g.lineTo(L, 1); g.bezierCurveTo(14, 1.5, 12, 1.1, 10, .95); g.bezierCurveTo(8.6, .85, 7.4, .8, 6.4, 0); }, main);      // the older light-blue "wave" livery
    p.rect(0, top, L, H - top, main); p.glass(box4(.06, belt, L - .2, top - belt), .1);
    if (!m.royal) {                                       // the V on the windows and the ">" stripes below it
      const v = r - .35 * s;
      p.line([[v - 1.15 * s, top], [v, belt + .02], [v + s, top]], .15 * s + .02, a, .2);
      p.line([[v - 1.6 * s, top], [v - .3 * s, belt - .15], [v, belt - .25]], .13 * s + .02, m.a === GOLD ? ORANGE : a, .2);
      [[0, WHITE], [.26, b], [.5, WHITE]].forEach(([d, c]) => p.line([[r - .75 + d * s, belt], [r - .28 + d * s, .88], [r - .75 + d * s, 0]], .16 * s, c));
    } else [[0, GOLD], [.26, "#c98a2a"], [.52, "#b5622f"]].forEach(([d, c]) => p.line([[r - 1 + d, 0], [r - .45 + d, belt]], .14, c));
    // the name goes in the widest clear stretch of white panel
    const edges = [2.2, ...m.axles.flatMap(x => [x - .7, x + .7]), ...doors.flat(), ...(m.joint || []), r - .8].sort((x, y) => x - y);
    const blocked = x => m.axles.some(q => Math.abs(q - x) < .69) || doors.some(d => x > d[0] && x < d[1]) || (m.joint && x > 6.9) || x < 2.2 || x > r - .7;
    let best = [0, 0];
    for (let i = 1; i < edges.length; i++) if (!blocked((edges[i] + edges[i - 1]) / 2) && edges[i] - edges[i - 1] > best[1] - best[0]) best = [edges[i - 1], edges[i]];
    const size = Math.min(.5, (best[1] - best[0] - .25) / (m.text.length * .54 + .9)), mid = (best[0] + best[1]) / 2, d = right ? -1 : 1;
    if (size > .12 && m.royal) p.text(m.text, mid, belt - .45, size * 1.15, "#6b1c7a", "italic 700");
    else if (size > .12) { p.logo(mid - d * m.text.length * .27 * size, belt - .45, size * .5); p.text(m.text, mid + d * size * .75, belt - .47, size, LOGO); }
  }
  for (let x = 1.9; x < L - .6; x += 1.5) p.rect(x, belt + .03, .03, m.deck ? .96 : top - belt - .06, "#05070a", .5);              // window joints
  for (let x = 3.4; x < L - .4; x += 1.5) if (!m.axles.some(q => Math.abs(q - x) < .75)) p.rect(x, .3, .016, .62, seam);           // panel seams
  p.rect(.5, .92, L - .8, .014, seam);
  doors.forEach(([x0, x1]) => {
    const y0 = m.low ? .36 : .95, y1 = m.deck ? 2.32 : top - .08, w = (x1 - x0) / 2;
    p.rect(x0 - .06, y0 - .06, x1 - x0 + .12, y1 - y0 + .12, "#20262c", .45, .06);
    p.glass(box4(x0, y0, w - .02, y1 - y0), .05, false); p.glass(box4(x0 + w + .02, y0, w - .02, y1 - y0), .05, false);
  });
  p.rect(0, .18, L, .12, "#2b3036", .7);
  const R = wheelRadius(m); m.axles.forEach(x => { p.disc(x, R, R + .17, "#101215", .8); p.hole(x, R, R + .12); });
  p.rect(1.15, .72, .14, .07, "#ff9d1b", .1, .03); p.rect(L - .4, .72, .12, .08, "#e01b1b", .1, .03);
  return p.maps();
}
function busFront(m) {
  const { W, H } = m, p = new Panel(W, H), c = W / 2;
  if (m.deck) {
    p.rect(0, 0, W, H, WHITE);
    p.glass([[.16, 2.72], [W - .16, 2.72], [W - .24, 3.86], [.24, 3.86]], .24); p.glass([[.2, 1.12], [W - .2, 1.12], [W - .13, 2.52], [.13, 2.52]], .2);
    p.rect(.42, 2.12, W - .84, .32, "#050607", .05, .06); p.text("BW4 JAKARTA", c, 2.28, .23, "#ffb020");
    p.line([[.35, .7], [c - .3, .56], [c + .3, .56], [W - .35, .7]], .05, "#cfd5da", .12, true);
  } else {                                                // one dark mask from the destination sign down to the grille, with the windscreen in it
    p.rect(0, 0, W, H, m.main);
    p.poly([[.2, 1.12], [W - .2, 1.12], [W - .07, 1.75], [W - .05, H - .1], [.05, H - .1], [.07, 1.75]], "#0b0d10", .12, .16);
    p.glass([[.2, 1.32], [W - .2, 1.32], [W - .13, H - .72], [.13, H - .72]], .14, false);
    p.rect(.3, H - .62, W - .6, .36, "#050607", .04, .06);
    p.text(m.royal ? "ROYALTRANS" : m.text === "minitrans" ? "BLOK M" : "BLOK M - KOTA", c, H - .435, m.royal ? .25 : .26, "#ffab1f");
    p.rect(.02, .2, W - .04, .08, "#22262b", .6);
  }
  return p.maps();
}
function busBack(m) {
  const { W, H } = m, p = new Panel(W, H);
  p.rect(0, 0, W, H, m.main); p.glass(m.deck ? box4(.3, 2.8, W - .6, .85) : box4(.28, 1.75, W - .56, H - 2.2), .16);
  p.rect(.42, .62, W - .84, .72, "#20242a", .6, .06); for (let y = .7; y < 1.28; y += .12) p.rect(.5, y, W - 1, .045, "#434a52", .5, .02);
  [.1, W - .28].forEach(x => { p.rect(x, .65, .18, .52, "#d81818", .08, .05); p.rect(x, 1.21, .18, .18, "#ffa41b", .08, .05); });
  p.rect(W / 2 - .26, .38, .52, .16, PLATE, .4, .02); p.rect(0, .18, W, .1, "#2b3036", .7);
  return p.maps();
}
function busRoof(m) {                                     // x = distance from the front, y across. Seen a lot from above, so it carries the livery
  const { L, W, main } = m, p = new Panel(L, W), e = .32;
  p.rect(0, 0, L, W, "#f3f5f7");
  if (m.deck) p.rect(L - 4, 0, 4, W, main);
  else {
    p.rect(0, 0, L, e, main); p.rect(0, W - e, L, e, main);
    p.path(g => { g.moveTo(0, 0); g.lineTo(L * .13, 0); g.quadraticCurveTo(L * .19, W / 2, L * .13, W); g.lineTo(0, W); }, main);
    p.poly([[L, 0], [L * .84, 0], [L * .8, W / 2], [L * .84, W], [L, W]], main);
    if (!m.joint) [[.04, m.a], [.075, WHITE]].forEach(([d, c]) => p.line([[L * (.84 - d), e], [L * (.8 - d), W / 2], [L * (.84 - d), W - e]], .16, c));
  }
  for (let x = 1; x < L - .5; x += 1.5) p.rect(x, .34, .025, W - .68, "rgba(80,92,104,.25)");
  return p.maps();
}
function vanSide(m, right) {
  const { L, H, main } = m, p = new Panel(L, H, right), seam = "rgba(30,45,60,.42)", city = "#46dbe8";
  p.rect(0, 0, L, H, WHITE);
  p.path(g => { g.moveTo(1.98, 0); g.bezierCurveTo(2.02, .7, 2.12, 1.2, 2.5, 1.45); g.bezierCurveTo(2.75, 1.6, 2.98, 1.62, 3.02, 1.76); g.lineTo(3.02, H); g.lineTo(L, H); g.lineTo(L, 0); }, main);
  p.path(g => { g.moveTo(2.3, 0); g.bezierCurveTo(2.36, .5, 2.6, .9, 3.2, 1.02); g.lineTo(L, 1.02); g.lineTo(L, 0); }, "#1470d6");
  p.line([[2.62, .32], [2.75, .32], [2.75, .62], [2.86, .62], [2.86, .86], [2.93, 1.02], [3, .86], [3, .6]], .03, city); p.line([[3.78, .6], [3.78, .9], [3.92, .9], [3.92, .62], [4.02, .62]], .03, city);
  p.disc(2.5, .86, .09, "#7fd0ff"); p.disc(2.42, .56, .07, "#ffd23c");
  p.glass([[.92, 1.1], [1.83, 1.1], [1.83, 1.68], [1.42, 1.68]], .07); p.rect(1.12, 1.12, .03, .24, "#07090b", .5);                // front door, sliding door, rear
  p.glass([[1.96, 1.1], [2.86, 1.1], [2.86, 1.68], [1.96, 1.68]], .08); p.glass([[2.98, 1.1], [3.86, 1.1], [3.78, 1.67], [2.98, 1.68]], .09); p.rect(2.4, 1.13, .022, .52, "#07090b", .5);
  [1.9, 2.92].forEach(x => p.line([[x, .33], [x, 1.75]], .014, seam)); p.line([[.98, .62], [1.02, 1.05]], .012, seam); p.line([[1.1, .33], [2.92, .33]], .014, seam);
  p.rect(2.95, .98, .95, .035, "rgba(20,40,70,.5)"); [1.72, 2.04].forEach(x => p.rect(x, .96, .13, .04, "#e9edf0", .2, .02));
  p.logo(1.45, .84, .135); p.text("transjakarta", 1.46, .58, .135, LOGO);
  p.rect(L - .12, .78, .12, .42, "#d81818", .08, .03); p.rect(0, 0, L, .2, "#3a4046", .7);
  const R = wheelRadius(m); m.axles.forEach(x => { p.disc(x, R, R + .09, "#101215", .85); p.hole(x, R, R + .065); });
  return p.maps();
}
function vanFront(m) {
  const { W, H } = m, p = new Panel(W, H), stripe = (d, k) => g => { g.moveTo(d + .28, .757 + k); g.quadraticCurveTo(d + .08, .92, d, 1.1); g.lineTo(d - .13, 1.1); g.quadraticCurveTo(d - .05, .92, d + .14, .76 + k); };
  p.rect(0, 0, W, H, WHITE);
  p.path(g => { g.moveTo(.05, .8); g.lineTo(.98, .76); g.quadraticCurveTo(.78, .92, .7, 1.1); g.lineTo(.05, 1.1); }, m.main); p.path(stripe(.7, .003), "#5fd0f5"); p.path(stripe(.84, 0), "#22b573");
  p.glass([[.15, 1.13], [W - .15, 1.13], [W - .25, 1.75], [.25, 1.75]], .1); p.poly([[.2, 1.62], [W - .2, 1.62], [W - .25, 1.735], [.25, 1.735]], "#1b97cf", .05, .03); p.text("JAK 33", W / 2, 1.675, .1, "#ffffff");
  p.rect(0, 0, W, .2, "#3a4046", .7);
  return p.maps();
}
function vanBack(m) {
  const { W, H } = m, p = new Panel(W, H);
  p.rect(0, 0, W, H, m.main); p.glass([[.2, 1.12], [W - .2, 1.12], [W - .26, 1.66], [.26, 1.66]], .1); [.05, W - .2].forEach(x => p.rect(x, .7, .15, .42, "#d81818", .08, .05));
  p.rect(W / 2 - .25, .62, .5, .15, PLATE, .4, .02); p.rect(.05, .4, W - .1, .012, "rgba(0,0,0,.4)"); p.rect(0, 0, W, .2, "#3a4046", .7);
  return p.maps();
}
function vanRoof(m) {
  const { L, W } = m, p = new Panel(L, W);
  p.rect(0, 0, L, W, WHITE); p.path(g => { g.moveTo(L, 0); g.lineTo(3.02, 0); g.quadraticCurveTo(3.75, W / 2, 3.02, W); g.lineTo(L, W); }, m.main);
  for (let y = .35; y < W - .25; y += .25) p.rect(1.5, y, 1.4, .02, "rgba(80,92,104,.22)");
  return p.maps();
}

// ---------- shapes ----------
let lite = false;                                         // far fewer triangles, for the mesh the 3D view draws hundreds of times
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
function curve(P) {                                       // a smooth line through points [x, y] that never overshoots them
  const n = P.length, d = P.slice(1).map((p, i) => (p[1] - P[i][1]) / (p[0] - P[i][0])), s = P.map((_, i) => !i ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  return x => {
    if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0; while (x > P[i + 1][0]) i++;
    const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * s[i] + (3 * t2 - 2 * t3) * P[i + 1][1] + (t3 - t2) * h * s[i + 1];
  };
}
// Where to cut one axis of a box: finely in the rounded ends (n0, n1 cuts), every `step` metres (or at the given places) in between.
function cuts(half, r0, r1, step, n0, n1) {
  const a = r0 - half, b = half - r1, out = [], k = Math.max(1, Math.ceil((b - a) / step));
  for (let i = 0; i < n0; i++) out.push(a - r0 * Math.tan(Math.PI / 4 * (1 - i / n0)));
  if (Array.isArray(step)) out.push(a, ...step.filter(x => x > a + .02 && x < b - .02), b); else for (let i = 0; i <= k; i++) out.push(a + (b - a) * i / k);
  for (let i = 1; i <= n1; i++) out.push(b + r1 * Math.tan(Math.PI / 4 * i / n1));
  return out;
}
// A box with round edges (r = its radius along x, up, down, z), one smooth skin all over; warp(x, y, z) then bends it into shape.
function rounded(l, h, w, r, step, n, warp) {
  const X = l / 2, Y = h / 2, Z = w / 2, down = r.down ?? r.up, few = lite ? 1 : n, xs = cuts(X, r.x, r.x, step[0], n, n), ys = cuts(Y, down, r.up, step[1], few, n), zs = cuts(Z, r.z, r.z, step[2], n, n);
  const pos = [], ids = new Map(), tri = [], clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const corner = p => {
    const c = [clamp(p[0], r.x - X, X - r.x), clamp(p[1], down - Y, Y - r.up), clamp(p[2], r.z - Z, Z - r.z)], R = [r.x, p[1] > 0 ? r.up : down, r.z], d = p.map((v, i) => (v - c[i]) / R[i]), k = Math.hypot(...d) || 1;
    const q = c.map((v, i) => v + d[i] / k * R[i]), key = q.map(v => Math.round(v * 1e4)).join();
    if (!ids.has(key)) { ids.set(key, pos.length / 3); pos.push(...q); }
    return ids.get(key);
  };
  const face = (A, B, at, turn) => {
    for (let i = 0; i < A.length - 1; i++) for (let j = 0; j < B.length - 1; j++) {
      const [a, b, c, d] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => corner(at(A[u], B[v])));
      [[a, b, c], [a, c, d]].forEach(t => { if (new Set(t).size === 3) tri.push(...(turn ? t.reverse() : t)); });
    }
  };
  face(ys, zs, (y, z) => [X, y, z]); face(ys, zs, (y, z) => [-X, y, z], true); face(xs, ys, (x, y) => [x, y, Z]); face(xs, ys, (x, y) => [x, y, -Z], true);
  face(xs, zs, (x, z) => [x, Y, z], true); if (!lite) face(xs, zs, (x, z) => [x, -Y, z]);
  if (warp) for (let i = 0; i < pos.length; i += 3) [pos[i], pos[i + 1], pos[i + 2]] = warp(pos[i], pos[i + 1], pos[i + 2]);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(tri); g.computeVertexNormals();
  return g;
}
// Splits a body into right / left / front / back / roof / underside by which way each triangle faces, and gives every
// part flat (projected) texture coordinates, so the painted panels line up with the shape.
function skin(geo, m, mats) {
  const src = geo.toNonIndexed(), p = src.attributes.position, nrm = src.attributes.normal, { L, W, H } = m, parts = [[], [], [], [], [], []], [a, b, c] = [0, 0, 0].map(() => new THREE.Vector3());
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.sub(a).cross(c.sub(a)).normalize(), ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const ends = n.x < 0 ? ax >= ay : m.van ? a.y < 1.84 && n.x > .2 : ax * 2.1 >= ay;                                            // the windscreen leans back, but is still the front
    parts[az >= ax && az >= ay ? (n.z > 0 ? 0 : 1) : ends ? (n.x > 0 ? 2 : 3) : n.y > 0 ? 4 : 5].push(i, i + 1, i + 2);
  }
  const pos = [], nor = [], uv = [], out = new THREE.BufferGeometry(); let at = 0;
  parts.forEach((idx, k) => {
    idx.forEach(i => {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = (L / 2 - x) / L;        // f: 0 = front, 1 = back
      pos.push(x, y, z); nor.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      uv.push(...[[1 - f, y / H], [f, y / H], [(W / 2 - z) / W, y / H], [(W / 2 + z) / W, y / H], [f, (W / 2 - z) / W], [0, 0]][k]);
    });
    out.addGroup(at, idx.length, k); at += idx.length;
  });
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(out, mats); mesh.castShadow = mesh.receiveShadow = true;
  if (!lite) mesh.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: "#0b0d0f", side: THREE.BackSide })));      // dark inside, seen through the wheel arches
  return mesh;
}
const lacquer = o => new THREE.MeshPhysicalMaterial({ roughness: 1, clearcoat: .32, clearcoatRoughness: .06, envMapIntensity: .62, specularIntensity: .55, ...o });
const plain = (color, roughness = .45, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, envMapIntensity: .62, ...o });
const add = (g, geo, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const block = (l, h, w, r) => lite ? new THREE.BoxGeometry(l, h, w) : rounded(l, h, w, { x: Math.min(r, l / 2.01), up: Math.min(r, h / 2.01), z: Math.min(r, w / 2.01) }, [l, h, w], 4);

// A smooth pad lying on the bus's nose: four corners in painted metres (bottom two, then top two), `t` metres proud. square: 2 = round, 12 = sharp corners.
function pad(g, body, W, c, t, mat, square = 5, dome = 8) {
  const nx = 16, ny = 10, ray = new THREE.Raycaster(), from = new THREE.Vector3(), back = new THREE.Vector3(-1, 0, 0), pos = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    let u = i / nx * 2 - 1, v = j / ny * 2 - 1; const far = Math.max(Math.abs(u), Math.abs(v)), k = far / (Math.pow(Math.pow(Math.abs(u), square) + Math.pow(Math.abs(v), square), 1 / square) || 1); u *= k || 1; v *= k || 1;
    const a = (u + 1) / 2, b = (v + 1) / 2, at = q => (c[0][q] * (1 - a) + c[1][q] * a) * (1 - b) + (c[3][q] * (1 - a) + c[2][q] * a) * b;
    ray.set(from.set(20, at(1), W / 2 - at(0)), back); const hit = ray.intersectObject(body, false)[0], n = hit?.face.normal || new THREE.Vector3(1, 0, 0);
    pos.push(...(hit?.point || new THREE.Vector3(0, at(1), W / 2 - at(0))).clone().addScaledVector(n, t * (1 - Math.pow(far, dome)) - .004).toArray());
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
  const e = new THREE.BufferGeometry(); e.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); e.setIndex(idx); e.computeVertexNormals();
  mat.side = THREE.DoubleSide; add(g, e, mat).castShadow = false;
}
export function wheelFace(steel, tyre) {                  // the painted wheel: a steel disc (buses) or five spokes (vans); tyre: with the tyre around it, for the light mesh
  const c = document.createElement("canvas"), g = c.getContext("2d"), dot = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }, round = (n, f) => { for (let i = 0; i < n; i++) { g.save(); g.rotate(i * 2 * Math.PI / n); f(); g.restore(); } };
  c.width = c.height = 256; g.translate(128, 128); if (tyre) { dot(180, "#17191b"); g.scale(.62, .62); }
  dot(128, "#c3c9cf"); dot(112, "#8d959c");
  if (steel) {
    dot(104, "#ccd2d7"); g.fillStyle = "#24282c"; round(10, () => { g.beginPath(); g.ellipse(80, 0, 11, 14, 0, 0, 7); g.fill(); });
    dot(52, "#9aa2a9"); g.fillStyle = "#6c747b"; round(10, () => { g.beginPath(); g.arc(40, 13, 5, 0, 7); g.fill(); });
  } else { dot(110, "#1b1e21"); g.fillStyle = "#cfd5da"; round(5, () => { g.beginPath(); g.moveTo(18, -24); g.lineTo(112, -15); g.lineTo(112, 15); g.lineTo(18, 24); g.fill(); }); dot(34, "#cfd5da"); }
  dot(22, "#d9dee2"); return c;
}
function wheel(x, z, r, w, steel) {
  const g = new THREE.Group(), side = Math.sign(z), R = r * .62, ring = pts => pts.map(([a, b]) => new THREE.Vector2(a, b)), rubber = plain("#17191b", .85);
  g.position.set(x, r, z - side * (w / 2 + (lite ? -.012 : .03)));      // the light one stands a little proud of the side, whose painted wheel arch would hide it
  if (lite) {
    const t = add(g, new THREE.CylinderGeometry(r, r, w, 14, 1, true), rubber), f = add(g, new THREE.CircleGeometry(r, 14), rubber, 0, 0, side * w / 2);
    t.rotation.x = Math.PI / 2; if (side < 0) f.rotation.y = Math.PI; f.userData.sheet = "wheel"; return g;
  }
  add(g, new THREE.LatheGeometry(ring([[R, -w / 2], [r * .9, -w / 2], [r * .97, -w * .42], [r, -w * .28], [r, w * .28], [r * .97, w * .42], [r * .9, w / 2], [R * 1.06, w / 2], [R, w * .42], [R, w * .2]]), 48), rubber).rotation.x = side * Math.PI / 2;
  const rim = new THREE.LatheGeometry(ring([[0, w * .36], [R * .3, w * .36], [R * .42, w * .24], [R * .8, w * .26], [R, w * .44]]), 48), p = rim.attributes.position, map = new THREE.CanvasTexture(wheelFace(steel));
  for (let i = 0; i < p.count; i++) rim.attributes.uv.setXY(i, .5 + p.getX(i) / R / 2, .5 + p.getZ(i) / R / 2);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  add(g, rim, new THREE.MeshPhysicalMaterial({ map, roughness: .32, metalness: .55, side: THREE.DoubleSide, envMapIntensity: .8 })).rotation.x = side * Math.PI / 2;
  return g;
}
const tube = (g, pts, r, mat) => { add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), lite ? 4 : 20, r, lite ? 4 : 10), mat).castShadow = false; };

// light: the mesh for the 3D view. What only shows up close (lamps, grille, plate, wheel arches) is then part of the paint: bake.html photographs it from the full model.
export function buildModel(id, light = false) {
  lite = light;
  const m = MODELS[id], { L, W, H } = m, g = new THREE.Group(), loose = new THREE.Group(), X = f => L / 2 - f, up = (m.van ? .2 : .24) + (H - (m.van ? .2 : .24)) / 2, tall = 2 * (H - up);      // X: distance from the front -> x
  const [side, front, back, roof] = m.van ? [vanSide, vanFront, vanBack, vanRoof] : [busSide, busFront, busBack, busRoof], none = plain("#15171a", .95), black = plain("#121417", .35, { clearcoat: .3 });
  const mats = light ? Array(6).fill(none) : [lacquer({ ...side(m, true), alphaTest: .5 }), lacquer({ ...side(m, false), alphaTest: .5 }), lacquer(front(m)), lacquer(back(m)), lacquer(roof(m)), none];
  loose.name = "loose"; g.add(loose);                     // wheels, mirrors and roof sign: not part of the painted body
  let body;
  if (m.van) {
    const lean = curve([[.2, .07], [.34, 0], [.62, 0], [.8, .05], [.96, .17], [1.1, .34], [1.4, .64], [1.72, .98], [1.93, 1.26]]);      // how far back the nose is at each height: bumper, bonnet, windscreen
    const warp = (x, y0, z) => {
      const y = y0 + up, near = Math.max(0, 1 - (L / 2 - x) / 2), k = z / (W / 2); let nx = x - lean(y) * near - .176 * k * k * Math.pow(near, 2.2);
      if (x < -L / 2 + .6) nx += .12 * ease((y - 1) / (H - 1)) * (1 - (x + L / 2) / .6);
      return [nx, y + (y > 1.6 ? .05 * (1 - k * k) * (y - 1.6) / (H - 1.6) : 0), z * (1 - .13 * Math.pow(Math.max(0, (y - 1.05) / (H - 1.05)), 1.35)) * (1 - .05 * near * near) * (1 - .03 * ease((.5 - y) / .3))];
    };
    body = skin(rounded(L, tall, W, { x: .24, up: .2, down: .1, z: .3 }, light ? [[-1.5, .1, .9, 1.5], .17, .6] : [.1, .05, .07], light ? 3 : 8, warp), m, mats); g.add(body);
    add(loose, block(.34, .17, .72, .075), lacquer({ color: "#fbf9f2", roughness: .4 }), X(1.75), H + .12, 0); add(loose, block(.36, .05, .78, .024), black, X(1.75), H + .03, 0);
    [1, -1].forEach(s => {
      add(loose, block(.13, .26, .2, .06), black, X(1.02), 1.2, s * (W / 2 + .1));
      tube(loose, [[X(1.05), 1.12, s * (W / 2 - .06)], [X(1.03), 1.1, s * (W / 2 + .03)], [X(1.02), 1.14, s * (W / 2 + .09)]], .022, black);
    });
  } else {
    const lean = curve(m.deck ? [[.24, .1], [.5, 0], [1, 0], [1.6, .06], [2.6, .2], [3.6, .5], [4.15, .85]] : [[.24, .09], [.45, .01], [.75, 0], [1.1, .02], [2, .09], [H - .3, .24], [H, .36]]);
    const part = (f0, f1, nose, tail) => {                // a stretch of the bus, from f0 to f1 metres from the front
      const mid = X((f0 + f1) / 2), warp = (x0, y0, z) => {
        const y = y0 + up, x = x0 + mid, k = z / (W / 2), near = nose ? Math.max(0, 1 - (L / 2 - x) / 1.7) : 0, last = tail ? Math.max(0, 1 - (x + L / 2) / 1.2) : 0;
        return [x - lean(y) * near - .16 * k * k * near * near + (.07 * k * k + .12 * ease((y - 1.6) / (H - 1.6))) * last, y + .05 * (1 - k * k) * ease((y - H + .5) / .5), z * (1 - .035 * Math.pow(Math.max(0, (y - 1.3) / (H - 1.3)), 1.5))];
      };
      const half = (f1 - f0) / 2, along = light ? [...(tail ? [-half + 1.2] : []), ...(nose ? [half - 1.7, half - .9] : [])] : .3;
      return skin(rounded(f1 - f0, tall, W, { x: .42, up: .26, down: .1, z: .34 }, [along, light ? .75 : .1, light ? 1 : .12], light ? 3 : 7, warp), m, mats);
    };
    if (m.joint) {
      const [j0, j1] = m.joint, n = light ? 5 : 9, w = (j1 - j0 + .5) / n;
      body = part(0, j0, true, false); g.add(body, part(j1, L, false, true));
      for (let i = 0; i < n; i++) add(g, block(w * 1.1, H - .5, W - (i % 2 ? .3 : .14), .05), plain(i % 2 ? "#656b72" : "#969ca3", .9), X(j0 - .25 + w * (i + .5)), .3 + (H - .5) / 2, 0);      // the concertina
    } else { body = part(0, L, true, true); g.add(body); }
    m.ac.forEach(([f, len]) => {
      add(g, rounded(len, .34, W * .64, { x: .3, up: .15, down: .05, z: .24 }, light ? [9, 9, 9] : [.5, .2, .4], light ? 1 : 6), lacquer({ color: "#eef1f3", roughness: .45 }), X(f + len / 2), H + .12, 0).userData.sheet = "roof";
      if (!light) for (let i = 0, n = Math.round(len / 1.1); i < n; i++) { const x = X(f + len * (i + .5) / n); add(g, new THREE.CylinderGeometry(.3, .33, .05, 28), plain("#59616a", .6), x, H + .295, 0); add(g, new THREE.CylinderGeometry(.09, .09, .07, 16), plain("#c5cbd0", .5), x, H + .3, 0); }
    });
    const y = m.deck ? 2.1 : H - .9, hang = m.deck ? 1.26 : 0, col = m.mirror ? lacquer({ color: m.mirror, roughness: .4 }) : black;
    [1, -1].forEach(s => {                                // mirrors on their curved arms
      tube(loose, [[X(.4), H - .46 - hang, s * (W / 2 - .1)], [X(.16), H - .36 - hang, s * (W / 2 + .03)], [X(0), H - .44 - hang, s * (W / 2 + .08)], [X(-.03), y + .2, s * (W / 2 + .08)]], .05, col);
      add(loose, block(.17, .56, .27, .08), col, X(-.02), y, s * (W / 2 + .08));
    });
  }
  m.axles.forEach(f => [1, -1].forEach(s => loose.add(wheel(X(f), s * W / 2, wheelRadius(m), m.van ? .2 : .3, !m.van))));
  if (!light) {
    body.updateMatrixWorld(true); trim(g, loose, m, body);
    add(g, new THREE.BoxGeometry(L - (m.van ? .7 : .8), m.van ? .75 : 1, W - (m.van ? .42 : .66)), plain("#0d0f11", 1), m.van ? -.1 : 0, m.van ? .62 : .78, 0);      // the dark floor behind the wheels
  }
  return g;
}
// Everything raised on the nose: lamps, grille, bumper lines, number plate, wipers. Corners are painted metres, x from the left as you face the bus.
function trim(g, loose, m, body) {
  const { L, W, H } = m, c = W / 2, P = (q, t, mat, square, dome) => pad(g, body, W, q, t, mat, square, dome), pair = f => [0, 1].forEach(s => f(q => s ? q.map(([x, y]) => [W - x, y]) : q)), wide = (x0, y0, x1, y1) => [[x0, y0], [W - x0, y0], [W - x1, y1], [x1, y1]];
  const gloss = (col, rough = .2) => plain(col, rough, { clearcoat: 1 }), chrome = plain("#dfe4e8", .12, { metalness: .9 }), lamp = () => new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: .05, emissive: "#fff6dc", emissiveIntensity: .3, clearcoat: 1 });
  const lens = () => new THREE.MeshPhysicalMaterial({ color: "#aebac4", roughness: .08, metalness: .35, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.5 }), badge = (y, r) => P(box4(c - r, y, 2 * r, 2 * r), .06, chrome, 2);
  if (m.van) {
    pair(f => {
      P(f([[.04, .6], [.43, .6], [.36, .79], [.07, .86]]), .03, gloss("#1a1d20"), 4); P(f([[.06, .615], [.415, .615], [.35, .775], [.09, .84]]), .042, lens(), 4);
      P(f([[.24, .64], [.36, .64], [.33, .745], [.23, .755]]), .05, lamp(), 2.4); P(f(box4(.09, .4, .12, .06)), .02, plain("#2a2e32", .3), 3);
    });
    P(wide(.47, .655, .5, .72), .018, plain("#15181b", .3), 6); P(wide(.38, .33, .34, .43), .014, plain("#1b1e21", .5), 6); P(wide(.1, .485, .1, .56), .03, lacquer({ color: WHITE, roughness: .4 }), 8, 4);
    P(box4(c - .26, .4, .52, .145), .028, plain(PLATE, .35, { clearcoat: .6 }), 12, 30); P(box4(c - .06, .8, .12, .07), .025, chrome, 2.2);
    [[.42, 1.13, .82], [.92, 1.13, 1.32]].forEach(([a, y, b]) => P([[a, y], [b, y + .03], [b, y + .05], [a, y + .02]], .02, plain("#0a0b0c", .5), 10));
    const s = document.createElement("canvas"), k = s.getContext("2d"); s.width = 512; s.height = 112;                             // the route sign on the roof
    k.fillStyle = "#fbf9f2"; k.fillRect(0, 0, 512, 112); k.fillStyle = "#d3261c"; k.font = '800 104px "Helvetica Neue", Arial, sans-serif'; k.textAlign = "center"; k.textBaseline = "middle"; k.fillText("JAK 33", 256, 62);
    const map = new THREE.CanvasTexture(s), sign = add(loose, new THREE.PlaneGeometry(.58, .127), new THREE.MeshPhysicalMaterial({ map, roughness: .4 }), L / 2 - 1.572, H + .122, 0);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; sign.rotation.y = Math.PI / 2; sign.castShadow = false;
    return;
  }
  if (m.face === "city") {
    P(wide(.62, .62, .4, 1.08), .03, plain(m.grille, .28, { metalness: m.grille === SILVER ? .35 : 0, clearcoat: .8 }), 9);
    [.76, .9].forEach(y => P(wide(.66 - (y - .76) * .3, y, .62, y + .06), .045, plain("#33383e", .3), 8)); badge(.8, .09);
  } else if (m.face === "mini") {
    P(wide(.42, .88, .3, 1.06), .03, gloss("#111316", .25)); P(wide(.5, .86, .4, .895), .045, chrome, 8); P(wide(.66, .6, .56, .76), .03, plain("#15181b", .35));
  } else if (m.face === "royal") { P(wide(.6, .9, .5, 1.04), .03, gloss("#121417", .25)); P(wide(.7, .5, .6, .68), .03, plain("#15181b", .4)); badge(.72, .08); }
  if (m.deck) pair(f => {
    P(f([[.1, .68], [.62, .6], [.56, .72], [.08, .9]]), .03, gloss("#1a1d21"), 4); P(f([[.13, .71], [.56, .635], [.52, .705], [.11, .86]]), .045, lens(), 4); P(f([[.12, .38], [.4, .38], [.4, .45], [.12, .47]]), .025, chrome, 4);
  });
  else pair(f => {
    P(f([[.1, .72], [.56, .58], [.5, .74], [.09, 1.02]]), .035, gloss("#101215", .15), 4);
    [[.17, .83, .075], [.31, .735, .068], [.43, .675, .055]].forEach(([x, y, r]) => P(f(box4(x - r, y - r, 2 * r, 2 * r)), .055, lamp(), 2));
    P(f([[.1, .42], [.42, .36], [.42, .42], [.1, .5]]), .02, plain(new THREE.Color(m.main).multiplyScalar(.62), .4), 4);
  });
  P(box4(c - .27, .36, .54, .16), .028, plain(PLATE, .35, { clearcoat: .6 }), 12, 30);
  const y = m.deck ? 1.16 : 1.36; [[.2, .52], [.52, .84]].forEach(([a, b]) => P([[W * a, y], [W * b, y + .16], [W * b, y + .19], [W * a, y + .035]], .02, plain("#07080a", .5), 12));
}
