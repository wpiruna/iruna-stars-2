/**
 * What each way of attacking is worth to a player (E3): thousands of training attacks played by a
 * script that always does the same thing, against an average defence. `tsx tools/sim/ataque.ts [n] [name] [style]`:
 * the third one is the kind of rival that defends (balanced, physical, defensive, fast…).
 */
import fs from 'node:fs';
import path from 'node:path';
import { Rng } from '../../src/core/rng';
import type { Player, Style } from '../../src/data/model';
import { FormationsSchema, RulesSchema } from '../../src/data/schema';
import type { PadState } from '../../src/sim/attack/control';
import { AttackDrill } from '../../src/sim/attack/drill';
import type { Slot, Swimmer } from '../../src/sim/attack/types';
import { fieldFromRules } from '../../src/sim/field';
import type { MatchEvent } from '../../src/sim/match/types';
import { flatLens } from '../../src/sim/view';

const read = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', file), 'utf8'));
const tuning = read('tuning.json') as typeof import('../../data/tuning.json');
const rules = RulesSchema.parse(read('reglas.json'));
const formations = FormationsSchema.parse(read('formaciones.json'));
const n = Number(process.argv[2] ?? 400);
/** Only the ones whose name contains this. */
const only = process.argv[3] ?? '';
const style = (process.argv[4] ?? 'balanced') as Style;
const SLOTS: Slot[] = ['boya', 'extremoIzq', 'extremoDer', 'lateralIzq', 'lateralDer', 'cierre'];
const OFF: PadState = { x: 0, y: 0, touching: false, shot: false, skill: false };

let serial = 0;
const player = (bar: number, keeper = false): Player => ({
  id: `p${++serial}`, number: serial % 90, nickname: `P${serial}`, position: keeper ? 'goalkeeper' : 'driver', hand: 'right', archetype: keeper ? 'goalkeeper' : 'allRounder',
  stats: { speed: bar, stamina: bar, power: bar, accuracy: bar, passing: bar, skill: bar, defense: bar, aggression: bar },
  ...(keeper ? { keeperStats: { reflexes: bar, positioning: bar, rushing: bar } } : {}), phrases: [], photos: [], origin: 'real', star: false, emptyBars: 0,
});

type Play = (d: AttackDrill, step: (pad: Partial<PadState>, frames: number) => MatchEvent[]) => void;

function trial(name: string, play: Play, ours = 6, theirs = 6): void {
  if (!name.includes(only)) return;
  let shots = 0;
  let goals = 0;
  let blocked = 0;
  let lost = 0;
  let other = 0;
  let alone = 0;
  for (let i = 0; i < n; i++) {
    const drill = new AttackDrill({
      field: fieldFromRules(rules), formations, rules, match: tuning.partido, refereeTuning: tuning.arbitro, penalty: tuning.penalti,
      lineup: new Map(SLOTS.map((s) => [player(ours), s])), marking: new Map(SLOTS.map((s) => [player(theirs), s])), keeper: player(theirs, true),
      defenseStyle: 'press', style, possession: { first: 28, second: 18, clockSpeed: 1.6 }, tuning: tuning.ataque, shot: tuning.tiro, keeperTuning: tuning.portero, lens: flatLens(), rng: new Rng(`${name}-${i}`),
    });
    while (drill.phase !== 'live') drill.step(OFF);
    for (let k = 0; k < 90; k++) drill.step(OFF);
    const seen: MatchEvent[] = [];
    play(drill, (pad, frames) => {
      const out: MatchEvent[] = [];
      for (let k = 0; k < frames && drill.phase === 'live'; k++) out.push(...drill.step({ ...OFF, ...pad }));
      seen.push(...out);
      return out;
    });
    for (let k = 0; k < 90 && drill.phase === 'live'; k++) seen.push(...drill.step(OFF));
    if (seen.some((e) => e.type === 'release')) shots++;
    if (seen.some((e) => e.type === 'attackEnd' && e.result === 'goal')) goals++;
    if (seen.some((e) => e.type === 'block')) blocked++;
    if (seen.some((e) => e.type === 'alone')) alone++;
    if (seen.some((e) => e.type === 'steal' || e.type === 'intercept')) lost++;
    else if (!seen.some((e) => e.type === 'release')) other++;
  }
  console.log(`${name.padEnd(46)} gol ${((100 * goals) / n).toFixed(0).padStart(3)} %  tira ${((100 * shots) / n).toFixed(0).padStart(3)} %  tapón ${((100 * blocked) / n).toFixed(0).padStart(2)} %  pierde ${((100 * lost) / n).toFixed(0).padStart(3)} %  nada ${((100 * other) / n).toFixed(0)} %${alone > 0 ? `  solo tras globo ${((100 * alone) / n).toFixed(0)} %` : ''}`);
}

const GREEN = Math.round(tuning.tiro.zonaOptimaCentro * tuning.tiro.segundosCarga * 60);
const at = (d: AttackDrill, slot: Slot): Swimmer => d.attackers.find((a) => a.slot === slot) as Swimmer;
const towards = (d: AttackDrill, s: Swimmer): { x: number; y: number } => {
  const v = flatLens().toScreen(d.ball.pos, s.pos);
  const l = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / l, y: v.y / l };
};
/** Passes and waits for the ball; `before` frames before it arrives it stops. False if it does not get there. */
function pass(d: AttackDrill, step: Parameters<Play>[1], slot: Slot, before = 0): boolean {
  const to = at(d, slot);
  step(towards(d, to), 3);
  step({}, 1);
  for (let k = 0; k < 120 && d.phase === 'live'; k++) {
    if (d.ball.holder === to) return true;
    const f = d.ball.flight;
    if (f?.kind === 'pass' && f.receiver !== to) return false;
    if (before > 0 && f?.kind === 'pass' && (f.duration - f.t) * 60 <= before) return !f.interceptor;
    step({}, 1);
  }
  return false;
}
const quick = (step: Parameters<Play>[1], y = 0): void => void (step({ shot: true, y }, 3), step({ y }, 1));
const charged = (step: Parameters<Play>[1], y = 0, frames = GREEN): void => void (step({ shot: true, y }, frames), step({ y }, 1));

trial('cierre: tiro rápido', (_, s) => quick(s, -1));
trial('cierre: cargado en verde', (_, s) => charged(s, -1));
trial('cierre: amago y cargado al otro palo', (_, s) => (s({ shot: true, y: -1 }, 26), s({ shot: true, skill: true, y: -1 }, 4), s({ shot: true, y: 1 }, 14 + GREEN - 15), s({ y: 1 }, 1)));
trial('cierre: tres amagos y al otro palo', (_, s) => (s({ shot: true, y: -1 }, 26), s({ shot: true, skill: true, y: -1 }, 4), s({ shot: true, y: -1 }, 20), s({ shot: true, skill: true, y: -1 }, 4), s({ shot: true, y: -1 }, 20), s({ shot: true, skill: true, y: -1 }, 4), s({ shot: true, y: 1 }, 14 + GREEN - 15), s({ y: 1 }, 1)));
trial('cierre: amago, y pase al boya', (d, s) => (s({ shot: true, y: -1 }, 26), s({ shot: true, skill: true, y: -1 }, 4), s({}, 3), pass(d, s, 'boya') && quick(s)));
trial('pase al lateral: cargado en verde', (d, s) => pass(d, s, 'lateralDer') && charged(s, -1));
trial('pase al lateral: rápido sin tiempo', (d, s) => pass(d, s, 'lateralDer') && (s({}, 20), quick(s, -1)));
trial('pase al lateral: de primeras', (d, s) => pass(d, s, 'lateralDer', 6) && (s({ shot: true, y: -1 }, 3), s({}, 10)));
trial('de lateral a cierre: de primeras', (d, s) => pass(d, s, 'lateralIzq') && (s({}, 20), pass(d, s, 'cierre', 6)) && (s({ shot: true, y: 1 }, 3), s({}, 10)));
trial('de lateral a cierre: rápido sin tiempo', (d, s) => pass(d, s, 'lateralIzq') && (s({}, 20), pass(d, s, 'cierre')) && (s({}, 20), quick(s, 1)));
trial('extremo: rápido', (d, s) => pass(d, s, 'lateralDer') && pass(d, s, 'extremoDer') && (s({}, 12), quick(s, -1)));
trial('boya: rosca', (d, s) => pass(d, s, 'boya') && (s({}, 6), quick(s, -1)));
/** Waits until his man is right in front of him, and throws it over. */
trial('boya: tapado, por encima y a gol', (d, s) => {
  for (let k = 0; k < 240 && d.match.post > tuning.ataque.pase.globo.desde - 0.05; k++) s({}, 1);
  if (pass(d, s, 'boya')) charged(s, -1, 26);
});
trial('boya: revés', (d, s) => pass(d, s, 'boya') && (s({}, 6), quick(s, 1)));
trial('boya: giro y tiro', (d, s) => pass(d, s, 'boya') && charged(s, -1));
/** To the side the defender has left, as a player who looks would do. */
const free = (d: AttackDrill): number => -(d.match.centre.lean || 1);
const push = (d: AttackDrill, s: Parameters<Play>[1], side: (d: AttackDrill) => number): void => {
  const to = towards(d, at(d, 'boya'));
  s({ skill: true }, 1);
  s({ skill: true, ...to }, 4);
  s({}, 14);
  s({ y: side(d) }, 3);
  s({}, 40);
};
trial('boya: empuja al lado libre, y rosca', (d, s) => (push(d, s, free), pass(d, s, 'boya') && (s({}, 6), quick(s, -1))));
trial('boya: empuja contra el defensor, y rosca', (d, s) => (push(d, s, (x) => -free(x)), pass(d, s, 'boya') && (s({}, 6), quick(s, -1))));
trial('boya: empuja, y gira al lado libre', (d, s) => (push(d, s, free), pass(d, s, 'boya') && (s({}, 6), s({ shot: true, y: free(d) }, GREEN), s({}, 1))));
