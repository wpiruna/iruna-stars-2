/**
 * What kind of shot comes out, by who shoots and from where (GDD-II §4). Nobody chooses it: the
 * same directions of the pad as ever, and the place in the pool does the rest. The centre with
 * his back to goal sweeps (rosca) to the post on the side of his hand and flicks it backwards
 * (revés) to the other; from the wing, with no angle, it is the wrist; from outside, a charge
 * let go in the green with nobody on him is a cannon shot.
 */
import type { Goal, Vec2 } from '../field';
import type { AimSide, ShotBoost, ShotMode, ShotStyle, ShotTuning } from '../shooting/model';
import { toGoal } from './formation';

export interface ShotSituation {
  from: Vec2;
  goal: Goal;
  leftHanded: boolean;
  /** He is the centre and has not turned: his back is to the goal. */
  backToGoal: boolean;
  /** Let go at once, without charging. */
  quick: boolean;
  /** The charge was let go in the green. */
  sweet: boolean;
  side: AimSide;
  mode: ShotMode;
  pressure: number;
}

export type StyleTuning = ShotTuning['estilos'];

/** The post on the side of his hand when his back is to the goal: −1 or +1, as the pad says it. */
export function strongSide(goal: Goal, leftHanded: boolean): -1 | 1 {
  return (-goal.facing * (leftHanded ? -1 : 1)) as -1 | 1;
}

export function styleOf(s: ShotSituation, t: StyleTuning): ShotStyle {
  if (s.backToGoal && s.quick) return s.side !== 0 && s.side !== strongSide(s.goal, s.leftHanded) ? 'backhand' : 'sweep';
  if (s.mode !== 'direct') return 'plain';
  const { distance, lateral } = toGoal(s.goal, s.from);
  const angle = (Math.atan2(Math.abs(lateral), Math.max(0.1, distance)) * 180) / Math.PI;
  const reach = Math.hypot(distance, lateral);
  if (angle >= t.muneca.angulo && reach <= t.muneca.distancia) return 'wrist';
  if (!s.quick && s.sweet && reach >= t.canonazo.distancia && s.pressure <= t.canonazo.presion) return 'cannon';
  return 'plain';
}

const KEY = { sweep: 'rosca', backhand: 'reves', wrist: 'muneca', cannon: 'canonazo' } as const;

/** What the style does to the shot, and how much later the keeper reads it (seconds). */
export function boostOf(style: ShotStyle, t: StyleTuning): ShotBoost {
  if (style === 'plain') return { speed: 1, spread: 1, narrow: 1, surprise: 0 };
  const s = t[KEY[style]];
  return { speed: s.velocidad, spread: s.dispersion, narrow: s.angulado, surprise: s.sorpresa };
}
