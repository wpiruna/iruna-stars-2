// The swimmer: CC0 body + water polo cap, posed by directions and two-bone IK.
// Character space: +Z where he faces, +X his left, +Y up, the water surface at y = 0.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;
const UP = V(0, 1, 0);

/** Orthonormal frame with Y along `dir` and Z as close as possible to `pole`. */
function frame(dir, pole) {
  const y = dir.clone().normalize();
  const z = pole.clone().addScaledVector(y, -pole.dot(y));
  if (z.lengthSq() < 1e-6) z.set(0.01, 0.02, 1).addScaledVector(y, -z.dot(y));
  z.normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
}

export const BALL_R = 0.108;

/**
 * Hair tied back in a ponytail: the skull cap of close-cropped hair, and the tail from its tie. The tail hangs from
 * an empty of its own so that a pose can swing it (`tail`, degrees backwards; `tailSide`, to his left).
 */
function ponytail() {
  const at = V(0, 1.712, -0.112);
  const group = new THREE.Group(); group.position.copy(at);
  const path = new THREE.CatmullRomCurve3([V(0, 0, 0.012), V(0, 0.012, -0.03), V(0, -0.018, -0.066), V(0, -0.085, -0.08), V(0, -0.165, -0.07), V(0, -0.235, -0.05)]);
  const width = [0.013, 0.021, 0.029, 0.031, 0.025, 0.004]; const RINGS = 40, SIDES = 14;
  const tail = new THREE.TubeGeometry(path, RINGS, 1, SIDES); const p = tail.attributes.position; const c = V(0, 0, 0);
  for (let i = 0; i <= RINGS; i++) {
    const u = (i / RINGS) * (width.length - 1), k = Math.min(width.length - 2, Math.floor(u)), w = width[k] + (width[k + 1] - width[k]) * (u - k);
    path.getPointAt(i / RINGS, c);
    for (let j = 0; j <= SIDES; j++) { const n = i * (SIDES + 1) + j; p.setXYZ(n, c.x + (p.getX(n) - c.x) * w * 0.92, c.y + (p.getY(n) - c.y) * w, c.z + (p.getZ(n) - c.z) * w); }
  }
  tail.computeVertexNormals();
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.0165, 0.007, 10, 20)); tie.position.set(0, 0.004, -0.004);
  const hair = new THREE.Mesh(tail); group.add(hair, tie);
  return { group, hair, tie };
}

const BODIES = {
  hombre: { file: 'cuerpo/Superhero_Male_FullBody', node: 'SuperHero_Male', extra: ['pelo/Hair_Beard', 'pelo/Hair_Buzzed', 'pelo/Hair_SimpleParted'] },
  mujer: { file: 'cuerpo-mujer/Superhero_Female_FullBody', node: 'Superhero_Female', extra: ['pelo/Hair_BuzzedFemale'] },
};

export async function loadSwimmer(kind = 'hombre') {
  THREE.DefaultLoadingManager.onError = () => {};
  const dir = '/fuentes-3d/quaternius/extraido/'; const which = BODIES[kind];
  const loader = new GLTFLoader();
  const warn = console.error; console.error = () => {};
  const [body, ...extra] = await Promise.all([which.file, ...which.extra].map((f) => loader.loadAsync(`${dir}${f}.gltf`)));
  console.error = warn;
  const group = new THREE.Group();
  const model = body.scene;
  group.add(model);
  model.updateMatrixWorld(true);
  const bone = (n) => model.getObjectByName(n);
  const parts = { skin: model.getObjectByName(which.node), eyes: model.getObjectByName('Eyes'), brows: model.getObjectByName('Eyebrows'), beard: null, cap: new THREE.Group(), ball: null };
  for (const m of [parts.skin, parts.eyes, parts.brows]) m.frustumCulled = false;

  // --- Cap: a shell over the skull, cut from the forehead to the nape, with ear guards and strap.
  const shell = new THREE.SphereGeometry(1, 48, 32);
  const p = shell.attributes.position;
  const cutAt = new Set();
  for (let i = 0; i < p.count; i++) {
    const v = V(p.getX(i) * 0.0885, 1.712 + p.getY(i) * 0.108, -0.004 + p.getZ(i) * 0.1185);
    const cut = 1.7 + (v.z + 0.004) * 0.5;
    if (v.y < cut) { cutAt.add(i); const k = THREE.MathUtils.clamp((cut - v.y) / 0.1, 0, 1); v.y = cut; v.x *= 1 - 0.5 * k; v.z = (v.z + 0.004) * (1 - 0.5 * k) - 0.004; }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // No lid under the cap: the forehead shows right up to the hem.
  const tri = shell.index.array; const kept = []; for (let i = 0; i < tri.length; i += 3) if (![tri[i], tri[i + 1], tri[i + 2]].every((v) => cutAt.has(v))) kept.push(tri[i], tri[i + 1], tri[i + 2]);
  shell.setIndex(kept); shell.computeVertexNormals();
  const capMesh = new THREE.Mesh(shell);
  const guards = [];
  for (const s of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16)); ring.scale.set(0.012, 0.036, 0.03); ring.position.set(s * 0.0888, 1.69, -0.004);
    const hole = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12)); hole.scale.set(0.004, 0.0135, 0.0125); hole.position.set(s * 0.0998, 1.69, -0.004); hole.userData.dark = true;
    guards.push(ring, hole);
  }
  const strap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.088, 1.675, 0), V(-0.066, 1.635, 0.03), V(-0.03, 1.606, 0.066), V(0, 1.6, 0.075), V(0.03, 1.606, 0.066), V(0.066, 1.635, 0.03), V(0.088, 1.675, 0)]), 30, 0.0024, 6));
  parts.cap.add(capMesh, ...guards, strap);
  parts.guards = guards;
  const head = bone('Head');
  const wear = (o) => { group.add(o); o.updateMatrixWorld(true); head.attach(o); return o; };
  let tail = null;
  if (kind === 'hombre') {
    wear(parts.cap);
    // Hair of the people on the deck (no cap): close-cropped, and short with a parting.
    for (const [i, k] of ['beard', 'buzz', 'parted'].entries()) parts[k] = wear(extra[i].scene.children[0]);
  } else {
    parts.swept = wear(extra[0].scene.children[0]);
    const pony = ponytail(); tail = wear(pony.group); parts.tail = pony.hair; parts.tie = pony.tie; tail.userData.q = tail.quaternion.clone();
  }
  const crown = new THREE.Object3D(); crown.position.set(0, 1.735, -0.004); group.add(crown); crown.updateMatrixWorld(true); head.attach(crown);

  parts.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 28)); group.add(parts.ball);

  // --- Rest pose of every bone we steer ---------------------------------------------------------
  const names = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'];
  for (const s of ['l', 'r']) names.push(...['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'].map((n) => `${n}_${s}`), ...['index', 'middle', 'ring', 'pinky', 'thumb'].flatMap((f) => [1, 2, 3].map((i) => `${f}_0${i}_${s}`)));
  const rest = {};
  for (const n of names) { const b = bone(n); rest[n] = { b, q: b.getWorldQuaternion(new THREE.Quaternion()), p: b.getWorldPosition(V(0, 0, 0)), lq: b.quaternion.clone(), lp: b.position.clone() }; }
  const between = (a, b) => rest[b].p.clone().sub(rest[a].p);
  const len = { up: between('upperarm_l', 'lowerarm_l').length(), low: between('lowerarm_l', 'hand_l').length(), th: between('thigh_l', 'calf_l').length(), ca: between('calf_l', 'foot_l').length() };
  // Rest frames: arms open in a T with the elbows pointing back; knees and toes forward.
  const restFrame = {};
  for (const s of ['l', 'r']) {
    const x = s === 'l' ? 1 : -1;
    for (const n of ['upperarm', 'lowerarm']) restFrame[`${n}_${s}`] = frame(V(x, 0, 0), V(0, 0, -1));
    restFrame[`hand_${s}`] = frame(V(x, 0, 0), V(0, -1, 0)); // Z = palm
    for (const n of ['thigh', 'calf']) restFrame[`${n}_${s}`] = frame(V(0, -1, 0), V(0, 0, 1));
    restFrame[`foot_${s}`] = frame(V(0, -0.35, 1), V(0, 1, 0));
  }
  /** Turns a bone so that it points along `dir` with its reference side towards `pole`. */
  const aim = (name, dir, pole) => {
    const { b, q } = rest[name];
    const world = frame(dir, pole).multiply(restFrame[name].clone().invert()).multiply(q);
    b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    b.updateMatrixWorld(true);
  };
  const limb = (from, dir, l1, l2, ext, pole) => {
    const reach = Math.min(0.999, Math.max(0.15, ext)) * (l1 + l2);
    const d = dir.clone().normalize();
    const cos = THREE.MathUtils.clamp((l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach), -1, 1);
    const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const mid = from.clone().addScaledVector(d, l1 * cos).addScaledVector(side, l1 * Math.sqrt(1 - cos * cos));
    return { mid, end: from.clone().addScaledVector(d, reach), side };
  };
  const wpos = (b) => b.getWorldPosition(V(0, 0, 0));

  /** Style knobs: size of head, hands and limbs. */
  const shape = { head: 1, cap: 1, hand: 1, width: 1, limb: 1 };

  function setPose(k) {
    for (const n of names) { rest[n].b.quaternion.copy(rest[n].lq); rest[n].b.position.copy(rest[n].lp); rest[n].b.scale.setScalar(1); }
    group.position.set(0, 0, 0); group.quaternion.identity(); group.updateMatrixWorld(true);
    const turn = (n, q) => { const b = rest[n].b; const world = q.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())); b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world)); b.updateMatrixWorld(true); };
    const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD, 'YXZ'));
    // Pelvis: height over the water, lean forward, roll and yaw; then the spine.
    const pelvis = rest.pelvis.b;
    const target = V(k.x ?? 0, k.y, k.z ?? 0);
    pelvis.position.copy(pelvis.parent.worldToLocal(target.clone())); pelvis.updateMatrixWorld(true);
    turn('pelvis', E(k.lean ?? 0, k.yaw ?? 0, k.roll ?? 0));
    const third = (v) => (v ?? 0) / 3;
    // Spine axes follow the trunk: bend about his own side axis, twist about his own long axis.
    for (const n of ['spine_01', 'spine_02', 'spine_03']) {
      const b = rest[n].b; const q0 = b.getWorldQuaternion(new THREE.Quaternion()).multiply(rest[n].q.clone().invert());
      turn(n, q0.clone().multiply(E(third(k.bend), third(k.twist), third(k.side))).multiply(q0.clone().invert()));
    }
    rest.spine_03.b.scale.set(shape.width, 1, shape.width);
    // Head: looks along a world direction whatever the trunk does (the neck takes half).
    const look = E(k.lookUp !== undefined ? -k.lookUp : 0, k.lookYaw ?? 0, k.lookRoll ?? 0);
    for (const [n, w] of [['neck_01', 0.5], ['Head', 1]]) {
      const b = rest[n].b; const goal = look.clone().multiply(rest[n].q); const world = b.getWorldQuaternion(new THREE.Quaternion()).slerp(goal, w);
      b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world)); b.updateMatrixWorld(true);
    }
    rest.Head.b.scale.setScalar(shape.head / 1); rest.neck_01.b.scale.setScalar(1); parts.cap.scale.setScalar(1);
    if (tail) tail.quaternion.copy(tail.userData.q).multiply(E(k.tail ?? 0, 0, k.tailSide ?? 0));
    const out = {};
    for (const s of ['l', 'r']) {
      const x = s === 'l' ? 1 : -1;
      const flip = (a) => V(a[0] * x, a[1], a[2]);
      const arm = k[s === 'l' ? 'L' : 'R'];
      const d = flip(arm.d).normalize();
      // The collar bone follows a raised or crossed arm.
      const clav = rest[`clavicle_${s}`].b; const lift = Math.max(0, d.y) * 26; const fwd = d.z * 14;
      turn(`clavicle_${s}`, new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), x * lift * RAD).multiply(new THREE.Quaternion().setFromAxisAngle(UP, -x * fwd * RAD))); void clav;
      const from = wpos(rest[`upperarm_${s}`].b);
      const l = limb(from, d, len.up, len.low, arm.e, flip(arm.p));
      aim(`upperarm_${s}`, l.mid.clone().sub(from), l.side);
      aim(`lowerarm_${s}`, l.end.clone().sub(l.mid), l.side);
      const hd = arm.h ? flip(arm.h).normalize() : l.end.clone().sub(l.mid).normalize();
      const palm = arm.palm ? flip(arm.palm) : V(0, -1, 0.2);
      aim(`hand_${s}`, hd, palm);
      rest[`hand_${s}`].b.scale.setScalar(shape.hand);
      const curl = (arm.c ?? 0.25) * 70;
      for (const f of ['index', 'middle', 'ring', 'pinky']) for (const i of [1, 2, 3]) { const b = rest[`${f}_0${i}_${s}`].b; const palmAxis = hd.clone().cross(palm).normalize(); turn(`${f}_0${i}_${s}`, new THREE.Quaternion().setFromAxisAngle(palmAxis, curl * (i === 1 ? 0.7 : 1) * RAD)); void b; }
      const palmN = palm.clone().addScaledVector(hd, -palm.dot(hd)).normalize();
      const hand = wpos(rest[`hand_${s}`].b);
      out[s] = { hand: hand.clone(), ball: hand.clone().addScaledVector(hd, 0.085 * shape.hand).addScaledVector(palmN, 0.03 + BALL_R * (shape.ball ?? 1)) };
      const leg = k[s === 'l' ? 'legL' : 'legR'];
      const hip = wpos(rest[`thigh_${s}`].b);
      const g = limb(hip, flip(leg.d), len.th, len.ca, leg.e, flip(leg.p));
      aim(`thigh_${s}`, g.mid.clone().sub(hip), g.side);
      aim(`calf_${s}`, g.end.clone().sub(g.mid), g.side);
      const toe = leg.t ? flip(leg.t) : V(0, -0.6, 0.8);
      aim(`foot_${s}`, toe, g.side.clone().add(V(0, 0.2, 0)));
    }
    group.updateMatrixWorld(true);
    const ballAt = k.ball === 'r' ? out.r.ball : k.ball === 'l' ? out.l.ball : Array.isArray(k.ball) ? V(...k.ball) : k.ball === 'both' ? out.l.ball.clone().lerp(out.r.ball, 0.5) : null;
    out.ballAt = ballAt;
    out.crown = crown.getWorldPosition(V(0, 0, 0));
    parts.ball.scale.setScalar(shape.ball ?? 1);
    if (ballAt) parts.ball.position.copy(ballAt);
    return out;
  }
  return { group, parts, setPose, shape, len };
}
