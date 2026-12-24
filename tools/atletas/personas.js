// The people on the deck, standing or sitting: y = 0 is the floor (for the ones sitting, the floor too).
// Same notation as gestos.js. Drawn with their clothes on: see hornear.js.
const TAU = Math.PI * 2; const sin = Math.sin, cos = Math.cos;
const HIP = 0.93;

const flat = [0.14, -0.3, 1];
const stand = (sway = 0) => ({ legR: { d: [0.1 + sway, -1, 0.01], e: 0.997, p: [0.15, 0, 1], t: flat }, legL: { d: [0.1 - sway, -1, 0.01], e: 0.997, p: [0.15, 0, 1], t: flat } });
const hang = (o = 0) => ({ d: [0.24, -1, 0.06 + 0.04 * o], e: 0.94, p: [0.4, 0, -1], palm: [-1, 0, 0.1], c: 0.35 });
/** Knees bent for a jump: 0 on the floor, 1 in the air. */
const hop = (a) => ({ y: HIP - 0.05 + 0.2 * a, legR: { d: [0.14, -1, 0.05 - 0.15 * a], e: 0.95 + 0.04 * a, p: [0.2, 0, 1], t: [0.14, -0.3 - 0.5 * a, 1] }, legL: { d: [0.14, -1, 0.05 - 0.05 * a], e: 0.95 - 0.05 * a, p: [0.2, 0, 1], t: [0.14, -0.3 - 0.5 * a, 1] } });

const breath = (t) => 0.004 * sin(t * TAU);
export const walk = (t) => {
  const leg = (f) => { const a = sin(f), lift = Math.max(0, cos(f)); return { d: [0.05, -1, 0.42 * a], e: 0.995 - 0.13 * lift, p: [0.08, 0, 1], t: [0.05, -0.3 - 0.35 * Math.max(0, -a), 1] }; };
  const arm = (f) => ({ d: [0.2, -1, 0.42 * sin(f)], e: 0.9, p: [0.2, 0, -1], palm: [-1, 0, 0], c: 0.45 });
  return { y: HIP - 0.035 + 0.02 * Math.abs(cos(t * TAU)), lean: 5, bend: 2, twist: 9 * sin(t * TAU), lookUp: 0, legR: leg(t * TAU), legL: leg(t * TAU + Math.PI), R: arm(t * TAU + Math.PI), L: arm(t * TAU) };
};

// --- Referee: the whistle hangs from his right hand -----------------------------------------------
const HOLD = { d: [0.32, -0.35, 0.75], e: 0.62, p: [0.6, -1, -0.3], h: [-0.5, 0.35, 0.7], palm: [-0.6, -0.3, -0.2], c: 0.8 };
const BLOW = { d: [-0.18, 0.2, 0.72], e: 0.6, p: [1, -0.7, 0], h: [-0.6, 0.45, -0.1], palm: [0, 0, -1], c: 0.85 };
const wait = (t) => ({ y: HIP + breath(t), lean: 1, bend: 2, twist: 4 * sin(t * TAU), lookUp: -8, lookYaw: 10 * sin(t * TAU), R: HOLD, L: hang(sin(t * TAU)), ...stand() });
const whistle = (t) => ({ y: HIP, lean: -2, bend: -2 * t, twist: 0, lookUp: 2, R: BLOW, L: { d: [0.5, -0.8, 0.2], e: 0.85, p: [0.4, 0, -1], palm: [0, 0, -1], c: 0.3 }, ...stand(0.02) });
/** One arm straight out to the side: where the ball goes. */
const point = (t) => ({ ...whistle(1), twist: 8, lookYaw: 14, L: { d: [1, 0.12 + 0.06 * t, 0.25], e: 0.97, p: [0, -1, -0.4], h: [1, 0.1, 0.2], palm: [0, -1, 0.2], c: 0.1 } });
/** Exclusion: both forearms from the chest outwards. */
const exclude = (t) => { const k = 0.5 - 0.5 * cos(t * TAU); const arm = { d: [0.25 + 0.75 * k, 0.2, 0.75 - 0.4 * k], e: 0.58 + 0.38 * k, p: [0.9, -0.3, -0.4], h: [-0.4 + 1.4 * k, 0.15, 0.5], palm: [0, -1, 0.2], c: 0.05 }; return { y: HIP, lean: 3, bend: 2, twist: 0, lookUp: -6, R: arm, L: arm, ...stand(0.02) }; };
/** Penalty: five fingers up. */
const penalty = (t) => ({ ...whistle(1), lookUp: 0, L: { d: [0.2, 1, 0.12], e: 0.985 - 0.03 * t, p: [1, 0, -0.2], h: [0.05, 1, 0.05], palm: [0, 0, 1], c: 0 } });
/** A card, high: the game draws it in his hand. */
const card = (t) => ({ y: HIP, lean: -2, bend: -3, twist: -6, lookUp: 4, R: { d: [0.22, 1, 0.2], e: 0.97 + 0.02 * t, p: [1, 0, -0.2], h: [0, 1, 0.05], palm: [0, 0, 1], c: 0.55 }, L: { d: [0.62, -0.72, 0.15], e: 0.72, p: [0.9, 0, -0.8], palm: [0, 0, -1], c: 0.4 }, ...stand(0.02) });

// --- The coaches (and Emilio, the president) --------------------------------------------------------
const crossed = (t) => { const arm = (x) => ({ d: [-0.3, -0.34 + x, 0.62], e: 0.56, p: [1, -0.6, -0.1], h: [-1, 0.1, 0.05], palm: [0, 0, -1], c: 0.4 }); return { y: HIP + breath(t), lean: -2, bend: 1, twist: 3 * sin(t * TAU), lookUp: -6, lookYaw: 12 * sin(t * TAU), R: arm(0), L: arm(-0.06), ...stand(0.02) }; };
const shout = (t) => { const a = Math.abs(sin(t * TAU)); const arm = { d: [-0.06, 0.2, 0.78], e: 0.6, p: [1, -0.5, 0], h: [-0.3, 0.6, 0.35], palm: [-1, 0, 0.2], c: 0.3 }; return { y: HIP - 0.02, lean: 8 + 6 * a, bend: 4 + 4 * a, twist: 0, lookUp: 2 + 5 * a, R: arm, L: arm, legR: { d: [0.12, -1, -0.12], e: 0.99, p: [0.2, 0, 1], t: flat }, legL: { d: [0.12, -1, 0.16], e: 0.985, p: [0.2, 0, 1], t: flat } }; };
const angry = (t) => { const a = sin(t * TAU); const arm = (o) => ({ d: [0.75, 0.1 + 0.2 * sin(t * TAU + o), 0.6], e: 0.78, p: [0.3, -1, -0.3], h: [0.5, 0.5, 0.5], palm: [-0.1, 1, 0.3], c: 0.12 }); return { y: HIP - 0.02 + 0.03 * Math.abs(a), lean: 4, bend: 2, twist: 10 * a, lookUp: 6, lookYaw: 12 * a, R: arm(0), L: arm(1), ...stand(0.03) }; };
const clap = (t) => { const k = 0.5 + 0.5 * cos(t * TAU); const arm = { d: [-0.02 + 0.3 * k, 0.08, 0.72], e: 0.62, p: [1, -0.9, -0.1], h: [-0.3 + 0.1 * k, 0.75, 0.5], palm: [-1, 0, 0.1], c: 0.12 }; return { y: HIP + 0.01 * k, lean: 3, bend: 2, twist: 0, lookUp: 0, R: arm, L: arm, ...stand(0.02) }; };
export const jump = (t) => { const a = Math.max(0, sin(t * TAU)); const arm = (o) => ({ d: [0.4 + 0.08 * o, 0.92, 0.1], e: 0.8 + 0.18 * a, p: [0.8, -0.3, 0.3], h: [0, 1, 0], palm: [0, 0, 1], c: 1 }); return { ...hop(a), lean: -3, bend: -6, twist: 8 * sin(t * TAU), lookUp: 10, R: arm(0), L: arm(1) }; };

// --- The substitutes on the bench, with their caps on ---------------------------------------------
const seat = { legR: { d: [0.26, -0.62, 0.7], e: 0.74, p: [0.25, 0.6, 1], t: flat }, legL: { d: [0.26, -0.62, 0.7], e: 0.74, p: [0.25, 0.6, 1], t: flat } };
const sit = (t) => ({ y: 0.5 + breath(t), z: -0.12, lean: 16, bend: 14, twist: 4 * sin(t * TAU), lookUp: -2, lookYaw: 16 * sin(t * TAU), R: { d: [0.12, -0.75, 0.62], e: 0.78, p: [1, 0.1, -0.4], h: [-0.4, -0.3, 0.8], palm: [0, -1, 0], c: 0.3 }, L: { d: [0.12, -0.75, 0.62], e: 0.78, p: [1, 0.1, -0.4], h: [-0.4, -0.3, 0.8], palm: [0, -1, 0], c: 0.3 }, ...seat });
const sitClap = (t) => ({ ...sit(0), lean: 8, bend: 8, lookUp: 4, R: clap(t).R, L: clap(t).R });

// --- Miriam, our coach: the same as the coaches, on a body of her own and with the ponytail swinging -----
const HER = -0.012; // her hips are a little lower
const hers = (f, tail) => (t) => { const p = f(t); return { ...p, y: p.y + HER, ...tail(t) }; };
const still = (t) => ({ tail: 2 * sin(t * TAU), tailSide: 3 * sin(t * TAU) });
const sway = (t) => ({ tail: 8 + 6 * cos(t * TAU * 2), tailSide: 12 * sin(t * TAU) });
/** Hands on her hips: how she waits. */
const akimbo = (t) => { const arm = { d: [0.5, -0.78, -0.02], e: 0.72, p: [0.9, 0.1, -0.75], h: [-0.75, -0.3, 0.5], palm: [-0.4, -0.5, -0.6], c: 0.45 }; return { y: HIP + breath(t), lean: -1, bend: 1, twist: 3 * sin(t * TAU), lookUp: -6, lookYaw: 12 * sin(t * TAU), R: arm, L: arm, ...stand(0.03) }; };

/** outfit: what they wear. Directions: 0 = facing the water from the far side, 2 = to the right (the rest, mirrored). */
export const PERSONAS = {
  'arbitro-espera': { f: wait, n: 4, loop: true, dirs: [0, 2], outfit: 'arbitro' }, 'arbitro-anda': { f: walk, n: 8, loop: true, dirs: [2], outfit: 'arbitro' },
  'arbitro-pita': { f: whistle, n: 2, dirs: [0], outfit: 'arbitro' }, 'arbitro-senala': { f: point, n: 2, dirs: [0], outfit: 'arbitro' }, 'arbitro-expulsa': { f: exclude, n: 4, loop: true, dirs: [0], outfit: 'arbitro' },
  'arbitro-penalti': { f: penalty, n: 2, dirs: [0], outfit: 'arbitro' }, 'arbitro-tarjeta': { f: card, n: 2, dirs: [0], outfit: 'arbitro' },
  'tecnico-espera': { f: crossed, n: 4, loop: true, dirs: [0, 2], outfit: 'tecnico' }, 'tecnico-anda': { f: walk, n: 8, loop: true, dirs: [2], outfit: 'tecnico' },
  'tecnico-grita': { f: shout, n: 4, loop: true, dirs: [0], outfit: 'tecnico' }, 'tecnico-protesta': { f: angry, n: 4, loop: true, dirs: [0], outfit: 'tecnico' },
  'tecnico-aplaude': { f: clap, n: 4, loop: true, dirs: [0], outfit: 'tecnico' }, 'tecnico-celebra': { f: jump, n: 6, loop: true, dirs: [0], outfit: 'tecnico' },
  'entrenadora-espera': { f: hers(akimbo, still), n: 4, loop: true, dirs: [0, 2], outfit: 'entrenadora' }, 'entrenadora-anda': { f: hers(walk, sway), n: 8, loop: true, dirs: [2], outfit: 'entrenadora' },
  'entrenadora-grita': { f: hers(shout, sway), n: 4, loop: true, dirs: [0], outfit: 'entrenadora' }, 'entrenadora-protesta': { f: hers(angry, sway), n: 4, loop: true, dirs: [0], outfit: 'entrenadora' },
  'entrenadora-aplaude': { f: hers(clap, still), n: 4, loop: true, dirs: [0], outfit: 'entrenadora' }, 'entrenadora-celebra': { f: hers(jump, (t) => ({ tail: 26 * Math.max(0, sin(t * TAU)) - 6, tailSide: 10 * cos(t * TAU) })), n: 6, loop: true, dirs: [0], outfit: 'entrenadora' },
  'suplente-sentado': { f: sit, n: 4, loop: true, dirs: [0, 2], outfit: 'banador' }, 'suplente-aplaude': { f: sitClap, n: 4, loop: true, dirs: [0], outfit: 'banador' },
  'suplente-celebra': { f: jump, n: 6, loop: true, dirs: [0], outfit: 'banador' }, 'suplente-anda': { f: walk, n: 8, loop: true, dirs: [2], outfit: 'banador' },
};
