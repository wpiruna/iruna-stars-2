// The celebrations (E6): same notation as gestos.js. `prop` puts something in the hands: an axe, an oar,
// a phone, the sticks of the txalaparta. Most are only drawn facing the stand: they are for the camera.
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const mix = (a, b, t) => (typeof a === 'number' && typeof b === 'number' ? a + (b - a) * t : Array.isArray(a) && Array.isArray(b) ? a.map((v, i) => mix(v, b[i], t)) : a && b && typeof a === 'object' && typeof b === 'object' ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, a[k] === undefined ? b[k] : b[k] === undefined ? a[k] : mix(a[k], b[k], t)])) : t < 0.5 ? a : b);
const ease = (t) => t * t * (3 - 2 * t);
const keys = (list, t) => { for (let i = 1; i < list.length; i++) if (t <= list[i][0]) { const [a, pa] = list[i - 1], [b, pb] = list[i]; return mix(pa, pb, ease((t - a) / (b - a))); } return list.at(-1)[1]; };
const kick = (t) => { const leg = (f) => ({ d: [0.5 + 0.16 * cos(f), -0.8, 0.42 + 0.22 * sin(f)], e: 0.74 + 0.07 * sin(f), p: [0.75, 0.3, 0.8], t: [0.6, -0.5, 0.5] }); return { legR: leg(t * TAU), legL: leg(t * TAU + Math.PI) }; };
const FIST = { h: [0, 1, 0], palm: [0, 0, 1], c: 1 };

/** Double biceps, squeezing. */
const biceps = (t) => { const a = Math.abs(sin(t * TAU)), s = sin(t * TAU); const arm = (k) => ({ d: [0.8 - 0.12 * k, 0.62 + 0.1 * k, 0.12], e: 0.6 - 0.09 * k, p: [0.7, -1, 0.05], h: [-0.75, 0.65, 0], palm: [-0.6, -0.8, 0], c: 1 }); return { y: -0.19 + 0.05 * a, lean: -3, bend: -6, twist: 16 * s, side: 7 * s, lookUp: 6, lookYaw: 34 * s, R: arm(a), L: arm(a), ...kick(t), ball: null }; };
/** Fast asleep on his own hands. */
const sleep = (t) => { const b = sin(t * TAU); return { y: -0.27 + 0.03 * b, lean: 4, bend: 6, twist: 6, side: 9 - 2 * b, lookUp: -8, lookYaw: -6, lookRoll: 32 - 3 * b, R: { d: [0.34, 0.36, 0.42], e: 0.46, p: [1, -0.8, 0], h: [-0.45, 0.75, 0], palm: [-0.7, -0.5, 0.1], c: 0.06 }, L: { d: [-0.86, 0.1, 0.62], e: 0.74, p: [0.6, -1, 0.3], h: [-0.4, 0.85, 0.1], palm: [-0.8, -0.4, 0], c: 0.06 }, ...kick(t), ball: null }; };
/** On the phone, the other hand doing the talking. */
const phone = (t) => { const a = sin(t * TAU); return { y: -0.23 + 0.03 * a, lean: 1, bend: 0, twist: -8, side: 3, lookUp: 6, lookYaw: 12, lookRoll: -9, R: { d: [0.3, 0.7, 0.2], e: 0.5, p: [1, -0.6, 0], h: [-0.25, 0.95, 0.12], palm: [-1, 0, 0.1], c: 0.55 }, L: { d: [0.8, 0.14 + 0.2 * a, 0.55], e: 0.72, p: [0.3, -1, -0.3], h: [0.5, 0.5 + 0.4 * a, 0.5], palm: [-0.1, 1, 0.2], c: 0.12 + 0.3 * Math.max(0, a) }, ...kick(t), ball: null, prop: 'phone' }; };
/** An aeroplane, banking. */
const plane = (t) => { const a = sin(t * TAU); const wing = (s) => ({ d: [1, 0.16 + 0.05 * s * a, 0.06], e: 0.995, p: [0, 0.2, -1], h: [1, 0.1, 0], palm: [0, -1, 0], c: 0.02 }); return { y: -0.12, lean: 16, bend: -10, roll: 22 * a, twist: 0, lookUp: 6, lookYaw: 0, lookRoll: 12 * a, R: wing(1), L: wing(-1), ...kick(t), ball: null }; };
/** Aizkolari: both hands on the axe, from over the head to the log. */
const AXE_UP = { y: -0.14, lean: -8, bend: -14, twist: 0, lookUp: 8, R: { d: [-0.1, 0.98, -0.28], e: 0.74, p: [1, -0.1, 0.2], h: [-0.5, 0.6, -0.6], palm: [-0.4, 0, 1], c: 1 }, L: { d: [-0.22, 0.95, -0.2], e: 0.78, p: [1, -0.1, 0.2], h: [-0.5, 0.6, -0.6], palm: [-0.4, 0, 1], c: 1 }, ball: null, prop: 'axe', axe: [0, 0.55, -1] };
const AXE_DOWN = { y: -0.27, lean: 26, bend: 26, twist: 0, lookUp: -14, R: { d: [-0.2, -0.3, 0.95], e: 0.93, p: [1, 0.3, 0], h: [-0.4, -0.3, 0.8], palm: [-0.6, -0.4, 0], c: 1 }, L: { d: [-0.3, -0.16, 0.95], e: 0.9, p: [1, 0.3, 0], h: [-0.4, -0.3, 0.8], palm: [-0.6, -0.4, 0], c: 1 }, ball: null, prop: 'axe', axe: [0, -0.35, 1] };
const chop = (t) => ({ ...keys([[0, AXE_UP], [0.18, AXE_UP], [0.42, AXE_DOWN], [0.62, AXE_DOWN], [1, AXE_UP]], t), ...kick(t) });
/** A shark: from the eyes up out of the water, and a fin made with both hands. */
const fin = (t) => { const a = sin(t * TAU); const arm = { d: [-0.36, 0.93, -0.02], e: 0.95, p: [1, 0.1, -0.2], h: [-0.12, 1, -0.2], palm: [-1, -0.1, 0], c: 0.02 }; return { y: -0.72 + 0.03 * a, lean: 8, bend: 0, twist: 10 * a, side: 5 * a, lookUp: 4, lookYaw: 14 * a, R: arm, L: arm, ...kick(t), ball: null }; };
/** Synchronised swimming: upside down, one leg to the sky and the other folded, going round. */
const legs = (t) => { const f = t * TAU, turn = (x, z) => [x * cos(f) - z * sin(f), x * sin(f) + z * cos(f)]; const [kx, kz] = turn(1, 0.1), [dx, dz] = turn(0.36, 0.05); return { y: 0.1, lean: 178, bend: 0, twist: 0, yaw: 0, lookUp: 0, R: { d: [0.8, -0.3, 0.3], e: 0.8, p: [0.5, 0.5, -0.5] }, L: { d: [0.8, -0.3, 0.3], e: 0.8, p: [0.5, 0.5, -0.5] }, legR: { d: [0.03, 1, 0.02], e: 0.998, p: [0, 0, 1], t: [0, 1, 0.12] }, legL: { d: [dx, 0.72, dz], e: 0.62, p: [kx, 0.25, kz], t: [-dx * 1.2, 0.4, -dz * 1.2] }, ball: null }; };
/** Rowing in a trainera: long back, all together. */
const OAR_IN = { y: -0.2, lean: 30, bend: 16, twist: 0, lookUp: 0, R: { d: [0.02, 0.1, 1], e: 0.97, p: [0.8, -0.8, 0], h: [0, 0.2, 1], palm: [0, -1, 0.2], c: 1 }, L: { d: [-0.18, 0.1, 1], e: 0.97, p: [0.8, -0.8, 0], h: [0, 0.2, 1], palm: [0, -1, 0.2], c: 1 }, ball: null, prop: 'oar', oar: [-0.95, -0.3, 0.5] };
const OAR_OUT = { y: -0.15, lean: -22, bend: -6, twist: 0, lookUp: 4, R: { d: [0.2, -0.1, 0.8], e: 0.44, p: [0.9, -0.5, -0.6], h: [0, 0.2, 1], palm: [0, -1, 0.2], c: 1 }, L: { d: [-0.05, -0.1, 0.8], e: 0.46, p: [0.9, -0.5, -0.6], h: [0, 0.2, 1], palm: [0, -1, 0.2], c: 1 }, ball: null, prop: 'oar', oar: [-0.95, -0.28, -0.45] };
const row = (t) => ({ ...keys([[0, OAR_IN], [0.42, OAR_OUT], [0.55, { ...OAR_OUT, oar: [-1, 0.02, -0.35] }], [0.9, { ...OAR_IN, oar: [-1, 0.04, 0.45] }], [1, OAR_IN]], t), ...kick(0.2) });
/** A heart over his head. */
const heart = (t) => { const a = sin(t * TAU); const arm = { d: [-0.16, 0.99, 0.12], e: 0.94, p: [1, 0.1, 0], h: [-0.8, -0.45, 0.05], palm: [-0.3, -0.7, 0.5], c: 0.35 }; return { y: -0.16 + 0.03 * Math.abs(a), lean: 0, bend: -3, side: 11 * a, twist: 0, lookUp: 4, lookRoll: 9 * a, R: arm, L: arm, ...kick(t), ball: null }; };
/** «Shhh». */
const hush = (t) => { const a = sin(t * TAU); return { y: -0.24 + 0.02 * a, lean: 12, bend: 4, twist: 14, side: 0, lookUp: 2, lookYaw: -4 + 12 * a, R: { d: [-0.34, 0.2, 0.85], e: 0.5, p: [1, -0.8, 0.1], h: [0.02, 1, 0.05], palm: [-0.9, 0, 0.4], c: 0.5 }, L: { d: [0.72, 0.06 - 0.12 * a, 0.75], e: 0.78, p: [0.5, -1, 0], h: [0.3, 0.1, 0.9], palm: [0, -1, 0.1], c: 0.05 }, ...kick(t), ball: null }; };
/** A selfie: long arm, head on one side and two fingers up. */
const selfie = (t) => { const a = sin(t * TAU); return { y: -0.18 + 0.02 * a, lean: -4, bend: -5, twist: -26, side: -8, lookUp: 12, lookYaw: 24, lookRoll: 14 + 4 * a, R: { d: [0.62, 0.72, 0.72], e: 0.985, p: [0.8, -0.8, 0], h: [0.1, 0.9, 0.3], palm: [-0.4, 0.1, -1], c: 0.6 }, L: { d: [0.3, 0.34, 0.8], e: 0.56, p: [0.9, -0.9, 0], h: [0.15, 1, 0.1], palm: [0, 0, 1], c: 0.42 }, ...kick(t), ball: null, prop: 'selfie' }; };
/** Txalaparta on the water: one stick up, one stick down. */
const beat = (t) => { const arm = (f) => { const u = 0.5 + 0.5 * cos(f); return { d: [0.34, -0.1 + 0.75 * u, 0.85 - 0.25 * u], e: 0.66 + 0.1 * u, p: [1, -0.4, -0.2], h: [-0.05, -0.15 + 0.9 * u, 0.8 - 0.3 * u], palm: [-0.8, -0.3, 0], c: 1 }; }; const a = sin(t * TAU); return { y: -0.22 + 0.03 * Math.abs(a), lean: 14, bend: 8, twist: 10 * a, side: 5 * a, lookUp: -4, lookRoll: 6 * a, R: arm(t * TAU), L: arm(t * TAU + Math.PI), ...kick(t), ball: null, prop: 'sticks' }; };
/** «For you»: pointing far away, at the bench. */
const point = (t) => { const a = Math.abs(sin(t * TAU)); return { y: -0.13 + 0.05 * a, lean: 2, bend: -4, twist: -20, lookUp: 14, R: { d: [0.12, 0.6 + 0.1 * a, 0.95], e: 0.985, p: [0.8, -0.6, 0], h: [0, 0.45, 1], palm: [0, -1, 0.3], c: 0.3 }, L: { d: [0.2, 0.95, 0.2], e: 0.8 + 0.15 * a, p: [0.9, -0.2, 0.4], ...FIST }, ...kick(t), ball: null }; };
/** Saturday night: across the body, and up to the other side. */
const dance = (t) => { const k = 0.5 - 0.5 * cos(t * TAU), a = sin(t * TAU * 2); return { y: -0.17 + 0.05 * Math.abs(a), lean: 0, bend: -2, twist: 26 - 52 * k, side: 14 - 28 * k, lookUp: 4 + 8 * k, lookYaw: 26 - 50 * k, lookRoll: 5 * a, R: mix({ d: [-0.7, -0.2, 0.75], e: 0.82, p: [0.6, 0.7, 0], h: [-0.6, -0.4, 0.4], palm: [0, -1, 0], c: 0.35 }, { d: [0.62, 0.95, 0.12], e: 0.99, p: [0.9, -0.2, 0], h: [0.5, 0.9, 0], palm: [0, 0, 1], c: 0.35 }, ease(k)), L: { d: [0.55, -0.55, -0.1], e: 0.6, p: [1, 0.2, -0.3], h: [-0.8, -0.3, 0.3], palm: [-0.6, -0.4, 0.3], c: 0.4 }, ...kick(t), ball: null }; };
/** A kiss for the stand, from the lips to the last row. */
const LIPS = { d: [-0.34, 0.2, 0.85], e: 0.5, p: [1, -0.8, 0.1], h: [-0.3, 0.8, -0.3], palm: [-0.2, 0, -1], c: 0.3 }, BLOWN = { d: [0.7, 0.55, 0.85], e: 0.96, p: [0.8, -0.8, 0], h: [0.6, 0.6, 0.7], palm: [0, 0.6, 1], c: 0.04 };
const kiss = (t) => ({ y: -0.2 + 0.04 * sin(t * Math.PI), lean: 2 + 6 * t, bend: -2, twist: 10 - 26 * ease(t), lookUp: 4 + 10 * t, lookYaw: 4, lookRoll: -6, R: mix(LIPS, BLOWN, ease(Math.max(0, Math.min(1, (t - 0.25) / 0.5)))), L: { d: [0.72, -0.4, 0.5], e: 0.76, p: [0.9, 0.2, -0.5], palm: [0, -1, 0], c: 0.12 }, ...kick(t), ball: null });
/** Tossed in the air by the others: flat on his back, arms and legs anywhere. */
const tossed = (t) => { const a = sin(t * TAU), b = cos(t * TAU); return { y: 0.42, lean: -82, bend: -10, twist: 10 * a, roll: 0, lookUp: 60, lookYaw: 0, R: { d: [0.9, 0.55 + 0.3 * a, -0.3], e: 0.95, p: [0.3, -0.8, 0], palm: [0, 1, 0], c: 0.1 }, L: { d: [0.9, 0.55 - 0.3 * a, -0.3], e: 0.95, p: [0.3, -0.8, 0], palm: [0, 1, 0], c: 0.1 }, legR: { d: [0.32, 0.3 + 0.3 * b, 1], e: 0.9, p: [0.3, 1, 0], t: [0.1, 0.8, 0.6] }, legL: { d: [0.32, 0.3 - 0.3 * b, 1], e: 0.9, p: [0.3, 1, 0], t: [0.1, 0.8, 0.6] }, ball: null }; };

// --- Miriam goes for a swim: only if the Copa is won --------------------------------------------------
const thrown = (t) => { const a = sin(t * TAU), b = cos(t * TAU); return { y: 0.55, lean: -64, bend: -12, twist: 14 * a, roll: 8 * a, lookUp: 30, lookYaw: 10 * a, tail: -60, tailSide: 20 * a, R: { d: [0.85, 0.6 + 0.35 * a, -0.2], e: 0.95, p: [0.3, -0.8, 0], palm: [0, 1, 0], c: 0.05 }, L: { d: [0.85, 0.6 - 0.35 * a, -0.2], e: 0.95, p: [0.3, -0.8, 0], palm: [0, 1, 0], c: 0.05 }, legR: { d: [0.3, 0.1 + 0.45 * b, 1], e: 0.88, p: [0.3, 1, 0], t: [0.1, 0.8, 0.6] }, legL: { d: [0.3, 0.1 - 0.45 * b, 1], e: 0.88, p: [0.3, 1, 0], t: [0.1, 0.8, 0.6] } }; };
/** Soaked, up to the waist, and laughing at them: «¡Os vais a enterar!». */
const soaked = (t) => { const a = sin(t * TAU), up = Math.abs(a); return { y: -0.34 + 0.05 * up, lean: 2, bend: -3, twist: 10 * a, lookUp: 6, lookYaw: 14 * a, tail: 2, tailSide: 22 * a, R: { d: [0.4, 0.82 + 0.1 * a, 0.35], e: 0.78 + 0.1 * up, p: [0.9, -0.5, 0], h: [0.1, 1, 0.1], palm: [-0.4, 0, 1], c: 0.75 }, L: { d: [0.75, -0.25 + 0.2 * a, 0.5], e: 0.75, p: [0.9, 0.2, -0.4], palm: [0, -1, 0], c: 0.1 }, ...kick(t) }; };

export const FIESTA = {
  'entrenadora-vuela': { f: thrown, n: 4, loop: true, dirs: [2], outfit: 'entrenadora' }, 'entrenadora-mojada': { f: soaked, n: 4, loop: true, dirs: [0], outfit: 'entrenadora', wet: true },
  biceps: { f: biceps, n: 6, loop: true, dirs: [0] }, sleep: { f: sleep, n: 4, loop: true, dirs: [0] }, phone: { f: phone, n: 4, loop: true, dirs: [0] },
  plane: { f: plane, n: 6, loop: true, dirs: [0] }, chop: { f: chop, n: 8, loop: true, dirs: [1] }, fin: { f: fin, n: 4, loop: true, dirs: [0, 2] },
  legs: { f: legs, n: 8, loop: true, dirs: [0] }, row: { f: row, n: 8, loop: true, dirs: [2] }, heart: { f: heart, n: 4, loop: true, dirs: [0] },
  hush: { f: hush, n: 4, loop: true, dirs: [0] }, selfie: { f: selfie, n: 4, loop: true, dirs: [0] }, beat: { f: beat, n: 6, loop: true, dirs: [0] },
  point: { f: point, n: 4, loop: true, dirs: [3] }, dance: { f: dance, n: 8, loop: true, dirs: [0] }, kiss: { f: kiss, n: 6, dirs: [0] },
  tossed: { f: tossed, n: 4, loop: true, dirs: [2] },
};
