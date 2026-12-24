/**
 * Fakes (GDD-II §4): the arm goes up as if to shoot and does not. Whoever is on the shooter may
 * jump, and the keeper may go to the post he was shown. Pure: how likely each one is to bite, and
 * how the same trick wears off. The numbers are in data/tuning.json → ataque.amago.
 */
import { clamp } from '../../core/math';
import type { AttackTuning } from './types';

export type FakeTuning = AttackTuning['amago'];

/** How believable the shot was: an arm that has hardly gone up fools nobody. */
export function belief(armSeconds: number, t: FakeTuning): number {
  return clamp(armSeconds / t.creible, t.creibleMin, 1);
}

/** 1 for the first one; each fake seen lately takes some away. */
export function freshness(seen: number, t: FakeTuning): number {
  return Math.exp(-t.desgaste * Math.max(0, seen));
}

/** What is left in their memory of the fakes seen, `seconds` later. */
export function forget(seen: number, seconds: number, t: FakeTuning): number {
  return seen * Math.exp(-seconds / t.memoria);
}

/** Bars as 0–1 factors: Habilidad of the one who fakes against the Defensa of the one on him. */
export function defenderBites(skill: number, defence: number, believed: number, fresh: number, t: FakeTuning): number {
  const d = t.defensor;
  return clamp((d.base + d.peso * (skill - defence)) * believed * fresh, 0, d.max);
}

/** Against the keeper it is his Colocación that counts, and he believes little from far away. */
export function keeperBites(skill: number, positioning: number, distance: number, believed: number, fresh: number, t: FakeTuning): number {
  const k = t.portero;
  const near = clamp(1 - (distance - k.cerca) / (k.lejos - k.cerca), 0, 1);
  return clamp((k.base + k.peso * (skill - positioning)) * believed * fresh * near, 0, k.max);
}
