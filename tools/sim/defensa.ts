/**
 * What each way of defending is worth to a player (E4): set attacks of a rival, six against six, over
 * and over, against somebody who always does the same thing. `tsx tools/sim/defensa.ts [attacks]
 * [formas|estilos|tacticas] [only] [style]`. The bars of both teams are the same.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Rng } from '../../src/core/rng';
import type { Player, Position, Style, Team } from '../../src/data/model';
import { FormationsSchema, PlaysSchema, RulesSchema } from '../../src/data/schema';
import type { PadState } from '../../src/sim/attack/control';
import { fieldFromRules } from '../../src/sim/field';
import { TACTICS, type Tactic } from '../../src/sim/match/defence';
import { Match } from '../../src/sim/match/match';
import type { CentreStance } from '../../src/sim/match/types';
import { flatLens } from '../../src/sim/view';

const read = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', file), 'utf8'));
const tuning = read('tuning.json') as typeof import('../../data/tuning.json');
const rules = RulesSchema.parse(read('reglas.json'));
const formations = FormationsSchema.parse(read('formaciones.json'));
const plays = PlaysSchema.parse(read('jugadas.json'));
const n = Number(process.argv[2] ?? 200);
const what = process.argv[3] ?? 'formas';
const only = process.argv[4] ?? '';
const against = (process.argv[5] ?? 'balanced') as Style;
const OFF: PadState = { x: 0, y: 0, touching: false, shot: false, skill: false };
const POSITIONS: Position[] = ['center', 'wing', 'wing', 'driver', 'driver', 'point'];

let serial = 0;
const player = (position: Position, bar: number): Player => ({
  id: `p${++serial}`, number: serial % 90, nickname: `P${serial}`, position, hand: 'right', archetype: position === 'goalkeeper' ? 'goalkeeper' : 'allRounder',
  stats: { speed: bar, stamina: bar, power: bar, accuracy: bar, passing: bar, skill: bar, defense: bar, aggression: bar },
  ...(position === 'goalkeeper' ? { keeperStats: { reflexes: bar, positioning: bar, rushing: bar } } : {}), phrases: [], photos: [], origin: 'real', star: false, emptyBars: 0,
});
const side = (style: Style, human: boolean, tactic?: Tactic) => {
  const field = POSITIONS.map((p) => player(p, 6));
  const keeper = player('goalkeeper', 6);
  const team: Team = { id: style, name: style, code: 'EQU', level: 6, style, inCup: true, emilioTips: [], players: [...field, keeper], origin: 'provisional' };
  return { team, field, keeper, human, ...(tactic ? { tactic } : {}) };
};

/** What the player does each step, given the match and the seconds since something last changed. */
type Way = (m: Match, memory: Record<string, number>) => Partial<PadState>;
const REACTION = 0.25;

const nothing: Way = () => ({});
const mash: Way = (m) => ({ skill: Math.floor(m.time * 60) % 30 < 4 });
const inTime: Way = (m, k) => {
  const { shown } = m.defence;
  if (!shown?.near) return void (k.seen = -1), {};
  if ((k.seen ?? -1) < 0) k.seen = m.time;
  return { skill: m.time - (k.seen ?? 0) >= REACTION };
};
const blockAt = (charge: number): Way => (m) => ({ skill: m.defence.jump !== null && (m.charging?.charge ?? 0) >= charge });
const helpAlways: Way = (m) => ({ skill: m.ball.holder?.team === 1 && !m.ball.holder.keeper });
const helpCentre: Way = (m) => ({ skill: m.ball.holder !== null && m.ball.holder === m.boya });
const stance = (s: CentreStance): Way => (m) => {
  (m as unknown as { human: { stance: CentreStance } }).human.stance = s;
  return {};
};
const both = (...ways: Way[]): Way => (m, k) => ({ skill: ways.some((w) => w(m, k).skill === true) });
const grab: Way = (m) => ({ shot: m.ball.holder?.team === 1 && (m.ball.holder?.holdTime ?? 0) > 0.3 });

function trial(name: string, way: Way, style: Style = against, tactic?: Tactic): void {
  if (!name.includes(only)) return;
  const c = { goals: 0, shots: 0, won: 0, steals: 0, cuts: 0, blocks: 0, excl: 0, pens: 0, centre: 0, drive: 0, outside: 0, alone: 0, seconds: 0, stealTries: 0, late: 0, plays: {} as Record<string, number>, playGoals: {} as Record<string, number> };
  const match = new Match({
    field: fieldFromRules(rules), formations, plays, rules, sides: [side('balanced', true, tactic), side(style, false)], defend: {},
    referee: { contactTolerance: 5, exclusionTendency: 5, cardTendency: 5, bias: 0, consistency: 9 }, refereeTuning: tuning.arbitro, penalty: tuning.penalti,
    periods: 1, periodSeconds: 480, clockSpeed: 0.0001, possession: { first: rules.posesion.primera, second: rules.posesion.segunda, clockSpeed: rules.velocidadRelojes.posesion },
    tuning: tuning.ataque, match: tuning.partido, shot: tuning.tiro, keeperTuning: tuning.portero, lens: flatLens(), rng: new Rng(name), difficulty: 'normal', tapMs: 180, autoSwitch: true,
  });
  const memory: Record<string, number> = {};
  const drivers = new Set<unknown>();
  let play = '';
  while (match.counterAttempts <= n) {
    if (match.phase === 'positional' && match.possession === 1) c.seconds += 1 / 60;
    for (const e of match.step({ ...OFF, ...way(match, memory) })) {
      if (e.type === 'release') {
        c.shots++;
        if (e.who.slot === 'boya') c.centre++;
        else if (drivers.has(e.who)) c.drive++;
        else c.outside++;
      } else if (e.type === 'driveStart') drivers.add(e.driver);
      else if (e.type === 'driveEnd' && e.result !== 'free') drivers.delete(e.driver);
      else if (e.type === 'goal') {
        c.goals++;
        if (play) c.playGoals[play] = (c.playGoals[play] ?? 0) + 1;
      } else if (e.type === 'possession') {
        if (e.side === 0) c.won++;
        drivers.clear();
        play = '';
      } else if (e.type === 'steal') c.steals++;
      else if (e.type === 'intercept') c.cuts++;
      else if (e.type === 'block') c.blocks++;
      else if (e.type === 'stealTry') c.stealTries++;
      else if (e.type === 'jumpedEarly') c.late++;
      else if (e.type === 'alone') c.alone++;
      else if (e.type === 'foul' && e.by.team === 0) {
        if (e.sanction === 'exclusion') c.excl++;
        else if (e.sanction === 'penalty') c.pens++;
      } else if (e.type === 'play') {
        play = e.name;
        c.plays[play] = (c.plays[play] ?? 0) + 1;
      }
    }
  }
  const pc = (v: number, of = n): string => `${((100 * v) / Math.max(1, of)).toFixed(0).padStart(3)} %`;
  const called = Object.entries(c.plays).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v} (${((100 * (c.playGoals[k] ?? 0)) / v).toFixed(0)} %)`).join(', ');
  console.log(`${name.padEnd(24)} gol ${pc(c.goals)} tira ${pc(c.shots)} [boya ${pc(c.centre, c.shots)} fuera ${pc(c.outside, c.shots)} entrada ${pc(c.drive, c.shots)}] · roba ${pc(c.steals)} (${c.stealTries} int.) corta ${pc(c.cuts)} tapona ${pc(c.blocks)} · excl ${pc(c.excl)} pen ${pc(c.pens)} · boya solo ${pc(c.alone)} · ${(c.seconds / n).toFixed(1)} s${what === 'estilos' ? `\n    ${called}` : ''}`);
}

if (what === 'estilos') for (const s of ['balanced', 'fast', 'shooters', 'defensive', 'physical', 'stars'] as const) trial(s, nothing, s);
else if (what === 'tacticas') for (const t of TACTICS) for (const s of ['balanced', 'fast', 'shooters', 'defensive', 'physical', 'stars'] as const) trial(`${t} / ${s}`, nothing, s, t);
else {
  trial('no hacer nada', nothing);
  trial('machacar HABILIDAD', mash);
  trial('robar a tiempo', inTime);
  trial('tapón nada más verle', blockAt(0.05));
  trial('tapón a tiempo', blockAt(0.62));
  trial('robo y tapón a tiempo', both(inTime, blockAt(0.62)));
  trial('ayuda siempre', helpAlways);
  trial('ayuda solo al boya', helpCentre);
  trial('agarrar siempre', grab);
  trial('boya por delante', stance('front'));
  trial('boya por detrás', stance('behind'));
  trial('boya de lado', stance(1));
}
