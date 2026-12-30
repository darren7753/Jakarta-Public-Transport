// The photo studio for the bus models. One lamp gives the hard shadows of an old game, so every picture is many pictures added up,
// each lit from another direction: soft shadows, darker corners, and the bright sky mirrored in the glass and the paint.
import * as THREE from "three";

// The lamps would each leave a dot on the glass: only the sky may be mirrored.
THREE.ShaderChunk.lights_physical_pars_fragment = THREE.ShaderChunk.lights_physical_pars_fragment
  .replace("clearcoatSpecularDirect += ccIrradiance", "clearcoatSpecularDirect += 0. * ccIrradiance").replace("reflectedLight.directSpecular += irradiance", "reflectedLight.directSpecular += 0. * irradiance");

export const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
renderer.setClearColor(0, 0); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

const sky = (() => {
  const s = new THREE.Scene(), c = document.createElement("canvas"), g = c.getContext("2d"), k = g.createLinearGradient(0, 0, 0, 256); c.width = 16; c.height = 256;
  [[0, "#ffffff"], [.3, "#dfeaf5"], [.48, "#f8fafc"], [.52, "#ccd2d8"], [.62, "#7a8188"], [1, "#3a3f45"]].forEach(a => k.addColorStop(...a)); g.fillStyle = k; g.fillRect(0, 0, 16, 256);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 32), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide })));
  [[18, 20, -14, 14, 8, 6], [-10, 26, 16, 22, 8, 4], [26, 8, 18, 4, 14, 3]].forEach(([x, y, z, w, h, bright]) => {      // bright panels: the highlights
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(bright, bright, bright), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  });
  return new THREE.PMREMGenerator(renderer).fromScene(s, .01).texture;
})();
const spread = (i, base) => { let f = 1, r = 0; while (i) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };      // evenly spread numbers in 0-1
const toScreen = v => v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055, soften = v => v < .8 ? v : .8 + .2 * (1 - Math.exp((.8 - v) / .2));

// sun: where the main light comes from; reach: metres around the middle that can cast shadows; shadow, blur, cut: how dark and soft the shadow on the road is, and how much of its faint edge goes
export function studio(bus, size, { sun = [-11, 22, 6], reach = 12, lamps = 24, bright = 1, shadow = .5, blur = .01, cut = .045 } = {}) {
  const scene = new THREE.Scene(), lamp = new THREE.DirectionalLight(), road = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: shadow })), mats = [];
  lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.normalBias = .025; lamp.shadow.bias = -.0004; Object.assign(lamp.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 90 });
  road.rotation.x = -Math.PI / 2; road.receiveShadow = true; scene.environment = sky; scene.add(bus, lamp, road); bus.traverse(o => { if (o.isMesh) mats.push(...[o.material].flat()); });
  const main = new THREE.Vector3(...sun).normalize(), n = Math.round(lamps * .4), dirs = [...Array(lamps)].map((_, i) => {       // 40% of them close to the sun, the rest all over the sky
    if (i < n) { const r = .2 * Math.sqrt((i + .5) / n), t = i * 2.399; return main.clone().add(new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r)).normalize(); }
    const y = Math.sqrt(1 - spread(i + 1, 2) * .86), r = Math.sqrt(1 - y * y), t = spread(i + 1, 3) * Math.PI * 2; return new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r);
  });
  const big = size * 2, target = new THREE.WebGLRenderTarget(big, big, { type: THREE.FloatType, colorSpace: THREE.LinearSRGBColorSpace }), px = new Float32Array(big * big * 4);
  const render = (cam, [x, y, s]) => {                    // the sum of all lamps, in linear light
    const sum = new Float32Array(px.length);
    dirs.forEach((d, i) => {
      lamp.position.copy(d).multiplyScalar(45); lamp.intensity = i < n ? 1.25 * lamps / n : .95 * lamps / (lamps - n); lamp.color.set(i < n ? "#fff5e6" : "#eef4ff");
      cam.setViewOffset(1000, 1000, x + (spread(i + 1, 2) - .5) * s / big, y + (spread(i + 1, 3) - .5) * s / big, s, s);      // moved by part of a pixel each time: smooth edges
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, big, big, px);
      for (let k = 0; k < px.length; k++) sum[k] += px[k];
    });
    renderer.setRenderTarget(null);
    const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = big; const img = g.createImageData(big, big), out = img.data;
    for (let y = 0; y < big; y++) for (let x = 0; x < big; x++) {
      const s = ((big - 1 - y) * big + x) * 4, t = (y * big + x) * 4, a = sum[s + 3] / lamps; if (!a) continue;
      const v = [0, 1, 2].map(k => bright * sum[s + k] / lamps / a), grey = .3 * v[0] + .59 * v[1] + .11 * v[2];
      for (let k = 0; k < 3; k++) { const w = toScreen(soften(Math.max(0, grey + (v[k] - grey) * 1.16))); out[t + k] = 255 * Math.min(1, Math.max(0, w + .62 * w * (1 - w) * (w - .52))); }      // a little more colour and contrast
      out[t + 3] = 255 * Math.min(1, road.visible ? Math.max(0, (a - cut) / (1 - cut)) : a);
    }
    g.putImageData(img, 0, 0); return c;
  };
  return {
    // Where the bus is on a picture 1000 wide: [left, top, right, bottom], without its shadow
    find(cam) {
      const S = 500, t = new THREE.WebGLRenderTarget(S, S), b = new Uint8Array(S * S * 4); let x0 = S, x1 = 0, y0 = S, y1 = 0;
      road.visible = false; cam.clearViewOffset(); renderer.setRenderTarget(t); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(t, 0, 0, S, S, b); renderer.setRenderTarget(null); t.dispose();
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (b[(y * S + x) * 4 + 3] > 100) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, S - 1 - y); y1 = Math.max(y1, S - 1 - y); }
      return [x0, y0, x1 + 1, y1 + 1].map(v => v * 1000 / S);
    },
    // A square picture; view: [left, top, side] on that same scale. The bus and its shadow apart, so only the shadow is blurred.
    shoot(cam, view = [0, 0, 1000]) {
      road.visible = false; const body = render(cam, view); road.visible = true;
      mats.forEach(m => { m.colorWrite = m.depthWrite = false; }); const shade = render(cam, view); mats.forEach(m => { m.colorWrite = m.depthWrite = true; });
      const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = size; g.imageSmoothingQuality = "high";
      g.filter = `blur(${size * blur}px)`; g.drawImage(shade, 0, 0, size, size); g.filter = "none"; g.drawImage(body, 0, 0, size, size); return c;
    },
    close() { target.dispose(); mats.forEach(m => { m.map?.dispose(); m.roughnessMap?.dispose(); m.dispose(); }); bus.traverse(o => o.geometry?.dispose()); },
  };
}
