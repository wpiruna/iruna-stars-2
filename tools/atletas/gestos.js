// Water polo moves as functions of a phase 0..1. Arms: d = direction shoulder→hand (x outwards),
// e = how stretched (0..1), p = where the elbow points, h = hand direction, palm, c = finger curl.
const TAU = Math.PI * 2; const sin = Math.sin, cos = Math.cos;
const mix = (a, b, t) => (typeof a === 'number' && typeof b === 'number' ? a + (b - a) * t : Array.isArray(a) && Array.isArray(b) ? a.map((v, i) => mix(v, b[i], t)) : a && b && typeof a === 'object' && typeof b === 'object' ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, a[k] === undefined ? b[k] : b[k] === undefined ? a[k] : mix(a[k], b[k], t)])) : t < 0.5 ? a : b);
const ease = (t) => t * t * (3 - 2 * t);
/** Key poses at given times, eased in between. */
const keys = (list, t) => { for (let i = 1; i < list.length; i++) if (t <= list[i][0]) { const [a, pa] = list[i - 1], [b, pb] = list[i]; return mix(pa, pb, ease((t - a) / (b - a))); } return list.at(-1)[1]; };

/** Eggbeater kick: knees wide, shins drawing circles, one leg half a turn behind the other. */
const egg = (t, wide = 1) => { const leg = (f) => ({ d: [0.5 * wide + 0.16 * cos(f), -0.8, 0.42 + 0.22 * sin(f)], e: 0.74 + 0.07 * sin(f), p: [0.75, 0.3, 0.8], t: [0.6, -0.5, 0.5] }); return { legR: leg(t * TAU), legL: leg(t * TAU + Math.PI) }; };
/** Sculling hands: flat on the surface, sweeping in and out. */
const scull = (t, o = 0) => { const a = sin(t * TAU + o); return { d: [0.72 + 0.2 * a, -0.5, 0.66 - 0.12 * a], e: 0.72, p: [0.9, 0.25, -0.5], h: [0.35 + 0.4 * a, -0.12, 0.85], palm: [-0.5 * cos(t * TAU + o), -1, 0], c: 0.12 }; };

export const float = (t) => ({ y: -0.36 + 0.018 * sin(t * TAU * 2), lean: 12, bend: 6, twist: 3 * sin(t * TAU), lookUp: 2, R: scull(t), L: scull(t, 0.5), ...egg(t) });

export function crawl(t, withBall = false) {
  const arm = (f) => {
    // 0 = hand entering in front, .5 = at the hip under water, then over the water back to the front.
    const u = ((f % 1) + 1) % 1; const over = u > 0.52;
    const a = over ? Math.PI - ((u - 0.52) / 0.48) * Math.PI : -(u / 0.52) * Math.PI * 0.94;
    const out = over ? 0.34 + 0.22 * sin(((u - 0.52) / 0.48) * Math.PI) : 0.16;
    return { d: [withBall ? out + 0.22 : out, sin(a) * (over ? 0.72 : 0.9) + 0.03, cos(a)], e: over ? 0.72 + 0.24 * ((u - 0.52) / 0.48) ** 2 : 0.97 - 0.22 * sin((u / 0.52) * Math.PI), p: over ? [0.75, 0.95, -0.1] : [1, 0.5, 0], palm: [0, -1, over ? 0.1 : -0.7], c: 0.1 };
  };
  const roll = 24 * sin(t * TAU + 0.35) * (withBall ? 0.6 : 1);
  const kick = (o) => ({ d: [0.06, -0.1 + 0.17 * sin(t * TAU * 3 + o), -1], e: 0.97, p: [0, -1, 0.1], t: [0.05, -0.12, -1] });
  return { y: withBall ? -0.2 : -0.13, z: -0.35, lean: withBall ? 64 : 73, roll: 0, yaw: 0, twist: roll, bend: -14, lookUp: withBall ? 10 : 4, lookYaw: 0, R: arm(t), L: arm(t + 0.5), legR: kick(0), legL: kick(Math.PI), ball: withBall ? [0.03 * sin(t * TAU), 0.02, 0.62] : null };
}

/** Ball in the hand, out of the water beside the shoulder: looking for the pass. */
export const hold = (t) => ({ y: -0.3 + 0.015 * sin(t * TAU * 2), lean: 6, bend: 2, twist: -26 + 3 * sin(t * TAU), lookUp: 2, lookYaw: 4, R: { d: [0.86, 0.36 + 0.04 * sin(t * TAU), 0.22], e: 0.74, p: [0.35, -1, -0.45], h: [0.1, 0.95, 0.05], palm: [-0.25, 0.25, 1], c: 0.34 }, L: scull(t, 0.5), ...egg(t), ball: 'r' });

const COCKED = { y: -0.07, lean: -7, bend: -6, twist: -44, side: 4, lookUp: 3, lookYaw: 4, R: { d: [0.72, 0.74, -0.42], e: 0.76, p: [0.55, -0.7, -0.35], h: [-0.1, 0.75, -0.6], palm: [0, 0.45, 1], c: 0.34 }, L: { d: [0.28, 0.12, 1], e: 0.93, p: [0.8, -0.5, 0], palm: [0, -1, 0], c: 0.12 }, legR: { d: [0.34, -0.93, -0.25], e: 0.94, p: [0.5, 0, 1], t: [0.2, -1, 0.2] }, legL: { d: [0.42, -0.9, 0.35], e: 0.88, p: [0.5, 0.1, 1], t: [0.3, -1, 0.3] }, ball: 'r' };
/** Rising to shoot: 0 = holding low, 1 = out of the water to the waist with the arm cocked. */
export const charge = (t) => mix(hold(0.1), COCKED, ease(t));

const RELEASE = { y: -0.03, lean: 14, bend: 8, twist: 22, side: 8, lookUp: 0, lookYaw: 0, R: { d: [0.2, 0.66, 0.78], e: 0.985, p: [1, -0.2, -0.2], h: [0, 0.35, 1], palm: [0, -0.8, 0.8], c: 0.06 }, L: { d: [0.62, -0.42, 0.12], e: 0.7, p: [0.8, 0.1, -0.8], palm: [0, -1, 0], c: 0.25 }, legR: COCKED.legR, legL: COCKED.legL, ball: null };
const FOLLOW = { y: -0.24, lean: 34, bend: 20, twist: 44, side: 2, lookUp: 3, lookYaw: 0, R: { d: [-0.42, -0.32, 0.92], e: 0.95, p: [1, 0.4, 0], h: [-0.4, -0.7, 0.6], palm: [0.2, -0.7, -0.8], c: 0.25 }, L: { d: [0.75, -0.3, -0.1], e: 0.76, p: [0.6, 0.4, -0.8], palm: [0, -1, 0], c: 0.25 }, legR: { d: [0.3, -0.8, -0.5], e: 0.92, p: [0.5, 0, 1], t: [0.2, -1, 0] }, legL: COCKED.legL, ball: null };
export const shoot = (t) => keys([[0, { ...COCKED, y: -0.03 }], [0.34, RELEASE], [0.68, FOLLOW], [1, mix(FOLLOW, float(0), 0.72)]], t);
/** A pass: the same whip, shorter and from lower down. */
export const pass = (t) => keys([[0, { ...mix(hold(0.1), COCKED, 0.45), ball: 'r' }], [0.4, { ...mix(float(0), RELEASE, 0.72), ball: null }], [1, { ...mix(float(0), FOLLOW, 0.3), ball: null }]], t);

const REACH = { y: -0.17, lean: 6, bend: -2, twist: -14, lookUp: 12, lookYaw: 0, R: { d: [0.34, 0.76, 0.62], e: 0.93, p: [0.9, -0.5, -0.3], h: [0, 0.9, 0.3], palm: [-0.15, 0.1, 1], c: 0.16 }, L: scull(0.2, 0.5), ...egg(0.2), ball: null };
export const receive = (t) => keys([[0, float(0.1)], [0.5, REACH], [0.62, { ...REACH, ball: 'r' }], [1, hold(0.1)]], t);

/** Arm up against the shot: 0 = floating, 1 = high out of the water with a straight arm. */
const WALL = { y: -0.17, lean: 3, bend: -3, twist: 12, side: 5, lookUp: 4, lookYaw: 0, R: { d: [0.12, 1, 0.16], e: 0.99, p: [1, 0, -0.2], h: [0, 1, 0.08], palm: [0, 0.05, 1], c: 0.04 }, L: scull(0.3, 0.5), ...egg(0.3), ball: null };
export const block = (t) => mix(float(0.1), WALL, ease(t));
export const blockHold = (t) => { const w = 0.5 + 0.5 * sin(t * TAU); return { ...WALL, y: -0.18 + 0.03 * w, L: scull(t, 0.5), ...egg(t), R: { ...WALL.R, d: [0.04 + 0.22 * w, 1, 0.16] } }; };

/** Guarding: low, one hand on the rival and the other ready on the surface. */
export const guard = (t) => ({ y: -0.35 + 0.018 * sin(t * TAU * 2), lean: 20, bend: 8, twist: 12 + 4 * sin(t * TAU), lookUp: 4, R: { d: [0.34, 0.02 + 0.06 * sin(t * TAU), 1], e: 0.86, p: [0.9, -0.2, -0.2], h: [0, 0.35, 1], palm: [0, -0.6, 0.8], c: 0.12 }, L: scull(t, 0.5), ...egg(t), ball: null });
/** Wrestling for the position in front of goal. */
export const struggle = (t) => { const a = sin(t * TAU), b = cos(t * TAU); return { y: -0.28 + 0.05 * a, lean: 14 + 5 * b, roll: 9 * a, bend: 10, twist: 24 * a, lookUp: 3, lookYaw: 10 * a, R: { d: [0.62 + 0.15 * a, 0.18 + 0.22 * b, 0.72], e: 0.74, p: [0.9, 0.55, -0.2], palm: [-0.4, -0.6, 0.6], c: 0.5 }, L: { d: [0.66 - 0.15 * a, 0.16 - 0.22 * b, 0.66], e: 0.72, p: [0.9, 0.55, -0.2], palm: [-0.4, -0.6, 0.6], c: 0.5 }, ...egg(t * 2 % 1, 1.1), ball: null }; };

export const keeper = (t) => { const a = sin(t * TAU); const arm = (o) => ({ d: [0.94, -0.14 + 0.05 * sin(t * TAU + o), 0.42], e: 0.84, p: [0.2, -0.6, -0.8], h: [0.55, 0.45, 0.6], palm: [0, 0.1, 1], c: 0.05 }); return { y: -0.22 + 0.03 * a, lean: 24, bend: 4, twist: 0, lookUp: 5, R: arm(0), L: arm(1.4), ...egg(t, 1.15), ball: null }; };
/** Dive to his left (+1) or right (−1): lunges sideways with both arms. */
export function dive(t, s) {
  const near = { d: [0.93, 0.62, 0.2], e: 0.99, p: [0, -0.7, -0.7], h: [0.8, 0.7, 0.1], palm: [0, 0, 1], c: 0.03 }, far = { d: [-0.5, 0.95, 0.3], e: 0.95, p: [0.7, 0.4, -0.4], h: [-0.7, 0.75, 0.1], palm: [0, 0, 1], c: 0.03 };
  const kick = { d: [0.2, -0.95, -0.2], e: 0.97, p: [0.4, 0, 1], t: [0.1, -1, 0] }, tuck = { d: [0.6, -0.85, 0.2], e: 0.84, p: [0.6, 0.3, 0.8], t: [0.5, -0.6, 0.3] };
  const full = { y: -0.07, x: 0.12 * s, lean: 4, roll: -34 * s, bend: -4, side: -16 * s, twist: 0, lookUp: 6, lookYaw: 26 * s, lookRoll: -12 * s, L: s > 0 ? near : far, R: s > 0 ? far : near, legL: s > 0 ? tuck : kick, legR: s > 0 ? kick : tuck, ball: null };
  const load = { ...keeper(0), y: -0.3, roll: -8 * s, side: -6 * s };
  const sink = { ...full, y: -0.24, roll: -50 * s };
  return keys([[0, load], [0.45, full], [0.68, { ...full, y: -0.05 }], [1, sink]], t);
}
/** Dive along the surface, for the ball that skips: one arm swept low, the head just over the water. */
export function low(t, s) {
  const near = { d: [0.97, 0.06, 0.34], e: 0.99, p: [0, -0.4, -0.9], h: [0.95, 0.2, 0.25], palm: [0, -0.1, 1], c: 0.03 }, far = { d: [0.12, 0.3, 0.95], e: 0.8, p: [0.9, 0.3, -0.2], h: [-0.5, 0.35, 0.8], palm: [-0.2, -0.2, 1], c: 0.05 };
  const kick = { d: [0.24, -0.9, -0.35], e: 0.96, p: [0.4, 0, 1], t: [0.1, -1, 0] }, tuck = { d: [0.62, -0.8, 0.25], e: 0.8, p: [0.6, 0.3, 0.8], t: [0.5, -0.6, 0.3] };
  const full = { y: -0.24, x: 0.2 * s, lean: 16, roll: -42 * s, bend: 2, side: -14 * s, twist: 10 * s, lookUp: 0, lookYaw: 30 * s, lookRoll: -10 * s, L: s > 0 ? near : far, R: s > 0 ? far : near, legL: s > 0 ? tuck : kick, legR: s > 0 ? kick : tuck, ball: null };
  return keys([[0, { ...keeper(0), y: -0.32, roll: -8 * s }], [0.42, full], [0.7, { ...full, y: -0.22 }], [1, { ...full, y: -0.32, roll: -50 * s }]], t);
}
/** Straight up with both arms: the shot at the middle and the lob. */
export const save = (t) => {
  const arm = { d: [0.26, 0.98, 0.16], e: 0.99, p: [0.9, -0.3, -0.2], h: [0.05, 1, 0.12], palm: [0, 0.05, 1], c: 0.03 };
  const up = { y: -0.06, lean: 2, bend: -5, twist: 0, lookUp: 16, R: arm, L: arm, legR: { d: [0.3, -0.93, -0.1], e: 0.95, p: [0.5, 0, 1], t: [0.2, -1, 0.1] }, legL: { d: [0.34, -0.92, 0.08], e: 0.93, p: [0.5, 0, 1], t: [0.2, -1, 0.1] }, ball: null };
  return keys([[0, { ...keeper(0), y: -0.32 }], [0.45, up], [0.7, { ...up, y: -0.05 }], [1, { ...mix(up, keeper(0), 0.6), y: -0.26 }]], t);
};
export const cheer = (t) => { const a = Math.abs(sin(t * TAU)); const arm = (o) => ({ d: [0.36 + 0.1 * o, 0.94, 0.1], e: 0.84 + 0.15 * a, p: [0.8, -0.3, 0.3], h: [0, 1, 0], palm: [0, 0, 1], c: 1 }); return { y: -0.27 + 0.15 * a, lean: -4, bend: -8, twist: 12 * sin(t * TAU), lookUp: 14, R: arm(0), L: arm(1), ...egg(t), ball: null }; };
/** One fist to the sky and the other arm beating the water. */
export const fist = (t) => { const a = Math.abs(sin(t * TAU)), b = 0.5 + 0.5 * sin(t * TAU * 2); return { y: -0.26 + 0.16 * a, lean: -3, bend: -6, twist: -18 + 8 * sin(t * TAU), side: -5, lookUp: 16, lookYaw: 8, R: { d: [0.16, 0.98, 0.12 - 0.16 * a], e: 0.78 + 0.2 * a, p: [0.9, -0.2, 0.5], h: [0, 1, 0], palm: [0, 0, 1], c: 1 }, L: { d: [0.9, 0.05 + 0.5 * b, 0.35], e: 0.86, p: [0.4, 0.8, -0.3], palm: [0, -1, 0.1], c: 0.1 }, ...egg(t), ball: null }; };
/** «What have I done?»: palms up, head going from side to side. */
export const protest = (t) => { const a = sin(t * TAU); const arm = (o) => ({ d: [0.8, 0.12 + 0.12 * sin(t * TAU + o), 0.5], e: 0.7, p: [0.25, -1, -0.35], h: [0.55, 0.45, 0.6], palm: [-0.1, 1, 0.2], c: 0.12 }); return { y: -0.29 + 0.03 * Math.abs(a), lean: 2, bend: -3, twist: 8 * a, lookUp: 8, lookYaw: 20 * a, lookRoll: 5 * a, R: arm(0), L: arm(1.2), ...egg(t), ball: null }; };

const ALL = [0, 1, 2, 3, 4, 5, 6, 7], HALF = [0, 1, 2, 3, 4];
/**
 * What gets drawn. Directions: 0 = facing the stand, 2 = to the right, 4 = away, 6 = to the left.
 * `sym` moves only need half of them (the rest are mirrored); the ones with the ball in the right
 * hand need all eight (left-handers are the mirror); the keeper looks up or down the pool, or at the
 * camera when it is behind the shooter.
 */
// --- The centre, with his back to the goal ----------------------------------------------------------
const BACK_LEGS = egg(0.2, 1.1);
/** Sweep (rosca): the arm out flat over the water, all the way round and backwards. */
const SWEEP_0 = { y: -0.24, lean: 16, bend: 8, twist: 34, side: 0, lookUp: 2, lookYaw: 0, R: { d: [0.3, 0.02, 1], e: 0.96, p: [0.9, 0.4, 0], h: [0.1, 0.2, 1], palm: [0.9, 0.2, -0.2], c: 0.4 }, L: { d: [0.85, -0.35, 0.1], e: 0.75, p: [0.6, 0.4, -0.8], palm: [0, -1, 0], c: 0.2 }, ...BACK_LEGS, ball: 'r' };
const SWEEP_1 = { ...SWEEP_0, y: -0.1, lean: 2, bend: -4, twist: -24, side: 12, lookYaw: -40, R: { d: [1, 0.24, 0.05], e: 0.99, p: [0.1, 0.5, 1], h: [0.8, 0.2, -0.5], palm: [0.2, 0.1, -1], c: 0.35 }, ball: 'r' };
const SWEEP_2 = { ...SWEEP_0, y: -0.06, lean: -8, bend: -12, twist: -58, side: 14, lookYaw: -74, R: { d: [0.78, 0.3, -0.74], e: 0.99, p: [-0.4, 0.4, 1], h: [0.3, 0.1, -1], palm: [-0.6, 0.1, -0.8], c: 0.12 }, ball: null };
export const sweep = (t) => keys([[0, SWEEP_0], [0.4, SWEEP_1], [0.7, SWEEP_2], [1, mix(SWEEP_2, float(0), 0.6)]], t);
/** Backhand (revés): from in front of the chest, a flick over the shoulder without looking. */
const FLICK_0 = { y: -0.2, lean: 10, bend: 8, twist: 14, lookUp: 2, lookYaw: 0, R: { d: [-0.12, 0.28, 0.95], e: 0.62, p: [1, 0.1, -0.2], h: [-0.4, 0.5, 0.6], palm: [-0.2, 0.7, 0.7], c: 0.4 }, L: { d: [0.8, -0.4, 0.3], e: 0.75, p: [0.6, 0.4, -0.8], palm: [0, -1, 0], c: 0.2 }, ...BACK_LEGS, ball: 'r' };
const FLICK_1 = { ...FLICK_0, y: -0.06, lean: -4, bend: -8, twist: -4, lookUp: 10, R: { d: [0.3, 0.96, 0.1], e: 0.9, p: [0.9, -0.2, 0.6], h: [0.1, 0.8, -0.6], palm: [0, 0.6, -0.8], c: 0.3 }, ball: 'r' };
const FLICK_2 = { ...FLICK_0, y: -0.04, lean: -14, bend: -14, twist: -16, lookUp: 18, lookYaw: -14, R: { d: [0.42, 0.66, -0.78], e: 0.99, p: [0.6, -0.3, 1], h: [0.2, -0.1, -1], palm: [0, -0.9, -0.5], c: 0.05 }, ball: null };
export const backhand = (t) => keys([[0, FLICK_0], [0.4, FLICK_1], [0.7, FLICK_2], [1, mix(FLICK_2, float(0), 0.6)]], t);
/** Holding on: the ball far out in front on the water, the back against the one behind. */
export const shield = (t) => { const a = sin(t * TAU); return { y: -0.27 + 0.03 * a, lean: -9 + 3 * a, bend: 4, twist: -10 + 5 * a, roll: 4 * a, lookUp: 4, lookYaw: 16 * a, R: { d: [0.34, -0.16, 1], e: 0.97, p: [0.9, 0.2, -0.2], h: [0, -0.1, 1], palm: [0.1, -1, 0.1], c: 0.3 }, L: { d: [0.86, 0.14 + 0.08 * a, -0.42], e: 0.8, p: [0.5, 0.6, -0.5], palm: [0.2, -0.4, -0.9], c: 0.35 }, ...egg(t, 1.2), ball: 'r' }; };
/** Pushing to his left with hip and shoulder to win the place (to his right, the mirror). */
export const shove = (t) => { const a = 0.5 - 0.5 * cos(t * Math.PI); return { y: -0.24 + 0.08 * a, x: 0.14 * a, lean: 6, roll: -10 - 16 * a, side: -8 * a, bend: -2, twist: 18 * a, lookUp: 4, lookYaw: 24 * a, L: { d: [0.8, 0.12 + 0.2 * a, -0.25], e: 0.62 + 0.14 * a, p: [0.5, 0.8, -0.3], palm: [0.8, -0.2, -0.4], c: 0.6 }, R: { d: [0.75, -0.3, 0.6], e: 0.86, p: [0.8, 0.4, -0.4], palm: [0, -1, 0], c: 0.2 }, ...egg(0.2 + 0.3 * t, 1.2), ball: null }; };
const ALMOST = [0, 1, 2, 3, 5, 6, 7];

export const GESTOS = {
  float: { f: float, n: 6, loop: true, dirs: HALF }, crawl: { f: crawl, n: 10, loop: true, dirs: HALF }, dribble: { f: (t) => crawl(t, true), n: 8, loop: true, dirs: HALF },
  guard: { f: guard, n: 6, loop: true, dirs: HALF }, struggle: { f: struggle, n: 6, loop: true, dirs: HALF }, cheer: { f: cheer, n: 6, loop: true, dirs: HALF }, block: { f: block, n: 4, dirs: HALF },
  hold: { f: hold, n: 4, loop: true, dirs: ALL }, charge: { f: charge, n: 5, dirs: ALL }, shoot: { f: shoot, n: 7, dirs: ALL }, pass: { f: pass, n: 5, dirs: ALL }, receive: { f: receive, n: 4, dirs: ALL },
  keeper: { f: keeper, n: 6, loop: true, dirs: [0, 1, 2, 3] }, save: { f: save, n: 5, dirs: [0, 1, 2, 3] },
  dive: { f: (t) => dive(t, 1), n: 6, dirs: [0, 1, 2, 3, 5, 6, 7] }, low: { f: (t) => low(t, 1), n: 6, dirs: [0, 1, 2, 3, 5, 6, 7] },
  sweep: { f: sweep, n: 5, dirs: ALMOST }, backhand: { f: backhand, n: 5, dirs: ALMOST }, shield: { f: shield, n: 3, loop: true, dirs: ALMOST }, shove: { f: shove, n: 3, dirs: ALMOST },
  fist: { f: fist, n: 6, loop: true, dirs: HALF }, protest: { f: protest, n: 4, loop: true, dirs: HALF },
};
