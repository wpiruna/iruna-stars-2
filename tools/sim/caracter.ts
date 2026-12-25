/**
 * What sets one kind of rival apart from another (E4): teams with the same bars and a different
 * style (or tactic) against a balanced one, AI against AI. It says whether any of them is better than
 * the rest and whether they really play differently. `tsx tools/sim/caracter.ts [matches] [estilos|tacticas] [only]`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Rng } from '../../src/core/rng';
import type { Player, Position, Style, Team } from '../../src/data/model';
import { FormationsSchema, PlaysSchema, RulesSchema } from '../../src/data/schema';
import { fieldFromRules } from '../../src/sim/field';
import { TACTICS, type Tactic } from '../../src/sim/match/defence';
import { Match } from '../../src/sim/match/match';
import { flatLens } from '../../src/sim/view';

const read = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', file), 'utf8'));
const tuning = read('tuning.json') as typeof import('../../data/tuning.json');
const rules = RulesSchema.parse(read('reglas.json'));
const formations = FormationsSchema.parse(read('formaciones.json'));
const plays = PlaysSchema.parse(read('jugadas.json'));
const n = Number(process.argv[2] ?? 12);
const what = process.argv[3] ?? 'estilos';
const only = process.argv[4] ?? '';
const POSITIONS: Position[] = ['center', 'wing', 'wing', 'driver', 'driver', 'point', 'center', 'driver', 'wing', 'point'];

let serial = 0;
const player = (position: Position, bar: number, rng: Rng): Player => {
  const b = (): number => Math.max(1, Math.min(10, Math.round(bar + rng.range(-1.5, 1.5))));
  const keeper = position === 'goalkeeper';
  return {
    id: `p${++serial}`, number: serial % 90, nickname: `P${serial}`, position, hand: 'right', archetype: keeper ? 'goalkeeper' : 'allRounder',
    stats: { speed: b(), stamina: b(), power: b(), accuracy: b(), passing: b(), skill: b(), defense: b(), aggression: b() },
    ...(keeper ? { keeperStats: { reflexes: b(), positioning: b(), rushing: b() } } : {}), phrases: [], photos: [], origin: 'real', star: false, emptyBars: 0,
  };
};
const squad = (style: Style, tactic: Tactic | undefined, rng: Rng) => {
  const field = POSITIONS.map((p) => player(p, 6, rng));
  const keeper = player('goalkeeper', 6, rng);
  const team: Team = { id: style, name: style, code: style.slice(0, 3).toUpperCase(), level: 6, style, inCup: true, emilioTips: [], players: [...field, keeper], origin: 'provisional' };
  return { team, field: field.slice(0, 6), bench: field.slice(6), keeper, human: false, ...(tactic ? { tactic } : {}) };
};

function trial(name: string, style: Style, tactic?: Tactic): void {
  if (!name.includes(only)) return;
  const c = { gf: 0, ga: 0, shots: 0, against: 0, steals: 0, cuts: 0, excl: 0, exclFor: 0, counters: 0, centre: 0, outside: 0, drive: 0, centreIn: 0, energy: 0, energyN: 0, help: 0, alone: 0, theirCentre: 0 };
  for (let i = 0; i < n; i++) {
    const rng = new Rng(`${name}-${i}`);
    const match = new Match({
      field: fieldFromRules(rules), formations, plays, rules, sides: [squad(style, tactic, rng), squad('balanced', undefined, rng)],
      referee: { contactTolerance: 5, exclusionTendency: 5, cardTendency: 5, bias: 0, consistency: 9 }, refereeTuning: tuning.arbitro, penalty: tuning.penalti,
      periods: rules.partido.periodos, periodSeconds: rules.partido.minutosMarcador * 60, clockSpeed: rules.velocidadRelojes.partido,
      possession: { first: rules.posesion.primera, second: rules.posesion.segunda, clockSpeed: rules.velocidadRelojes.posesion },
      tuning: tuning.ataque, match: tuning.partido, shot: tuning.tiro, keeperTuning: tuning.portero, lens: flatLens(), rng: rng.fork('partido'), difficulty: 'normal', tapMs: 180, autoSwitch: true,
    });
    const drivers = new Set<unknown>();
    for (let k = 0; k < 60 * 900 && match.phase !== 'fullTime'; k++) {
      for (const e of match.step({ x: 0, y: 0, touching: false, shot: false, skill: false })) {
        if (e.type === 'release' && match.phase === 'positional') {
          const boya = e.who.slot === 'boya';
          if (e.who.team === 0) {
            if (boya) c.centre++;
            else if (drivers.has(e.who)) c.drive++;
            else c.outside++;
          } else if (boya) c.theirCentre++;
        } else if (e.type === 'driveStart') drivers.add(e.driver);
        else if (e.type === 'driveEnd' && e.result !== 'free') drivers.delete(e.driver);
        else if (e.type === 'possession') drivers.clear();
        else if (e.type === 'catch' && e.by.team === 0 && e.by.slot === 'boya' && match.phase === 'positional') c.centreIn++;
        else if (e.type === 'steal' && e.by.team === 0) c.steals++;
        else if (e.type === 'intercept' && e.by.team === 0) c.cuts++;
        else if (e.type === 'help' && e.helper.team === 0) c.help++;
        else if (e.type === 'alone' && e.boya.team === 1) c.alone++;
        else if (e.type === 'horn') for (const s of match.inPlay(0)) { c.energy += s.energy; c.energyN++; }
      }
    }
    c.gf += match.score[0];
    c.ga += match.score[1];
    c.shots += match.stats[0].shots;
    c.against += match.stats[1].shots;
    c.excl += match.stats[0].exclusions;
    c.exclFor += match.stats[1].exclusions;
    c.counters += match.stats[0].counterattacks;
  }
  const f = (v: number): string => (v / n).toFixed(1).padStart(4);
  const set = Math.max(1, c.centre + c.outside + c.drive);
  const pc = (v: number): string => `${((100 * v) / set).toFixed(0).padStart(2)} %`;
  console.log(`${name.padEnd(12)} goles ${f(c.gf)}–${f(c.ga)}  tiros ${f(c.shots)}/${f(c.against)}  contras ${f(c.counters)}  | tira: boya ${pc(c.centre)} fuera ${pc(c.outside)} entrada ${pc(c.drive)} · balones al boya ${f(c.centreIn)}  | defiende: roba ${f(c.steals)} corta ${f(c.cuts)} ayudas ${f(c.help)} excl ${f(c.excl)} (saca ${f(c.exclFor)}) · boya rival tira ${f(c.theirCentre)}, solo ${f(c.alone)} · energía ${((100 * c.energy) / Math.max(1, c.energyN)).toFixed(0)} %`);
}

if (what === 'tacticas') for (const t of TACTICS) trial(t, 'balanced', t);
else for (const s of ['balanced', 'fast', 'shooters', 'defensive', 'physical', 'stars'] as const) trial(s, s);
