// Bakes every drawing of the players and of the people on the deck (comic look) into atlas pages.
// Runs in Chrome, driven by hornear.mjs. ?solo=float/0/1,arbitro-pita/1/0,… shows a few of them, to judge them by eye.
import * as THREE from 'three';
import { loadSwimmer } from './rig.js';
import { GESTOS } from './gestos.js';
import { PERSONAS } from './personas.js';
import { FIESTA } from './fiesta.js';

const q = new URLSearchParams(location.search);
const SS = 2; // supersampling
const UNDER = 4; // the part under the water is drawn this many times smaller (it is tinted and wobbles)
const MAX = 2048;
const SHAPE = { head: 1.56, hand: 1.3, width: 1.03, ball: 1.4 };
const INK = 0.0145;
const DEEP = [18, 102, 199], SUNK = 0.6; // what is under the water turns this blue
const pitch = (28 * Math.PI) / 180;

/** A sheet of paper: pixels per metre, size, and where on it the point of the figure at y = 0 goes. */
function paper(S, width, height, up) {
  const align = (v) => Math.round(v / 8) * 8;
  const W = align(width * S), H = align(height * S), AX = W / 2, AY = align(up * S);
  const cam = new THREE.OrthographicCamera(-W / 2 / S, W / 2 / S, AY / S, -(H - AY) / S, -10, 10);
  cam.position.set(0, Math.sin(pitch), Math.cos(pitch)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  return { S, W, H, AX, AY, cam };
}
const POOL = paper(Number(q.get('s') ?? 116), 3, 2.7, 1.72);
const FLOOR = paper(Number(q.get('s') ?? 80), 3, 3.1, 2.55);

const r = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
r.setPixelRatio(1); r.setSize(Math.max(POOL.W, FLOOR.W) * SS, Math.max(POOL.H, FLOOR.H) * SS); r.setClearColor(0, 0); r.toneMapping = THREE.NoToneMapping;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(); const sw = await loadSwimmer(); Object.assign(sw.shape, SHAPE); scene.add(sw.group);
const parts = sw.parts;
// Miriam, our coach, has a body of her own.
const her = await loadSwimmer('mujer'); Object.assign(her.shape, SHAPE, { width: 1 }); scene.add(her.group);
const texture = async (f) => { const t = await new THREE.TextureLoader().loadAsync(`/fuentes-3d/quaternius/extraido/${f}.png`); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const map = await texture('cuerpo/T_Superhero_Male_Ligh'), herMap = await texture('cuerpo-mujer/T_Superhero_Female_Light_BaseColor');

// Lamps right over the stand, almost centred: half of the drawings are used mirrored.
const key = new THREE.DirectionalLight(0xfff3e0, 2.35); key.position.set(-0.9, 4.2, 2.6); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.9, bottom: -1.6, near: 0.1, far: 10 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 4;
scene.add(key, new THREE.HemisphereLight(0xffffff, 0x3aa4e6, 0.85));

// --- Materials ---------------------------------------------------------------------------------------
const ramp = new THREE.DataTexture(new Uint8Array([70, 70, 70, 165, 255].flatMap((v) => [v, v, v, 255])), 5, 1); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
const bright = ramp.clone(); bright.image = { data: new Uint8Array([120, 120, 120, 215, 255].flatMap((v) => [v, v, v, 255])), width: 5, height: 1 }; bright.needsUpdate = true; // cloth: softer shade
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
/** Adds code to a material that knows where each point is in the rest pose (arms in a T). */
const patch = (m, body, vertex = '') => { m.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${vertex.normal ?? ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position;\n${vertex.move ?? ''}`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <map_fragment>', `#include <map_fragment>\n${body}`); }; m.customProgramCacheKey = () => body + JSON.stringify(vertex); return m; };
// Skin in flat tones (tinted in the game).
const SKIN = 'float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11)); vec3 tone = mix(vec3(.68,.37,.24), vec3(.93,.64,.47), smoothstep(.16,.30,lum));';
const skin = patch(toon(0xffffff, { map }), `${SKIN} float cloth = step(.815, vRest.y) * step(vRest.y, 1.075) * step(abs(vRest.x), .4); diffuseColor.rgb = mix(tone, vec3(.012,.035,.13), cloth);`);
// Clothes: the same body, a little further out and with its muscles smoothed away.
const SHIRT = '(step(.955, position.y) * step(abs(position.x), .365) * step(position.y, 1.535 - .35 * max(0., .13 - abs(position.x)) + step(.13, abs(position.x)) * .1))';
const LEGS = '(step(position.y, .99) * step(.075, position.y))', FEET = '(step(position.y, .075) * .85)';
const LOOSE = `vec3 roundTo = position.y > 1.3 && abs(position.x) > .2 ? vec3(0., position.y - 1.45, position.z + .07) : vec3(position.x, 0., position.z + .02);`;
const bulge = (shirt, legs) => ({ normal: `${LOOSE} float wear = max(${SHIRT} * ${shirt ? '1.' : '0.'}, ${LEGS} * .6); objectNormal = normalize(mix(objectNormal, normalize(roundTo + 1e-4), .82 * wear));`, move: `transformed += normal * (${SHIRT} * ${shirt ? '.034' : '0.'} + (${LEGS} + ${FEET}) * ${legs ? '.02' : '0.'});` });
const dressed = (trousers, shoes) => patch(toon(0xffffff, { map, gradientMap: bright }), `${SKIN} diffuseColor.rgb = vRest.y < .075 ? vec3(${shoes}) : vRest.y < .99 ? vec3(${trousers}) * (vRest.y > .955 ? .35 : 1.) : tone;`, bulge(false, true));
// The white trousers of the referee again, alone: they go with the shirt so that his skin does not tint them.
const trousers = patch(toon(0xffffff, { gradientMap: bright }), 'if (vRest.y < .075 || vRest.y > .99) discard; diffuseColor.rgb = vec3(.86,.89,.95) * (vRest.y > .955 ? .35 : 1.);', bulge(false, true));
const white = dressed('.86,.89,.95', '.06,.07,.12'), dark = dressed('.045,.06,.13', '.06,.07,.12');
const shirt = patch(toon(0xffffff, { gradientMap: bright }), `if (vRest.y < .955 || abs(vRest.x) > .365 || vRest.y > 1.535 - .35 * max(0., .13 - abs(vRest.x)) + step(.13, abs(vRest.x)) * .1) discard; float hem = max(step(.345, abs(vRest.x)), step(1.475 - .3 * max(0., .13 - abs(vRest.x)), vRest.y) * step(abs(vRest.x), .13)); diffuseColor.rgb *= 1. - .28 * hem;`, bulge(true, false));
const cap = patch(toon(0xffffff), 'float seam = smoothstep(.0035, .0012, abs(abs(vRest.x) - .034)); float hem = smoothstep(.007, .004, vRest.y - 1.7 - (vRest.z + .004) * .5); diffuseColor.rgb *= 1. - .3 * seam - .22 * hem;');
const capDark = toon(0xb4bccd), hole = toon(0x39415a), brow = toon(0x2a1c14), eye = toon(0xffffff, { map: parts.eyes.material.map });
const beard = toon(0x9a9a9a), buzz = toon(0x9a9a9a), parted = toon(0x9a9a9a);
// Hers: a T-shirt of the team, black shorts and trainers.
const TEE = '(step(.90, position.y) * step(abs(position.x), .30) * step(position.y, 1.452 - .3 * max(0., .115 - abs(position.x)) + step(.115, abs(position.x)) * .1))';
const SHORTS = '(step(position.y, .95) * step(.69, position.y) * step(abs(position.x), .35))', SHOES = '(step(position.y, .07) * .85)';
const HERS = `vec3 roundTo = vec3(position.x, 0., position.z + .02);`;
const herMove = (shirt) => ({ normal: `${HERS} float wear = max(${TEE} * ${shirt ? '1.' : '0.'} * .45, ${SHORTS} * .5); objectNormal = normalize(mix(objectNormal, normalize(roundTo + 1e-4), wear));`, move: `transformed += normal * (${TEE} * ${shirt ? '.022' : '0.'} + ${SHORTS} * (.012 + .05 * (.95 - position.y)) + ${SHOES} * .02);` });
const herBody = patch(toon(0xffffff, { map: herMap }), `${SKIN} diffuseColor.rgb = vRest.y < .07 ? vec3(.05,.055,.09) : vRest.y < .95 && vRest.y > .69 && abs(vRest.x) < .35 ? vec3(.016,.018,.03) * (vRest.y < .705 ? 2.6 : 1.) : tone;`, herMove(false));
const herShirt = patch(toon(0xffffff, { gradientMap: bright }), `if (vRest.y < .90 || abs(vRest.x) > .30 || vRest.y > 1.452 - .3 * max(0., .115 - abs(vRest.x)) + step(.115, abs(vRest.x)) * .1) discard; float hem = max(step(.283, abs(vRest.x)), step(1.402 - .3 * max(0., .115 - abs(vRest.x)), vRest.y) * step(abs(vRest.x), .115)); diffuseColor.rgb *= 1. - .3 * hem;`, herMove(true));
// Tied back: the hairline cut clean from the forehead to the ears (this mesh comes lying down, in centimetres).
const herHair = toon(0x9a9a9a), tie = toon(0x39415a), swept = patch(toon(0x9a9a9a), 'float back = vRest.y * .01, up = -vRest.z * .01; if (back > .018 && up < 1.728 - max(0., .07 - back) * 1.25) discard;', { normal: '', move: 'transformed += normal * .35;' });
const herBrow = patch(toon(0x2a1c14), '', { normal: '', move: 'transformed.y += .003 + .0035 * (1. - smoothstep(.012, .05, abs(position.x)));' });
// Her line is finer round the face: thick, it draws a shadow under the lip.
const FACE = '(1. - .55 * step(1.46, position.y))';
const line = (move, width = INK, face = '1.') => { const m = new THREE.MeshBasicMaterial({ color: 0x0a1230, side: THREE.BackSide }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * (${width} * ${face} + ${move});`); }; m.customProgramCacheKey = () => move + width + face; return m; };
const ink = line('0.'), inkCap = line('0.'), inkDressed = line(`${SHIRT} * .034 + (${LEGS} + ${FEET}) * .02`), inkHair = line('0.'), HER_CLOTHES = `${TEE} * .022 + ${SHORTS} * (.012 + .05 * (.95 - position.y)) + ${SHOES} * .02`, herInk = line(HER_CLOTHES, INK, FACE), herInkHair = line('0.0'), fineInk = line(HER_CLOTHES, 0.0062, '(1. - .75 * step(1.5, position.y) * step(abs(position.x), .05) * step(.03, position.z))'), fineInkHair = line('0.0', 0.0062);

// --- What each one wears: the meshes that exist for him, and the materials of every layer ---------------
const worn = { nadador: [], banador: [], arbitro: [], tecnico: [], entrenadora: [] };
const DARK_LINES = new Set([ink, inkCap, inkDressed, inkHair, herInk, herInkHair, fineInk, fineInkHair]);
const wear = (mesh, material, who) => { mesh.material = material; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = !DARK_LINES.has(material) && material !== eye && material !== brow && material !== herBrow; for (const w of who) worn[w].push([mesh, material]); return mesh; };
const twin = (mesh, material, who) => { const t = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, material) : new THREE.Mesh(mesh.geometry, material); if (mesh.isSkinnedMesh) t.bind(mesh.skeleton, mesh.bindMatrix); t.position.copy(mesh.position); t.rotation.copy(mesh.rotation); t.scale.copy(mesh.scale); mesh.parent.add(t); return wear(t, material, who); };
const WET = ['nadador', 'banador'], DRY = ['arbitro', 'tecnico'], EVERY = [...WET, ...DRY];
twin(parts.skin, white, ['arbitro']); twin(parts.skin, dark, ['tecnico']); twin(parts.skin, trousers, ['arbitro']); twin(parts.skin, shirt, DRY); twin(parts.skin, inkDressed, DRY); twin(parts.skin, ink, WET);
for (const [mesh, mat] of [[parts.buzz, buzz], [parts.parted, parted]]) { wear(mesh, mat, DRY); }
const capMeshes = []; parts.cap.traverse((m) => m.isMesh && capMeshes.push(m));
for (const m of capMeshes) { const strap = m.geometry.type === 'TubeGeometry'; if (!strap && !m.userData.dark) { const o = twin(m, inkCap, WET); if (m.scale.x !== 1) o.scale.multiplyScalar(1.12); } wear(m, m.userData.dark ? hole : strap || parts.guards.includes(m) ? capDark : cap, WET); }
wear(parts.skin, skin, WET); wear(parts.eyes, eye, EVERY); wear(parts.brows, brow, EVERY); wear(parts.beard, beard, EVERY);
{ const p = her.parts, me = ['entrenadora']; twin(p.skin, herShirt, me); twin(p.skin, herInk, me); twin(p.tail, herInkHair, me); wear(p.skin, herBody, me); wear(p.eyes, eye, me); wear(p.brows, herBrow, me); wear(p.swept, swept, me); wear(p.tail, herHair, me); wear(p.tie, tie, me); }
parts.ball.visible = her.parts.ball.visible = false;
// --- What they take out to celebrate: an axe, an oar, a phone, two sticks -------------------------------
const wood = toon(0xd9a05b), steel = toon(0xdfe6f2), black = toon(0x1a2036), screen = new THREE.MeshBasicMaterial({ color: 0x9fe3ff }), inkProp = new THREE.MeshBasicMaterial({ color: 0x0a1230, side: THREE.BackSide });
DARK_LINES.add(inkProp);
const PROPS = [wood, steel, black, screen, inkProp];
/** A thing made of boxes and rods along +y, the hand at the origin; each piece with its outline. */
const thing = (...pieces) => { const g = new THREE.Group(); for (const [geometry, material, x, y, z, grow] of pieces) { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); g.add(m); wear(m, material, ['nadador']); const o = new THREE.Mesh(geometry, inkProp); o.position.copy(m.position); o.scale.set(...grow); g.add(o); wear(o, inkProp, ['nadador']); } g.visible = false; scene.add(g); return g; };
const rod = (r0, r1, l) => new THREE.CylinderGeometry(r0, r1, l, 10), box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const THINGS = {
  axe: thing([rod(0.022, 0.026, 0.95), wood, 0, 0.3, 0, [1.7, 1.03, 1.7]], [box(0.05, 0.2, 0.27), steel, 0, 0.7, 0.1, [1.6, 1.16, 1.12]]),
  oar: thing([rod(0.022, 0.026, 1.7), wood, 0, 0.72, 0, [1.7, 1.02, 1.7]], [box(0.05, 0.46, 0.17), steel, 0, 1.6, 0, [1.6, 1.07, 1.18]]),
  phone: thing([box(0.055, 0.34, 0.18), black, 0, 0.08, 0, [1.6, 1.12, 1.22]], [box(0.065, 0.25, 0.13), screen, 0, 0.09, 0, [1, 1, 1]]),
  stick: thing([rod(0.03, 0.036, 0.62), wood, 0, 0.12, 0, [1.6, 1.05, 1.6]]), stick2: thing([rod(0.03, 0.036, 0.62), wood, 0, 0.12, 0, [1.6, 1.05, 1.6]]),
};
const UPWARDS = new THREE.Vector3(0, 1, 0);
/** Puts it in his hands: `at` where, `along` which way it points (in his own axes). */
const holdThing = (g, at, along, spin = 0) => { g.visible = true; sw.group.add(g); g.position.copy(at); g.quaternion.setFromUnitVectors(UPWARDS, new THREE.Vector3(...along).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(UPWARDS, spin)); };
const takeOut = (pose, res) => {
  for (const g of Object.values(THINGS)) g.visible = false;
  if (!pose.prop) return; const both = res.r.hand.clone().lerp(res.l.hand, 0.5);
  if (pose.prop === 'axe') holdThing(THINGS.axe, both, pose.axe);
  else if (pose.prop === 'oar') holdThing(THINGS.oar, both, pose.oar);
  else if (pose.prop === 'sticks') { holdThing(THINGS.stick, res.r.ball, res.r.hand.y > res.l.hand.y ? [0.1, 1, 0.25] : [0.12, -0.35, 0.8]); holdThing(THINGS.stick2, res.l.ball, res.l.hand.y > res.r.hand.y ? [-0.1, 1, 0.25] : [-0.12, -0.35, 0.8]); }
  else holdThing(THINGS.phone, res.r.ball, pose.prop === 'selfie' ? [-0.1, 1, 0.1] : [0.05, 1, 0.1], pose.prop === 'selfie' ? 1.2 : 0.25);
};
const HAIR_OF_HERS = [swept, herHair];
const every = new Set(Object.values(worn).flatMap((list) => list.map(([m]) => m)));
const OPTIONAL = new Set([...PROPS, trousers, beard, buzz, parted, swept, herHair, ...DARK_LINES, eye, brow, herBrow]); // these never hide what is behind them
const veil = new THREE.MeshBasicMaterial({ colorWrite: false }); // what hides others without being drawn itself

const above = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), below = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
const gl = r.getContext();
function shoot(P, who, clip, visible, div) {
  for (const m of every) m.visible = false;
  for (const [o, m] of worn[who] ?? []) { const on = visible.includes(m); o.material = on ? m : veil; o.renderOrder = on ? 1 : 0; o.visible = on || !OPTIONAL.has(m); } // the veils first: what they hide must not be painted
  r.clippingPlanes = clip ? [clip] : []; const w = P.W / div, h = P.H / div, rw = w * SS, rh = h * SS; r.setViewport(0, 0, rw, rh); r.setScissor(0, 0, rw, rh); r.setScissorTest(true); r.clear(); r.render(scene, P.cam);
  const big = new Uint8Array(rw * rh * 4); gl.readPixels(0, 0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, big); const px = new Uint8ClampedArray(w * h * 4); let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y++) { const a = (rh - 1 - y * 2) * rw * 4, b = a - rw * 4; for (let x = 0; x < w; x++) { const i = a + x * 8, k = b + x * 8, al = big[i + 3] + big[i + 7] + big[k + 3] + big[k + 7]; if (al < 26) continue; const o = (y * w + x) * 4, f = 255 / al, deep = div > 1 ? SUNK : 0; for (let c = 0; c < 3; c++) px[o + c] = (big[i + c] + big[i + 4 + c] + big[k + c] + big[k + 4 + c]) * f * (1 - deep) + DEEP[c] * deep; px[o + 3] = al / 4; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (x1 < 0) return null; const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1; c.getContext('2d').putImageData(new ImageData(px, w, h), -x0, -y0); return { c, ox: x0 - P.AX / div, oy: y0 - P.AY / div, n };
}
const proj = (P, v) => { const p = v.clone().project(P.cam); return [Math.round((p.x * P.W) / 2), Math.round(((1 - p.y) * P.H) / 2 - P.AY), v.clone().applyMatrix4(P.cam.matrixWorldInverse).z]; };

// --- The drawings ------------------------------------------------------------------------------------
// A player: [under, body, beard, cap] as [page, x, y, w, h, ox, oy] or 0, then the number's spot on the
// cap [x, y, radius, how much of the cap is seen 0–100] and the ball's [x, y, in front] or 0.
// Somebody on the deck: [shirt, body, beard, cap, number, right hand, cropped hair, hair with a parting].
const all = { ...GESTOS, ...FIESTA, ...PERSONAS };
const names = q.get('solo') ? q.get('solo').split(',') : Object.entries(all).flatMap(([g, G]) => G.dirs.flatMap((d) => Array.from({ length: G.n }, (_, i) => `${g}/${i}/${d}`)));
const jobs = [], drawings = {}, people = {}; const t0 = performance.now(); window.hecho = 0; window.total = names.length;
const layer = (...args) => { const L = shoot(...args); if (!L) return [0, null]; const m = [0, 0, 0, L.c.width, L.c.height, Math.round(L.ox), Math.round(L.oy)]; jobs.push({ c: L.c, m }); return [m, L]; };
for (const name of names) {
  const [g, i, d] = name.split('/'), G = all[g], P = G.outfit ? FLOOR : POOL, who = G.outfit ?? 'nadador', pose = G.f(G.loop ? i / G.n : i / Math.max(1, G.n - 1)), figure = who === 'entrenadora' ? her : sw, res = figure.setPose(pose); takeOut(pose, res);
  figure.group.rotation.y = (d * Math.PI) / 4; scene.updateMatrixWorld(true);
  for (const m of every) m.visible = false; for (const [o, m] of worn[who]) { o.material = m; o.visible = m !== beard && m !== buzz && m !== parted && m !== trousers; } r.shadowMap.needsUpdate = true;
  const w = (v) => v.clone().applyMatrix4(figure.group.matrixWorld), cr = proj(P, w(res.crown)), rad = 0.1 * SHAPE.head * P.S;
  const spot = (H0) => [cr[0], cr[1], Math.round(rad), Math.round(100 * Math.min(1, (H0?.n ?? 0) / (Math.PI * rad * rad * 0.84)))];
  if (!G.outfit) {
    const [under] = layer(P, who, below, [skin, cap, capDark, ink, inkCap, ...PROPS], UNDER), [body] = layer(P, who, above, [skin, eye, brow, cap, capDark, hole, ink, inkCap, ...PROPS], 1), [hat, H0] = layer(P, who, above, [cap, capDark, hole], 1), [hairs] = layer(P, who, above, [beard], 1);
    let ball = 0; if (res.ballAt) { const b = proj(P, w(res.ballAt)), hand = proj(P, w(res.r.hand)); ball = [b[0], b[1], b[2] > hand[2] - 0.02 ? 1 : 0]; }
    drawings[name] = [under, body, hairs, hat, spot(H0), ball];
  } else if (who === 'entrenadora') {
    // Her hair goes where the short hair of the others does: the game tints it the same way.
    const hand = proj(P, w(res.r.hand));
    const at = G.wet ? above : null;
    people[name] = [layer(P, who, at, [herShirt], 1)[0], layer(P, who, at, [herBody, herShirt, herInk, herInkHair, eye, herBrow, tie], 1)[0], 0, 0, spot(null), [hand[0], hand[1]], 0, layer(P, who, at, HAIR_OF_HERS, 1)[0]];
  } else {
    const wet = who === 'banador', flesh = wet ? [skin, cap, capDark, hole, ink, inkCap] : [who === 'arbitro' ? white : dark, shirt, inkDressed];
    const [body] = layer(P, who, null, [...flesh, eye, brow], 1), [hairs] = layer(P, who, null, [beard], 1), [hat, H0] = wet ? layer(P, who, null, [cap, capDark, hole], 1) : [0, null];
    const hand = proj(P, w(res.r.hand));
    people[name] = [wet ? 0 : layer(P, who, null, who === 'arbitro' ? [shirt, trousers] : [shirt], 1)[0], body, hairs, hat, spot(H0), [hand[0], hand[1]], wet ? 0 : layer(P, who, null, [buzz], 1)[0], wet ? 0 : layer(P, who, null, [parted], 1)[0]];
  }
  if (++window.hecho % 20 === 0) await new Promise((k) => setTimeout(k));
}
const balls = [];
if (!q.get('solo')) { // The ball, eight turns.
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#ffd21f'; x.fillRect(0, 0, 512, 256); x.strokeStyle = '#0a1230'; x.lineWidth = 10;
  for (const y of [84, 128, 172]) { x.beginPath(); for (let i = 0; i <= 512; i += 8) x.lineTo(i, y + Math.sin((i / 512) * Math.PI * 4) * (y === 128 ? 0 : 22) * (y < 128 ? 1 : -1)); x.stroke(); } for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(i * 128 + 30, 0); x.lineTo(i * 128 + 30, 256); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const b = parts.ball; b.material = toon(0xffffff, { map: t }); b.visible = true; b.position.set(0, 0.5, 0); sw.group.rotation.set(0, 0, 0);
  const o = new THREE.Mesh(b.geometry, ink); o.scale.setScalar(SHAPE.ball); o.position.copy(b.position); sw.group.add(o); worn.balon = [[b, b.material], [o, ink]];
  for (let i = 0; i < 8; i++) { b.rotation.set((i * Math.PI) / 4, 0.5, 0.35, 'ZYX'); const [m, L] = layer(POOL, 'balon', null, [b.material, ink], 1), p = proj(POOL, b.position); m[5] = Math.round(L.ox - p[0]); m[6] = Math.round(L.oy - p[1]); balls.push(m); }
}
// --- Her portrait, for the speech bubbles: closer, from the front and already in her colours -----------
{
  const S = 500, W = 320, H = 320, SIZE = W / S, cam = new THREE.OrthographicCamera(-SIZE / 2, SIZE / 2, SIZE / 2, -SIZE / 2, -10, 10);
  her.setPose({ ...PERSONAS['entrenadora-espera'].f(0), lean: 2, lookUp: 3, lookYaw: 4, lookRoll: 4, tail: 10, tailSide: 20 }); her.group.rotation.y = -0.42; scene.updateMatrixWorld(true);
  const eye0 = new THREE.Vector3(0.05, 1.665, 0); cam.position.copy(eye0).add(new THREE.Vector3(0, 0.3, 3)); cam.lookAt(eye0); cam.updateMatrixWorld();
  for (const pair of worn.entrenadora) if (pair[1] === herInk) pair[1] = fineInk; else if (pair[1] === herInkHair) pair[1] = fineInkHair;
  for (const m of every) m.visible = false; for (const [o, m] of worn.entrenadora) { o.material = m; o.visible = true; } const lamp = key.position.clone(); key.position.set(-0.5, 2.6, 4); r.shadowMap.needsUpdate = true;
  const P = { W, H, AX: 0, AY: 0, cam }, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const paint = (L, tint) => { const t = document.createElement('canvas'); t.width = W; t.height = H; const x = t.getContext('2d'); x.drawImage(L.c, L.ox, L.oy); x.globalCompositeOperation = 'multiply'; x.fillStyle = tint; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-in'; x.drawImage(L.c, L.ox, L.oy); g.drawImage(t, 0, 0); };
  const sky = g.createRadialGradient(W / 2, H * 0.42, 20, W / 2, H * 0.5, W * 0.75); sky.addColorStop(0, '#fff0a8'); sky.addColorStop(0.55, '#ffd21f'); sky.addColorStop(1, '#f39a1e'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  paint(shoot(P, 'entrenadora', null, [herBody, herShirt, fineInk, fineInkHair, eye, herBrow, tie], 1), '#fae6d6'); paint(shoot(P, 'entrenadora', null, [herShirt], 1), '#1f56cf'); paint(shoot(P, 'entrenadora', null, HAIR_OF_HERS, 1), '#3a2d27');
  key.position.copy(lamp); window.retrato = c.toDataURL('image/png'); if (q.get('solo')) document.body.append(c);
}
// --- Packing: a skyline, two pixels apart; the tallest first ------------------------------------------
jobs.sort((a, b) => b.c.height - a.c.height || b.c.width - a.c.width); const pages = [];
const fit = (sky, w, h) => { let best = null; for (let i = 0; i < sky.length; i++) { const x = sky[i].x; if (x + w > MAX) break; let y = 0, left = w, waste = 0; for (let k = i; left > 0; k++) { const s = sky[k]; if (s.y > y) y = s.y; left -= s.w; } if (y + h > MAX) continue; left = w; for (let k = i; left > 0; k++) { const s = sky[k]; waste += (y - s.y) * Math.min(left, s.w); left -= s.w; } const score = y + h + waste / w; if (!best || score < best.score) best = { i, x, y, score }; } return best; };
for (const j of jobs) { const w = j.c.width + 2, h = j.c.height + 2; let page = 0, at = null; for (; !at; page++) { pages[page] ??= [{ x: 0, y: 0, w: MAX }]; at = fit(pages[page], w, h); } page--; const sky = pages[page]; Object.assign(j.m, { 0: page, 1: at.x + 1, 2: at.y + 1 });
  sky.splice(at.i, 0, { x: at.x, y: at.y + h, w }); let k = at.i + 1; while (k < sky.length && sky[k].x < at.x + w) { const cut = at.x + w - sky[k].x; if (cut >= sky[k].w) sky.splice(k, 1); else { sky[k].x += cut; sky[k].w -= cut; break; } } }
const sheets = pages.map((sky, i) => { const c = document.createElement('canvas'); c.width = MAX; c.height = Math.min(MAX, Math.ceil(Math.max(...sky.map((s) => s.y)) / 4) * 4); const g = c.getContext('2d'); for (const j of jobs) if (j.m[0] === i) g.drawImage(j.c, j.m[1], j.m[2]); return c; });
window.meta = JSON.stringify({ scale: POOL.S, under: UNDER, pages: sheets.map((c) => [c.width, c.height]), ball: balls, drawings, deck: { scale: FLOOR.S, drawings: people } });
window.lamina = (i) => sheets[i].toDataURL('image/png'); window.info = { segundos: Math.round((performance.now() - t0) / 1000), laminas: sheets.map((c) => c.height), dibujos: names.length };
if (q.get('solo')) { document.body.style.background = '#2a7fc4'; const z = Number(q.get('z') ?? 1); for (const n of names) { const e = document.createElement('canvas'); e.width = 260; e.height = 290; e.style.cssText = `width:${260 * z}px`; const g = e.getContext('2d'); const inks = { 0: '#1f56cf', 1: '#fae6d6', 7: '#3a2d27' }; const put = (l, a, k = 1) => { if (!l) return; g.globalAlpha = a; g.drawImage(sheets[l[0]], l[1], l[2], l[3], l[4], 130 + l[5] * k, (people[n] ? 250 : 200) + l[6] * k, l[3] * k, l[4] * k); }; if (people[n]) { const p = people[n]; g.fillStyle = '#efece0'; g.fillRect(0, 0, 260, 290); put(p[1], 1); put(p[7], 1); if (n.startsWith('entrenadora')) for (const i of [1, 0, 7]) { const [pg, x, y, w, h, ox, oy] = p[i], t = document.createElement('canvas'); t.width = w; t.height = h; const c2 = t.getContext('2d'); c2.drawImage(sheets[pg], x, y, w, h, 0, 0, w, h); c2.globalCompositeOperation = 'multiply'; c2.fillStyle = inks[i]; c2.fillRect(0, 0, w, h); c2.globalCompositeOperation = 'destination-in'; c2.drawImage(sheets[pg], x, y, w, h, 0, 0, w, h); g.drawImage(t, 130 + ox, 250 + oy); } } else { const [u, s, b, c] = drawings[n]; put(u, 0.5, UNDER); put(s, 1); if (n.includes('keeper')) put(b, 1); put(c, 1); } document.body.append(e); } }
window.listo = true;
