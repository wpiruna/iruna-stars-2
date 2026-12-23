// Bakes every drawing of the players (comic look) into atlas pages. Runs in Chrome, driven by hornear.mjs.
// ?solo=float/0/1,… shows a few of them instead, to judge them by eye.
import * as THREE from 'three';
import { loadSwimmer } from './rig.js';
import { GESTOS } from './gestos.js';

const q = new URLSearchParams(location.search);
const S = Number(q.get('s') ?? 116); // pixels per metre
const SS = 2; // supersampling
const UNDER = 3; // the part under the water is drawn this many times smaller (it is tinted and wobbles)
const HALF = 1.5;
const MAX = 2048;
const align = (v) => Math.round(v / 6) * 6;
const W = align(2 * HALF * S), H = align(2.7 * S), AX = W / 2, AY = align(1.72 * S); // (AX, AY) = the swimmer's point at water level
const SHAPE = { head: 1.56, hand: 1.3, width: 1.03, ball: 1.4 };
const INK = 0.0145;
const DEEP = [18, 102, 199], SUNK = 0.6; // what is under the water turns this blue

const r = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
r.setPixelRatio(1); r.setSize(W * SS, H * SS); r.setClearColor(0, 0); r.toneMapping = THREE.NoToneMapping;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(); const sw = await loadSwimmer(); Object.assign(sw.shape, SHAPE); scene.add(sw.group);
const map = await new THREE.TextureLoader().loadAsync('/fuentes-3d/quaternius/extraido/cuerpo/T_Superhero_Male_Ligh.png');
map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;

// Lamps right over the stand, almost centred: half of the drawings are used mirrored.
const key = new THREE.DirectionalLight(0xfff3e0, 2.35); key.position.set(-0.9, 4.2, 2.6); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.1, far: 10 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 4;
scene.add(key, new THREE.HemisphereLight(0xffffff, 0x3aa4e6, 0.85));

const ramp = new THREE.DataTexture(new Uint8Array([70, 70, 70, 165, 255].flatMap((v) => [v, v, v, 255])), 5, 1); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
const patch = (m, name, body) => { m.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 ${name};`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${name} = position;`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 ${name};`).replace('#include <map_fragment>', `#include <map_fragment>\n${body}`); }; return m; };
// Skin in flat tones (tinted in the game) and dark trunks, found by their height in the rest pose.
const skin = patch(toon(0xffffff, { map }), 'vRest', `float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11)); float cloth = step(.815, vRest.y) * step(vRest.y, 1.075) * step(abs(vRest.x), .4);
  diffuseColor.rgb = mix(mix(vec3(.62,.30,.17), vec3(.86,.50,.31), smoothstep(.16,.30,lum)), vec3(.012,.035,.13), cloth);`);
const cap = patch(toon(0xffffff), 'vCap', `float seam = smoothstep(.0035, .0012, abs(abs(vCap.x) - .034)); float hem = smoothstep(.007, .004, vCap.y - 1.7 - (vCap.z + .004) * .5); diffuseColor.rgb *= 1. - .3 * seam - .22 * hem;`);
const capDark = toon(0xb4bccd), hole = toon(0x39415a), hair = toon(0x9a9a9a), brow = toon(0x2a1c14), eye = toon(0xffffff, { map: sw.parts.eyes.material.map });
const ink = new THREE.MeshBasicMaterial({ color: 0x0a1230, side: THREE.BackSide }); ink.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${INK};`); };
sw.parts.skin.material = skin; sw.parts.eyes.material = eye; sw.parts.brows.material = brow; sw.parts.beard.material = hair; sw.parts.skin.castShadow = sw.parts.skin.receiveShadow = true;
const capMeshes = []; sw.parts.cap.traverse((m) => { if (!m.isMesh) return; m.material = m.userData.dark ? hole : sw.parts.guards.includes(m) || m.geometry.type === 'TubeGeometry' ? capDark : cap; m.castShadow = m.receiveShadow = true; capMeshes.push(m); });
sw.parts.ball.visible = false;
{ // Ink outline: the same meshes again, inflated and seen from behind.
  const b = sw.parts.skin, o = new THREE.SkinnedMesh(b.geometry, ink); o.bind(b.skeleton, b.bindMatrix); o.frustumCulled = false; b.parent.add(o);
  for (const m of capMeshes) { if (m.geometry.type === 'TubeGeometry' || m.userData.dark) continue; const k = new THREE.Mesh(m.geometry, ink); k.position.copy(m.position); k.rotation.copy(m.rotation); k.scale.copy(m.scale); if (m.scale.x !== 1) k.scale.multiplyScalar(1.12); m.parent.add(k); }
}

const pitch = (28 * Math.PI) / 180;
const cam = new THREE.OrthographicCamera(-W / 2 / S, W / 2 / S, AY / S, -(H - AY) / S, -10, 10); cam.position.set(0, Math.sin(pitch), Math.cos(pitch)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
const above = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), below = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
r.shadowMap.autoUpdate = false;
const veil = new THREE.MeshBasicMaterial({ colorWrite: false }); // what hides others without being drawn itself
const drawn = []; sw.group.traverse((o) => { if (o.isMesh && o !== sw.parts.ball) drawn.push([o, o.material]); });
const gl = r.getContext();
function shoot(clip, visible, div) {
  for (const [o, m] of drawn) { const on = visible.includes(m); o.material = on ? m : veil; o.visible = on || !(m === hair || m === ink || m === eye || m === brow); }
  r.clippingPlanes = clip ? [clip] : []; const w = W / div, h = H / div, rw = w * SS, rh = h * SS; r.setViewport(0, 0, rw, rh); r.setScissor(0, 0, rw, rh); r.setScissorTest(true); r.render(scene, cam);
  const big = new Uint8Array(rw * rh * 4); gl.readPixels(0, 0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, big); const px = new Uint8ClampedArray(w * h * 4); let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y++) { const a = (rh - 1 - y * 2) * rw * 4, b = a - rw * 4; for (let x = 0; x < w; x++) { const i = a + x * 8, k = b + x * 8, al = big[i + 3] + big[i + 7] + big[k + 3] + big[k + 7]; if (al < 26) continue; const o = (y * w + x) * 4, f = 255 / al, deep = div > 1 ? SUNK : 0; for (let c = 0; c < 3; c++) px[o + c] = (big[i + c] + big[i + 4 + c] + big[k + c] + big[k + 4 + c]) * f * (1 - deep) + DEEP[c] * deep; px[o + 3] = al / 4; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (x1 < 0) return null; const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1; c.getContext('2d').putImageData(new ImageData(px, w, h), -x0, -y0); return { c, ox: x0 - AX / div, oy: y0 - AY / div, n };
}
const proj = (v) => { const p = v.clone().project(cam); return [Math.round((p.x * W) / 2), Math.round(((1 - p.y) * H) / 2 - AY), v.clone().applyMatrix4(cam.matrixWorldInverse).z]; };

// Each drawing: [under, body, beard, cap] as [page, x, y, w, h, ox, oy] or 0, then the number's
// spot on the cap [x, y, radius, how much of the cap is seen 0–100] and the ball's [x, y, in front] or 0.
const names = q.get('solo') ? q.get('solo').split(',') : Object.entries(GESTOS).flatMap(([g, G]) => G.dirs.flatMap((d) => Array.from({ length: G.n }, (_, i) => `${g}/${i}/${d}`)));
const jobs = [], drawings = {}; const t0 = performance.now(); window.hecho = 0; window.total = names.length;
const layer = (clip, vis, div) => { const L = shoot(clip, vis, div); if (!L) return [0, null]; const m = [0, 0, 0, L.c.width, L.c.height, Math.round(L.ox), Math.round(L.oy)]; jobs.push({ c: L.c, m }); return [m, L]; };
for (const name of names) {
  const [g, i, d] = name.split('/'), G = GESTOS[g], pose = G.f(G.loop ? i / G.n : i / (G.n - 1)), res = sw.setPose(pose); sw.group.rotation.y = (d * Math.PI) / 4; scene.updateMatrixWorld(true); r.shadowMap.needsUpdate = true;
  const [under] = layer(below, [skin, cap, capDark, ink], UNDER), [body] = layer(above, [skin, eye, brow, cap, capDark, hole, ink], 1), [hat, H0] = layer(above, [cap, capDark, hole], 1), [beard] = layer(above, [hair], 1);
  const w = (v) => v.clone().applyMatrix4(sw.group.matrixWorld), cr = proj(w(res.crown)), rad = 0.1 * SHAPE.head * S; let ball = 0;
  if (res.ballAt) { const b = proj(w(res.ballAt)), hand = proj(w(res.r.hand)); ball = [b[0], b[1], b[2] > hand[2] - 0.02 ? 1 : 0]; }
  drawings[name] = [under, body, beard, hat, [cr[0], cr[1], Math.round(rad), Math.round(100 * Math.min(1, (H0?.n ?? 0) / (Math.PI * rad * rad * 0.84)))], ball];
  if (++window.hecho % 20 === 0) await new Promise((k) => setTimeout(k));
}
const balls = [];
if (!q.get('solo')) { // The ball, eight turns.
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#ffd21f'; x.fillRect(0, 0, 512, 256); x.strokeStyle = '#0a1230'; x.lineWidth = 10;
  for (const y of [84, 128, 172]) { x.beginPath(); for (let i = 0; i <= 512; i += 8) x.lineTo(i, y + Math.sin((i / 512) * Math.PI * 4) * (y === 128 ? 0 : 22) * (y < 128 ? 1 : -1)); x.stroke(); } for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(i * 128 + 30, 0); x.lineTo(i * 128 + 30, 256); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; for (const [o] of drawn) o.visible = false; const b = sw.parts.ball; b.visible = true; b.material = toon(0xffffff, { map: t }); b.position.set(0, 0.5, 0); sw.group.rotation.set(0, 0, 0);
  const o = new THREE.Mesh(b.geometry, ink); o.scale.setScalar(SHAPE.ball); o.position.copy(b.position); sw.group.add(o); drawn.length = 0; drawn.push([b, b.material], [o, ink]);
  for (let i = 0; i < 8; i++) { b.rotation.set((i * Math.PI) / 4, 0.5, 0.35, 'ZYX'); const [m, L] = layer(null, [b.material, ink], 1), p = proj(b.position); m[5] = Math.round(L.ox - p[0]); m[6] = Math.round(L.oy - p[1]); balls.push(m); }
}
// --- Packing: rows by height, two pixels apart ------------------------------------------------------
jobs.sort((a, b) => b.c.height - a.c.height || b.c.width - a.c.width); const shelves = []; let page = 0, top = 1; const heights = [1];
for (const j of jobs) { const { width: w, height: h } = j.c; let s = shelves.find((k) => k.h >= h && k.x + w + 2 <= MAX); if (!s) { if (top + h + 2 > MAX) { page++; top = 1; heights.push(1); } s = { page, x: 1, y: top, h }; shelves.push(s); top += h + 2; heights[page] = top; } j.m[0] = s.page; j.m[1] = s.x; j.m[2] = s.y; s.x += w + 2; }
const sheets = heights.map((h, i) => { const c = document.createElement('canvas'); c.width = MAX; c.height = Math.min(MAX, Math.ceil(h / 4) * 4); const g = c.getContext('2d'); for (const j of jobs) if (j.m[0] === i) g.drawImage(j.c, j.m[1], j.m[2]); return c; });
window.meta = JSON.stringify({ scale: S, under: UNDER, pages: sheets.map((c) => [c.width, c.height]), ball: balls, drawings });
window.lamina = (i) => sheets[i].toDataURL('image/png'); window.info = { segundos: Math.round((performance.now() - t0) / 1000), laminas: sheets.map((c) => c.height), dibujos: names.length };
if (q.get('solo')) { document.body.style.background = '#2a7fc4'; const z = Number(q.get('z') ?? 1); for (const n of names) { const [u, s, b, c] = drawings[n], e = document.createElement('canvas'); e.width = 260; e.height = 260; e.style.cssText = `width:${260 * z}px`; const g = e.getContext('2d'); const put = (l, a, k = 1) => { if (!l) return; g.globalAlpha = a; g.drawImage(sheets[l[0]], l[1], l[2], l[3], l[4], 130 + l[5] * k, 180 + l[6] * k, l[3] * k, l[4] * k); }; put(u, 0.5, UNDER); put(s, 1); put(b, 1); put(c, 1); document.body.append(e); } }
window.listo = true;
